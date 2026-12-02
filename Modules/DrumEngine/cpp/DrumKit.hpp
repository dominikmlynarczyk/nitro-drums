#pragma once


#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>

#include "CymbalSamples.hpp"

namespace drumkit {

constexpr int kVoices = 8;
/** Step masks are 32-bit; a bar is 16 steps in 4/4, 18 in 6/8. */
constexpr int kMaxSteps = 32;
/** Tune, decay, tone, level. */
constexpr int kParams = 4;
constexpr float kTwoPi = 6.28318530718f;

enum Voice { Kick, Snare, Clap, Hat, OpenHat, Tom, Rim, Bell };

inline float lerp(float a, float b, float t) { return a + (b - a) * t; }
/** Exponential mapping, for frequencies and times: t = 0 gives a, t = 1 gives b. */
inline float expo(float a, float b, float t) { return a * std::pow(b / a, t); }
/** Per-sample multiplier that decays by 1/e over `seconds`. */
inline float decayCoef(float seconds, float sr) { return std::exp(-1.0f / (std::max(seconds, 0.0005f) * sr)); }

struct Noise {
  uint32_t state = 0x9E3779B9u;
  float next() {
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    return static_cast<float>(static_cast<int32_t>(state)) * (1.0f / 2147483648.0f);
  }
};

/** Topology-preserving state variable filter (Zavalishin). */
struct Svf {
  float ic1 = 0, ic2 = 0, g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0;
  float lp = 0, bp = 0, hp = 0;
  void set(float cutoff, float q, float sr) {
    cutoff = std::clamp(cutoff, 20.0f, sr * 0.45f);
    g = std::tan(3.14159265f * cutoff / sr);
    k = 1.0f / q;
    a1 = 1.0f / (1.0f + g * (g + k));
    a2 = g * a1;
    a3 = g * a2;
  }
  void process(float v0) {
    const float v3 = v0 - ic2;
    const float v1 = a1 * ic1 + a2 * v3;
    const float v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    lp = v2;
    bp = v1;
    hp = v0 - k * v1 - v2;
  }
  void reset() { ic1 = ic2 = 0; }
};

/** Six detuned square waves: the classic analog recipe for metallic cymbal and bell tones. */
struct Metal {
  static constexpr std::array<float, 6> ratios{205.3f, 304.4f, 369.6f, 522.7f, 800.0f, 540.0f};
  std::array<float, 6> phase{};
  float next(float scale, float sr, int count = 6, int offset = 0) {
    float sum = 0;
    for (int i = offset; i < offset + count; i++) {
      phase[i] += ratios[i] * scale / sr;
      phase[i] -= std::floor(phase[i]);
      sum += phase[i] < 0.5f ? 1.0f : -1.0f;
    }
    return sum / static_cast<float>(count);
  }
};

struct Params {
  float tune = 0.5f, decay = 0.5f, tone = 0.5f, level = 0.8f;
};

/** One drum voice. `trigger` resets it; `next` produces one sample. */
struct DrumVoice {
  Voice type = Kick;
  bool active = false;
  float vel = 1.0f;
  /** Seconds since trigger. */
  float t = 0;
  /** Main amplitude envelope. */
  float amp = 0;
  /** Secondary envelope (noise, click or tail). */
  float amp2 = 0;
  float pitch = 0;
  float phase = 0, phase2 = 0;
  float ampCoef = 0, amp2Coef = 0, pitchCoef = 0;
  float freq = 0, freq2 = 0;
  float out = 0;
  Svf f1, f2;
  Noise noise;
  Metal metal;

  /** Acoustic cowbell: inharmonic partials, each with a fast clank and a slower ring. */
  static constexpr int kPartials = 6;
  static constexpr std::array<float, kPartials> bellRatios{1.0f, 1.49f, 2.44f, 2.95f, 4.13f, 5.98f};
  static constexpr std::array<float, kPartials> bellGains{1.0f, 0.85f, 0.5f, 0.38f, 0.26f, 0.14f};
  static constexpr std::array<float, kPartials> bellLengths{1.0f, 0.8f, 0.5f, 0.42f, 0.3f, 0.2f};
  std::array<float, kPartials> bellPhase{}, bellRing{}, bellRingCoef{};
  float clank = 0, clankCoef = 0, click = 0, clickCoef = 0, analog = 0;

  /**
   * Acoustic kit: a struck head rings at the inharmonic ratios of a circular membrane, each
   * mode with its own decay, so the tone darkens as it fades like a real drum.
   */
  static constexpr int kModes = 6;
  std::array<float, kModes> modePhase{}, modeAmp{}, modeCoef{}, modeRatio{};
  int modeCount = 0;
  bool acoustic = false;
  /** Stick or beater transient. */
  float attack = 0, attackCoef = 0;
  float wires = 0, wiresCoef = 0, wiresOnset = 0;
  Svf f3;

  /**
   * Recorded cymbals. A new hit doesn't cut the old one off: it keeps ringing underneath for
   * a moment as the tail, so ride eighths build up a wash like a real ride.
   */
  const samples::Sample* sample = nullptr;
  const samples::Sample* tailSample = nullptr;
  double samplePos = 0, tailPos = 0;
  float sampleRate = 1, tailRate = 1, sampleGain = 0, tailGain = 0, tailCoef = 0;
  int roundRobin = 0;

