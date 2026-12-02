import { SynthEngine, type JunoPatch, type SynthRenderStats } from 'app-synthengine'
import { applyLiveNativeReverb, NATIVE_AUDIO_FX } from './liveNativeFx'
import {
  ensureNativeScript,
  readPointerAt,
  triggerHaptic,
  unwrapNativeHandle,
  wrapPointerAsArrayBuffer,
} from './nativescript'

const SAMPLE_RATE = 44100
const MAX_DURATION_SEC = 2.0
const MAX_FRAMES = Math.ceil(SAMPLE_RATE * MAX_DURATION_SEC)
const VOICE_POOL_SIZE = 6

export type ReverbHallPreset = 'mediumHall' | 'largeHall' | 'cathedral' | 'plate'

// AVAudioUnitReverbPreset raw enum values on Apple platforms:
// 2 = MediumHall, 4 = LargeHall, 8 = Cathedral, 11 = Plate
const REVERB_PRESET_ENUM: Record<ReverbHallPreset, number> = {
  mediumHall: 2,
  largeHall: 4,
  cathedral: 8,
  plate: 11,
}

// Fast Refresh live-editable default studio reverb preset!
// Change 'mediumHall' -> 'cathedral' or 'plate' and save during the X demo!
export const LIVE_STUDIO_REVERB_PRESET: ReverbHallPreset = 'mediumHall'

interface VoiceSlot {
  player: any
  pcmBuffer: any
  leftView: ArrayBuffer
  rightView: ArrayBuffer
}

export interface AudioPlaybackTelemetry {
  frames: number
  renderUs: number
  peak: number
  rms: number
  waveform: number[]
  zeroCopy: boolean
  activeReverbPreset: ReverbHallPreset
}

/**
 * Pure-TypeScript NativeScript AVFoundation audio engine with zero-copy
 * Nitro v1 C++ SynthEngine PCM rendering directly into AVAudioPCMBuffer memory.
 *
 * ZERO Swift audio module was written for this class.
 */
class JunoAudioController {
  private synth: SynthEngine | null = null
  private engine: any = null
  private reverb: any = null
  private slots: VoiceSlot[] = []
  private nextSlot = 0
  private initialized = false
  private currentReverbPreset: ReverbHallPreset = LIVE_STUDIO_REVERB_PRESET
  private currentReverbWet = 28

  private ensureInitialized(): boolean {
    if (this.initialized) {
      return true
    }

    const ns = ensureNativeScript()
    if (!this.synth) {
      this.synth = new SynthEngine(SAMPLE_RATE)
    }
    if (!ns.installed || typeof AVAudioEngine === 'undefined') {
      return false
    }

    try {
      // Configure iOS audio session for immediate low-latency playback
      const session = AVAudioSession.sharedInstance()
      const errRef = new interop.Reference<unknown>()
      session.setCategoryModeOptionsError('AVAudioSessionCategoryPlayback', 'AVAudioSessionModeDefault', 1, errRef)
      session.setActiveError(true, errRef)

      const engine = AVAudioEngine.new()
      const synthMixer = AVAudioMixerNode.new()
      const reverb = AVAudioUnitReverb.new()
      reverb.loadFactoryPreset(REVERB_PRESET_ENUM[this.currentReverbPreset])
      reverb.wetDryMix = this.currentReverbWet

      const format = AVAudioFormat.alloc().initStandardFormatWithSampleRateChannels(SAMPLE_RATE, 2)
      engine.attachNode(synthMixer)
      engine.attachNode(reverb)
      engine.connectToFormat(synthMixer, reverb, format)
      engine.connectToFormat(reverb, engine.mainMixerNode, format)

      const slots: VoiceSlot[] = []
      const byteLen = MAX_FRAMES * 4

      for (let i = 0; i < VOICE_POOL_SIZE; i++) {
        const player = AVAudioPlayerNode.new()
        engine.attachNode(player)
        engine.connectToFormat(player, synthMixer, format)

        const pcmBuffer = AVAudioPCMBuffer.alloc().initWithPCMFormatFrameCapacity(format, MAX_FRAMES)
        pcmBuffer.frameLength = MAX_FRAMES

        // Extract raw float** floatChannelData -> channel 0 & channel 1 pointers
        // and wrap them as zero-copy jsi::ArrayBuffers for Nitro C++!
        const chDataPtr = pcmBuffer.floatChannelData
        const baseAddr = typeof chDataPtr?.toNumber === 'function'
          ? chDataPtr.toNumber()
          : unwrapNativeHandle(chDataPtr)
        const leftAddr = readPointerAt(baseAddr, 0)
        const rightAddr = readPointerAt(baseAddr, 1)

        const leftView = wrapPointerAsArrayBuffer(leftAddr, byteLen)
        const rightView = wrapPointerAsArrayBuffer(rightAddr, byteLen)

        slots.push({ player, pcmBuffer, leftView, rightView })
      }

      const startErr = new interop.Reference<unknown>()
      const started = engine.startAndReturnError(startErr)
      if (!started) {
        console.warn('[JunoAudio] AVAudioEngine failed to start')
      }

      for (const slot of slots) {
        slot.player.play()
      }

      this.engine = engine
      this.reverb = reverb
      this.slots = slots
      this.initialized = true
      return true
    } catch (e) {
      console.error('[JunoAudio] Init failed:', e)
      return false
    }
  }

