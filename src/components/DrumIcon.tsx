import { AnimationCurve, Image, View, type ViewRef } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { useLayoutEffect, useRef } from "react";

import bell from "../assets/drums/bell.svg";
import burst from "../assets/drums/burst.svg";
import clapLines from "../assets/drums/clap-lines.svg";
import crash from "../assets/drums/crash.svg";
import cymbalStand from "../assets/drums/cymbal-stand.svg";
import handLeft from "../assets/drums/hand-left.svg";
import handRight from "../assets/drums/hand-right.svg";
import hatStand from "../assets/drums/hat-stand.svg";
import hatTop from "../assets/drums/hat-top.svg";
import kick from "../assets/drums/kick.svg";
import openStand from "../assets/drums/open-stand.svg";
import openTop from "../assets/drums/open-top.svg";
import rideStand from "../assets/drums/ride-stand.svg";
import ride from "../assets/drums/ride.svg";
import rim from "../assets/drums/rim.svg";
import snare from "../assets/drums/snare.svg";
import stickLong from "../assets/drums/stick-long.svg";
import stick from "../assets/drums/stick.svg";
import tom from "../assets/drums/tom.svg";
import { ease, spring, type Motion, type Spring } from "../lib/motion";

/**
 * Parts share the 64-unit canvas of the SVGs in assets/drums (drawn by scripts/draw-drums.py).
 * `x`/`y` place the part's center, which for sticks is the butt, so rotation swings the stick.
 */
type Pose = {
  rotation?: number;
  x?: number;
  y?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
};
type PartSpec = {
  name: string;
  image: ImageLoader;
  box?: number;
  x?: number;
  y?: number;
  rest?: Pose;
};
type Hit = { part: string; from: Pose; spring?: Spring; fade?: number };
/** `clip` crops parts at the icon's edge, so the clap's sleeves end at the bottom like arms coming into frame. */
type Instrument = { parts: PartSpec[]; hits: Hit[]; clip?: boolean };

const STRIKE: Spring = "smooth";

/** What each instrument looks like, and how each part reacts to one hit (`from` is the pose at impact). */
const instruments: Instrument[] = [
  {
    parts: [{ name: "body", image: kick }],
    hits: [
      { part: "body", from: { scaleX: 1.16, scaleY: 0.86 }, spring: "bouncy" },
    ],
  },
  {
    parts: [
      { name: "body", image: snare },
      { name: "stick", image: stickLong, x: 54, y: 12, rest: { rotation: 70 } },
    ],
    hits: [
      { part: "body", from: { scaleX: 1.06, scaleY: 0.93 }, spring: "bouncy" },
      { part: "stick", from: { rotation: 51 }, spring: STRIKE },
    ],
  },
  {
    parts: [
      { name: "left", image: handLeft, rest: { rotation: 14, x: -7, y: 10 } },
      { name: "right", image: handRight, rest: { rotation: -14, x: 7, y: 10 } },
      { name: "lines", image: clapLines, rest: { opacity: 0, y: 6 } },
    ],
    clip: true,
    hits: [
      { part: "left", from: { rotation: 18, x: -3.5 }, spring: "bouncy" },
      { part: "right", from: { rotation: -18, x: 3.5 }, spring: "bouncy" },
      { part: "lines", from: { opacity: 1 }, fade: 0.3 },
    ],
  },
  {
    parts: [
      { name: "stand", image: hatStand },
      { name: "top", image: hatTop },
    ],
    hits: [{ part: "top", from: { rotation: -6, y: 1.2 }, spring: "wobbly" }],
  },
  {
    parts: [
      { name: "stand", image: openStand },
      { name: "top", image: openTop, rest: { y: -7 } },
    ],
    hits: [{ part: "top", from: { rotation: 11, y: -9.5 }, spring: "wobbly" }],
  },
  {
    parts: [
      { name: "body", image: tom },
      { name: "stick", image: stick, x: 52, y: 4, rest: { rotation: 70 } },
    ],
    hits: [
      { part: "body", from: { scaleX: 1.1, scaleY: 0.9 }, spring: "bouncy" },
      { part: "stick", from: { rotation: 51 }, spring: STRIKE },
    ],
  },
  {
    parts: [
      { name: "body", image: rim },
      {
        name: "stick",
        image: stickLong,
        box: 84,
        x: 52,
        y: 34,
        rest: { rotation: 113 },
      },
    ],
    hits: [
      { part: "body", from: { scaleX: 1.03, scaleY: 0.97 }, spring: "bouncy" },
      { part: "stick", from: { rotation: 103 }, spring: STRIKE },
    ],
  },
  {
    parts: [
      { name: "body", image: bell },
      { name: "stick", image: stick, x: 60, y: 4, rest: { rotation: 52 } },
    ],
    hits: [
      { part: "body", from: { rotation: 12 }, spring: "wobbly" },
      { part: "stick", from: { rotation: 34 }, spring: STRIKE },
    ],
  },
];

