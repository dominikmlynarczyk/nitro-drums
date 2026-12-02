import { AnimationCurve, Text, View, type ViewRef } from "nitro-ui-renderer";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

import { onFrame } from "../audio/engine";
import type { Pattern, Step } from "../audio/presets";
import { useLatest, useTap } from "../hooks/gestures";
import { ease, spring, type Motion } from "../lib/motion";
import {
  cream,
  kitVoices,
  textFaint,
  voices,
  withAlpha,
  type VoiceInfo,
} from "../theme";

/** Upper bound on the bar length. */
const MAX_STEPS = 32;
const CELL_HEIGHT = 25;
const LABEL_WIDTH = 34;

type Toggle = (voice: number, step: number) => void;

/** The step grid: 8 voices by 16 steps in 4/4, or 18 in 6/8. */
export const Matrix = ({
  pattern,
  beat,
  selected,
  wave,
  acoustic,
  onToggle,
  onSelect,
}: {
  pattern: Pattern;
  /** Steps per beat, for the gaps between groups: 4, or 3 for triplets. */
  beat: number;
  selected: number;
  wave: number;
  acoustic: boolean;
  onToggle: Toggle;
  onSelect: (voice: number) => void;
}) => {
  const cells = useRef<(ViewRef | null)[][]>(voices.map(() => []));
  const latestPattern = useLatest(pattern);
  const length = pattern[0]!.length;
  const latestLength = useLatest(length);
  const [cellWidth, setCellWidth] = useState(0);
  const xs = useRef<number[]>([]);
  const [binders] = useState(() =>
    voices.map((_voice, v) =>
      Array.from(
        { length: MAX_STEPS },
        (_step, s) => (view: ViewRef | null) => {
          cells.current[v]![s] = view;
        },
      ),
    ),
  );

  useLayoutEffect(() => {
    const row = cells.current[0]?.slice(0, length);
    if (!row || row.length < length || row.some((cell) => cell == null)) return;
    xs.current = row.map((cell) => cell!.getFrame().x);
    const width = row[0]!.getFrame().width;
    if (Math.abs(width - cellWidth) > 0.5) setCellWidth(width);
  }, [length, cellWidth]);

  const playhead = usePlayhead(xs, latestLength);
  useStepPops(cells, latestPattern);

  return (
    <View layout={{ flexDirection: "row" }}>
      <View layout={{ width: LABEL_WIDTH, gap: 4 }}>
        {kitVoices(acoustic).map((info, v) => (
          <Label
            key={voices[v]!.short}
            voice={v}
            info={info}
            selected={v === selected}
            onSelect={onSelect}
          />
        ))}
      </View>
      <View layout={{ flex: 1, gap: 4 }}>
        <View
          ref={playhead}
          isUserInteractionEnabled={false}
          layout={{
            position: "absolute",
            top: -4,
            bottom: -4,
            left: 0,
            width: cellWidth + 4,
            marginLeft: -2,
          }}
          style={{ background: withAlpha(cream, 0.11), cornerRadius: 6 }}
        />
        {voices.map((voice, v) => (
          <View
            key={voice.short}
            layout={{ flexDirection: "row", gap: 3, height: CELL_HEIGHT }}
          >
            {pattern[v]!.map((state, s) => (
              <Cell
                key={s}
                voice={v}
                step={s}
                beat={beat}
                state={state}
                wave={wave}
                selected={v === selected}
                onToggle={onToggle}
                bind={binders[v]![s]!}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
};

type Sample = { time: number; position: number };

/** Frames per tempo measurement. */
const WINDOW = 8;

/**
 * Sweeps the playhead with Core Animation: one linear glide from where it is to the end of the
 * bar, at the tempo measured from the engine. The render server keeps a glide moving while the
 * main thread is busy, where a write per frame would freeze and then jump. JavaScript writes
 * positions itself only while the tempo is settling, and starts a new glide when the old one
 * drifts off the engine's clock.
 *
 * A glide is a straight line, so the playhead follows the best straight line through the
 * columns, at most a couple of points off any of them.
 */
const usePlayhead = (
  columns: RefObject<number[]>,
  length: RefObject<number>,
) => {
  const playhead = useRef<ViewRef>(null);
  useLayoutEffect(() => {
    if (playhead.current !== null) playhead.current.opacity = 0;
  }, []);

  useEffect(() => {
    let visible = false;
    let line = { start: 0, perStep: 0, steps: 0 };
    const fit = () => {
      const xs = columns.current;
      const steps = length.current;
      const first = xs[0] ?? 0;
      const pitch = (xs[1] ?? first) - first;
      const perStep = ((xs[steps - 1] ?? first) + pitch - first) / steps;
      let low = 0;
      let high = 0;
      for (let i = 0; i < steps; i++) {
        const off = (xs[i] ?? first) - (first + perStep * i);
        low = Math.min(low, off);
        high = Math.max(high, off);
      }
      line = { start: first + (low + high) / 2, perStep, steps };
    };
    const xAt = (position: number) => line.start + line.perStep * position;

    const history: Sample[] = [];
    const rate = (from: number, to: number) =>
      (history[to]!.position - history[from]!.position) /
      (history[to]!.time - history[from]!.time);
    let flight: Motion | null = null;
    let glide: (Sample & { speed: number }) | null = null;
    const halt = () => {
      flight?.stopAnimation(true);
      flight = null;
      glide = null;
    };

    return onFrame(({ position }) => {
      const head = playhead.current;
      if (head === null) return;
      if (position < 0) {
        if (!visible) return;
        halt();
        history.length = 0;
        head.opacity = 0;
        visible = false;
        return;
      }
      const now = performance.now() / 1000;
      const last = history.at(-1);
      const jumped =
        last === undefined ||
        position < last.position - 0.5 ||
        position > last.position + 2;
      if (jumped || line.steps !== length.current) {
        halt();
        history.length = 0;
        fit();
      }
      history.push({ time: now, position });
      if (history.length > WINDOW * 2 + 1) history.shift();
      const full = history.length === WINDOW * 2 + 1;
      const speed = full ? rate(WINDOW, WINDOW * 2) : 0;
      const steady =
        full && speed > 0 && Math.abs(speed - rate(0, WINDOW)) < speed * 0.02;
      if (glide !== null) {
        const expected = glide.position + glide.speed * (now - glide.time);
        if (!steady || Math.abs(position - expected) > 0.2) halt();
      }
      if (glide === null) {
        head.setTranslation(xAt(position), 0, 0);
        const remaining = line.steps - position;
        if (steady && remaining > 0.5) {
          glide = { time: now, position, speed };
          flight = ease(
            head,
            remaining / speed,
            () => head.setTranslation(xAt(line.steps), 0, 0),
            AnimationCurve.Linear,
          );
        }
      }
      if (!visible) {
        head.opacity = 1;
        visible = true;
      }
    });
  }, [columns, length]);
  return playhead;
};

/** Pops each active cell when the audio thread fires its step. */
const useStepPops = (
  cells: RefObject<(ViewRef | null)[][]>,
  pattern: RefObject<Pattern>,
) => {
  useEffect(() => {
    let lastStep = -1;
    return onFrame(({ step }) => {
      if (step === lastStep) return;
      lastStep = step;
      if (step < 0) return;
      pattern.current.forEach((row, voice) => {
        if (row[step] === 0) return;
        const cell = cells.current[voice]?.[step];
        if (cell == null) return;
        cell.setScale(1.5, 1.5, 1);
        spring(cell, "snappy", () => cell.setScale(1, 1, 1));
      });
    });
  }, [cells, pattern]);
};

const Label = ({
  voice,
  info,
  selected,
  onSelect,
}: {
  voice: number;
  info: VoiceInfo;
  selected: boolean;
  onSelect: (voice: number) => void;
}) => {
  const gestures = useTap(() => onSelect(voice));
  return (
    <View
      layout={{ height: CELL_HEIGHT, justifyContent: "center" }}
      gestureRecognizers={gestures}
    >
      <Text
        fontSize={10}
        fontWeight="bold"
        color={selected ? info.color : textFaint}
      >
        {info.short}
      </Text>
    </View>
  );
};

const Cell = memo(
  ({
    voice,
    step,
    beat,
    state,
    wave,
    selected,
    onToggle,
    bind,
  }: {
    voice: number;
    step: number;
    beat: number;
    state: Step;
    wave: number;
    selected: boolean;
    onToggle: Toggle;
    bind: (view: ViewRef | null) => void;
  }) => {
    const ref = useRef<ViewRef | null>(null);
    const previous = useRef({ state, wave });
    const gestures = useTap(() => onToggle(voice, step));

    useLayoutEffect(() => {
      const view = ref.current;
      const before = previous.current;
      previous.current = { state, wave };
      if (view === null || before.state === state) return;
      const rippled = before.wave !== wave;
      view.setScale(state === 0 ? 1.25 : 0.35, state === 0 ? 1.25 : 0.35, 1);
      spring(
        view,
        "bouncy",
        () => view.setScale(1, 1, 1),
        rippled ? step * 0.018 + voice * 0.012 : 0,
      );
    }, [state, wave, step, voice]);

    const color = voices[voice]!.color;
    const background =
      state === 2
        ? color
        : state === 1
          ? withAlpha(color, 0.5)
          : state === 3
            ? withAlpha(color, 0.14)
            : selected
              ? withAlpha(cream, 0.15)
              : withAlpha(cream, 0.075);
    return (
      <View
        ref={(view) => {
          ref.current = view;
          bind(view);
        }}
        layout={{
          flex: 1,
          marginLeft: step > 0 && step % beat === 0 ? 4 : 0,
          borderWidth: state === 3 ? 1.5 : 0,
        }}
        style={{
          background,
          borderColor: withAlpha(color, 0.8),
          cornerRadius: 5,
          boxShadow:
            state === 2
              ? [
                  {
                    color: withAlpha(color, 0.7),
                    offsetX: 0,
                    offsetY: 0,
                    blurRadius: 8,
                  },
                ]
              : undefined,
        }}
        gestureRecognizers={gestures}
      />
    );
  },
);
