import { AnimationCurve, View, type ViewRef } from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useRef } from "react";

import { onFrame } from "../audio/engine";
import { useLatest } from "../hooks/gestures";
import { ease } from "../lib/motion";
import { withAlpha } from "../theme";

const RINGS = [560, 430, 310, 200];

/** Background glow that breathes on its own and pushes outward with the selected voice's output level. */
export const Pulse = ({ color, voice }: { color: number; voice: number }) => {
  const latestVoice = useLatest(voice);
  const root = useRef<ViewRef>(null);
  const rings = useRef<(ViewRef | null)[]>([]);
  const first = useRef(true);

  useLayoutEffect(() => {
    const paint = () =>
      rings.current.forEach((ring) =>
        ring?.setBackgroundColor(withAlpha(color, 0.075)),
      );
    if (first.current) {
      first.current = false;
      paint();
      return;
    }
    const ring = rings.current[0];
    if (ring) ease(ring, 0.6, paint, AnimationCurve.EaseInOut);
  }, [color]);

  useEffect(() => {
    let push = 0;
    let start: number | null = null;
    return onFrame(({ levels }) => {
      const view = root.current;
      if (view === null) return;
      const now = Date.now();
      if (start === null) start = now;
      const t = now - start;
      const level = levels[latestVoice.current] ?? 0;
      push = level > push ? level : push * 0.86;
      const scale = 1 + Math.sin(t / 1900) * 0.05 + push * 0.22;
      view.setScale(scale, scale, 1);
      view.setTranslation(
        Math.sin(t / 2600) * 30,
        Math.cos(t / 3100) * 24 - 60,
        0,
      );
    });
  }, [latestVoice]);

  const size = RINGS[0]!;
  return (
    <View
      layout={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
      isUserInteractionEnabled={false}
    >
      <View ref={root} layout={{ width: size, height: size }}>
        {RINGS.map((ring, i) => (
          <View
            key={ring}
            ref={(view) => {
              rings.current[i] = view;
            }}
            layout={{
              position: "absolute",
              width: ring,
              height: ring,
              top: (size - ring) / 2,
              left: (size - ring) / 2,
            }}
            style={{ cornerRadius: ring / 2 }}
          />
        ))}
      </View>
    </View>
  );
};