  /** `detune` scales the acoustic toms' pitch, so a fill can move around the kit. */
  void trigger(Voice voice, float velocity, const Params& p, float sr, bool acousticKit = false, float detune = 1.0f) {
    const samples::Sample* ringing = active && acoustic ? sample : nullptr;
    const float ringingGain = amp * sampleGain;
    const double ringingPos = samplePos;
    const float ringingRate = sampleRate;
    type = voice;
    vel = velocity;
    active = true;
    t = 0;
    phase = phase2 = 0;
    f1.reset();
    f2.reset();
    f3.reset();
    acoustic = acousticKit && triggerAcoustic(p, sr, detune);
    if (acoustic && sample != nullptr && ringing != nullptr) {
      tailSample = ringing;
      tailPos = ringingPos;
      tailRate = ringingRate;
      tailGain = ringingGain;
      tailCoef = decayCoef(0.35f, sr);
    }
    if (acoustic) return;
    switch (type) {
      case Kick:
        freq = expo(38.0f, 72.0f, p.tune);
        amp = 1.0f;
        ampCoef = decayCoef(expo(0.12f, 0.9f, p.decay), sr);
        pitch = 1.0f;
        pitchCoef = decayCoef(0.03f, sr);
        amp2 = 1.0f;
        amp2Coef = decayCoef(0.0025f, sr);
        f1.set(lerp(1500.0f, 6000.0f, p.tone), 0.7f, sr);
        break;
      case Snare:
        freq = expo(150.0f, 260.0f, p.tune);
        freq2 = freq * 1.78f;
        amp = 1.0f;
        ampCoef = decayCoef(0.055f, sr);
        amp2 = 1.0f;
        amp2Coef = decayCoef(expo(0.06f, 0.32f, p.decay), sr);
        pitch = 1.0f;
        pitchCoef = decayCoef(0.012f, sr);
        f1.set(expo(1200.0f, 5000.0f, p.tone), 0.8f, sr);
        f2.set(expo(5000.0f, 11000.0f, p.tone), 0.6f, sr);
        break;
      case Clap:
        amp = 0;
        amp2 = 0;
        amp2Coef = decayCoef(expo(0.08f, 0.45f, p.decay), sr);
        ampCoef = decayCoef(0.0035f, sr);
        f1.set(expo(800.0f, 1800.0f, p.tune), 1.6f, sr);
        f2.set(expo(300.0f, 1200.0f, p.tone), 0.7f, sr);
        break;
      case Hat:
      case OpenHat:
        freq = expo(0.75f, 1.45f, p.tune);
        amp = 1.0f;
        ampCoef = decayCoef(type == Hat ? expo(0.018f, 0.09f, p.decay) : expo(0.12f, 0.75f, p.decay), sr);
        f1.set(lerp(8000.0f, 11000.0f, p.tone), 1.2f, sr);
        f2.set(lerp(5500.0f, 8500.0f, p.tone), 0.7f, sr);
        break;
      case Tom:
        freq = expo(75.0f, 240.0f, p.tune);
        amp = 1.0f;
        ampCoef = decayCoef(expo(0.12f, 0.6f, p.decay), sr);
        pitch = 1.0f;
        pitchCoef = decayCoef(0.09f, sr);
        amp2 = 1.0f;
        amp2Coef = decayCoef(0.006f, sr);
        f1.set(lerp(2000.0f, 7000.0f, p.tone), 0.7f, sr);
        break;
      case Rim:
        freq = expo(1300.0f, 2100.0f, p.tune);
        freq2 = freq * 0.27f;
        amp = 1.0f;
        ampCoef = decayCoef(expo(0.008f, 0.035f, p.decay), sr);
        f1.set(lerp(300.0f, 1200.0f, p.tone), 0.6f, sr);
        break;
      case Bell: {
        analog = 1.0f - std::clamp(p.tone * 1.6f - 0.3f, 0.0f, 1.0f);
        freq = expo(0.8f, 1.3f, p.tune);
        amp = 1.0f;
        ampCoef = decayCoef(0.018f, sr);
        amp2 = 0.55f;
        amp2Coef = decayCoef(expo(0.12f, 0.6f, p.decay), sr);
        f1.set(2600.0f, 2.2f, sr);
        freq2 = expo(470.0f, 700.0f, p.tune);
        const float ring = expo(0.12f, 0.7f, p.decay);
        for (int i = 0; i < kPartials; i++) {
          bellPhase[i] = 0.25f * static_cast<float>(i);
          bellRing[i] = bellGains[i];
          bellRingCoef[i] = decayCoef(ring * bellLengths[i], sr);
        }
        clank = 1.0f;
        clankCoef = decayCoef(0.014f, sr);
        click = 1.0f;
        clickCoef = decayCoef(0.004f, sr);
        f2.set(3800.0f, 1.1f, sr);
        break;
      }
    }
  }

