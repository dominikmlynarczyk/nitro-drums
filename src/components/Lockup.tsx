import { Image, Text, View, type ViewRef } from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useRef } from "react";

import sticks from "../assets/drums/sticks-crossed.svg";
import handwritten from "../assets/fonts/Kalam-Regular.ttf";
import nitroLogo from "../assets/nitro-ui-logo.svg";
import { onFrame } from "../audio/engine";
import { cream, textFaint } from "../theme";

export const Lockup = () => {
  const sticksView = useRef<ViewRef>(null);
  const name = useRef<ViewRef>(null);
  useLayoutEffect(() => {
    name.current?.setRotation(-3);
  }, []);
  useEffect(() => {
    let kick = 0;
    let snare = 0;
    return onFrame(({ levels }) => {
      const view = sticksView.current;
      if (view === null) return;
      kick = Math.max(levels[0] ?? 0, kick * 0.85);
      snare = Math.max(levels[1] ?? 0, snare * 0.8);
      const scale = 1 + kick * 0.16;
      view.setScale(scale, scale, 1);
      view.setRotation(-snare * 14);
    });
  }, []);
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Image
        image={nitroLogo}
        resizeMode="contain"
        layout={{ width: 50, height: 23 }}
      />
      <Text fontSize={15} fontWeight="semibold" color={textFaint}>
        ×
      </Text>
      <View ref={sticksView}>
        <Image
          image={sticks}
          resizeMode="contain"
          layout={{ width: 28, height: 28 }}
        />
      </View>
      <View ref={name} layout={{ marginLeft: 4 }}>
        <Text font={handwritten} fontSize={36} color={cream}>
          NitroDrums
        </Text>
      </View>
    </View>
  );
};
