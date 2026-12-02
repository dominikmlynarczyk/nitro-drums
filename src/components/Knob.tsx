import {
  GestureRecognizerState,
  PanGestureRecognizer,
  Text,
  View,
  type ViewRef,
} from "nitro-ui-renderer";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { useLatest, useRecognizers } from "../hooks/gestures";
import { clamp } from "../lib/motion";
import {
  surface,
  surfaceHigh,
  textFaint,
  textMuted,
  withAlpha,
} from "../theme";

const TICKS = 19;
const SWEEP_DEGREES = 270;
const DRAG_POINTS = 170;
const EPSILON = 0.002;

/**
 * A rotary knob dragged vertically. Drags write straight to the native views, with no React
 * render per frame. A value replaced from outside turns the knob from where it stands.
 */
export const Knob = ({
  value,
  label,
  color,
  size = 58,
  onInput,
  onRelease,
  inline = false,
}: {
  value: number;
  label: string;
  color: number;
  size?: number;
  onInput: (value: number) => void;
  /** The parent is expected to store the value, so `value` matches the knob after a drag. */
  onRelease: (value: number) => void;
  /** Label and value beside the knob instead of below it, for a compact row. */
  inline?: boolean;
}) => {
  const rotor = useRef<ViewRef>(null);
  const ticks = useRef<(ViewRef | null)[]>([]);
  const painted = useRef<number | null>(null);
  const [shown, setShown] = useState(value);
  const [tracked, setTracked] = useState(value);
  if (tracked !== value) {
    setTracked(value);
    setShown(value);
  }
  const ring = size + 16;
  const radius = ring / 2 - 3;

  const paint = useCallback((v: number) => {
    painted.current = v;
    rotor.current?.setRotation(-SWEEP_DEGREES / 2 + SWEEP_DEGREES * v);
    ticks.current.forEach((tick, i) => {
      if (tick !== null) tick.opacity = i / (TICKS - 1) <= v + 0.001 ? 1 : 0.16;
    });
  }, []);

  useLayoutEffect(() => {
    const from = painted.current ?? 0;
    const duration = painted.current === null ? 420 : 280;
    if (Math.abs(from - value) < EPSILON) {
      paint(value);
      return;
    }
    paint(from);
    let frame = 0;
    let start: number | null = null;
    const step = (t: number) => {
      start ??= t;
      const k = clamp((t - start) / duration, 0, 1);
      paint(from + (value - from) * (1 - (1 - k) ** 3));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, paint]);

  const latest = useLatest({ onInput, onRelease });
  const gestures = useRecognizers(() => {
    const pan = new PanGestureRecognizer();
    let from = 0;
    let current = 0;
    pan.onPan = (recognizer, view) => {
      const { state } = recognizer;
      if (state === GestureRecognizerState.Began) {
        from = painted.current ?? 0;
        current = from;
      }
      if (
        state === GestureRecognizerState.Began ||
        state === GestureRecognizerState.Changed
      ) {
        const next = clamp(
          from - recognizer.translation(view).y / DRAG_POINTS,
          0,
          1,
        );
        if (Math.abs(next - current) < EPSILON) return;
        current = next;
        paint(next);
        setShown(next);
        latest.current.onInput(next);
      } else if (
        state === GestureRecognizerState.Ended ||
        state === GestureRecognizerState.Cancelled
      ) {
        latest.current.onRelease(current);
      }
    };
    return [pan];
  });

  return (
    <View
      layout={
        inline
          ? { flexDirection: "row", alignItems: "center", gap: 6 }
          : { alignItems: "center", gap: 4 }
      }
      gestureRecognizers={gestures}
    >
      <View
        layout={{
          width: ring,
          height: ring,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {Array.from({ length: TICKS }, (_, i) => {
          const angle =
            ((-SWEEP_DEGREES / 2 + (SWEEP_DEGREES * i) / (TICKS - 1)) *
              Math.PI) /
            180;
          const dot = i % 3 === 0 ? 4 : 3;
          return (
            <View
              key={i}
              ref={(view) => {
                ticks.current[i] = view;
              }}
              layout={{
                position: "absolute",
                width: dot,
                height: dot,
                left: ring / 2 + Math.sin(angle) * radius - dot / 2,
                top: ring / 2 - Math.cos(angle) * radius - dot / 2,
              }}
              style={{ background: color, cornerRadius: dot / 2 }}
            />
          );
        })}
        <View
          ref={rotor}
          layout={{ width: size, height: size, alignItems: "center" }}
          style={{
            cornerRadius: size / 2,
            background: {
              type: "linear-gradient",
              colors: [surfaceHigh, surface],
              locations: [0, 1],
              start: { x: 0.2, y: 0 },
              end: { x: 0.8, y: 1 },
            },
            boxShadow: [
              {
                color: withAlpha(color, 0.35),
                offsetX: 0,
                offsetY: 0,
                blurRadius: 12,
              },
            ],
          }}
        >
          <View
            layout={{ width: 3, height: size * 0.3, marginTop: 6 }}
            style={{ background: color, cornerRadius: 1.5 }}
          />
        </View>
      </View>
      <View
        layout={{
          alignItems: inline ? "flex-start" : "center",
          gap: inline ? 1 : 4,
        }}
      >
        <Text
          fontSize={inline ? 10 : 11}
          fontWeight="semibold"
          color={inline ? textFaint : textMuted}
        >
          {label.toUpperCase()}
        </Text>
        <Text
          fontSize={inline ? 17 : 13}
          fontWeight={inline ? "semibold" : "regular"}
          color={inline ? 0xffffffff : textFaint}
        >
          {String(Math.round(shown * 100))}
        </Text>
      </View>
    </View>
  );
};