  void choke() {
    ampCoef = std::min(ampCoef, 0.995f);
    amp2Coef = std::min(amp2Coef, 0.995f);
  }

  float next(const Params& p, float sr) {
    if (!active) return 0;
    const float y = acoustic ? nextAcoustic(p, sr) : nextElectronic(p, sr);
    t += 1.0f / sr;
    out = y * vel * p.level;
    return out;
  }

private:
  static float soft(float x, float drive) { return std::tanh(x * drive) / std::tanh(drive); }

  void mode(float ratio, float gain, float seconds, float sr) {
    if (modeCount >= kModes) return;
    modeRatio[modeCount] = ratio;
    modeAmp[modeCount] = gain;
    modeCoef[modeCount] = decayCoef(seconds, sr);
    modePhase[modeCount] = 0.13f * static_cast<float>(modeCount);
    modeCount++;
  }

  float modes(float f, float dt) {
    float sum = 0;
    for (int i = 0; i < modeCount; i++) {
      modePhase[i] += f * modeRatio[i] * dt;
      modePhase[i] -= std::floor(modePhase[i]);
      sum += std::sin(kTwoPi * modePhase[i]) * modeAmp[i];
      modeAmp[i] *= modeCoef[i];
    }
    return sum;
  }

  /** Reads a recording at a fractional position, then advances. Clears `s` at the end. */
  static float read(const samples::Sample*& s, double& pos, float rate) {
    if (s == nullptr) return 0;
    const int i = static_cast<int>(pos);
    if (i + 1 >= s->length) {
      s = nullptr;
      return 0;
    }
    const float frac = static_cast<float>(pos - i);
    pos += rate;
    return (s->data[i] + (s->data[i + 1] - s->data[i]) * frac) * (1.0f / 32768.0f);
  }

  /** Sets up the acoustic model of this voice. Returns false for voices that have none. */
  bool triggerAcoustic(const Params& p, float sr, float detune) {
    modeCount = 0;
    modeAmp.fill(0);
    amp = amp2 = attack = wires = wiresOnset = 0;
    sample = tailSample = nullptr;
    ampCoef = amp2Coef = attackCoef = wiresCoef = 0;
    const float hard = 0.45f + 0.55f * vel;
    switch (type) {
      case Kick: {
        freq = expo(44.0f, 76.0f, p.tune);
        pitch = 1.0f;
        pitchCoef = decayCoef(0.011f, sr);
        const float len = expo(0.04f, 0.24f, p.decay);
        mode(1.0f, 1.0f, len, sr);
        mode(1.5f, 0.2f, len * 0.35f, sr);
        mode(2.27f, 0.1f, len * 0.2f, sr);
        attack = hard;
        attackCoef = decayCoef(0.0018f, sr);
        f1.set(expo(1800.0f, 5200.0f, p.tone), 1.2f, sr);
        amp2 = 1.0f;
        amp2Coef = decayCoef(0.016f, sr);
        f2.set(freq * 2.6f, 1.4f, sr);
        return true;
      }
      case Snare: {
        freq = expo(165.0f, 250.0f, p.tune);
        pitch = 1.0f;
        pitchCoef = decayCoef(0.008f, sr);
        const float len = expo(0.035f, 0.11f, p.decay);
        mode(1.0f, 1.0f, len, sr);
        mode(1.59f, 0.6f, len * 0.7f, sr);
        mode(2.14f, 0.4f, len * 0.5f, sr);
        mode(2.3f, 0.32f, len * 0.45f, sr);
        mode(2.65f, 0.22f, len * 0.35f, sr);
        mode(2.92f, 0.14f, len * 0.3f, sr);
        attack = hard;
        attackCoef = decayCoef(0.004f, sr);
        f1.set(expo(1400.0f, 3800.0f, p.tone), 0.8f, sr);
        wires = 0.6f + 0.4f * hard;
        wiresCoef = decayCoef(expo(0.07f, 0.3f, p.decay), sr);
        f2.set(expo(2600.0f, 6000.0f, p.tone), 0.5f, sr);
        f3.set(1500.0f, 0.7f, sr);
        return true;
      }
      case Hat:
      case OpenHat: {
        freq = expo(1.2f, 1.9f, p.tune);
        amp = 1.0f;
        amp2 = type == Hat ? 0.35f : 0.55f;
        ampCoef = decayCoef(type == Hat ? 0.008f : 0.025f, sr);
        amp2Coef = decayCoef(type == Hat ? expo(0.02f, 0.1f, p.decay) : expo(0.3f, 1.2f, p.decay), sr);
        attack = hard;
        attackCoef = decayCoef(0.0018f, sr);
        f1.set(lerp(6500.0f, 10000.0f, p.tone), 0.9f, sr);
        f2.set(lerp(4000.0f, 7000.0f, p.tone), 0.7f, sr);
        f3.set(3300.0f, 1.4f, sr);
        return true;
      }
      case Tom: {
        freq = expo(68.0f, 190.0f, p.tune) * detune;
        pitch = 1.0f;
        pitchCoef = decayCoef(0.05f, sr);
        const float len = expo(0.12f, 0.55f, p.decay) / std::sqrt(detune);
        mode(1.0f, 1.0f, len, sr);
        mode(1.59f, 0.45f, len * 0.5f, sr);
        mode(2.14f, 0.28f, len * 0.33f, sr);
        mode(2.65f, 0.16f, len * 0.25f, sr);
        attack = hard;
        attackCoef = decayCoef(0.004f, sr);
        f1.set(expo(1000.0f, 3200.0f, p.tone), 0.9f, sr);
        amp2 = 1.0f;
        amp2Coef = decayCoef(0.025f, sr);
        f2.set(freq * 2.2f, 1.2f, sr);
        return true;
      }
      case Clap:
      case Rim: {
        const bool crash = type == Clap;
        const int layer = vel >= 0.9f ? 2 : vel >= 0.5f ? 1 : 0;
        if (crash) {
          sample = &samples::crash[layer];
        } else {
          roundRobin ^= 1;
          sample = &samples::ride[layer == 0 ? 0 : layer * 2 - 1 + roundRobin];
        }
        samplePos = 0;
        sampleRate = samples::kSampleRate / sr * expo(0.75f, 1.33f, p.tune);
        sampleGain = (crash ? 2.2f : 2.8f) / vel;
        amp = 1.0f;
        ampCoef = p.decay > 0.97f ? 1.0f : decayCoef(expo(0.15f, 6.0f, p.decay), sr);
        f1.set(p.tone < 0.5f ? expo(2500.0f, 18000.0f, p.tone * 2) : 4500.0f, 0.7f, sr);
        return true;
      }
      default:
        return false;
    }
  }

