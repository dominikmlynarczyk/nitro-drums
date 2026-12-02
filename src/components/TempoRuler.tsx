import {
  GestureRecognizerState,
  PanGestureRecognizer,
  Text,
  View,
  type ViewRef,
} from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { engine } from "../audio/engine";
import { useLatest } from "../hooks/gestures";
import { clamp } from "../lib/motion";
import { cream, surface, textFaint, withAlpha } from "../theme";

const MIN = 60;
const MAX = 200;
const POINTS_PER_BPM = 9;
const HEIGHT = 52;
/**
 * Time constant of the release spring. It is critically damped and aimed at the point the
 * fling would coast to, so it decelerates like a scroll view and lands on a whole BPM.
 */
const TAU = 0.24;

const fade = (from: number, to: number) => ({
  type: "linear-gradient" as const,
  colors: [from, to],
  locations: [0, 1],
  start: { x: 0, y: 0.5 },
  end: { x: 1, y: 0.5 },
});

/**
 * A scrubbable BPM ruler. NitroUI 0.2's ScrollView has no scroll events or snapping, so this
 * runs its own physics: one native transform write per frame, and the tempo goes straight to
 * the audio engine. Only the small readout re-renders in React.
 */
export const TempoRuler = ({
  tempo,
  accent,
  onSettle,
}: {
  tempo: number;
  accent: number;
  onSettle: (tempo: number) => void;
}) => {
  const strip = useRef<ViewRef>(null);
  const [shown, setShown] = useState(tempo);
  const latestOnSettle = useLatest(onSettle);

  const [ruler] = useState(() => {
    let value = tempo;
    let velocity = 0;
    let frame = 0;
    let bpm: number | null = null;

    const render = () => {
      strip.current?.setTranslation(-(value - MIN) * POINTS_PER_BPM, 0, 0);
      const next = Math.round(clamp(value, MIN, MAX));
      if (next === bpm) return;
      bpm = next;
      engine.tempo = next;
      setShown(next);
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const settle = (target: number, onDone?: () => void) => {
      stop();
      const omega = 1 / TAU;
      let last: number | null = null;
      const step = (t: number) => {
        const dt = last === null ? 1 / 60 : Math.min(0.032, (t - last) / 1000);
        last = t;
        velocity +=
          (-omega * omega * (value - target) - 2 * omega * velocity) * dt;
        value += velocity * dt;
        const arrived =
          Math.abs(value - target) < 0.004 && Math.abs(velocity) < 0.05;
        if (arrived) {
          value = target;
          velocity = 0;
        }
        render();
        if (arrived) {
          frame = 0;
          onDone?.();
          return;
        }
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    const pan = new PanGestureRecognizer();
    let from = 0;
    pan.onPan = (recognizer, view) => {
      switch (recognizer.state) {
        case GestureRecognizerState.Began:
          stop();
          velocity = 0;
          from = value;
          break;
        case GestureRecognizerState.Changed: {
          const raw = from - recognizer.translation(view).x / POINTS_PER_BPM;
          value =
            raw < MIN
              ? MIN - (MIN - raw) * 0.3
              : raw > MAX
                ? MAX + (raw - MAX) * 0.3
                : raw;
          render();
          break;
        }
        case GestureRecognizerState.Ended:
        case GestureRecognizerState.Cancelled: {
          velocity = -recognizer.velocity(view).x / POINTS_PER_BPM;
          const target = Math.round(clamp(value + velocity * TAU, MIN, MAX));
          settle(target, () => latestOnSettle.current(target));
          break;
        }
      }
    };

    return {
      gestures: [pan],
      /** Jumps to `target` the first time, glides there afterwards. */
      show: (target: number) => {
        if (bpm === null) {
          value = target;
          render();
        } else if (value !== target) {
          velocity = 0;
          settle(target);
        }
      },
      dispose: () => {
        stop();
        pan.dispose();
      },
    };
  });

  useLayoutEffect(() => ruler.show(tempo), [ruler, tempo]);
  useEffect(() => ruler.dispose, [ruler]);

  const ticks = useMemo(() => {
    const children = [];
    for (let bpm = MIN; bpm <= MAX; bpm++) {
      const major = bpm % 10 === 0;
      const height = major ? 18 : bpm % 5 === 0 ? 12 : 7;
      const x = (bpm - MIN) * POINTS_PER_BPM;
      children.push(
        <View
          key={bpm}
          layout={{
            position: "absolute",
            left: x - 1,
            bottom: 8,
            width: 2,
            height,
          }}
          style={{
            background: withAlpha(cream, major ? 0.7 : 0.29),
            cornerRadius: 1,
          }}
        />,
      );
      if (major) {
        children.push(
          <View
            key={`l${bpm}`}
            layout={{
              position: "absolute",
              left: x - 16,
              top: 5,
              width: 32,
              alignItems: "center",
            }}
          >
            <Text fontSize={10} fontWeight="semibold" color={textFaint}>
              {String(bpm)}
            </Text>
          </View>,
        );
      }
    }
    return children;
  }, []);

  return (
    <View
      layout={{
        height: HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        overflow: "hidden",
      }}
      style={{
        background: surface,
        cornerRadius: 18,
        cornerCurve: "continuous",
      }}
      gestureRecognizers={ruler.gestures}
    >
      <View
        layout={{
          width: 106,
          paddingLeft: 16,
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 4,
        }}
      >
        <Text
          fontSize={26}
          fontWeight="bold"
          color="white"
          numberOfLines={1}
          ellipsizeMode="clip"
          layout={{ width: 54 }}
        >
          {String(shown)}
        </Text>
        <Text
          fontSize={10}
          fontWeight="semibold"
          color={textFaint}
          layout={{ marginBottom: 5 }}
        >
          BPM
        </Text>
      </View>
      <View layout={{ flex: 1, height: HEIGHT, overflow: "hidden" }}>
        <View
          ref={strip}
          layout={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: 1,
          }}
        >
          {ticks}
        </View>
        <View
          layout={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 40,
          }}
          style={{ background: fade(surface, withAlpha(surface, 0)) }}
        />
        <View
          layout={{
            position: "absolute",
            right: 0,
            top: 0,
            bottom: 0,
            width: 40,
          }}
          style={{ background: fade(withAlpha(surface, 0), surface) }}
        />
        <View
          layout={{
            position: "absolute",
            left: "50%",
            top: 6,
            bottom: 6,
            width: 3,
            marginLeft: -1.5,
          }}
          style={{
            background: accent,
            cornerRadius: 1.5,
            boxShadow: [
              {
                color: withAlpha(accent, 0.8),
                offsetX: 0,
                offsetY: 0,
                blurRadius: 6,
              },
            ],
          }}
        />
      </View>
    </View>
  );
};
