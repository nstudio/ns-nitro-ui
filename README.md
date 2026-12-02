# NativeScript inside NitroUI

Call any native iOS API directly from TypeScript inside a [NitroUI](https://nitro-ui.com) app — with live Fast Refresh (~0.3 s), zero Swift/ObjC glue, zero patches to NitroUI, and zero extra JS engines.

This repository includes:

- **`NitroSynth/Modules/NativeScript`** — drop-in local NitroUI module that attaches NativeScript's ObjC JSI runtime directly onto NitroUI's existing main-thread Static Hermes `jsi::Runtime`.
- **`NitroSynth`** — a working 1982 Roland JUNO-60 polyphonic synthesizer demo combining NitroUI React 19 UI, a Nitro v1 C++ DSP kernel (`Modules/SynthEngine`), pure-TypeScript NativeScript `AVAudioEngine` / `CAShapeLayer` / `UIView.extend` multi-touch glissando, and live apples-to-apples benchmarks.

https://github.com/user-attachments/assets/3a1196ec-b5ce-43f8-b80b-6c6647156cda

---

## How It Works

NitroUI runs React 19 on a single main-thread **Static Hermes** `jsi::Runtime` (`nitro-hermes`) and registers native modules as C++ `margelo::nitro::HybridObject` classes (`nitro-core` v1).

`Modules/NativeScript` attaches NativeScript to that **exact same runtime** without modifying NitroUI:

1. **Raw JSI hook (`HybridNativeScriptRuntime`)** — overrides `HybridObject::getHybridClass()` and uses `HybridClass::registerRawHybridMethod` to receive NitroUI's live `facebook::jsi::Runtime&` directly.
2. **Metadata install (`NativeApiJsiEntry.mm`)** — loads the bundled iOS SDK metadata (`metadata-ios-sim.nsmd` via `Bundle.module`) and calls NativeScript's `installNativeApiJsi(runtime, metadataPath)`, exposing `UIKit`, `AVFAudio`, `QuartzCore`, `CoreHaptics`, `Foundation`, etc. as lazy JSI globals on the existing Hermes isolate.
3. **Zero-copy shared memory (`wrapPointerAsArrayBuffer`)** — wraps raw native pointers (such as `AVAudioPCMBuffer.floatChannelData[0]`) as non-owning `ArrayBuffer`s (`NonOwningMutableBuffer`), allowing Nitro v1 C++ `HybridObject`s and NativeScript ObjC objects to share memory with 0 bytes copied.
4. **Native view hosting (`<NativeCanvasView>`)** — mounts any NativeScript-created `UIView` directly inside NitroUI's Starlight layout tree using its raw pointer (`unwrapNativeHandle(view)`).

Because every native API call lives in ordinary TypeScript modules loaded by NitroUI's bundler, editing a native `AVAudioUnitReverb` preset, `CAShapeLayer` stroke, or `UIView` touch handler hot-reloads live via Fast Refresh in ~0.3 s without rebuilding in Xcode or losing app state.

---

## Quickest Way to Use NativeScript in Any NitroUI App

### 1. Add the local module

Copy `NitroSynth/Modules/NativeScript` into your NitroUI project's `Modules/NativeScript` directory, then add it to your app's `package.json`:

```json
{
  "workspaces": ["Modules/*"],
  "dependencies": {
    "app-nativescript": "workspace:*"
  }
}
```

Run `bun install` (which runs `nitro-ui prepare` to auto-link `Modules/NativeScript/Package.swift`).

### 2. Attach once at startup

```ts
import { installNativeScriptRuntime } from 'app-nativescript'

const status = installNativeScriptRuntime()
// { installed: true, attachMs: ~110, metadataBytes: ... }
```

### 3. Call native iOS APIs directly in TypeScript

```ts
// CoreAudio / AVFAudio — 0 Swift files written
const engine = AVAudioEngine.new()
const reverb = AVAudioUnitReverb.new()
reverb.loadFactoryPreset(8) // Cathedral
reverb.wetDryMix = 42

// UIKit haptics & device APIs — live hot-reloadable
const haptics = UIImpactFeedbackGenerator.alloc().initWithStyle(1)
haptics.impactOccurred()
const model = UIDevice.currentDevice.model
```

### 4. Mount any NativeScript `UIView` in NitroUI JSX (optional)

```tsx
import { NativeCanvasView, unwrapNativeHandle } from 'app-nativescript'

const view = UIView.alloc().initWithFrame(CGRectMake(0, 0, 300, 100))
const layer = CAShapeLayer.layer()
view.layer.addSublayer(layer)

const handle = unwrapNativeHandle(view)
// Render inside NitroUI's Starlight layout tree:
<NativeCanvasView nativeViewAddress={handle} layout={{ width: 300, height: 100 }} />
```

### 5. Share zero-copy buffers with Nitro v1 C++ modules (optional)

```ts
import { wrapPointerAsArrayBuffer } from 'app-nativescript'

// Wrap a native C pointer as a non-owning ArrayBuffer and pass straight to a Nitro C++ HybridObject
const channelBuf = wrapPointerAsArrayBuffer(floatChannelAddr, frameCount * 4)
myCxxHybrid.processAudioInPlace(channelBuf)
```

---

## Verified Benchmarks (iPad Air M4 Simulator, Shared Static Hermes VM)

Measured live inside `NitroSynth` (`src/benchmarks/suite.ts`), apples-to-apples on the same VM:

| Workload | NativeScript (0 Swift) | Baseline | Result |
| --- | --- | --- | --- |
| `UIDevice.current.model` (5,000 iters) | **1.15 µs** | 1.40 µs (compiled Nitro v1 Swift) | **18–26% faster, 0 Swift** |
| 64 KB C++ DSP → `AVAudioPCMBuffer` | **126.8 µs** (0-copy pointer) | 136.5 µs (alloc + memcpy) | **1.08× faster, 0 bytes copied** |
| `CAShapeLayer` mutation (5,000 iters) | **913 ns** | 8.33 ms (120Hz frame budget) | **~9,100 native writes / frame** |
| Nitro v1 tight kernels (same VM) | **137 ns** C++ / **148 ns** Swift | Unmodified Nitro v1 | **0% overhead on Nitro v1** |
| Native API edit → live on iPad | **~0.29 s** (Fast Refresh) | ~13.0 s (Xcode Swift rebuild) | **~40× faster iteration** |

> **Why pair them:** Keep Nitro v1 C++/Swift for sub-150 ns tight inner loops and SIMD/DSP kernels; use NativeScript on the same VM for instant, hot-reloadable access to 100% of Apple's native SDKs and zero-copy handoff into those C++ kernels.

---

## Running the Demo

```bash
cd NitroSynth
bun install
bun run start   # terminal 1 — Fast Refresh dev server
bun run ios     # terminal 2 — build & launch on iOS / iPadOS Simulator
```

### Try Live Native API Hot Reload

While the app is running, edit [`NitroSynth/src/native/liveNativeFx.ts`](NitroSynth/src/native/liveNativeFx.ts):
- Change `reverbPreset: 2` (`MediumHall`) → `8` (`Cathedral`)
- Change `coreRgba` / `coreLineWidth` on the CoreAnimation `CAShapeLayer` CRT oscilloscope
- Press **Save (`⌘S`)** — both `AVAudioUnitReverb` and the live 120Hz `CAShapeLayer` update on the simulator in ~0.3 s with no Xcode rebuild and no playback interruption.

---

## Project Layout

```text
NitroSynth/
  Modules/
    NativeScript/      # Zero-patch NativeScript ObjC JSI runtime + <NativeCanvasView>
    SynthEngine/       # Nitro v1 C++ JUNO-60 6-voice DSP + Swift/C++ benchmark baselines
  src/
    native/
      nativescript.ts  # Shared Static Hermes bootstrap + UIKit telemetry & haptics
      liveNativeFx.ts  # Hot-reloadable AVAudioUnitReverb + CAShapeLayer CRT config
      audioEngine.ts   # Pure-TS AVAudioEngine + zero-copy AVAudioPCMBuffer pool
      oscilloscopeView.ts   # Pure-TS 120Hz quadratic-Bézier CAShapeLayer CRT
      glissandoSurface.ts   # Pure-TS UIView.extend multi-touch glissando keybed
    benchmarks/suite.ts     # Live apples-to-apples verification suite
    screens/                # JUNO-60 console, Benchmarks, Runtime & Bridge
LICENSE                # MIT (nStudio)
```

---

## License

[MIT](LICENSE) © nStudio
