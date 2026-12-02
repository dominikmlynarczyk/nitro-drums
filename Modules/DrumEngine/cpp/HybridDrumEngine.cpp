#include "HybridDrumEngine.hpp"

#include <algorithm>
#include <chrono>

#if __APPLE__
#include <AudioToolbox/AudioToolbox.h>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <thread>
#include <vector>
#elif __ANDROID__
#include <aaudio/AAudio.h>
#include <mutex>
#include <thread>
#include <vector>
#endif

namespace margelo::nitro::app::drumengine {

namespace {

double hostSeconds() {
  using namespace std::chrono;
  return duration<double>(steady_clock::now().time_since_epoch()).count();
}

int voiceIndex(double voice) {
  return std::clamp(static_cast<int>(voice), 0, drumkit::kVoices - 1);
}

} // namespace

#if __APPLE__

/**
 * With NITRODRUM_CAPTURE=1, records the master output to Documents/capture.wav. The audio
 * thread copies each block into a preallocated buffer; a background thread appends to the
 * file and rewrites the header, so the file is valid even if the app is killed.
 */
class Capture {
public:
  static std::unique_ptr<Capture> fromEnvironment(float sampleRate) {
    const char* flag = std::getenv("NITRODRUM_CAPTURE");
    const char* home = std::getenv("HOME");
    if (flag == nullptr || std::string(flag) != "1" || home == nullptr) return nullptr;
    return std::unique_ptr<Capture>(new Capture(std::string(home) + "/Documents/capture.wav", sampleRate));
  }

  ~Capture() {
    _running = false;
    if (_writer.joinable()) _writer.join();
    if (_file != nullptr) std::fclose(_file);
  }

  /** Audio thread. */
  void write(const float* left, const float* right, int frames) {
    const size_t at = _frames.load(std::memory_order_relaxed);
    const size_t n = std::min(static_cast<size_t>(frames), _buffer.size() / 2 - at);
    for (size_t i = 0; i < n; i++) {
      _buffer[(at + i) * 2] = toPcm(left[i]);
      _buffer[(at + i) * 2 + 1] = toPcm(right[i]);
    }
    _frames.store(at + n, std::memory_order_release);
  }

private:
  static constexpr int kSeconds = 180;
  std::vector<int16_t> _buffer;
  std::atomic<size_t> _frames{0};
  std::atomic<bool> _running{true};
  std::FILE* _file = nullptr;
  std::thread _writer;
  uint32_t _rate;

  Capture(const std::string& path, float sampleRate) : _buffer(static_cast<size_t>(sampleRate) * kSeconds * 2), _rate(static_cast<uint32_t>(sampleRate)) {
    _file = std::fopen(path.c_str(), "wb");
    if (_file == nullptr) return;
    header(0);
    _writer = std::thread([this] {
      size_t written = 0;
      while (_running) {
        std::this_thread::sleep_for(std::chrono::milliseconds(100));
        const size_t frames = _frames.load(std::memory_order_acquire);
        if (frames == written) continue;
        std::fseek(_file, 0, SEEK_END);
        std::fwrite(&_buffer[written * 2], sizeof(int16_t), (frames - written) * 2, _file);
        written = frames;
        header(static_cast<uint32_t>(written));
      }
    });
  }

  static int16_t toPcm(float v) { return static_cast<int16_t>(std::clamp(v, -1.0f, 1.0f) * 32767.0f); }

  void header(uint32_t frames) {
    const uint32_t bytes = frames * 4;
    const auto u32 = [this](uint32_t v) { std::fwrite(&v, 4, 1, _file); };
    const auto u16 = [this](uint16_t v) { std::fwrite(&v, 2, 1, _file); };
    std::fseek(_file, 0, SEEK_SET);
    std::fwrite("RIFF", 1, 4, _file);
    u32(36 + bytes);
    std::fwrite("WAVEfmt ", 1, 8, _file);
    u32(16);
    u16(1);
    u16(2);
    u32(_rate);
    u32(_rate * 4);
    u16(4);
    u16(16);
    std::fwrite("data", 1, 4, _file);
    u32(bytes);
    std::fflush(_file);
  }
};

/** RemoteIO output unit whose render callback pulls straight from the kit. */
class AudioOutput {
public:
  explicit AudioOutput(std::shared_ptr<drumkit::Kit> kit) : _kit(std::move(kit)), _capture(Capture::fromEnvironment(_kit->sampleRate())) {}

  ~AudioOutput() {
    if (_unit != nullptr) {
      AudioOutputUnitStop(_unit);
      AudioUnitUninitialize(_unit);
      AudioComponentInstanceDispose(_unit);
    }
  }