/** The acoustic kit's cymbals, in the clap's and the rim's slots. */
const crashCymbal: Instrument = {
  parts: [
    { name: "stand", image: cymbalStand },
    { name: "top", image: crash, y: 22, rest: { rotation: -9 } },
  ],
  hits: [{ part: "top", from: { rotation: 13, y: 1 }, spring: "wobbly" }],
};
const rideCymbal: Instrument = {
  parts: [
    { name: "stand", image: rideStand },
    { name: "top", image: ride, y: 24, rest: { rotation: 4 } },
    { name: "stick", image: stick, x: 60, y: 2, rest: { rotation: 70 } },
  ],
  hits: [
    { part: "top", from: { rotation: 1.5, y: 0.6 }, spring: "wobbly" },
    { part: "stick", from: { rotation: 50 }, spring: STRIKE },
  ],
};

const instrumentFor = (voice: number, acoustic: boolean): Instrument => {
  if (acoustic && voice === 2) return crashCymbal;
  if (acoustic && voice === 6) return rideCymbal;
  return instruments[voice]!;
};

/**
 * A cartoon drum built from separate native image views, so each part can move on its own:
 * sticks strike and lift, cymbals wobble, hands clap, the cowbell swings. `bind` receives a
 * `hit(strength)` function that the pads call whenever the voice's level jumps.
 */
export const DrumIcon = ({
  voice,
  acoustic = false,
  size,
  bind,
}: {
  voice: number;
  acoustic?: boolean;
  size: number;
  bind: (hit: (strength: number) => void) => void;
}) => {
  const unit = size / 64;
  const instrument = instrumentFor(voice, acoustic);
  const views = useRef(new Map<string, ViewRef>());
  const ring = useRef<ViewRef>(null);
  const motions = useRef(new Map<string, Motion>());

  useLayoutEffect(() => {
    const apply = (view: ViewRef, pose: Pose = {}) => {
      view.setScale(pose.scaleX ?? 1, pose.scaleY ?? 1, 1);
      view.setTranslation((pose.x ?? 0) * unit, (pose.y ?? 0) * unit, 0);
      view.setRotation(pose.rotation ?? 0);
      view.opacity = pose.opacity ?? 1;
    };
    for (const part of instrument.parts) {
      const view = views.current.get(part.name);
      if (view) apply(view, part.rest);
    }
    if (ring.current) ring.current.opacity = 0;

    bind((strength) => {
      const k = Math.max(0.35, Math.min(1, strength));
      for (const hit of instrument.hits) {
        const view = views.current.get(hit.part);
        const rest =
          instrument.parts.find((part) => part.name === hit.part)?.rest ?? {};
        if (!view) continue;
        motions.current.get(hit.part)?.stopAnimation(true);
        const mix = (key: keyof Pose, fallback: number) => {
          const from = hit.from[key];
          const to = rest[key] ?? fallback;
          return from === undefined ? to : to + (from - to) * k;
        };
        apply(view, {
          rotation: mix("rotation", 0),
          x: mix("x", 0),
          y: mix("y", 0),
          scaleX: mix("scaleX", 1),
          scaleY: mix("scaleY", 1),
          opacity: hit.from.opacity ?? rest.opacity ?? 1,
        });
        const back = () => apply(view, rest);
        motions.current.set(
          hit.part,
          hit.fade
            ? ease(view, hit.fade, back, AnimationCurve.EaseOut)
            : spring(view, hit.spring ?? "bouncy", back),
        );
      }
      const burstView = ring.current;
      if (burstView) {
        motions.current.get("burst")?.stopAnimation(true);
        burstView.setScale(0.72, 0.72, 1);
        burstView.opacity = 0.55 * k;
        motions.current.set(
          "burst",
          ease(
            burstView,
            0.32,
            () => {
              burstView.setScale(1.22, 1.22, 1);
              burstView.opacity = 0;
            },
            AnimationCurve.EaseOut,
          ),
        );
      }
    });
  }, [instrument, unit, bind]);

  return (
    <View
      layout={{
        width: size,
        height: size,
        overflow: instrument.clip ? "hidden" : "visible",
      }}
      isUserInteractionEnabled={false}
    >
      <Part
        image={burst}
        unit={unit}
        viewRef={(view) => {
          ring.current = view;
        }}
      />
      {instrument.parts.map((part) => (
        <Part
          key={part.name}
          image={part.image}
          unit={unit}
          box={part.box}
          x={part.x}
          y={part.y}
          viewRef={(view) => {
            if (view) views.current.set(part.name, view);
            else views.current.delete(part.name);
          }}
        />
      ))}
    </View>
  );
};

const Part = ({
  image,
  unit,
  box = 64,
  x = 32,
  y = 32,
  viewRef,
}: {
  image: ImageLoader;
  unit: number;
  box?: number;
  x?: number;
  y?: number;
  viewRef: (view: ViewRef | null) => void;
}) => {
  return (
    <View
      ref={viewRef}
      layout={{
        position: "absolute",
        left: (x - box / 2) * unit,
        top: (y - box / 2) * unit,
        width: box * unit,
        height: box * unit,
      }}
    >
      <Image
        image={image}
        resizeMode="contain"
        layout={{ width: box * unit, height: box * unit }}
      />
    </View>
  );
};