  float nextAcoustic(const Params& p, float sr) {
    const float dt = 1.0f / sr;
    float y = 0;
    switch (type) {
      case Kick: {
        const float body = modes(freq * (1.0f + 0.7f * pitch), dt);
        const float n = noise.next();
        f1.process(n);
        f2.process(n);
        const float beater = f1.bp * attack * lerp(0.6f, 1.8f, p.tone);
        const float knock = f2.bp * amp2 * 1.6f;
        y = soft(body + beater + knock, 1.8f);
        pitch *= pitchCoef;
        attack *= attackCoef;
        amp2 *= amp2Coef;
        break;
      }
      case Snare: {
        const float head = modes(freq * (1.0f + 0.15f * pitch), dt);
        f1.process(noise.next());
        const float crack = f1.bp * attack * lerp(1.0f, 2.2f, p.tone);
        f2.process(noise.next());
        f3.process(f2.bp);
        wiresOnset += (1.0f - wiresOnset) * 0.014f;
        const float rattle = f3.hp * wires * wiresOnset * (0.55f + 0.9f * std::fabs(head));
        y = soft(head * 0.7f + crack + rattle * 2.4f, 1.6f);
        pitch *= pitchCoef;
        attack *= attackCoef;
        wires *= wiresCoef;
        break;
      }
      case Hat:
      case OpenHat: {
        const float n = noise.next();
        const float m = metal.next(freq, sr) * 0.35f + n * 0.65f;
        f1.process(m);
        f2.process(f1.bp);
        f3.process(n);
        y = (f2.hp * 1.0f + f1.bp * 0.2f) * (amp + amp2) * 2.6f + f3.bp * attack * 0.5f;
        amp *= ampCoef;
        amp2 *= amp2Coef;
        attack *= attackCoef;
        break;
      }
      case Tom: {
        const float head = modes(freq * (1.0f + 0.22f * pitch), dt);
        const float n = noise.next();
        f1.process(n);
        f2.process(n);
        y = soft(head + f1.bp * attack * lerp(0.5f, 1.4f, p.tone) + f2.bp * amp2 * 0.8f, 1.6f);
        pitch *= pitchCoef;
        attack *= attackCoef;
        amp2 *= amp2Coef;
        break;
      }
      case Clap:
      case Rim: {
        y = read(sample, samplePos, sampleRate) * amp * sampleGain;
        if (tailSample != nullptr) {
          y += read(tailSample, tailPos, tailRate) * tailGain;
          tailGain *= tailCoef;
          if (tailGain < 0.0002f) tailSample = nullptr;
        }
        if (tailSample == nullptr) tailGain = 0;
        f1.process(y);
        y = p.tone < 0.5f ? f1.lp : y + f1.hp * (p.tone - 0.5f) * 1.6f;
        amp *= ampCoef;
        if (sample == nullptr && tailSample == nullptr) amp = 0;
        break;
      }
      default:
        break;
    }
    float energy = amp + amp2 + attack + wires + tailGain;
    for (int i = 0; i < modeCount; i++) energy += modeAmp[i];
    if (energy < 0.0006f) active = false;
    return y;
  }