  bool start() {
    AudioComponentDescription description{};
    description.componentType = kAudioUnitType_Output;
    description.componentSubType = kAudioUnitSubType_RemoteIO;
    description.componentManufacturer = kAudioUnitManufacturer_Apple;
    AudioComponent component = AudioComponentFindNext(nullptr, &description);
    if (component == nullptr || AudioComponentInstanceNew(component, &_unit) != noErr) return false;

    AudioStreamBasicDescription format{};
    format.mSampleRate = _kit->sampleRate();
    format.mFormatID = kAudioFormatLinearPCM;
    format.mFormatFlags = kAudioFormatFlagIsFloat | kAudioFormatFlagIsNonInterleaved | kAudioFormatFlagIsPacked;
    format.mChannelsPerFrame = 2;
    format.mFramesPerPacket = 1;
    format.mBitsPerChannel = 32;
    format.mBytesPerFrame = 4;
    format.mBytesPerPacket = 4;
    if (AudioUnitSetProperty(_unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &format, sizeof(format)) != noErr) return false;

    AURenderCallbackStruct callback{};
    callback.inputProc = &AudioOutput::render;
    callback.inputProcRefCon = this;
    if (AudioUnitSetProperty(_unit, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &callback, sizeof(callback)) != noErr) return false;
    if (AudioUnitInitialize(_unit) != noErr) return false;
    return AudioOutputUnitStart(_unit) == noErr;
  }

private:
  std::shared_ptr<drumkit::Kit> _kit;
  std::unique_ptr<Capture> _capture;
  AudioComponentInstance _unit = nullptr;

  static OSStatus render(void* refCon, AudioUnitRenderActionFlags*, const AudioTimeStamp*, UInt32, UInt32 frames, AudioBufferList* buffers) {
    auto* self = static_cast<AudioOutput*>(refCon);
    auto* left = static_cast<float*>(buffers->mBuffers[0].mData);
    auto* right = buffers->mNumberBuffers > 1 ? static_cast<float*>(buffers->mBuffers[1].mData) : left;
    self->_kit->render(left, right, static_cast<int>(frames), hostSeconds());
    if (self->_capture != nullptr) self->_capture->write(left, right, static_cast<int>(frames));
    return noErr;
  }
};

#elif __ANDROID__

/** AAudio output stream whose data callback pulls straight from the kit. */
class AudioOutput {
public:
  explicit AudioOutput(std::shared_ptr<drumkit::Kit> kit) : _kit(std::move(kit)), _left(kMaxFrames), _right(kMaxFrames) {}

  ~AudioOutput() {
    std::lock_guard lock(_mutex);
    _closed = true;
    close();
  }

  bool start() {
    std::lock_guard lock(_mutex);
    return open();
  }

private:
  static constexpr int kMaxFrames = 2048;

  std::shared_ptr<drumkit::Kit> _kit;
  std::vector<float> _left, _right;
  std::mutex _mutex;
  AAudioStream* _stream = nullptr;
  bool _closed = false;

  bool open() {
    AAudioStreamBuilder* builder = nullptr;
    if (AAudio_createStreamBuilder(&builder) != AAUDIO_OK) return false;
    AAudioStreamBuilder_setDirection(builder, AAUDIO_DIRECTION_OUTPUT);
    AAudioStreamBuilder_setPerformanceMode(builder, AAUDIO_PERFORMANCE_MODE_LOW_LATENCY);
    AAudioStreamBuilder_setFormat(builder, AAUDIO_FORMAT_PCM_FLOAT);
    AAudioStreamBuilder_setChannelCount(builder, 2);
    AAudioStreamBuilder_setSampleRate(builder, static_cast<int32_t>(_kit->sampleRate()));
    AAudioStreamBuilder_setDataCallback(builder, &AudioOutput::render, this);
    AAudioStreamBuilder_setErrorCallback(builder, &AudioOutput::failed, this);
    const aaudio_result_t opened = AAudioStreamBuilder_openStream(builder, &_stream);
    AAudioStreamBuilder_delete(builder);
    if (opened != AAUDIO_OK) {
      _stream = nullptr;
      return false;
    }
    AAudioStream_setBufferSizeInFrames(_stream, AAudioStream_getFramesPerBurst(_stream) * 2);
    return AAudioStream_requestStart(_stream) == AAUDIO_OK;
  }

  void close() {
    if (_stream == nullptr) return;
    AAudioStream_requestStop(_stream);
    AAudioStream_close(_stream);
    _stream = nullptr;
  }

  static aaudio_data_callback_result_t render(AAudioStream*, void* context, void* data, int32_t frames) {
    auto* self = static_cast<AudioOutput*>(context);
    auto* out = static_cast<float*>(data);
    for (int32_t done = 0; done < frames;) {
      const int n = std::min(kMaxFrames, static_cast<int>(frames - done));
      self->_kit->render(self->_left.data(), self->_right.data(), n, hostSeconds());
      for (int i = 0; i < n; i++) {
        *out++ = self->_left[i];
        *out++ = self->_right[i];
      }
      done += n;
    }
    return AAUDIO_CALLBACK_RESULT_CONTINUE;
  }

