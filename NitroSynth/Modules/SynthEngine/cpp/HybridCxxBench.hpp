#pragma once

#include <SynthEngine/HybridCxxBenchSpec.hpp>
#include <string>

namespace margelo::nitro::app::synthengine {

class HybridCxxBench final : public HybridCxxBenchSpec {
public:
  explicit HybridCxxBench(const std::string& tag);
  ~HybridCxxBench() override = default;

  static double addStatic(double a, double b);

  std::string getTag() override;
  double add(double a, double b) override;
  std::string formatRecord(const std::string& label, double score, double index) override;
  DspResult processDsp(const ArrayBuffer& samples, double gain, double drive) override;
  ArrayBuffer processDspCopy(const ArrayBuffer& samples,
                             double gain,
                             double drive) override;

private:
  std::string _tag;
};

} // namespace margelo::nitro::app::synthengine