  float nextElectronic(const Params& p, float sr) {
    const float dt = 1.0f / sr;
    float y = 0;
    switch (type) {
      case Kick: {
        const float f = freq * (1.0f + 3.2f * pitch);
        phase += f * dt;
        phase -= std::floor(phase);
        const float body = std::sin(kTwoPi * phase) * amp;
        f1.process(noise.next());
        const float click = f1.lp * amp2 * lerp(0.2f, 0.9f, p.tone);
        const float drive = lerp(1.0f, 3.5f, p.tone);
        y = std::tanh((body + click) * drive) / std::tanh(drive) * 0.95f;
        pitch *= pitchCoef;
        amp *= ampCoef;
        amp2 *= amp2Coef;
        if (amp < 0.0005f) active = false;
        break;
      }
      case Snare: {
        const float bend = 1.0f + 0.35f * pitch;
        phase += freq * bend * dt;
        phase2 += freq2 * bend * dt;
        phase -= std::floor(phase);
        phase2 -= std::floor(phase2);
        const float body = (std::sin(kTwoPi * phase) * 0.7f + std::sin(kTwoPi * phase2) * 0.35f) * amp;
        const float n = noise.next();
        f1.process(n);
        f2.process(n);
        const float snares = (f1.hp * 0.8f + f2.bp * 0.5f) * amp2;
        y = body * 0.9f + snares * 1.1f;
        pitch *= pitchCoef;
        amp *= ampCoef;
        amp2 *= amp2Coef;
        if (amp2 < 0.0005f && amp < 0.0005f) active = false;
        break;
      }
      case Clap: {
        constexpr float spacing = 0.011f;
        if (t < spacing * 3) {
          const float local = std::fmod(t, spacing);
          if (local < dt) amp = 1.0f;
        } else if (t < spacing * 3 + dt) {
          amp2 = 0.8f;
        }
        const float n = noise.next();
        f1.process(n);
        f2.process(f1.bp);
        const float burst = f1.bp * amp;
        const float tail = f2.hp * amp2;
        y = (burst + tail) * 2.2f;
        amp *= ampCoef;
        amp2 *= amp2Coef;
        if (t > spacing * 3 && amp2 < 0.0005f) active = false;
        break;
      }
      case Hat:
      case OpenHat: {
        const float m = metal.next(freq, sr) * 0.8f + noise.next() * 0.2f;
        f1.process(m);
        f2.process(f1.bp);
        y = f2.hp * amp * 5.0f;
        amp *= ampCoef;
        if (amp < 0.0005f) active = false;
        break;
      }
      case Tom: {
        const float f = freq * (1.0f + 0.45f * pitch);
        phase += f * dt;
        phase -= std::floor(phase);
        f1.process(noise.next());
        y = std::sin(kTwoPi * phase) * amp + f1.lp * amp2 * 0.25f;
        y = std::tanh(y * lerp(1.0f, 2.2f, p.tone));
        pitch *= pitchCoef;
        amp *= ampCoef;
        amp2 *= amp2Coef;
        if (amp < 0.0005f) active = false;
        break;
      }
      case Rim: {
        phase += freq * dt;
        phase2 += freq2 * dt;
        phase -= std::floor(phase);
        phase2 -= std::floor(phase2);
        const float tone = std::sin(kTwoPi * phase) * 0.8f + std::sin(kTwoPi * phase2) * 0.6f;
        f1.process(tone);
        y = f1.hp * amp * 1.4f;
        amp *= ampCoef;
        if (amp < 0.0005f) active = false;
        break;
      }
      case Bell: {
        float y808 = 0;
        if (analog > 0.001f) {
          const float m = metal.next(freq, sr, 2, 4);
          f1.process(m);
          y808 = f1.bp * (amp + amp2) * 0.8f;
        }
        float body = 0;
        float ringing = 0;
        for (int i = 0; i < kPartials; i++) {
          bellPhase[i] += freq2 * bellRatios[i] * dt;
          bellPhase[i] -= std::floor(bellPhase[i]);
          const float partial = std::sin(kTwoPi * bellPhase[i]);
          body += partial * (bellRing[i] * 0.55f + bellGains[i] * clank * 0.9f);
          bellRing[i] *= bellRingCoef[i];
          ringing += bellRing[i];
        }
        f2.process(noise.next());
        const float stick = f2.bp * click * 1.6f;
        const float acoustic = std::tanh((body * 0.42f + stick) * 1.6f) * 1.25f;
        y = y808 * analog + acoustic * (1.0f - analog);
        amp *= ampCoef;
        amp2 *= amp2Coef;
        clank *= clankCoef;
        click *= clickCoef;
        if (amp + amp2 < 0.0008f && ringing + clank < 0.002f) active = false;
        break;
      }
    }
    return y;
  }
};

/** A fixed-capacity circular delay line. */
template <int N>
struct Delay {
  std::array<float, N> buffer{};
  int length = N, pos = 0;
  float read() const { return buffer[pos]; }
  void write(float v) {
    buffer[pos] = v;
    if (++pos >= length) pos = 0;
  }
};

/**
 * A small, lively room after Freeverb: four damped feedback combs into two allpasses per
 * side, with slightly different lengths left and right for width. Low end is kept out of
 * the send so the kick stays tight.
 */
struct Room {
  struct Comb {
    Delay<1024> line;
    float store = 0;
    float process(float in) {
      const float y = line.read();
      store = y * 0.65f + store * 0.35f;
      line.write(in + store * 0.8f);
      return y;
    }
  };
  struct Allpass {
    Delay<512> line;
    float process(float in) {
      const float b = line.read();
      line.write(in + b * 0.5f);
      return b - in;
    }
  };
  std::array<Comb, 4> combL, combR;
  std::array<Allpass, 2> allL, allR;
  Delay<1024> pre;
  Svf lowCut, highCut;

