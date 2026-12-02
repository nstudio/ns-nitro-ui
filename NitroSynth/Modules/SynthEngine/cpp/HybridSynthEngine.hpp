#pragma once

#include <SynthEngine/HybridSynthEngineSpec.hpp>
#include <string>
#include <vector>

namespace margelo::nitro::app::synthengine {

class HybridSynthEngine final : public HybridSynthEngineSpec {
public:
  explicit HybridSynthEngine(double sampleRate);
  ~HybridSynthEngine() override = default;

  static std::vector<std::string> getPresetNames();
  double getSampleRate() override;

  SynthRenderStats renderVoiceInto(const ArrayBuffer& leftChannel,
                                   const ArrayBuffer& rightChannel,
                                   double frequencyHz,
                                   const JunoPatch& patch,
                                   double durationSec) override;

  SynthRenderStats renderChordInto(const ArrayBuffer& leftChannel,
                                   const ArrayBuffer& rightChannel,
                                   const std::vector<double>& frequencies,
                                   const JunoPatch& patch,
                                   double durationSec) override;

  Promise<ArrayBuffer> renderChordAsync(const std::vector<double>& frequencies,
                                        const JunoPatch& patch,
                                        double durationSec) override;

  std::vector<double> sampleOscilloscope(double timeSec,
                                         double frequencyHz,
                                         const JunoPatch& patch,
                                         double points) override;

private:
  double _sampleRate;
};

} // namespace margelo::nitro::app::synthengine
