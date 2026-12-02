// Non-ARC Objective-C++ translation unit that embeds NativeScript's JSI ObjC bridge
// directly inside NitroUI's existing Static Hermes jsi::Runtime.

#include "../vendor/ns-objc/NativeScript/ffi/objc/hermes/NativeApiJsi.mm"
#include "NSBridgeEntry.hpp"

#include <chrono>
#include <cstring>
#include <mutex>
#include <string>
#include <sys/stat.h>

extern "C" const char* ns_nitroui_metadata_path(void);

namespace margelo::nitro::app::nativescript {

namespace {

struct NitroUIMainScheduler final : ::nativescript::NativeApiJsiScheduler {
  void invokeOnJS(std::function<void()> task) override {
    post(std::move(task));
  }
  void invokeOnUI(std::function<void()> task) override {
    post(std::move(task));
  }
  static void post(std::function<void()> task) {
    if ([NSThread isMainThread]) {
      task();
      return;
    }
    auto* held = new std::function<void()>(std::move(task));
    dispatch_async_f(dispatch_get_main_queue(), held, [](void* raw) {
      auto* fn = static_cast<std::function<void()>*>(raw);
      (*fn)();
      delete fn;
    });
  }
};

std::mutex gStateMutex;
facebook::jsi::Runtime* gInstalledRuntime = nullptr;
double gLastAttachMs = 0.0;
size_t gMetadataBytes = 0;
std::string gLastError;

} // namespace

NSInstallStatus nsBridgeInstall(facebook::jsi::Runtime& runtime) {
  std::lock_guard<std::mutex> lock(gStateMutex);

  if (gInstalledRuntime == &runtime) {
    return NSInstallStatus{
        .installed = true,
        .alreadyInstalled = true,
        .attachMs = gLastAttachMs,
        .metadataBytes = gMetadataBytes,
        .errorMessage = nullptr,
    };
  }

  const char* metadataPath = ns_nitroui_metadata_path();
  if (metadataPath == nullptr || metadataPath[0] == '\0') {
    gLastError = "NativeScript metadata resource (metadata-ios-sim.nsmd) not found in Bundle.module.";
    return NSInstallStatus{
        .installed = false,
        .alreadyInstalled = false,
        .attachMs = 0.0,
        .metadataBytes = 0,
        .errorMessage = gLastError.c_str(),
    };
  }

  struct stat st {};
  if (stat(metadataPath, &st) == 0 && st.st_size > 0) {
    gMetadataBytes = static_cast<size_t>(st.st_size);
  }

  const auto t0 = std::chrono::steady_clock::now();
  try {
    ::nativescript::NativeApiJsiConfig config{};
    config.metadataPath = metadataPath;
    config.globalName = "__nativeScriptNativeApi";
    config.scheduler = std::make_shared<NitroUIMainScheduler>();
    config.installGlobalSymbols = true;
    config.indexRuntimePointers = true;

    ::nativescript::InstallNativeApiJSI(runtime, config);

    const auto t1 = std::chrono::steady_clock::now();
    gLastAttachMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
    gInstalledRuntime = &runtime;
    gLastError.clear();

    return NSInstallStatus{
        .installed = true,
        .alreadyInstalled = false,
        .attachMs = gLastAttachMs,
        .metadataBytes = gMetadataBytes,
        .errorMessage = nullptr,
    };
  } catch (const std::exception& e) {
    gLastError = e.what();
    return NSInstallStatus{
        .installed = false,
        .alreadyInstalled = false,
        .attachMs = 0.0,
        .metadataBytes = gMetadataBytes,
        .errorMessage = gLastError.c_str(),
    };
  } catch (...) {
    gLastError = "Unknown native exception while installing NativeScript JSI runtime.";
    return NSInstallStatus{
        .installed = false,
        .alreadyInstalled = false,
        .attachMs = 0.0,
        .metadataBytes = gMetadataBytes,
        .errorMessage = gLastError.c_str(),
    };
  }
}

void* nsBridgeUnwrapNativeObject(facebook::jsi::Runtime& runtime, const facebook::jsi::Value& value) {
  return ::nativescript::NativeScriptUnwrapNativeObject(runtime, value);
}

bool nsBridgeIsInstalled() {
  std::lock_guard<std::mutex> lock(gStateMutex);
  return gInstalledRuntime != nullptr;
}

double nsBridgeLastAttachMs() {
  std::lock_guard<std::mutex> lock(gStateMutex);
  return gLastAttachMs;
}

size_t nsBridgeMetadataBytes() {
  std::lock_guard<std::mutex> lock(gStateMutex);
  return gMetadataBytes;
}

} // namespace margelo::nitro::app::nativescript