  explicit Room(float sr) {
    const float scale = sr / 44100.0f * 0.5f;
    constexpr std::array<int, 4> combs{1116, 1188, 1277, 1356};
    constexpr std::array<int, 2> alls{556, 341};
    for (int i = 0; i < 4; i++) {
      combL[i].line.length = static_cast<int>(combs[i] * scale);
      combR[i].line.length = static_cast<int>((combs[i] + 23) * scale);
    }
    for (int i = 0; i < 2; i++) {
      allL[i].line.length = static_cast<int>(alls[i] * scale);
      allR[i].line.length = static_cast<int>((alls[i] + 23) * scale);
    }
    pre.length = std::min(1024, static_cast<int>(0.01f * sr));
    lowCut.set(280.0f, 0.7f, sr);
    highCut.set(7000.0f, 0.7f, sr);
  }

  void process(float in, float& left, float& right) {
    lowCut.process(in);
    highCut.process(lowCut.hp);
    const float x = pre.read() * 0.2f;
    pre.write(highCut.lp);
    float l = 0, r = 0;
    for (int i = 0; i < 4; i++) {
      l += combL[i].process(x);
      r += combR[i].process(x);
    }
    for (int i = 0; i < 2; i++) {
      l = allL[i].process(l);
      r = allR[i].process(r);
    }
    left = l;
    right = r;
  }
};

/**
 * Bus compressor tuned for punch: the slow attack lets each hit's transient through before
 * the gain comes down, and the release brings the body and the room back up between hits.
 */
struct Compressor {
  float env = 0, attack = 0, release = 0;
  static constexpr float threshold = 0.3f, ratio = 4.0f, makeup = 1.35f;
  explicit Compressor(float sr) : attack(decayCoef(0.008f, sr)), release(decayCoef(0.1f, sr)) {}
  float gain(float level) {
    env = level + (env - level) * (level > env ? attack : release);
    return env > threshold ? std::pow(env / threshold, 1.0f / ratio - 1.0f) * makeup : makeup;
  }
};

/** Everything other threads may change. Read by the audio thread once per block. */
struct Controls {
  std::array<std::atomic<uint32_t>, kVoices> steps{};
  std::array<std::atomic<uint32_t>, kVoices> accents{};
  std::array<std::atomic<uint32_t>, kVoices> ghosts{};
  std::array<std::array<std::atomic<float>, kParams>, kVoices> params{};
  /** Velocity, 0 = none. */
  std::array<std::atomic<float>, kVoices> pendingTrigger{};
  std::atomic<float> tempo{110.0f};
  std::atomic<float> swing{0.0f};
  std::atomic<bool> playing{false};
  /** Swing eighth notes (jazz) instead of sixteenths. */
  std::atomic<bool> swingEighths{false};
  /** Steps in the bar. */
  std::atomic<int> length{16};
  /** Steps per beat: 4 for sixteenths, 3 for triplets. */
  std::atomic<int> beatSteps{4};
  /** Which kit new hits use. */
  std::atomic<bool> acoustic{false};
  /** Reverb send, 0...1. */
  std::atomic<float> room{0.0f};
  /**
   * Lets a whole preset change land on a bar line. 0: controls apply at once. 1: a preset is
   * being written, keep playing the old one. 2: it is complete, switch when the bar ends.
   * Pad hits still play while held. Stopping clears it.
   */
  std::atomic<int> hold{0};

  Controls() {
    for (auto& voice : params) {
      voice[0] = 0.5f;
      voice[1] = 0.5f;
      voice[2] = 0.5f;
      voice[3] = 0.8f;
    }
  }
};

/** What the audio thread publishes for the UI. */
struct Telemetry {
  std::array<std::atomic<float>, kVoices> levels{};
  std::atomic<int> step{-1};
  /** Seqlock-protected playhead snapshot, so readers never see a torn (position, time) pair. */
  std::atomic<uint32_t> seq{0};
  /** In steps, at the start of the last block. */
  std::atomic<double> blockPosition{-1};
  /** Host clock seconds when that block was rendered. */
  std::atomic<double> blockTime{0};
  std::atomic<double> stepsPerSecond{0};
  std::atomic<int> length{16};
};

class Kit {
public:
  explicit Kit(float sampleRate) : sr_(sampleRate), room_(sampleRate), compressor_(sampleRate) {
    for (int i = 0; i < kVoices; i++) voices_[i].type = static_cast<Voice>(i);
    pan_ = {0.0f, 0.05f, -0.1f, 0.25f, 0.3f, -0.25f, -0.15f, 0.2f};
    send_ = {0.12f, 1.0f, 0.8f, 0.25f, 0.35f, 0.7f, 0.6f, 0.4f};
    acousticSend_ = {0.12f, 1.0f, 0.15f, 0.25f, 0.35f, 0.7f, 0.12f, 0.4f};
  }

