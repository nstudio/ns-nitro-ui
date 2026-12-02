#pragma once

#include <NativeScript/HybridNativeScriptRuntimeSpec.hpp>
#include <jsi/jsi.h>
#include <string>

namespace margelo::nitro::app::nativescript {

class HybridNativeScriptRuntime final : public HybridNativeScriptRuntimeSpec {
public:
  struct Class {
    using Base = HybridNativeScriptRuntimeSpec::Class;
    static constexpr const char* name = "NativeScriptRuntime";
    static const std::shared_ptr<const HybridClass>& get();
  };

public:
  HybridNativeScriptRuntime() = default;
  ~HybridNativeScriptRuntime() override = default;

  bool getIsInstalled() override;
  double getLastAttachMs() override;
  double getMetadataBytes() override;
  std::string getRuntimeEngine() override;

  // Raw JSI methods receiving NitroUI's live Static Hermes jsi::Runtime& directly
  facebook::jsi::Value installRuntimeRaw(facebook::jsi::Runtime& runtime,
                                         const facebook::jsi::Value& thisArg,
                                         const facebook::jsi::Value* args,
                                         size_t count);
  facebook::jsi::Value unwrapNativeHandleRaw(facebook::jsi::Runtime& runtime,
                                             const facebook::jsi::Value& thisArg,
                                             const facebook::jsi::Value* args,
                                             size_t count);
  facebook::jsi::Value wrapPointerAsArrayBufferRaw(facebook::jsi::Runtime& runtime,
                                                   const facebook::jsi::Value& thisArg,
                                                   const facebook::jsi::Value* args,
                                                   size_t count);
  facebook::jsi::Value readPointerAtRaw(facebook::jsi::Runtime& runtime,
                                        const facebook::jsi::Value& thisArg,
                                        const facebook::jsi::Value* args,
                                        size_t count);

protected:
  const std::shared_ptr<const HybridClass>& getHybridClass() override {
    return Class::get();
  }
};

} // namespace margelo::nitro::app::nativescript
