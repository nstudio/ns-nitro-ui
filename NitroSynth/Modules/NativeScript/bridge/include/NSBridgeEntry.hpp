#pragma once

#include <cstddef>
#include <cstdint>
#include <jsi/jsi.h>

namespace margelo::nitro::app::nativescript {

struct NSInstallStatus {
  bool installed = false;
  bool alreadyInstalled = false;
  double attachMs = 0.0;
  size_t metadataBytes = 0;
  const char* errorMessage = nullptr;
};

NSInstallStatus nsBridgeInstall(facebook::jsi::Runtime& runtime);
void* nsBridgeUnwrapNativeObject(facebook::jsi::Runtime& runtime, const facebook::jsi::Value& value);
bool nsBridgeIsInstalled();
double nsBridgeLastAttachMs();
size_t nsBridgeMetadataBytes();

} // namespace margelo::nitro::app::nativescript
