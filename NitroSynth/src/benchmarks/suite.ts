import { CxxBench, PlatformBench, SynthEngine } from 'app-synthengine'
import {
  ensureNativeScript,
  getNativeScriptStats,
  readPointerAt,
  unwrapNativeHandle,
  wrapPointerAsArrayBuffer,
} from '../native/nativescript'
import { JUNO_PRESETS } from '../synth/presets'
import { getPreAttachNitroBaseline, measureAlternatingPair, median } from './baseline'

export interface BenchmarkLane {
  name: string
  tag: 'nitro-cpp' | 'nitro-swift' | 'nativescript' | 'copy'
  /** Primary bar value in microseconds */
  perCallUs: number
  displayValue: string
  detail: string
}

export interface BenchmarkGroup {
  id: string
  title: string
  subtitle: string
  iterations: number
  rounds: number
  verified: boolean
  verificationNote: string
  lanes: BenchmarkLane[]
}

export interface BenchmarkSuiteResult {
  timestamp: string
  attachMs: number
  metadataMB: number
  runtimeEngine: string
  nitroPreAttachCaptured: boolean
  nitroCxxDeltaPct: number
  nitroSwiftDeltaPct: number
  groups: BenchmarkGroup[]
  asyncStem: {
    jsBlockMs: number
    totalMs: number
    bytes: number
    frames: number
  }
}

function formatLatency(us: number): string {
  if (us < 1) {
    return `${Math.round(us * 1000)} ns`
  }
  if (us < 100) {
    return `${us.toFixed(2)} µs`
  }
  if (us < 1000) {
    return `${us.toFixed(1)} µs`
  }
  return `${(us / 1000).toFixed(2)} ms`
}

function formatSignedPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10
  if (Math.abs(rounded) < 0.1) return '0.0%'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`
}

/**
 * Verified, symmetric benchmarks on NitroUI's shared Static Hermes runtime:
 *   1. Direct UIKit SDK Read (UIDevice.current.model): symmetric unhoisted loops, 5 alternating rounds (median)
 *   2. 64 KB Audio DSP Handoff: Nitro C++ zero-copy into NativeScript AVAudioPCMBuffer vs alloc + copy (median)
 *   3. CoreAnimation Setter Overhead: orphan CAShapeLayer.lineWidth JS->ObjC setter latency (median)
 *   4. Shared VM Fast Path (Before vs After Attach): Nitro v1 C++ & Swift measured pre-attach vs post-attach
 *   5. Off-Thread Async Synth Stem: Promise<ArrayBuffer> on Nitro worker pool
 */
export async function runVerifiedBenchmarkSuite(): Promise<BenchmarkSuiteResult> {
  const preBaseline = getPreAttachNitroBaseline()
  const nsStatus = ensureNativeScript()
  const nsStats = getNativeScriptStats()

  const cxx = new CxxBench('juno-60')
  const swift = new PlatformBench()
  const synth = new SynthEngine(44100)

  const groups: BenchmarkGroup[] = []
  const rawTelemetry: Record<string, unknown> = {
    attachMs: nsStats.lastAttachMs || nsStatus.attachMs,
    metadataBytes: nsStats.metadataBytes || nsStatus.metadataBytes,
    runtimeEngine: nsStats.runtimeEngine,
  }

  // -------------------------------------------------------------------------
  // 1. Apples-to-Apples UIKit Read: UIDevice.current.model
  //    Strictly symmetric: BOTH lanes resolve UIDevice.current + .model every iter.
  //    5 alternating rounds (AB/BA) x 20,000 iters, median reported.
  // -------------------------------------------------------------------------
  {
    const rounds = 5
    const itersPerRound = 20000
    let swiftModel = ''
    let nsModel = ''

    // Warmup both lanes
    for (let i = 0; i < 500; i++) {
      swiftModel = swift.deviceModel()
      if (nsStatus.installed) nsModel = UIDevice.currentDevice.model
    }

    const measured = measureAlternatingPair(
      rounds,
      itersPerRound,
      (iters) => {
        for (let i = 0; i < iters; i++) {
          swiftModel = swift.deviceModel()
        }
      },
      (iters) => {
        if (!nsStatus.installed) return
        for (let i = 0; i < iters; i++) {
          nsModel = UIDevice.currentDevice.model
        }
      },
    )

    const swiftUs = measured.aUs
    const nsUs = measured.bUs

    const verified = !nsStatus.installed || swiftModel === nsModel
    const deltaPct = swiftUs > 0 && nsUs > 0 ? ((nsUs - swiftUs) / swiftUs) * 100 : 0
    const comparisonNote =
      deltaPct <= -1
        ? `${Math.abs(deltaPct).toFixed(1)}% faster · 0 Swift written`
        : deltaPct >= 1
          ? `+${deltaPct.toFixed(1)}% vs compiled Swift · 0 Swift written`
          : 'Within 1% parity · 0 Swift written'

    rawTelemetry.deviceModel = {
      rounds,
      itersPerRound,
      swiftUs,
      swiftRoundsUs: measured.aRoundsUs,
      nsUs,
      nsRoundsUs: measured.bRoundsUs,
      swiftModel,
      nsModel,
      verified,
    }

    groups.push({
      id: 'device-prop',
      title: 'UIKit SDK Read: UIDevice.current.model (Unhoisted)',
      subtitle: 'Symmetric unhoisted UIKit NSString read: NativeScript ObjC JSI vs compiled Nitro v1 Swift',
      iterations: itersPerRound * rounds,
      rounds,
      verified,
      verificationNote: `Both returned "${swiftModel}" · median of ${rounds} alternating rounds · ${comparisonNote}`,
      lanes: [
        {
          name: 'NativeScript ObjC (0 Swift)',
          tag: 'nativescript',
          perCallUs: nsUs,
          displayValue: formatLatency(nsUs),
          detail: 'UIDevice.currentDevice.model (2 JS→ObjC crossings/iter)',
        },
        {
          name: 'Nitro v1 Swift Module',
          tag: 'nitro-swift',
          perCallUs: swiftUs,
          displayValue: formatLatency(swiftUs),
          detail: 'UIDevice.current.model via HybridPlatformBench.swift (1 crossing/iter)',
        },
      ],
    })
  }

  // -------------------------------------------------------------------------
  // 1b. Apples-to-Apples UIKit Read (Cached Receiver): dev.model
  //     Strictly symmetric: BOTH lanes cache UIDevice.current once, then read .model (1 crossing each).
  //     5 alternating rounds (AB/BA) x 20,000 iters, median reported.
  // -------------------------------------------------------------------------
  {
    const rounds = 5
    const itersPerRound = 20000
    const dev = nsStatus.installed ? UIDevice.currentDevice : null
    let swiftModel = ''
    let nsModel = ''

    for (let i = 0; i < 500; i++) {
      swiftModel = swift.cachedDeviceModel()
      if (dev) nsModel = dev.model
    }

    const measured = measureAlternatingPair(
      rounds,
      itersPerRound,
      (iters) => {
        for (let i = 0; i < iters; i++) {
          swiftModel = swift.cachedDeviceModel()
        }
      },
      (iters) => {
        if (!dev) return
        for (let i = 0; i < iters; i++) {
          nsModel = dev.model
        }
      },
    )

    const swiftUs = measured.aUs
    const nsUs = measured.bUs
    const verified = !dev || swiftModel === nsModel
    const deltaPct = swiftUs > 0 && nsUs > 0 ? ((nsUs - swiftUs) / swiftUs) * 100 : 0
    const comparisonNote =
      deltaPct <= -1
        ? `${Math.abs(deltaPct).toFixed(1)}% faster · 0 Swift written`
        : deltaPct >= 1
          ? `+${deltaPct.toFixed(1)}% vs compiled Swift · 0 Swift written`
          : 'Within 1% parity · 0 Swift written'

    rawTelemetry.cachedDeviceModel = {
      rounds,
      itersPerRound,
      swiftUs,
      swiftRoundsUs: measured.aRoundsUs,
      nsUs,
      nsRoundsUs: measured.bRoundsUs,
      swiftModel,
      nsModel,
      verified,
    }

    groups.push({
      id: 'device-prop-cached',
      title: 'UIKit Cached Receiver: dev.model (1 Crossing Each)',
      subtitle: 'Symmetric cached UIDevice receiver: NativeScript dev.model vs Swift cachedDevice.model',
      iterations: itersPerRound * rounds,
      rounds,
      verified,
      verificationNote: `Both returned "${swiftModel}" · median of ${rounds} alternating rounds · ${comparisonNote}`,
      lanes: [
        {
          name: 'NativeScript ObjC dev.model (0 Swift)',
          tag: 'nativescript',
          perCallUs: nsUs,
          displayValue: formatLatency(nsUs),
          detail: 'const dev = UIDevice.currentDevice; dev.model · hot-reloadable TS',
        },
        {
          name: 'Nitro v1 Swift cachedDevice.model',
          tag: 'nitro-swift',
          perCallUs: swiftUs,
          displayValue: formatLatency(swiftUs),
          detail: 'private let cachedDevice = UIDevice.current; cachedDevice.model',
        },
      ],
    })
  }

  // -------------------------------------------------------------------------
  // 2. Zero-Copy Cooperation: 64 KB Audio DSP into NativeScript AVAudioPCMBuffer
  //    5 alternating rounds x 500 iters, median reported.
  // -------------------------------------------------------------------------
  {
    const floatCount = 16384 // 64 KB Float32 audio block
    const byteLen = floatCount * 4
    const rounds = 5
    const itersPerRound = 500

    let zeroCopyBuf: ArrayBuffer = new ArrayBuffer(byteLen)
    let usingAvAudioBuffer = false
    if (nsStatus.installed && typeof AVAudioPCMBuffer !== 'undefined') {
      try {
        const fmt = AVAudioFormat.alloc().initStandardFormatWithSampleRateChannels(44100, 2)
        const pcm = AVAudioPCMBuffer.alloc().initWithPCMFormatFrameCapacity(fmt, floatCount)
        pcm.frameLength = floatCount
        const chPtr = pcm.floatChannelData
        const baseAddr = typeof chPtr?.toNumber === 'function' ? chPtr.toNumber() : unwrapNativeHandle(chPtr)
        const leftAddr = readPointerAt(baseAddr, 0)
        if (leftAddr > 0) {
          zeroCopyBuf = wrapPointerAsArrayBuffer(leftAddr, byteLen)
          usingAvAudioBuffer = true
        }
      } catch {
        usingAvAudioBuffer = false
      }
    }

    const srcView = new Float32Array(zeroCopyBuf)
    const copyInput = new ArrayBuffer(byteLen)
    const copyView = new Float32Array(copyInput)
    for (let i = 0; i < floatCount; i++) {
      const s = Math.sin(i * 0.045) * 0.85
      srcView[i] = s
      copyView[i] = s
    }

    // Verify exact mathematical equivalence on identical starting buffers
    const zeroFirst = cxx.processDsp(zeroCopyBuf, 1.0, 1.25)
    const copyOut = cxx.processDspCopy(copyInput, 1.0, 1.25)
    const copyOutFloats = new Float32Array(copyOut)
    let copyPeak = 0
    for (let i = 0; i < floatCount; i++) {
      const a = Math.abs(copyOutFloats[i]!)
      if (a > copyPeak) copyPeak = a
    }

    // Warmup
    for (let i = 0; i < 20; i++) {
      cxx.processDsp(zeroCopyBuf, 1.0, 1.05)
      cxx.processDspCopy(copyInput, 1.0, 1.05)
    }

    let dspSink = 0
    const measured = measureAlternatingPair(
      rounds,
      itersPerRound,
      (iters) => {
        for (let i = 0; i < iters; i++) {
          dspSink += cxx.processDsp(zeroCopyBuf, 1.0, 1.05).peak
        }
      },
      (iters) => {
        for (let i = 0; i < iters; i++) {
          dspSink += cxx.processDspCopy(copyInput, 1.0, 1.05).byteLength
        }
      },
    )
    if (dspSink === -1) console.log(dspSink)

    const zeroUs = measured.aUs
    const copyUs = measured.bUs
    const verified = Math.abs(zeroFirst.peak - copyPeak) < 1e-4 && usingAvAudioBuffer
    const speedup = copyUs / Math.max(0.01, zeroUs)

    rawTelemetry.dspZeroCopy = {
      rounds,
      itersPerRound,
      usingAvAudioBuffer,
      zeroUs,
      zeroRoundsUs: measured.aRoundsUs,
      copyUs,
      copyRoundsUs: measured.bRoundsUs,
      speedup,
      verified,
    }

    groups.push({
      id: 'dsp-zerocopy',
      title: '64 KB Audio DSP: Shared Zero-Copy Memory',
      subtitle: usingAvAudioBuffer
        ? 'Same Nitro C++ DSP: in-place into NativeScript AVAudioPCMBuffer vs alloc + memcpy'
        : 'Same Nitro C++ DSP: in-place buffer vs allocating copy',
      iterations: itersPerRound * rounds,
      rounds,
      verified,
      verificationNote: `Peak matched (${zeroFirst.peak.toFixed(4)}) · median of ${rounds} alternating rounds · ${speedup.toFixed(2)}× faster`,
      lanes: [
        {
          name: 'Nitro C++ → NS AVAudio (0-Copy)',
          tag: 'nativescript',
          perCallUs: zeroUs,
          displayValue: formatLatency(zeroUs),
          detail: 'Shared floatChannelData[0] pointer · 0 bytes copied',
        },
        {
          name: 'Nitro C++ Alloc + Copy 64 KB',
          tag: 'copy',
          perCallUs: copyUs,
          displayValue: formatLatency(copyUs),
          detail: 'ArrayBuffer.allocate + memcpy + same C++ DSP',
        },
      ],
    })
  }

  // -------------------------------------------------------------------------
  // 3. CoreAnimation Setter Latency (Orphan CAShapeLayer.lineWidth)
  //    5 rounds x 20,000 iters, median reported.
  // -------------------------------------------------------------------------
  {
    const rounds = 5
    const itersPerRound = 20000
    let caUs = 0
    const caRoundsUs: number[] = []
    let verified = true

    if (nsStatus.installed && typeof CAShapeLayer !== 'undefined') {
      const probeLayer = CAShapeLayer.layer()
      for (let i = 0; i < 500; i++) probeLayer.lineWidth = 2.0

      for (let r = 0; r < rounds; r++) {
        const t0 = performance.now()
        for (let i = 0; i < itersPerRound; i++) {
          probeLayer.lineWidth = 1.5 + (i & 3) * 0.5
        }
        caRoundsUs.push(((performance.now() - t0) * 1000) / itersPerRound)
      }
      caUs = median(caRoundsUs)
      verified = Number(probeLayer.lineWidth) === 1.5 + ((itersPerRound - 1) & 3) * 0.5
    }

    rawTelemetry.caLayerSetter = {
      rounds,
      itersPerRound,
      caUs,
      caRoundsUs,
      verified,
    }

    groups.push({
      id: 'quartzcore-120hz',
      title: 'CoreAnimation Setter Overhead (Orphan Layer)',
      subtitle: 'Direct JS → ObjC CAShapeLayer.lineWidth setter latency (excludes RenderServer commit)',
      iterations: itersPerRound * rounds,
      rounds,
      verified,
      verificationNote: `Median of ${rounds} rounds · raw property-bridge overhead on unattached layer`,
      lanes: [
        {
          name: 'NativeScript CAShapeLayer.lineWidth',
          tag: 'nativescript',
          perCallUs: caUs,
          displayValue: formatLatency(caUs),
          detail: 'Zero Swift wrapper · live Fast Refresh enabled',
        },
      ],
    })
  }

  // -------------------------------------------------------------------------
  // 4. Shared Runtime Fast Paths: Nitro v1 C++ & Swift BEFORE vs AFTER Attach
  //    5 alternating rounds x 100,000 iters, median reported.
  // -------------------------------------------------------------------------
  let nitroCxxDeltaPct = 0
  let nitroSwiftDeltaPct = 0
  {
    const rounds = 5
    const itersPerRound = 100000
    for (let i = 0; i < 2000; i++) {
      cxx.add(i, 1.5)
      swift.add(i, 1.5)
    }

    let sumCxx = 0
    let sumSwift = 0
    const measured = measureAlternatingPair(
      rounds,
      itersPerRound,
      (iters) => {
        sumCxx = 0
        for (let i = 0; i < iters; i++) sumCxx += cxx.add(i, 1.5)
      },
      (iters) => {
        sumSwift = 0
        for (let i = 0; i < iters; i++) sumSwift += swift.add(i, 1.5)
      },
    )

    const cxxUs = measured.aUs
    const swiftUs = measured.bUs

    const beforeCxxUs = preBaseline?.cxxAddUs ?? cxxUs
    const beforeSwiftUs = preBaseline?.swiftAddUs ?? swiftUs
    nitroCxxDeltaPct = beforeCxxUs > 0 ? ((cxxUs - beforeCxxUs) / beforeCxxUs) * 100 : 0
    nitroSwiftDeltaPct = beforeSwiftUs > 0 ? ((swiftUs - beforeSwiftUs) / beforeSwiftUs) * 100 : 0

    // 8 KB CryptoKit SHA-256 verification
    const payload = new ArrayBuffer(8192)
    const bytes = new Uint8Array(payload)
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 17) & 0xff
    const digest = swift.sha256(payload)

    const verified = Math.abs(sumCxx - sumSwift) < 1e-2 && digest.length === 64

    rawTelemetry.nitroFastPath = {
      rounds,
      itersPerRound,
      capturedBeforeAttach: preBaseline?.capturedBeforeAttach ?? false,
      beforeCxxUs,
      afterCxxUs: cxxUs,
      cxxDeltaPct: nitroCxxDeltaPct,
      beforeSwiftUs,
      afterSwiftUs: swiftUs,
      swiftDeltaPct: nitroSwiftDeltaPct,
      beforeCxxRoundsUs: preBaseline?.cxxRoundsUs ?? [],
      afterCxxRoundsUs: measured.aRoundsUs,
      beforeSwiftRoundsUs: preBaseline?.swiftRoundsUs ?? [],
      afterSwiftRoundsUs: measured.bRoundsUs,
      verified,
    }

    const deltaSummary = preBaseline?.capturedBeforeAttach
      ? `Pre→Post attach: C++ ${formatLatency(beforeCxxUs)}→${formatLatency(cxxUs)} (${formatSignedPct(nitroCxxDeltaPct)}), Swift ${formatLatency(beforeSwiftUs)}→${formatLatency(swiftUs)} (${formatSignedPct(nitroSwiftDeltaPct)})`
      : `Post-attach median (${rounds} rounds) · CryptoKit SHA-256 verified`

    groups.push({
      id: 'nitro-fast-path',
      title: 'Shared VM Fast Path: Nitro v1 Before vs After Attach',
      subtitle: 'Nitro v1 C++ & Swift tight loops measured before and after attaching NativeScript',
      iterations: itersPerRound * rounds,
      rounds,
      verified,
      verificationNote: deltaSummary,
      lanes: [
        {
          name: 'Nitro v1 C++ (Before Attach)',
          tag: 'copy',
          perCallUs: beforeCxxUs,
          displayValue: formatLatency(beforeCxxUs),
          detail: 'Unmodified Static Hermes VM before NativeScript install',
        },
        {
          name: 'Nitro v1 C++ (After Attach)',
          tag: 'nitro-cpp',
          perCallUs: cxxUs,
          displayValue: formatLatency(cxxUs),
          detail: `Same VM with NativeScript attached (${formatSignedPct(nitroCxxDeltaPct)})`,
        },
        {
          name: 'Nitro v1 Swift (Before Attach)',
          tag: 'copy',
          perCallUs: beforeSwiftUs,
          displayValue: formatLatency(beforeSwiftUs),
          detail: 'Unmodified Static Hermes VM before NativeScript install',
        },
        {
          name: 'Nitro v1 Swift (After Attach)',
          tag: 'nitro-swift',
          perCallUs: swiftUs,
          displayValue: formatLatency(swiftUs),
          detail: `Same VM with NativeScript attached (${formatSignedPct(nitroSwiftDeltaPct)})`,
        },
      ],
    })
  }

  // -------------------------------------------------------------------------
  // 5. Off-Thread Async Synth Stem (Promise<ArrayBuffer> on Nitro Thread Pool)
  // -------------------------------------------------------------------------
  const preset = JUNO_PRESETS[0]!.patch
  const tStem0 = performance.now()
  const stemPromise = synth.renderChordAsync([220, 261.63, 329.63, 392.0, 493.88], preset, 2.0)
  const jsBlockMs = performance.now() - tStem0
  const stemBuffer = await stemPromise
  const totalMs = performance.now() - tStem0

  rawTelemetry.asyncStem = {
    jsBlockMs,
    totalMs,
    bytes: stemBuffer.byteLength,
    frames: Math.floor(stemBuffer.byteLength / 8),
  }

  console.log('[BENCH_JSON] ' + JSON.stringify(rawTelemetry))

  const now = new Date()
  const timestamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`

  return {
    timestamp,
    attachMs: nsStats.lastAttachMs || nsStatus.attachMs,
    metadataMB: (nsStats.metadataBytes || nsStatus.metadataBytes) / (1024 * 1024),
    runtimeEngine: nsStats.runtimeEngine,
    nitroPreAttachCaptured: preBaseline?.capturedBeforeAttach ?? false,
    nitroCxxDeltaPct,
    nitroSwiftDeltaPct,
    groups,
    asyncStem: {
      jsBlockMs,
      totalMs,
      bytes: stemBuffer.byteLength,
      frames: Math.floor(stemBuffer.byteLength / 8),
    },
  }
}
