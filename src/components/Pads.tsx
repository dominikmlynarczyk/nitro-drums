import {
  GestureRecognizerState,
  LongPressGestureRecognizer,
  Text,
  View,
  type ViewRef,
} from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { engine, onFrame } from "../audio/engine";
import { useLatest, useRecognizers } from "../hooks/gestures";
import { spring } from "../lib/motion";
import { kitVoices, voices, withAlpha } from "../theme";
import { DrumIcon } from "./DrumIcon";

/**
 * Pads fire on touch-down, like an instrument. Each glow follows its voice's output level,
 * so pads light up with the sequencer too.
 */
export const Pads = ({
  selected,
  onSelect,
  acoustic,
}: {
  selected: number;
  onSelect: (voice: number) => void;
  acoustic: boolean;
}) => {
  const glows = useRef<(ViewRef | null)[]>([]);
  const hits = useRef<((strength: number) => void)[]>([]);
  const [binders] = useState(() =>
    voices.map((_, v) => ({
      glow: (view: ViewRef | null) => {
        glows.current[v] = view;
      },
      hit: (hit: (strength: number) => void) => {
        hits.current[v] = hit;
      },
    })),
  );

  useEffect(() => {
    const shown = voices.map(() => -1);
    const previous = voices.map(() => 0);
    return onFrame(({ levels }) => {
      levels.forEach((level, voice) => {
        if (level - previous[voice]! > 0.08 && level > 0.1)
          hits.current[voice]?.(level * 1.3);
        previous[voice] = level;
        const k = Math.min(1, Math.sqrt(level) * 1.25);
        if (Math.abs(k - shown[voice]!) < 0.01) return;
        shown[voice] = k;
        const glow = glows.current[voice];
        if (glow == null) return;
        glow.opacity = k;
      });
    });
  }, []);

  return (
    <View layout={{ gap: 10 }}>
      {[0, 4].map((first) => (
        <View key={first} layout={{ flexDirection: "row", gap: 10 }}>
          {voices.slice(first, first + 4).map((voice, i) => (
            <Pad
              key={voice.short}
              voice={first + i}
              acoustic={acoustic}
              selected={first + i === selected}
              onSelect={onSelect}
              glowRef={binders[first + i]!.glow}
              bindHit={binders[first + i]!.hit}
            />
          ))}
        </View>
      ))}
    </View>
  );
};

const Pad = ({
  voice,
  acoustic,
  selected,
  onSelect,
  glowRef,
  bindHit,
}: {
  voice: number;
  acoustic: boolean;
  selected: boolean;
  onSelect: (voice: number) => void;
  glowRef: (view: ViewRef | null) => void;
  bindHit: (hit: (strength: number) => void) => void;
}) => {
  const latest = useLatest(onSelect);
  const gestures = useRecognizers(() => {
    const press = new LongPressGestureRecognizer();
    press.minimumPressDuration = 0;
    press.onLongPress = ({ state }, view) => {
      if (state === GestureRecognizerState.Began) {
        engine.trigger(voice, 1);
        latest.current(voice);
        view.setScale(0.93, 0.93, 1);
      } else if (state !== GestureRecognizerState.Changed) {
        spring(view, "bouncy", () => view.setScale(1, 1, 1));
      }
    };
    return [press];
  });

  const swaps = voice === 2 || voice === 6;
  const iconBox = useRef<ViewRef>(null);
  const shownKit = useRef(acoustic);
  useLayoutEffect(() => {
    if (shownKit.current === acoustic) return;
    shownKit.current = acoustic;
    const view = iconBox.current;
    if (!swaps || view === null) return;
    view.setScale(0.3, 0.3, 1);
    spring(view, "bouncy", () => view.setScale(1, 1, 1));
  }, [acoustic, swaps]);

  const { color, name } = kitVoices(acoustic)[voice]!;
  return (
    <View
      layout={{
        flex: 1,
        aspectRatio: 1.02,
        borderWidth: selected ? 2 : 1,
        overflow: "hidden",
        justifyContent: "flex-end",
        paddingHorizontal: 9,
        paddingBottom: 7,
      }}
      style={{
        background: withAlpha(color, 0.12),
        borderColor: withAlpha(color, selected ? 0.95 : 0.3),
        cornerRadius: 16,
        cornerCurve: "continuous",
      }}
      gestureRecognizers={gestures}
    >
      <View
        ref={glowRef}
        isUserInteractionEnabled={false}
        layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        style={{
          background: {
            type: "linear-gradient",
            colors: [withAlpha(color, 0.95), withAlpha(color, 0.35)],
            locations: [0, 1],
            start: { x: 0, y: 0 },
            end: { x: 1, y: 1 },
          },
        }}
      />
      <View
        ref={iconBox}
        layout={{
          position: "absolute",
          top: 6,
          left: 0,
          right: 0,
          alignItems: "center",
        }}
        isUserInteractionEnabled={false}
      >
        <DrumIcon
          key={swaps ? String(acoustic) : "icon"}
          voice={voice}
          acoustic={acoustic}
          size={54}
          bind={bindHit}
        />
      </View>
      <Text fontSize={11} fontWeight="bold" color="white">
        {name}
      </Text>
    </View>
  );
};
