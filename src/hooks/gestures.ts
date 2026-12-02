import {
  GestureRecognizerState,
  LongPressGestureRecognizer,
  TapGestureRecognizer,
} from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { spring } from "../lib/motion";

/** A ref that always holds the latest value, for native callbacks that are created once. */
export const useLatest = <T>(value: T) => {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
};

/** Creates gesture recognizers once and disposes them on unmount. */
export const useRecognizers = <T extends { dispose: () => void }>(
  create: () => T[],
) => {
  const [recognizers] = useState(create);
  useEffect(
    () => () => recognizers.forEach((recognizer) => recognizer.dispose()),
    [recognizers],
  );
  return recognizers;
};

export const useTap = (onTap: () => void) => {
  const latest = useLatest(onTap);
  return useRecognizers(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => latest.current();
    return [tap];
  });
};

/** Press feedback: squish on touch-down, spring back on release, fire on a clean release. */
export const usePress = (onPress: () => void, pressedScale = 0.92) => {
  const latest = useLatest(onPress);
  return useRecognizers(() => {
    const press = new LongPressGestureRecognizer();
    press.minimumPressDuration = 0;
    press.onLongPress = ({ state }, view) => {
      if (state === GestureRecognizerState.Began) {
        spring(view, "snappy", () =>
          view.setScale(pressedScale, pressedScale, 1),
        );
        return;
      }
      if (state === GestureRecognizerState.Changed) return;
      spring(view, "bouncy", () => view.setScale(1, 1, 1));
      if (state === GestureRecognizerState.Ended) latest.current();
    };
    return [press];
  });
};
