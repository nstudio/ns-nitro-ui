import { Android, iOS, type HybridObject } from 'nitro-core'

export interface JunoPatch {
  lfoRate: number
  lfoDepth: number
  sawLevel: number
  pulseLevel: number
  subLevel: number
  pwm: number
  hpf: number
  vcfFreq: number
  vcfRes: number
  vcfEnv: number
  drive: number
  attack: number
  decay: number
  sustain: number
  release: number
  chorusMode: number
}

export interface SynthRenderStats {
  frames: number
  peakLeft: number
  peakRight: number
  rms: number
  renderUs: number
  waveform: number[]
}

export interface DspResult {
  peak: number
  rms: number
}

@iOS({
  language: 'c++',
  implementation: {
    className: 'HybridSynthEngine',
    include: '"HybridSynthEngine.hpp"',
  },
})
@Android({
  language: 'c++',
  implementation: {
    className: 'HybridSynthEngine',
    include: '"HybridSynthEngine.hpp"',
  },
})
export declare class SynthEngine extends HybridObject {
  public constructor(sampleRate: number)

  static readonly presetNames: string[]
  readonly sampleRate: number

  /** Renders a stereo Juno-60 voice zero-copy directly into AVAudioPCMBuffer channel buffers. */
  renderVoiceInto(
    leftChannel: ArrayBuffer,
    rightChannel: ArrayBuffer,
    frequencyHz: number,
    patch: JunoPatch,
    durationSec: number,
  ): SynthRenderStats

  /** Renders a polyphonic stereo Juno-60 chord zero-copy directly into AVAudioPCMBuffer channel buffers. */
  renderChordInto(
    leftChannel: ArrayBuffer,
    rightChannel: ArrayBuffer,
    frequencies: number[],
    patch: JunoPatch,
    durationSec: number,
  ): SynthRenderStats

  /** Synthesizes a stereo Juno-60 chord off-thread on Nitro's worker pool, returning interleaved Float32 PCM. */
  renderChordAsync(
    frequencies: number[],
    patch: JunoPatch,
    durationSec: number,
  ): Promise<ArrayBuffer>

  /** Fast harmonic waveform sampler for real-time 120fps oscilloscope HUD. */
  sampleOscilloscope(
    timeSec: number,
    frequencyHz: number,
    patch: JunoPatch,
    points: number,
  ): number[]
}
export * from '#nitro/SynthEngine'

@iOS({
  language: 'c++',
  implementation: {
    className: 'HybridCxxBench',
    include: '"HybridCxxBench.hpp"',
  },
})
@Android({
  language: 'c++',
  implementation: {
    className: 'HybridCxxBench',
    include: '"HybridCxxBench.hpp"',
  },
})
export declare class CxxBench extends HybridObject {
  public constructor(tag: string)
  static addStatic(a: number, b: number): number

  readonly tag: string
  add(a: number, b: number): number
  formatRecord(label: string, score: number, index: number): string
  /** In-place zero-copy soft-clip + resonant low-pass filter on Float32 samples. */
  processDsp(samples: ArrayBuffer, gain: number, drive: number): DspResult
  /** Allocating/copying variant of processDsp for zero-copy comparison. */
  processDspCopy(samples: ArrayBuffer, gain: number, drive: number): ArrayBuffer
}
export * from '#nitro/CxxBench'

@iOS({ language: 'swift', implementation: { className: 'HybridPlatformBench' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridPlatformBench' } })
export declare class PlatformBench extends HybridObject {
  public constructor()
  static addStatic(a: number, b: number): number

  add(a: number, b: number): number
  formatRecord(label: string, score: number, index: number): string
  sha256(data: ArrayBuffer): string
  sha256String(input: string): string
  deviceModel(): string
  cachedDeviceModel(): string
}
export * from '#nitro/PlatformBench'
