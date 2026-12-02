import {
  AnimationCurve,
  type Animator,
  type ViewSpec,
} from "nitro-ui-renderer";

/** Spring presets as [duration in seconds, damping ratio]. */
const springs = {
  snappy: [0.32, 0.9],
  smooth: [0.55, 0.86],
  bouncy: [0.6, 0.62],
  wobbly: [0.9, 0.48],
} as const;

export type Spring = keyof typeof springs;
export type Motion = Pick<Animator, "stopAnimation">;

/**
 * Starts an animator now, or after `delay` seconds.
 *
 * The delay is a JS timer on purpose: `startAnimation(afterDelay:)` applies the end values
 * immediately and only animates once the delay is over, so a delayed view would flash its
 * final state first.
 */
const schedule = (create: () => Animator, delay: number): Motion => {
  if (delay <= 0) {
    const animator = create();
    animator.startAnimation();
    return animator;
  }
  let animator: Animator | null = null;
  const timer = setTimeout(() => {
    animator = create();
    animator.startAnimation();
  }, delay * 1000);
  return {
    stopAnimation(withoutFinishing) {
      clearTimeout(timer);
      animator?.stopAnimation(withoutFinishing);
    },
  };
};

export const spring = (
  view: ViewSpec,
  preset: Spring,
  changes: () => void,
  delay = 0,
): Motion => {
  const [duration, damping] = springs[preset];
  return schedule(() => view.animateSpring(duration, damping, changes), delay);
};

export const ease = (
  view: ViewSpec,
  duration: number,
  changes: () => void,
  curve = AnimationCurve.EaseOut,
  delay = 0,
): Motion => schedule(() => view.animate(duration, curve, changes), delay);

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