  Controls controls;
  Telemetry telemetry;

  float sampleRate() const { return sr_; }

  /** Renders `frames` stereo samples. `now` is the host clock in seconds, for the UI playhead. */
  void render(float* left, float* right, int frames, double now) {
    readControls();
    const bool playing = controls.playing.load(std::memory_order_relaxed);
    if (playing && !wasPlaying_) {
      beat_ = 0;
      inBeat_ = 0;
      next_ = 0;
    }
    if (!playing && wasPlaying_) telemetry.step.store(-1, std::memory_order_relaxed);
    wasPlaying_ = playing;

    /**
     * Tempo counts beats: quarter notes in 4/4, eighth notes in 6/8, where each beat is a
     * sixteenth-note triplet.
     */
    float stepLen = 0, beatLen = 0;
    std::array<float, 4> at{};
    const auto timing = [&] {
      stepLen = sr_ * 60.0f / std::clamp(tempo_, 40.0f, 240.0f) / static_cast<float>(beatSteps_);
      beatLen = stepLen * static_cast<float>(beatSteps_);
    /**
     * Where each step of a beat lands, in steps. On the sixteenth grid, swing moves the
     * offbeat of each pair to `ratio` of the pair (0.5 straight, 0.67 a triplet feel, 0.7 at
     * most). Sixteenth swing pairs sixteenths, like an MPC; eighth swing pairs eighths, which
     * is jazz: the "and" moves late and the sixteenths around it follow. Triplets are even.
     */
      const float ratio = 0.5f + 0.2f * std::clamp(swing_, 0.0f, 1.0f);
      at = {0, 1, 2, 3};
      if (beatSteps_ == 4) {
        at = swingEighths_ ? std::array<float, 4>{0, 2 * ratio, 4 * ratio, 2 + 2 * ratio}
                           : std::array<float, 4>{0, 2 * ratio, 2, 2 + 2 * ratio};
      }
    };
    timing();

    publishPlayhead(playing ? beat_ * beatSteps_ + inBeat_ / stepLen : -1.0, now, playing ? sr_ / stepLen : 0);

    std::array<float, kVoices> peaks{};
    for (int i = 0; i < frames; i++) {
      if (playing) {
        while (next_ < beatSteps_ && inBeat_ >= at[next_] * stepLen) {
          fireStep(beat_ * beatSteps_ + next_);
          next_++;
        }
        inBeat_ += 1.0f;
        if (inBeat_ >= beatLen) {
          inBeat_ -= beatLen;
          beat_ = (beat_ + 1) % (length_ / beatSteps_);
          next_ = 0;
          if (beat_ == 0 && controls.hold.load(std::memory_order_relaxed) == 2) {
            controls.hold.store(0, std::memory_order_relaxed);
            readControls();
            timing();
          }
        }
      }
      float l = 0, r = 0, send = 0;
      for (int v = 0; v < kVoices; v++) {
        const float y = voices_[v].next(params_[v], sr_);
        peaks[v] = std::max(peaks[v], std::fabs(y));
        l += y * (1.0f - pan_[v]);
        r += y * (1.0f + pan_[v]);
        send += y * (acoustic_ ? acousticSend_[v] : send_[v]);
      }
      if (roomMix_ > 0.001f) {
        float wl, wr;
        room_.process(send, wl, wr);
        l += wl * roomMix_;
        r += wr * roomMix_;
      }
      glue_ += (glueTarget_ - glue_) * 0.0005f;
      if (glue_ > 0.001f) {
        const float g = lerp(1.0f, compressor_.gain(std::max(std::fabs(l), std::fabs(r))), glue_);
        l *= g;
        r *= g;
      }
      left[i] = std::tanh(l * 0.62f);
      right[i] = std::tanh(r * 0.62f);
    }

    const float release = std::exp(-static_cast<float>(frames) / (sr_ * 0.09f));
    for (int v = 0; v < kVoices; v++) {
      meters_[v] = std::max(std::min(peaks[v], 1.0f), meters_[v] * release);
      telemetry.levels[v].store(meters_[v], std::memory_order_relaxed);
    }
  }

private:
  float sr_;
  std::array<DrumVoice, kVoices> voices_{};
  std::array<Params, kVoices> params_{};
  std::array<float, kVoices> pan_{}, send_{}, acousticSend_{};
  Room room_;
  Compressor compressor_;
  bool acoustic_ = false;
  float roomMix_ = 0, roomTarget_ = 0, glue_ = 0, glueTarget_ = 0;
  std::array<float, kVoices> meters_{};
  std::array<uint32_t, kVoices> steps_{}, accents_{}, ghosts_{};
  float tempo_ = 110, swing_ = 0;
  bool wasPlaying_ = false;
  int beat_ = 0, next_ = 0;
  float inBeat_ = 0;
  bool swingEighths_ = false;
  int length_ = 16, beatSteps_ = 4;

