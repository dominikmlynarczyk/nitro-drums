import { DrumEngine } from "app-drumengine";

import { voices } from "../theme";
import type { Preset } from "./presets";

export const engine = new DrumEngine();
export const audioReady = engine.start();

/** Knob defaults per voice: tune, decay, tone, level. */
const defaults: readonly (readonly number[])[] = voices.map((_, voice) =>
  voice === 7 ? [0.5, 0.5, 0.85, 0.75] : [0.5, 0.5, 0.5, 0.8],
);

/**
 * Applies the preset's kit, room, swing grid and knob overrides to the engine.
 * Returns the knob values per voice.
 */
export const loadSound = ({
  sound: overrides = {},
  acoustic = false,
  room = 0,
  swingEighths = false,
}: Partial<Preset>) => {
  engine.acoustic = acoustic;
  engine.room = room;
  engine.swingEighths = swingEighths;
  return defaults.map((values, voice) =>
    values.map((fallback, param) => {
      const value = overrides[voice]?.[param] ?? fallback;
      engine.setParam(voice, param, value);
      return value;
    }),
  );
};

type Frame = { position: number; step: number; levels: number[] };
type Listener = (frame: Frame) => void;

const listeners = new Set<Listener>();
let running = false;

const tick = () => {
  const frame: Frame = {
    position: engine.position,
    step: engine.step,
    levels: engine.levels(),
  };
  for (const listener of listeners) listener(frame);
  requestAnimationFrame(tick);
};

/**
 * Subscribes to the one requestAnimationFrame loop that reads the engine once per display
 * frame and fans the result out to every visual. Returns the unsubscribe function.
 */
export const onFrame = (listener: Listener) => {
  listeners.add(listener);
  if (!running) {
    running = true;
    requestAnimationFrame(tick);
  }
  return () => {
    listeners.delete(listener);
  };
};