  getSynth(): SynthEngine {
    if (!this.synth) {
      this.synth = new SynthEngine(SAMPLE_RATE)
    }
    return this.synth
  }

  setReverbWet(wetPercent: number): void {
    this.currentReverbWet = Math.max(0, Math.min(100, wetPercent))
    if (this.reverb) {
      this.reverb.wetDryMix = Math.max(0, Math.min(100, this.currentReverbWet + NATIVE_AUDIO_FX.reverbWetBoost))
    }
  }

  /** Re-applies live hot-reloaded NativeScript AVAudioUnitReverb settings without restarting audio. */
  syncLiveNativeReverb(): string {
    if (this.reverb) {
      applyLiveNativeReverb(this.reverb, this.currentReverbWet)
    }
    return NATIVE_AUDIO_FX.reverbName
  }

  setReverbPreset(preset: ReverbHallPreset): void {
    this.currentReverbPreset = preset
    if (this.reverb) {
      this.reverb.loadFactoryPreset(REVERB_PRESET_ENUM[preset])
    }
  }

  getReverbPreset(): ReverbHallPreset {
    return this.currentReverbPreset
  }

  getZeroCopyStatus(): boolean {
    return this.ensureInitialized()
  }

  playFrequencies(
    frequencies: number[],
    patch: JunoPatch,
    durationSec = 1.15,
    haptic: 'key' | 'pad' | 'none' = 'key',
  ): AudioPlaybackTelemetry {
    if (haptic !== 'none') {
      triggerHaptic(haptic)
    }

    const ready = this.ensureInitialized()
    const synth = this.getSynth()
    const clampedDur = Math.max(0.12, Math.min(MAX_DURATION_SEC, durationSec))

    if (!ready || this.slots.length === 0) {
      // Fallback synthesis into JS ArrayBuffers if audio hardware is unavailable
      const frames = Math.ceil(SAMPLE_RATE * clampedDur)
      const fallbackL = new ArrayBuffer(frames * 4)
      const fallbackR = new ArrayBuffer(frames * 4)
      const stats = frequencies.length === 1
        ? synth.renderVoiceInto(fallbackL, fallbackR, frequencies[0]!, patch, clampedDur)
        : synth.renderChordInto(fallbackL, fallbackR, frequencies, patch, clampedDur)
      return {
        frames: stats.frames,
        renderUs: stats.renderUs,
        peak: Math.max(stats.peakLeft, stats.peakRight),
        rms: stats.rms,
        waveform: stats.waveform,
        zeroCopy: false,
        activeReverbPreset: this.currentReverbPreset,
      }
    }

    const slot = this.slots[this.nextSlot % this.slots.length]!
    this.nextSlot = (this.nextSlot + 1) % this.slots.length

    // Keep reverb synced with Fast Refresh constant if changed
    if (this.reverb && this.engine && !this.engine.running) {
      try {
        const errRef = new interop.Reference<unknown>()
        this.engine.startAndReturnError(errRef)
        slot.player.play()
      } catch {
        // ignore
      }
    }

    // ZERO-COPY: Nitro v1 C++ writes directly into NativeScript's AVAudioPCMBuffer channels!
    const stats: SynthRenderStats = frequencies.length === 1
      ? synth.renderVoiceInto(slot.leftView, slot.rightView, frequencies[0]!, patch, clampedDur)
      : synth.renderChordInto(slot.leftView, slot.rightView, frequencies, patch, clampedDur)

    slot.pcmBuffer.frameLength = Math.max(64, Math.min(MAX_FRAMES, Math.floor(stats.frames)))

    // AVAudioPlayerNodeBufferInterrupts = 1 << 1 = 2 (instant retrigger on same voice slot)
    slot.player.scheduleBufferAtTimeOptionsCompletionHandler(slot.pcmBuffer, null, 2, null)
    if (!slot.player.playing) {
      slot.player.play()
    }

    return {
      frames: stats.frames,
      renderUs: stats.renderUs,
      peak: Math.max(stats.peakLeft, stats.peakRight),
      rms: stats.rms,
      waveform: stats.waveform,
      zeroCopy: true,
      activeReverbPreset: this.currentReverbPreset,
    }
  }

