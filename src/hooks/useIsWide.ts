import type { ViewRef } from "nitro-ui-renderer";
import { useEffect, useState, type RefObject } from "react";

import { onFrame } from "../audio/engine";

/**
 * Whether the root view is wide enough for two columns. NitroUI 0.2 has no window-size hook,
 * and folding or rotating changes the frame without a React commit, so this polls the frame.
 */
export const useIsWide = (root: RefObject<ViewRef | null>) => {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    let frames = 0;
    let current = false;
    return onFrame(() => {
      if (frames++ % 15 !== 0) return;
      const view = root.current;
      if (view === null) return;
      const { width, height } = view.getFrame();
      const next = width >= 600 && width > height * 0.85;
      if (next !== current) {
        current = next;
        setWide(next);
      }
    });
  }, [root]);
  return wide;
};