  void readControls() {
    if (!controls.playing.load(std::memory_order_relaxed)) controls.hold.store(0, std::memory_order_relaxed);
    if (wasPlaying_ && controls.hold.load(std::memory_order_relaxed) != 0) {
      for (int v = 0; v < kVoices; v++) {
        const float velocity = controls.pendingTrigger[v].exchange(0.0f, std::memory_order_relaxed);
        if (velocity > 0) hit(v, velocity);
      }
      return;
    }
    tempo_ = controls.tempo.load(std::memory_order_relaxed);
    swing_ = controls.swing.load(std::memory_order_relaxed);
    swingEighths_ = controls.swingEighths.load(std::memory_order_relaxed);
    const int beatSteps = std::clamp(controls.beatSteps.load(std::memory_order_relaxed), 2, 4);
    const int length = std::clamp(controls.length.load(std::memory_order_relaxed) / beatSteps * beatSteps, beatSteps, kMaxSteps);
    if (beatSteps != beatSteps_ || length != length_) {
      beatSteps_ = beatSteps;
      length_ = length;
      if (beat_ * beatSteps_ >= length_) beat_ = 0;
      next_ = std::min(next_, beatSteps_);
      telemetry.length.store(length_, std::memory_order_relaxed);
    }
    acoustic_ = controls.acoustic.load(std::memory_order_relaxed);
    glueTarget_ = acoustic_ ? 1.0f : 0.0f;
    roomTarget_ = controls.room.load(std::memory_order_relaxed);
    roomMix_ += (roomTarget_ - roomMix_) * 0.2f;
    for (int v = 0; v < kVoices; v++) {
      steps_[v] = controls.steps[v].load(std::memory_order_relaxed);
      accents_[v] = controls.accents[v].load(std::memory_order_relaxed);
      ghosts_[v] = controls.ghosts[v].load(std::memory_order_relaxed);
      auto& p = params_[v];
      p.tune = controls.params[v][0].load(std::memory_order_relaxed);
      p.decay = controls.params[v][1].load(std::memory_order_relaxed);
      p.tone = controls.params[v][2].load(std::memory_order_relaxed);
      p.level = controls.params[v][3].load(std::memory_order_relaxed);
      const float velocity = controls.pendingTrigger[v].exchange(0.0f, std::memory_order_relaxed);
      if (velocity > 0) hit(v, velocity);
    }
  }

  void hit(int v, float velocity, float detune = 1.0f) {
    if (v == Hat) voices_[OpenHat].choke();
    voices_[v].trigger(static_cast<Voice>(v), velocity, params_[v], sr_, acoustic_, detune);
  }

  void fireStep(int step) {
    telemetry.step.store(step, std::memory_order_relaxed);
    for (int v = 0; v < kVoices; v++) {
      const uint32_t bit = 1u << step;
      if (!(steps_[v] & bit)) continue;
      const float velocity = (accents_[v] & bit) ? 1.0f : (ghosts_[v] & bit) ? 0.3f : 0.68f;
      hit(v, velocity, v == Tom ? tomDetune(step) : 1.0f);
    }
  }

  /**
   * A run of consecutive tom steps rolls down the kit like a drummer's fill: high rack tom,
   * mid tom, and the last hit always lands on the floor tom. A lone tom hit is the floor tom.
   * The electronic kit keeps one tom.
   */
  float tomDetune(int step) const {
    if (!acoustic_) return 1.0f;
    const uint32_t toms = steps_[Tom];
    int first = step, last = step;
    while (first > 0 && (toms & (1u << (first - 1)))) first--;
    while (last < length_ - 1 && (toms & (1u << (last + 1)))) last++;
    const int length = last - first + 1;
    const int index = step - first;
    const int drum = step == last ? 2 : std::min(2, index * 3 / length);
    constexpr std::array<float, 3> semitones{10.0f, 5.0f, 0.0f};
    return std::exp2(semitones[drum] / 12.0f);
  }

  void publishPlayhead(double position, double now, double stepsPerSecond) {
    const uint32_t s = telemetry.seq.load(std::memory_order_relaxed);
    telemetry.seq.store(s + 1, std::memory_order_release);
    telemetry.blockPosition.store(position, std::memory_order_relaxed);
    telemetry.blockTime.store(now, std::memory_order_relaxed);
    telemetry.stepsPerSecond.store(stepsPerSecond, std::memory_order_relaxed);
    telemetry.seq.store(s + 2, std::memory_order_release);
  }
};

/** Reads the playhead and extrapolates it to `now`, so the UI moves smoothly between audio blocks. */
inline double readPosition(const Telemetry& telemetry, double now) {
  for (int attempt = 0; attempt < 4; attempt++) {
    const uint32_t before = telemetry.seq.load(std::memory_order_acquire);
    if (before & 1u) continue;
    const double position = telemetry.blockPosition.load(std::memory_order_relaxed);
    const double time = telemetry.blockTime.load(std::memory_order_relaxed);
    const double rate = telemetry.stepsPerSecond.load(std::memory_order_relaxed);
    if (telemetry.seq.load(std::memory_order_acquire) != before) continue;
    if (position < 0) return -1;
    const double elapsed = std::clamp(now - time, 0.0, 0.05);
    return std::fmod(position + elapsed * rate, static_cast<double>(telemetry.length.load(std::memory_order_relaxed)));
  }
  return -1;
}

} // namespace drumkit