  /** Plays an off-thread synthesized interleaved stereo ArrayBuffer from Nitro's thread pool. */
  async renderAndPlayAsyncStem(
    frequencies: number[],
    patch: JunoPatch,
    durationSec = 1.6,
  ): Promise<{ jsBlockMs: number; totalMs: number; bytes: number; waveform: number[] }> {
    const synth = this.getSynth()
    const t0 = performance.now()
    const promise = synth.renderChordAsync(frequencies, patch, durationSec)
    const jsBlockMs = performance.now() - t0
    const interleaved = await promise
    const totalMs = performance.now() - t0

    const floats = new Float32Array(interleaved)
    const frames = Math.min(MAX_FRAMES, Math.floor(floats.length / 2))

    if (this.ensureInitialized() && this.slots.length > 0 && frames > 64) {
      const slot = this.slots[this.nextSlot % this.slots.length]!
      this.nextSlot = (this.nextSlot + 1) % this.slots.length
      const dstL = new Float32Array(slot.leftView, 0, frames)
      const dstR = new Float32Array(slot.rightView, 0, frames)
      for (let i = 0; i < frames; i++) {
        dstL[i] = floats[i * 2]!
        dstR[i] = floats[i * 2 + 1]!
      }
      slot.pcmBuffer.frameLength = frames
      slot.player.scheduleBufferAtTimeOptionsCompletionHandler(slot.pcmBuffer, null, 2, null)
      if (!slot.player.playing) {
        slot.player.play()
      }
    }

    const preview: number[] = []
    const start = Math.min(frames - 1, Math.floor(SAMPLE_RATE * 0.04))
    const span = Math.min(frames - start, Math.floor(SAMPLE_RATE * 0.036))
    for (let i = 0; i < 64; i++) {
      const idx = Math.min(frames - 1, start + Math.floor((i * Math.max(1, span)) / 64))
      preview.push(floats[idx * 2] ?? 0)
    }

    return { jsBlockMs, totalMs, bytes: interleaved.byteLength, waveform: preview }
  }
}

export const junoAudio = new JunoAudioController()
