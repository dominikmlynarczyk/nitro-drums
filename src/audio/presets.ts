/** A step is 0 (off), 1 (on), 2 (accent) or 3 (ghost note, played very softly). */
export type Step = 0 | 1 | 2 | 3;
export type Pattern = Step[][];

export type Preset = {
  name: string;
  tempo: number;
  swing: number;
  /** One string per voice: `x` accent, `o` hit, `g` ghost note, `.` rest. In the acoustic kit, row 2 is the crash and row 6 the ride. */
  rows: readonly string[];
  /** Knob overrides per voice index: [tune, decay, tone, level], `undefined` keeps the default. */
  sound?: Readonly<Record<number, readonly (number | undefined)[]>>;
  /** The acoustic kit (struck heads, punch compression) instead of the electronic one. */
  acoustic?: boolean;
  /** Room reverb, 0...1. */
  room?: number;
  /** Swing eighth notes, as in jazz, instead of sixteenths. */
  swingEighths?: boolean;
  /** Steps per beat: 4 for sixteenths (the default), 3 for triplets. The rows' length is the bar. */
  beat?: number;
};

/**
 * The house and disco pulse: kick on every beat, the clap on 2 and 4, open hats on every
 * offbeat "and", busy closed hats in between.
 */
const fourOnTheFloor: Preset = {
  name: "Four on the floor",
  tempo: 124,
  swing: 0.15,
  rows: [
    "x...x...x...x...",
    "................",
    "....x.......x...",
    "o.oo.oo.o.oo.oo.",
    "..x...x...x...x.",
    "................",
    "...o.....o....o.",
    "................",
  ],
};

/**
 * The ride's "spang-a-lang": quarter notes with a skip note on the swung "and" of 2 and 4,
 * accents on 2 and 4. The hi-hat closes on 2 and 4, the kick feathers every beat and the
 * snare comps on the "and" of 3. A small kit tuned high and open, played light.
 */
const jazz: Preset = {
  name: "Jazz",
  tempo: 140,
  swing: 0.8,
  swingEighths: true,
  rows: [
    "g...g...g...g...",
    "......g...o.....",
    "................",
    "....o.......o...",
    "................",
    "................",
    "o...x.g.o...x.g.",
    "................",
  ],
  acoustic: true,
  room: 0.3,
  sound: {
    0: [0.8, 0.45, 0.3, 0.75],
    1: [0.8, 0.4, 0.45, 0.8],
    3: [0.4, 0.1, 0.1, 0.5],
    6: [0.5, 0.75, 0.55, 0.85],
  },
};

/**
 * Bonham style: a big open kit in a big room, slow and heavy. The crash and the kick land on
 * 1, the right hand rides eighth notes, and the kick plays in doubles (the "a" of 2 into 3).
 * Beat 4 is a hand-hand-foot fill (snare, floor tom, kick, floor tom) back into the crash.
 */
const rock: Preset = {
  name: "Bonham-style rock",
  tempo: 92,
  swing: 0,
  rows: [
    "x..o...ox.o...o.",
    "....x.......x...",
    "x...............",
    "................",
    "................",
    ".............o.x",
    "..o.x.o.x.o.....",
    "................",
  ],
  acoustic: true,
  room: 0.5,
  sound: {
    0: [0.25, 0.65, 0.6, 0.95],
    1: [0.45, 0.6, 0.65, 0.85],
    2: [0.5, 0.6, 0.5, 0.75],
    5: [0.18, 0.7, 0.6, 0.85],
    6: [0.5, 0.75, 0.6, 0.8],
  },
};

/**
 * The syncopated 808 funk of early electro: a kick that dodges the beat, snare and clap
 * stacked on 2 and 4, sixteenth hats and an analog cowbell answering.
 */
const electroFunk: Preset = {
  name: "Electro funk",
  tempo: 116,
  swing: 0,
  rows: [
    "x.....x...x.x...",
    "....x.......x...",
    "....o.......o...",
    "x.o.x.o.x.o.x.ox",
    "................",
    "..............xo",
    "................",
    "...o..o....o..o.",
  ],
  sound: { 0: [0.35, 0.8, 0.4], 7: [0.5, 0.5, 0] },
};

/**
 * Eighth notes split into sixteenth-note triplets ("1-trip-let"): 18 steps in six groups of
 * three. The hi-hat plays "1" and "let", ghost notes fill every "trip", and the accented
 * backbeat lands on 4. The kick lands on 1, on the "let" of 1 and the "let" of 2.
 */
const shuffle: Preset = {
  name: "6/8 shuffle",
  tempo: 116,
  swing: 0,
  beat: 3,
  rows: [
    "x.o..o............",
    ".g..g..g.x...g..g.",
    "..................",
    "x.oo.oo.ox.oo.oo.o",
    "..................",
    "..................",
    "..................",
    "..................",
  ],
  acoustic: true,
  room: 0.3,
  sound: {
    0: [0.38, 0.45, 0.6, 0.9],
    1: [0.5, 0.5, 0.6, 0.85],
    3: [0.5, 0.3, 0.5, 0.75],
  },
};

/**
 * No two limbs on the same sixteenth until the accent on 3. Beat 1: hat, ghost, ghost, kick.
 * Beat 2: hat, ghost, kick, kick. Beat 3: snare and hat together, accented. Beat 4: hat.
 */
const linearGroove: Preset = {
  name: "Linear groove",
  tempo: 92,
  swing: 0,
  rows: [
    "...o..oo........",
    ".gg..g..x.......",
    "................",
    "o...o...x...o...",
    "................",
    "................",
    "................",
    "................",
  ],
  acoustic: true,
  room: 0.2,
  sound: { 0: [0.4, 0.4, 0.6, 0.9], 1: [0.5, 0.5, 0.6, 0.85] },
};

export const presets: readonly Preset[] = [
  fourOnTheFloor,
  jazz,
  rock,
  electroFunk,
  shuffle,
  linearGroove,
];

const STEPS: Record<string, Step> = { x: 2, o: 1, g: 3 };

export const parse = (preset: Preset): Pattern =>
  preset.rows.map((row) => [...row].map((symbol) => STEPS[symbol] ?? 0));

/** Bit masks for the engine: steps that play, and the subsets that are accents and ghost notes. */
export const masks = (row: readonly Step[]): [number, number, number] => {
  let steps = 0;
  let accents = 0;
  let ghosts = 0;
  row.forEach((step, i) => {
    if (step > 0) steps |= 1 << i;
    if (step === 2) accents |= 1 << i;
    if (step === 3) ghosts |= 1 << i;
  });
  return [steps, accents, ghosts];
};
