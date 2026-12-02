import { LiquidGlassContainerView, LiquidGlassView } from "nitro-ui-glass";
import {
  Appearance,
  Text,
  useSafeAreaInsets,
  View,
  type ViewRef,
} from "nitro-ui-renderer";
import { useCallback, useEffect, useRef, useState } from "react";

import { audioReady, engine, loadSound } from "./audio/engine";
import {
  masks,
  parse,
  presets,
  type Pattern,
  type Step,
} from "./audio/presets";
import { GlassButton, GlassPill, glassFallback } from "./components/Glass";
import { Knob } from "./components/Knob";
import { Lockup } from "./components/Lockup";
import { Matrix } from "./components/Matrix";
import { Pads } from "./components/Pads";
import { Pulse } from "./components/Pulse";
import { TempoRuler } from "./components/TempoRuler";
import { useIsWide } from "./hooks/useIsWide";
import {
  ink,
  inkGlow,
  kitVoices,
  paramNames,
  textFaint,
  textMuted,
  withAlpha,
} from "./theme";

Appearance.setColorScheme("dark");
const initialSound = loadSound(presets[0]!);

const NITRO_ORANGE = 0xff5a0bff;

export const App = () => {
  const insets = useSafeAreaInsets();
  const [presetIndex, setPresetIndex] = useState(0);
  const [pattern, setPattern] = useState<Pattern>(() => parse(presets[0]!));
  const [tempo, setTempo] = useState(presets[0]!.tempo);
  const [swing, setSwing] = useState(presets[0]!.swing);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(0);
  const [wave, setWave] = useState(0);
  const [sound, setSound] = useState(initialSound);

  const beat = presets[presetIndex]!.beat ?? 4;
  useEffect(() => {
    engine.setGrid(pattern[0]!.length, beat);
    pattern.forEach((row, voice) => {
      const [steps, accents, ghosts] = masks(row);
      engine.setPattern(voice, steps, accents, ghosts);
    });
    engine.switchAtBar();
  }, [pattern, beat]);
  useEffect(() => {
    engine.swing = swing;
  }, [swing]);

  const toggle = useCallback((voice: number, step: number) => {
    setSelected(voice);
    setPattern((current) =>
      current.map((row, v) =>
        v !== voice
          ? row
          : row.map((state, s) =>
              s !== step ? state : (((state + 1) % 4) as Step),
            ),
      ),
    );
  }, []);

  const nextPreset = () => {
    const index = (presetIndex + 1) % presets.length;
    const preset = presets[index]!;
    engine.holdChanges();
    setSound(loadSound(preset));
    setPresetIndex(index);
    setPattern(parse(preset));
    setTempo(preset.tempo);
    setSwing(preset.swing);
    setWave((w) => w + 1);
  };

  const togglePlay = () => {
    if (playing) engine.stop();
    else engine.play();
    setPlaying(!playing);
  };

  const acoustic = presets[presetIndex]!.acoustic ?? false;
  const voice = kitVoices(acoustic)[selected]!;
  const root = useRef<ViewRef>(null);
  const wide = useIsWide(root);

  const header = (
    <View layout={{ alignItems: "center", gap: 2 }}>
      <Lockup />
      {audioReady ? null : (
        <Text fontSize={12} color={textMuted}>
          Audio output could not be opened
        </Text>
      )}
    </View>
  );

  const transport = (
    <LiquidGlassContainerView spacing={12}>
      <View
        layout={{
          flexDirection: "row",
          gap: 10,
          alignItems: "stretch",
          height: 54,
        }}
      >
        <GlassButton
          label={playing ? "■" : "▶"}
          onPress={togglePlay}
          size={54}
          fontSize={21}
          round
          tint={playing ? withAlpha(voice.color, 0.5) : undefined}
        />
        <GlassPill onPress={nextPreset}>
          <Text fontSize={10} fontWeight="semibold" color={textFaint}>
            PATTERN
          </Text>
          <Text
            fontSize={presets[presetIndex]!.name.length > 12 ? 15 : 17}
            fontWeight="semibold"
            color="white"
            numberOfLines={1}
          >
            {`${presets[presetIndex]!.name} ›`}
          </Text>
        </GlassPill>
        <LiquidGlassView
          colorScheme="dark"
          style={{ cornerRadius: 20, background: glassFallback }}
          layout={{
            paddingLeft: 4,
            paddingRight: 14,
            justifyContent: "center",
          }}
        >
          <Knob
            inline
            value={swing}
            label="Swing"
            color={0xffffffff}
            size={26}
            onInput={(value) => {
              engine.swing = value;
            }}
            onRelease={setSwing}
          />
        </LiquidGlassView>
      </View>
    </LiquidGlassContainerView>
  );

  const editor = (
    <View layout={{ gap: 6 }}>
      <View layout={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          layout={{ width: 10, height: 10 }}
          style={{ background: voice.color, cornerRadius: 5 }}
        />
        <Text fontSize={19} fontWeight="bold" color="white">
          {voice.name}
        </Text>
      </View>
      <View layout={{ flexDirection: "row", gap: 10 }}>
        {paramNames.map((name, param) => (
          <View key={name} layout={{ flex: 1, alignItems: "center" }}>
            <Knob
              value={sound[selected]![param]!}
              label={name}
              color={voice.color}
              size={50}
              onInput={(value) => engine.setParam(selected, param, value)}
              onRelease={(value) => {
                setSound((current) =>
                  current.map((values, v) =>
                    v === selected
                      ? values.map((old, i) => (i === param ? value : old))
                      : values,
                  ),
                );
                if (!playing) engine.trigger(selected, 1);
              }}
            />
          </View>
        ))}
      </View>
    </View>
  );

  const ruler = (
    <TempoRuler tempo={tempo} accent={NITRO_ORANGE} onSettle={setTempo} />
  );
  const matrix = (
    <Matrix
      pattern={pattern}
      beat={beat}
      selected={selected}
      wave={wave}
      acoustic={acoustic}
      onToggle={toggle}
      onSelect={setSelected}
    />
  );
  const pads = (
    <Pads selected={selected} onSelect={setSelected} acoustic={acoustic} />
  );
  const frame = {
    paddingTop: insets.top + 4,
    paddingBottom: insets.bottom + 6,
    paddingLeft: insets.left + 16,
    paddingRight: insets.right + 16,
  };

  return (
    <View
      ref={root}
      layout={{ flex: 1 }}
      style={{
        background: {
          type: "linear-gradient",
          colors: [inkGlow, ink],
          locations: [0, 0.55],
          start: { x: 0.5, y: 0 },
          end: { x: 0.5, y: 1 },
        },
      }}
    >
      <Pulse color={voice.color} voice={selected} />
      {wide ? (
        <View layout={{ flex: 1, flexDirection: "row", gap: 28, ...frame }}>
          <View layout={{ flex: 1.1, gap: 14, justifyContent: "center" }}>
            {header}
            {transport}
            {ruler}
            {matrix}
          </View>
          <View layout={{ flex: 1, gap: 18, justifyContent: "center" }}>
            {editor}
            {pads}
          </View>
        </View>
      ) : (
        <View
          layout={{
            flex: 1,
            justifyContent: "space-between",
            gap: 10,
            ...frame,
          }}
        >
          <View layout={{ gap: 13 }}>
            {header}
            {transport}
          </View>
          {ruler}
          {matrix}
          {editor}
          {pads}
        </View>
      )}
    </View>
  );
};