  /**
   * The stream ends when its device goes away, such as unplugging headphones. AAudio forbids
   * closing a stream from its own callback, so a new one is opened from another thread.
   */
  static void failed(AAudioStream*, void* context, aaudio_result_t) {
    std::thread([self = static_cast<AudioOutput*>(context)] {
      std::lock_guard lock(self->_mutex);
      if (self->_closed) return;
      self->close();
      self->open();
    }).detach();
  }
};

#else

/** No audio backend on this platform. The UI still runs; it just stays silent. */
class AudioOutput {
public:
  explicit AudioOutput(std::shared_ptr<drumkit::Kit>) {}
  bool start() { return false; }
};

#endif

HybridDrumEngine::HybridDrumEngine() : HybridObject(), _kit(std::make_shared<drumkit::Kit>(48000.0f)) {}

HybridDrumEngine::~HybridDrumEngine() {
  _output.reset();
}

bool HybridDrumEngine::start() {
  if (_output != nullptr) return true;
  auto output = std::make_unique<AudioOutput>(_kit);
  if (!output->start()) return false;
  _output = std::move(output);
  return true;
}

void HybridDrumEngine::play() { _kit->controls.playing.store(true); }
void HybridDrumEngine::stop() { _kit->controls.playing.store(false); }
bool HybridDrumEngine::getPlaying() { return _kit->controls.playing.load(); }

double HybridDrumEngine::getTempo() { return _kit->controls.tempo.load(); }
void HybridDrumEngine::setTempo(double tempo) { _kit->controls.tempo.store(static_cast<float>(std::clamp(tempo, 40.0, 240.0))); }
double HybridDrumEngine::getSwing() { return _kit->controls.swing.load(); }
void HybridDrumEngine::setSwing(double swing) { _kit->controls.swing.store(static_cast<float>(std::clamp(swing, 0.0, 1.0))); }
bool HybridDrumEngine::getSwingEighths() { return _kit->controls.swingEighths.load(); }
void HybridDrumEngine::setSwingEighths(bool swingEighths) { _kit->controls.swingEighths.store(swingEighths); }
bool HybridDrumEngine::getAcoustic() { return _kit->controls.acoustic.load(); }
void HybridDrumEngine::setAcoustic(bool acoustic) { _kit->controls.acoustic.store(acoustic); }
double HybridDrumEngine::getRoom() { return _kit->controls.room.load(); }
void HybridDrumEngine::setRoom(double room) { _kit->controls.room.store(static_cast<float>(std::clamp(room, 0.0, 1.0))); }

double HybridDrumEngine::getPosition() {
  if (!_kit->controls.playing.load()) return -1;
  return drumkit::readPosition(_kit->telemetry, hostSeconds());
}

double HybridDrumEngine::getStep() { return _kit->telemetry.step.load(); }


void HybridDrumEngine::trigger(double voice, double velocity) {
  _kit->controls.pendingTrigger[voiceIndex(voice)].store(static_cast<float>(std::clamp(velocity, 0.05, 1.0)));
}

void HybridDrumEngine::setPattern(double voice, double steps, double accents, double ghosts) {
  const int v = voiceIndex(voice);
  const auto mask = [](double bits) { return static_cast<uint32_t>(std::clamp(bits, 0.0, 4294967295.0)); };
  _kit->controls.steps[v].store(mask(steps));
  _kit->controls.accents[v].store(mask(accents));
  _kit->controls.ghosts[v].store(mask(ghosts));
}

void HybridDrumEngine::setGrid(double steps, double stepsPerBeat) {
  _kit->controls.beatSteps.store(std::clamp(static_cast<int>(stepsPerBeat), 2, 4));
  _kit->controls.length.store(std::clamp(static_cast<int>(steps), 2, drumkit::kMaxSteps));
}

void HybridDrumEngine::holdChanges() {
  if (_kit->controls.playing.load()) _kit->controls.hold.store(1);
}

void HybridDrumEngine::switchAtBar() {
  int collecting = 1;
  _kit->controls.hold.compare_exchange_strong(collecting, 2);
}

void HybridDrumEngine::setParam(double voice, double param, double value) {
  const int p = std::clamp(static_cast<int>(param), 0, drumkit::kParams - 1);
  _kit->controls.params[voiceIndex(voice)][p].store(static_cast<float>(std::clamp(value, 0.0, 1.0)));
}

std::vector<double> HybridDrumEngine::levels() {
  std::vector<double> out(drumkit::kVoices);
  for (int v = 0; v < drumkit::kVoices; v++) out[v] = _kit->telemetry.levels[v].load(std::memory_order_relaxed);
  return out;
}

} // namespace margelo::nitro::app::drumengine
