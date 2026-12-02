export type VoiceInfo = {
  name: string;
  short: string;
  color: number;
};

/** Voice order matches the C++ engine (drumkit::Voice). */
export const voices: readonly VoiceInfo[] = [
  { name: "Kick", short: "KCK", color: 0xff4d5aff },
  { name: "Snare", short: "SNR", color: 0xff9534ff },
  { name: "Clap", short: "CLP", color: 0xffd23fff },
  { name: "Hat", short: "HAT", color: 0x5ee08fff },
  { name: "Open hat", short: "OPN", color: 0x2fd3c9ff },
  { name: "Tom", short: "TOM", color: 0x4d9de0ff },
  { name: "Rim", short: "RIM", color: 0xa070f0ff },
  { name: "Cowbell", short: "BEL", color: 0xf15bb5ff },
];

/** The acoustic kit has cymbals where the electronic kit has the clap and the rim. */
const acousticVoices: readonly VoiceInfo[] = voices.map((voice, i) =>
  i === 2
    ? { ...voice, name: "Crash", short: "CRS" }
    : i === 6
      ? { ...voice, name: "Ride", short: "RDE" }
      : voice,
);

export const kitVoices = (acoustic: boolean) =>
  acoustic ? acousticVoices : voices;

export const paramNames = ["Tune", "Decay", "Tone", "Level"] as const;

export const ink = 0x0f0a07ff;
export const inkGlow = 0x24150dff;
export const surface = 0x1e150eff;
export const surfaceHigh = 0x3a291cff;
export const cream = 0xffe9d0ff;
export const textMuted = 0xffe9d08c;
export const textFaint = 0xffe9d04d;

/** Replaces the alpha byte of a 0xRRGGBBAA color. */
export const withAlpha = (color: number, alpha: number): number => {
  return ((color & 0xffffff00) >>> 0) + Math.round(alpha * 255);
};
