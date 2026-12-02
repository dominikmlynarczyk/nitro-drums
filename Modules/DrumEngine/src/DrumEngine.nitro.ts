import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/DrumEngine";

/**
 * A synthesized drum machine. Sound is generated in C++, and the
 * sequencer runs on the audio thread so timing never depends on the JS thread.
 * JavaScript only writes patterns and knob values, and reads the playhead and levels.
 */
@iOS({
  language: "c++",
  implementation: {
    className: "HybridDrumEngine",
    include: '"HybridDrumEngine.hpp"',
  },
})
@Android({
  language: "c++",
  implementation: {
    className: "HybridDrumEngine",
    include: '"HybridDrumEngine.hpp"',
  },
})
export declare class DrumEngine extends HybridObject {
  public constructor();

  /** Opens the audio output. Returns false when it cannot be opened. */
  start(): boolean;
  play(): void;
  stop(): void;
  readonly playing: boolean;

  /** Beats per minute, 60...200. */
  tempo: number;
  /** 0 = straight, about 0.83 = triplet feel, 1 = heaviest. */
  swing: number;
  /** Swing eighth notes (jazz) instead of sixteenths (MPC style). */
  swingEighths: boolean;
  /** Which kit new hits use: false = electronic, true = acoustic (bus compression, and a crash and a ride in place of the clap and the rim). */
  acoustic: boolean;
  /** Room reverb amount, 0...1. */
  room: number;

  /** Playhead in steps (0 up to the bar length, fractional), extrapolated to now. -1 while stopped. */
  readonly position: number;
  /** The step the sequencer fired last, or -1 while stopped. */
  readonly step: number;

  /** Plays a voice right now, velocity 0...1. */
  trigger(voice: number, velocity: number): void;
  /** 16-bit masks: bit n set means step n plays, accented when also set in `accents`, a ghost note when set in `ghosts`. */
  setPattern(
    voice: number,
    steps: number,
    accents: number,
    ghosts: number,
  ): void;
  /** The bar's length in steps and the steps per beat: 16 and 4 for 4/4 sixteenths, 18 and 3 for 6/8 in sixteenth-note triplets. */
  setGrid(steps: number, stepsPerBeat: number): void;
  /** While playing, freezes what the sequencer plays so a preset can be written in full. Follow with `switchAtBar`. */
  holdChanges(): void;
  /** Applies everything written since `holdChanges` when the current bar ends. */
  switchAtBar(): void;
  /** param: 0 tune, 1 decay, 2 tone, 3 level. Values are 0...1. */
  setParam(voice: number, param: number, value: number): void;
  /** Current loudness of each voice, 0...1, for meters and pad glows. */
  levels(): number[];
}
