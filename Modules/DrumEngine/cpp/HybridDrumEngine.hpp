#pragma once

#include <DrumEngine/HybridDrumEngineSpec.hpp>
#include <memory>
#include <vector>

#include "DrumKit.hpp"

namespace margelo::nitro::app::drumengine {

class AudioOutput;

class HybridDrumEngine final : public HybridDrumEngineSpec {
public:
  HybridDrumEngine();
  ~HybridDrumEngine() override;

  bool start() override;
  void play() override;
  void stop() override;
  bool getPlaying() override;

  double getTempo() override;
  void setTempo(double tempo) override;
  double getSwing() override;
  void setSwing(double swing) override;
  bool getSwingEighths() override;
  void setSwingEighths(bool swingEighths) override;
  bool getAcoustic() override;
  void setAcoustic(bool acoustic) override;
  double getRoom() override;
  void setRoom(double room) override;

  double getPosition() override;
  double getStep() override;

  void trigger(double voice, double velocity) override;
  void setPattern(double voice, double steps, double accents, double ghosts) override;
  void setGrid(double steps, double stepsPerBeat) override;
  void holdChanges() override;
  void switchAtBar() override;
  void setParam(double voice, double param, double value) override;
  std::vector<double> levels() override;

private:
  /** The kit is shared with the audio callback, which must never see it freed first. */
  std::shared_ptr<drumkit::Kit> _kit;
  std::unique_ptr<AudioOutput> _output;
};

} // namespace margelo::nitro::app::drumengine
