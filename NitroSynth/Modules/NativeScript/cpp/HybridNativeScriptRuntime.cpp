#include "HybridNativeScriptRuntime.hpp"

#include <cstdint>
#include <memory>
#include <stdexcept>

#ifdef __APPLE__
#include "NSBridgeEntry.hpp"
#endif

namespace margelo::nitro::app::nativescript {

namespace {

/**
 * Non-owning jsi::MutableBuffer exposing a raw native memory region (e.g. an
 * AVAudioPCMBuffer channel buffer) directly to JavaScript and Nitro C++ with zero copies.
 */
class NonOwningMutableBuffer final : public facebook::jsi::MutableBuffer {
public:
  NonOwningMutableBuffer(uint8_t* ptr, size_t byteLength) : _ptr(ptr), _byteLength(byteLength) {}

  size_t size() const override {
    return _byteLength;
  }

  uint8_t* data() override {
    return _ptr;
  }

private:
  uint8_t* _ptr;
  size_t _byteLength;
};

} // namespace

const std::shared_ptr<const HybridClass>& HybridNativeScriptRuntime::Class::get() {
  static const auto hybridClass = HybridClass::create<Class>([](HybridClass& clazz) {
    clazz.registerRawHybridMethod("installRuntime", 0, &HybridNativeScriptRuntime::installRuntimeRaw);
    clazz.registerRawHybridMethod("unwrapNativeHandle", 1, &HybridNativeScriptRuntime::unwrapNativeHandleRaw);
    clazz.registerRawHybridMethod("wrapPointerAsArrayBuffer", 2, &HybridNativeScriptRuntime::wrapPointerAsArrayBufferRaw);
    clazz.registerRawHybridMethod("readPointerAt", 2, &HybridNativeScriptRuntime::readPointerAtRaw);
  });
  return hybridClass;
}

bool HybridNativeScriptRuntime::getIsInstalled() {
#ifdef __APPLE__
  return nsBridgeIsInstalled();
#else
  return false;
#endif
}

double HybridNativeScriptRuntime::getLastAttachMs() {
#ifdef __APPLE__
  return nsBridgeLastAttachMs();
#else
  return 0.0;
#endif
}

double HybridNativeScriptRuntime::getMetadataBytes() {
#ifdef __APPLE__
  return static_cast<double>(nsBridgeMetadataBytes());
#else
  return 0.0;
#endif
}

std::string HybridNativeScriptRuntime::getRuntimeEngine() {
#ifdef __APPLE__
  return "Static Hermes (NitroUI Shared) + NativeScript ObjC JSI";
#else
  return "Static Hermes (NitroUI Shared) + Android JNI (Pending)";
#endif
}

facebook::jsi::Value HybridNativeScriptRuntime::installRuntimeRaw(
    facebook::jsi::Runtime& runtime,
    const facebook::jsi::Value&,
    const facebook::jsi::Value*,
    size_t) {
#ifdef __APPLE__
  const NSInstallStatus status = nsBridgeInstall(runtime);
  facebook::jsi::Object result(runtime);
  result.setProperty(runtime, "installed", status.installed);
  result.setProperty(runtime, "alreadyInstalled", status.alreadyInstalled);
  result.setProperty(runtime, "attachMs", status.attachMs);
  result.setProperty(runtime, "metadataBytes", static_cast<double>(status.metadataBytes));
  result.setProperty(runtime, "engine",
                     facebook::jsi::String::createFromUtf8(runtime, getRuntimeEngine()));
  if (status.errorMessage != nullptr) {
    result.setProperty(runtime, "error",
                       facebook::jsi::String::createFromUtf8(runtime, status.errorMessage));
  }
  return result;
#else
  facebook::jsi::Object result(runtime);
  result.setProperty(runtime, "installed", false);
  result.setProperty(runtime, "alreadyInstalled", false);
  result.setProperty(runtime, "attachMs", 0.0);
  result.setProperty(runtime, "metadataBytes", 0.0);
  result.setProperty(runtime, "engine",
                     facebook::jsi::String::createFromUtf8(runtime, getRuntimeEngine()));
  result.setProperty(
      runtime, "error",
      facebook::jsi::String::createFromUtf8(
          runtime, "Android NativeScript JNI attachment is structured for next phase (ffi/jni/jsi)."));
  return result;
#endif
}

facebook::jsi::Value HybridNativeScriptRuntime::unwrapNativeHandleRaw(
    facebook::jsi::Runtime& runtime,
    const facebook::jsi::Value&,
    const facebook::jsi::Value* args,
    size_t count) {
  if (count < 1) {
    return facebook::jsi::Value(0.0);
  }
#ifdef __APPLE__
  void* ptr = nsBridgeUnwrapNativeObject(runtime, args[0]);
  return facebook::jsi::Value(static_cast<double>(reinterpret_cast<uintptr_t>(ptr)));
#else
  (void)args;
  return facebook::jsi::Value(0.0);
#endif
}

facebook::jsi::Value HybridNativeScriptRuntime::wrapPointerAsArrayBufferRaw(
    facebook::jsi::Runtime& runtime,
    const facebook::jsi::Value&,
    const facebook::jsi::Value* args,
    size_t count) {
  if (count < 2 || !args[0].isNumber() || !args[1].isNumber()) {
    throw facebook::jsi::JSError(runtime,
                                 "wrapPointerAsArrayBuffer(address, byteLength) expects two numbers.");
  }
  const uintptr_t address = static_cast<uintptr_t>(args[0].asNumber());
  const size_t byteLength = static_cast<size_t>(args[1].asNumber());
  if (address == 0 || byteLength == 0) {
    throw facebook::jsi::JSError(runtime, "wrapPointerAsArrayBuffer: non-zero address and byteLength required.");
  }
  auto mutableBuf = std::make_shared<NonOwningMutableBuffer>(reinterpret_cast<uint8_t*>(address), byteLength);
  return facebook::jsi::ArrayBuffer(runtime, std::move(mutableBuf));
}

facebook::jsi::Value HybridNativeScriptRuntime::readPointerAtRaw(
    facebook::jsi::Runtime& runtime,
    const facebook::jsi::Value&,
    const facebook::jsi::Value* args,
    size_t count) {
  if (count < 2 || !args[0].isNumber() || !args[1].isNumber()) {
    throw facebook::jsi::JSError(runtime, "readPointerAt(pointerAddress, index) expects two numbers.");
  }
  const uintptr_t base = static_cast<uintptr_t>(args[0].asNumber());
  const size_t index = static_cast<size_t>(args[1].asNumber());
  if (base == 0) {
    return facebook::jsi::Value(0.0);
  }
  const auto* table = reinterpret_cast<const uintptr_t*>(base);
  return facebook::jsi::Value(static_cast<double>(table[index]));
}

} // namespace margelo::nitro::app::nativescript
