import { isLiquidGlassSupported, LiquidGlassView } from "nitro-ui-glass";
import { Text, type ColorValue } from "nitro-ui-renderer";
import type { ReactNode } from "react";

import { usePress } from "../hooks/gestures";

/** Android and iOS before 26 have no glass, so glass surfaces get a translucent fill there. */
export const glassFallback = isLiquidGlassSupported
  ? undefined
  : "rgba(255, 255, 255, 0.12)";

export const GlassButton = ({
  label,
  onPress,
  size = 48,
  fontSize = 17,
  tint,
  round = false,
}: {
  label: string;
  onPress: () => void;
  size?: number;
  fontSize?: number;
  tint?: ColorValue;
  round?: boolean;
}) => {
  const gestures = usePress(onPress);
  return (
    <LiquidGlassView
      interactive
      colorScheme="dark"
      tintColor={tint}
      style={{ cornerRadius: size / 2, background: glassFallback }}
      layout={{
        height: size,
        width: round ? size : undefined,
        paddingHorizontal: round ? 0 : 18,
        justifyContent: "center",
        alignItems: "center",
      }}
      gestureRecognizers={gestures}
    >
      <Text fontSize={fontSize} fontWeight="semibold" color="white">
        {label}
      </Text>
    </LiquidGlassView>
  );
};

export const GlassPill = ({
  children,
  onPress,
}: {
  children: ReactNode;
  onPress: () => void;
}) => {
  const gestures = usePress(onPress, 0.96);
  return (
    <LiquidGlassView
      interactive
      colorScheme="dark"
      style={{ cornerRadius: 20, background: glassFallback }}
      layout={{
        flex: 1,
        paddingHorizontal: 16,
        paddingVertical: 9,
        justifyContent: "center",
      }}
      gestureRecognizers={gestures}
    >
      {children}
    </LiquidGlassView>
  );
};
