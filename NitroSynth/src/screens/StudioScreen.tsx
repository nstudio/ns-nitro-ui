import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NativeCanvasView } from 'app-nativescript'
import type { JunoPatch } from 'app-synthengine'
import { Text, useRootContext, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { JunoButton, type JunoKeycapVariant } from '../components/JunoButton'
import { JunoFader } from '../components/JunoFader'
import { JunoKeyboard } from '../components/JunoKeyboard'
import { NStudioActionBarMark } from '../components/NStudioActionBarMark'
import { junoAudio } from '../native/audioEngine'
import { NATIVE_AUDIO_FX, NATIVE_SCOPE_FX } from '../native/liveNativeFx'
import { ensureNativeScript, triggerHaptic } from '../native/nativescript'
import { NativeOscilloscopeController } from '../native/oscilloscopeView'
import {
  AXEL_F_SEQUENCE,
  AXEL_F_STEP_MS,
  AXEL_F_STEPS,
  buildJunoChord,
  JUNO_PRESETS,
  midiToFreq,
} from '../synth/presets'
import { HARDWARE } from '../theme/hardware'

type RackTab = 'vcf' | 'dco' | 'env' | 'fx'

// Authentic 1982 Roland JUNO-60 silkscreened bank button palette
const BANK_VARIANTS: JunoKeycapVariant[] = ['cream', 'cream', 'cobalt', 'ochre', 'vermilion']

/**
 * Classic Roland JUNO-60 silkscreened module bay with crisp colored header bar
 * and matte charcoal-slate faceplate.
 */
function ModuleBay({
  title,
  accentColor,
  children,
  flex,
}: {
  title: string
  accentColor: string
  children: React.ReactNode
  flex?: number
}) {
  return (
    <View
      layout={{
        borderWidth: 1,
        flex,
        paddingHorizontal: 9,
        paddingTop: 7,
        paddingBottom: 9,
      }}
      style={{
        background: HARDWARE.panelSurface,
        cornerRadius: 4,
        borderColor: HARDWARE.rule,
      }}
    >
      {/* Classic Roland flat silkscreen header bar */}
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <View layout={{ width: 16, height: 3 }} style={{ background: accentColor, cornerRadius: 1 }} />
        <Text fontSize={11} fontWeight="bold" color={HARDWARE.ink}>
          {title}
        </Text>
        <View layout={{ flex: 1, height: 1 }} style={{ background: HARDWARE.ruleStrong }} />
      </View>
      {children}
    </View>
  )
}

export function StudioScreen() {
  const safeArea = useSafeAreaInsets()
  const rootController = useRootContext()

  const [viewport, setViewport] = useState(() => {
    ensureNativeScript()
    try {
      const b = (globalThis as any).UIScreen?.mainScreen?.bounds
      if (b?.size?.width > 0 && b?.size?.height > 0) {
        return { width: Number(b.size.width), height: Number(b.size.height) }
      }
    } catch {
      // fallback
    }
    return { width: 402, height: 874 }
  })

  const [presetIndex, setPresetIndex] = useState(0)
  const [patch, setPatch] = useState<JunoPatch>(() => ({ ...JUNO_PRESETS[0]!.patch }))
  const [reverbWet, setReverbWet] = useState(JUNO_PRESETS[0]!.reverbWet)
  const [octaveOffset, setOctaveOffset] = useState(0)
  const [chordMode, setChordMode] = useState(false)
  const [arpRunning, setArpRunning] = useState(true)
  const [rackTab, setRackTab] = useState<RackTab>('vcf')
  const [activeMidis, setActiveMidis] = useState<Set<number>>(() => new Set())
  const [lastNoteLabel, setLastNoteLabel] = useState('A3')
  const [telemetry, setTelemetry] = useState({
    renderUs: 140,
    zeroCopy: true,
    attachMs: 0,
  })
  const [hotReloadTick, setHotReloadTick] = useState(0)

  const patchRef = useRef(patch)
  const chordModeRef = useRef(chordMode)
  const lastFreqRef = useRef(220)
  const energyRef = useRef(0.32)
  const recentWaveRef = useRef<number[] | null>(null)
  const waveTimestampRef = useRef(0)
  const scopeRef = useRef<NativeOscilloscopeController | null>(null)
  const [scopeHandle, setScopeHandle] = useState(0)

  patchRef.current = patch
  chordModeRef.current = chordMode

  useEffect(() => {
    const sub = rootController.addOnSizeChangedListener((size) => {
      if (size.width > 0 && size.height > 0) {
        setViewport({ width: size.width, height: size.height })
      }
    })
    return () => sub.remove()
  }, [rootController])

  useEffect(() => {
    const install = ensureNativeScript()
    const zeroCopy = junoAudio.getZeroCopyStatus()
    setTelemetry((prev) => ({
      ...prev,
      attachMs: install.attachMs,
      zeroCopy,
    }))

    const ctrl = new NativeOscilloscopeController()
    scopeRef.current = ctrl
    setScopeHandle(ctrl.getViewHandle())

    return () => {
      ctrl.dispose()
      scopeRef.current = null
    }
  }, [])

  // Live Native Hot-Reload sync: mutates live AVAudioUnitReverb & CoreAnimation CAShapeLayer on save
  useEffect(() => {
    junoAudio.syncLiveNativeReverb()
    scopeRef.current?.syncLiveStyle()
    setHotReloadTick((n) => n + 1)
  }, [
    NATIVE_AUDIO_FX.reverbPreset,
    NATIVE_AUDIO_FX.reverbWetBoost,
    NATIVE_SCOPE_FX.traceHex,
    NATIVE_SCOPE_FX.coreLineWidth,
    NATIVE_SCOPE_FX.shadowRadius,
  ])

  // Liquid-smooth 60/120fps phase-continuous Tektronix CRT oscilloscope loop (zero static-snapshot stalls)
  useEffect(() => {
    let rafId = 0
    const N = 48
    const TWO_PI = Math.PI * 2
    const smoothSamples = new Array<number>(N).fill(0)
    let phase = 0
    let chorusPhase = 0
    let smoothFreq = lastFreqRef.current
    let smoothEnergy = 0.28
    let lastNow = performance.now()

    const tick = () => {
      const now = performance.now()
      const dt = Math.min(0.05, Math.max(0.004, (now - lastNow) / 1000))
      lastNow = now

      const p = patchRef.current
      // Continuous exponential glide on frequency & beam energy (no hard jumps between notes)
      const freqAlpha = 1 - Math.exp(-dt * 10)
      smoothFreq += (lastFreqRef.current - smoothFreq) * freqAlpha

      const targetEnergy = energyRef.current
      const energyRate = targetEnergy > smoothEnergy ? 24 : 5.5
      smoothEnergy += (targetEnergy - smoothEnergy) * (1 - Math.exp(-dt * energyRate))
      energyRef.current = Math.max(0.24, energyRef.current * Math.exp(-dt * 3.8))

      // Continuous phase integration (C1-smooth even when pitch jumps an octave)
      const octNorm = Math.max(0, Math.min(3.5, Math.log2(Math.max(55, smoothFreq) / 110)))
      phase += dt * (1.05 + octNorm * 0.42)
      chorusPhase += dt * (p.chorusMode === 2 ? 4.4 : p.chorusMode === 1 ? 2.6 : 1.1)

      const cycles = 2.1 + octNorm * 0.55
      const harm = 0.22 + Math.max(0, Math.min(1, p.vcfFreq)) * 0.78
      const resAmt = Math.max(0, Math.min(0.92, p.vcfRes)) * 0.36
      const gain = 1.0 + Math.max(0, Math.min(1, p.drive)) * 1.65
      const wobble = p.chorusMode > 0 ? 0.14 * Math.sin(chorusPhase) : 0
      const sampleAlpha = 1 - Math.exp(-dt * 26)

      for (let i = 0; i < N; i++) {
        const u = i / (N - 1)
        const ph = (u * cycles + phase + wobble) * TWO_PI
        const saw =
          p.sawLevel *
          (0.60 * Math.sin(ph) + 0.26 * harm * Math.sin(2 * ph) + 0.12 * harm * Math.sin(3 * ph))
        const pulse = p.pulseLevel * 0.46 * Math.tanh(2.2 * Math.sin(ph + p.pwm * 1.4))
        const sub = p.subLevel * 0.38 * Math.sin(ph * 0.5)
        const ring = resAmt * Math.sin(ph * (2.6 + p.vcfFreq * 3.6))
        const window = 0.18 + 0.82 * Math.sin(u * Math.PI)
        const raw = Math.tanh((saw + pulse + sub + ring) * gain) * window
        smoothSamples[i] = (smoothSamples[i] ?? 0) + (raw - (smoothSamples[i] ?? 0)) * sampleAlpha
      }

      scopeRef.current?.renderSamples(smoothSamples, smoothEnergy)
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [])

  const updatePatch = useCallback(<K extends keyof JunoPatch>(key: K, value: JunoPatch[K]) => {
    setPatch((prev) => ({ ...prev, [key]: value }))
  }, [])

  const selectPreset = useCallback((idx: number) => {
    const preset = JUNO_PRESETS[idx]
    if (!preset) return
    setPresetIndex(idx)
    setPatch({ ...preset.patch })
    setReverbWet(preset.reverbWet)
    junoAudio.setReverbWet(preset.reverbWet)
    triggerHaptic('pad')
  }, [])

  const releaseNote = useCallback((midi: number) => {
    setActiveMidis((prev) => {
      if (!prev.has(midi)) return prev
      const next = new Set(prev)
      next.delete(midi)
      return next
    })
  }, [])

  const playNote = useCallback(
    (midi: number, noteName: string, isSeq = false, extraFreqs?: number[], seqDuration?: number) => {
      const baseFreqs =
        extraFreqs && extraFreqs.length > 0
          ? [midiToFreq(midi), ...extraFreqs]
          : chordModeRef.current && !isSeq
            ? buildJunoChord(midi)
            : [midiToFreq(midi)]
      const duration = seqDuration ?? (isSeq ? 0.28 : chordModeRef.current ? 1.45 : 1.05)
      const result = junoAudio.playFrequencies(baseFreqs, patchRef.current, duration, isSeq ? 'none' : 'key')

      lastFreqRef.current = baseFreqs[0] ?? 220
      energyRef.current = Math.min(1.05, Math.max(0.75, result.peak * 1.15))
      if (result.waveform.length > 0) {
        recentWaveRef.current = result.waveform
        waveTimestampRef.current = performance.now()
      }

      setLastNoteLabel(chordModeRef.current && !isSeq ? `${noteName}9` : noteName)
      setTelemetry((prev) => ({
        ...prev,
        renderUs: result.renderUs,
        zeroCopy: result.zeroCopy,
      }))

      setActiveMidis((prev) => {
        const next = new Set(prev)
        next.add(midi)
        return next
      })
      if (isSeq) {
        setTimeout(() => {
          setActiveMidis((prev) => {
            if (!prev.has(midi)) return prev
            const next = new Set(prev)
            next.delete(midi)
            return next
          })
        }, Math.max(95, Math.round(duration * 650)))
      }
    },
    [],
  )

  // Live 1984 "Axel F" (Harold Faltermeyer, F minor, 118 BPM) Roland JUNO-60 Sequencer
  useEffect(() => {
    if (!arpRunning) return
    const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    const stepMap = new Map(AXEL_F_SEQUENCE.map((ev) => [ev.step, ev]))
    let step = 0
    const fire = () => {
      const ev = stepMap.get(step % AXEL_F_STEPS)
      if (ev) {
        const midi = ev.midi + octaveOffset * 12
        const name = `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`
        const extra = ev.bassMidi !== undefined ? [midiToFreq(ev.bassMidi + octaveOffset * 12)] : undefined
        playNote(midi, name, true, extra, ev.durationSec)
      }
      step = (step + 1) % AXEL_F_STEPS
    }
    fire()
    const timer = setInterval(fire, AXEL_F_STEP_MS)
    return () => clearInterval(timer)
  }, [arpRunning, octaveOffset, playNote])

  const triggerAsyncDemoChord = useCallback(async () => {
    triggerHaptic('pad')
    const rootMidi = 57 + octaveOffset * 12
    const freqs = buildJunoChord(rootMidi)
    const res = await junoAudio.renderAndPlayAsyncStem(freqs, patchRef.current, 1.8)
    lastFreqRef.current = freqs[0] ?? 220
    energyRef.current = 1.0
    if (res.waveform.length > 0) {
      recentWaveRef.current = res.waveform
      waveTimestampRef.current = performance.now()
    }
    setLastNoteLabel('Am9')
    setTelemetry((prev) => ({ ...prev, renderUs: res.jsBlockMs * 1000 }))
  }, [octaveOffset])

  const isWide = viewport.width >= 700
  const isLandscapePad = isWide && viewport.width > viewport.height
  const isPortraitPad = isWide && !isLandscapePad
  const currentPreset = JUNO_PRESETS[presetIndex] ?? JUNO_PRESETS[0]!

  const woodCheekW = isWide ? 24 : 9
  const chassisPadX = isWide ? 20 : 10
  const perfBayW = isWide ? 156 : 0
  const keyboardWidth = Math.max(
    240,
    viewport.width - woodCheekW * 2 - chassisPadX * 2 - perfBayW - (isWide ? 14 : 0),
  )
  const whiteKeyCount = isWide ? 15 : 8
  const startMidi = (isWide ? 48 : 60) + octaveOffset * 12
  const faderHeight = isWide ? (isLandscapePad ? 154 : 240) : 110
  const keyboardHeight = isWide ? (isLandscapePad ? 220 : 320) : 150
  const scopeWidth = isLandscapePad ? 520 : 360
  const scopeHeight = isPortraitPad ? 136 : isLandscapePad ? 98 : 68

  const specReadout = useMemo(() => {
    const msStr = (telemetry.renderUs / 1000).toFixed(2)
    return `44.1 kHz  ·  ${telemetry.zeroCopy ? '0-COPY PCM' : 'PCM'}  ·  ${msStr} ms  ·  ${NATIVE_AUDIO_FX.reverbName}`
  }, [telemetry, hotReloadTick])

  const lfoModule = (
    <ModuleBay title="LFO" accentColor={HARDWARE.cobalt} flex={isWide ? 1 : undefined}>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-around', gap: 4 }}>
        <JunoFader
          label="RATE"
          capAccent="cobalt"
          height={faderHeight}
          value={(patch.lfoRate - 0.2) / 11.8}
          displayValue={`${patch.lfoRate.toFixed(1)}`}
          onChange={(v) => updatePatch('lfoRate', 0.2 + v * 11.8)}
        />
        <JunoFader
          label="TRIG"
          height={faderHeight}
          value={patch.lfoDepth}
          displayValue={`${Math.round(patch.lfoDepth * 100)}`}
          onChange={(v) => updatePatch('lfoDepth', v)}
        />
      </View>
    </ModuleBay>
  )

  const dcoModule = (
    <ModuleBay title="DCO" accentColor={HARDWARE.cobalt} flex={isWide ? 2.1 : undefined}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 6 }}>
        <View layout={{ gap: 8, alignItems: 'center' }}>
          <JunoButton
            label="SAW"
            compact
            variant="cobalt"
            active={patch.sawLevel > 0.1}
            onPress={() => updatePatch('sawLevel', patch.sawLevel > 0.1 ? 0 : 0.9)}
          />
          <JunoButton
            label="PLS"
            compact
            variant="cobalt"
            active={patch.pulseLevel > 0.1}
            onPress={() => updatePatch('pulseLevel', patch.pulseLevel > 0.1 ? 0 : 0.8)}
          />
          <JunoButton
            label="SUB"
            compact
            variant="cream"
            active={patch.subLevel > 0.1}
            onPress={() => updatePatch('subLevel', patch.subLevel > 0.1 ? 0 : 0.75)}
          />
        </View>
        <JunoFader
          label="PWM"
          height={faderHeight}
          value={(patch.pwm - 0.1) / 0.8}
          displayValue={`${Math.round(patch.pwm * 100)}`}
          onChange={(v) => updatePatch('pwm', 0.1 + v * 0.8)}
        />
        <JunoFader
          label="SUB"
          height={faderHeight}
          value={patch.subLevel}
          displayValue={`${Math.round(patch.subLevel * 100)}`}
          onChange={(v) => updatePatch('subLevel', v)}
        />
      </View>
    </ModuleBay>
  )

  const vcfModule = (
    <ModuleBay title="HPF · VCF" accentColor={HARDWARE.vermilion} flex={isWide ? 2.4 : undefined}>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-around', gap: 4 }}>
        <JunoFader
          label="HPF"
          height={faderHeight}
          value={patch.hpf}
          displayValue={`${Math.round(patch.hpf * 3)}`}
          onChange={(v) => updatePatch('hpf', v)}
        />
        <JunoFader
          label="FREQ"
          capAccent="vermilion"
          height={faderHeight}
          value={patch.vcfFreq}
          displayValue={`${Math.round(95 * Math.pow(135, patch.vcfFreq))}`}
          onChange={(v) => updatePatch('vcfFreq', v)}
        />
        <JunoFader
          label="RES"
          capAccent="vermilion"
          height={faderHeight}
          value={patch.vcfRes / 0.94}
          displayValue={`${Math.round(patch.vcfRes * 100)}`}
          onChange={(v) => updatePatch('vcfRes', v * 0.94)}
        />
        <JunoFader
          label="ENV"
          height={faderHeight}
          value={patch.vcfEnv}
          displayValue={`${Math.round(patch.vcfEnv * 100)}`}
          onChange={(v) => updatePatch('vcfEnv', v)}
        />
      </View>
    </ModuleBay>
  )

  const envModule = (
    <ModuleBay title="VCA · ENV" accentColor={HARDWARE.cobalt} flex={isWide ? 2.2 : undefined}>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-around', gap: 4 }}>
        <JunoFader
          label="A"
          height={faderHeight}
          value={Math.min(1, patch.attack / 0.8)}
          displayValue={`${Math.round(patch.attack * 1000)}`}
          onChange={(v) => updatePatch('attack', 0.003 + v * 0.797)}
        />
        <JunoFader
          label="D"
          height={faderHeight}
          value={Math.min(1, patch.decay / 1.5)}
          displayValue={`${Math.round(patch.decay * 100)}`}
          onChange={(v) => updatePatch('decay', 0.02 + v * 1.48)}
        />
        <JunoFader
          label="S"
          height={faderHeight}
          value={patch.sustain}
          displayValue={`${Math.round(patch.sustain * 100)}`}
          onChange={(v) => updatePatch('sustain', v)}
        />
        <JunoFader
          label="R"
          height={faderHeight}
          value={Math.min(1, patch.release / 1.6)}
          displayValue={`${Math.round(patch.release * 100)}`}
          onChange={(v) => updatePatch('release', 0.04 + v * 1.56)}
        />
      </View>
    </ModuleBay>
  )

  const fxModule = (
    <ModuleBay title="CHORUS · SPACE" accentColor={HARDWARE.vermilion} flex={isWide ? 1.9 : undefined}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 6 }}>
        <View layout={{ gap: 8 }}>
          <JunoButton
            label="OFF"
            compact
            variant="slate"
            active={patch.chorusMode === 0}
            onPress={() => updatePatch('chorusMode', 0)}
          />
          <JunoButton
            label="I"
            compact
            variant="ochre"
            active={patch.chorusMode === 1}
            onPress={() => updatePatch('chorusMode', 1)}
          />
          <JunoButton
            label="II"
            compact
            variant="vermilion"
            active={patch.chorusMode === 2}
            onPress={() => updatePatch('chorusMode', 2)}
          />
        </View>
        <JunoFader
          label="DRV"
          height={faderHeight}
          value={patch.drive}
          displayValue={`${Math.round(patch.drive * 100)}`}
          onChange={(v) => updatePatch('drive', v)}
        />
        <JunoFader
          label="VERB"
          capAccent="cobalt"
          height={faderHeight}
          value={reverbWet / 100}
          displayValue={`${Math.round(reverbWet)}`}
          onChange={(v) => {
            const pct = Math.round(v * 100)
            setReverbWet(pct)
            junoAudio.setReverbWet(pct)
          }}
        />
      </View>
    </ModuleBay>
  )

  return (
    <View
      layout={{
        flex: 1,
        paddingTop: safeArea.top,
        paddingBottom: Math.max(10, safeArea.bottom),
        paddingHorizontal: woodCheekW,
      }}
      style={{
        background: {
          type: 'linear-gradient',
          colors: [HARDWARE.walnutMid, HARDWARE.walnutLight, HARDWARE.walnutMid, HARDWARE.walnutDark],
          start: { x: 0, y: 0 },
          end: { x: 1, y: 1 },
        },
      }}
    >
      {/* Main Anodized Matte-Slate JUNO-60 Chassis seated flush inside the walnut wood cabinet */}
      <View
        layout={{
          borderWidth: 1,
          flex: 1,
          paddingHorizontal: chassisPadX,
          paddingTop: isWide ? 14 : 10,
          paddingBottom: isWide ? 12 : 8,
          justifyContent: 'space-between',
          gap: isWide ? 14 : 10,
        }}
        style={{
          background: {
            type: 'linear-gradient',
            colors: [HARDWARE.chassisTop, HARDWARE.chassisBg, HARDWARE.chassisBottom],
            start: { x: 0.5, y: 0 },
            end: { x: 0.5, y: 1 },
          },
          cornerRadius: isWide ? 8 : 6,
          borderColor: 'rgba(18, 10, 6, 0.85)',
          boxShadow: [
            { offsetX: 0, offsetY: 4, blurRadius: 14, color: 'rgba(0,0,0,0.65)' },
          ],
        }}
      >
        {/* TOP SILKSCREEN BAND: Roland Twin Color Rule + Wordmark + Patch LED + Tektronix CRT */}
        <View layout={{ gap: isWide ? 12 : 10 }}>
          {/* Iconic 1982 Roland Cobalt + Vermilion Top Trim Rule */}
          <View layout={{ flexDirection: 'row', height: 3, width: '100%' }}>
            <View layout={{ flex: 3, height: 3 }} style={{ background: HARDWARE.cobalt }} />
            <View layout={{ flex: 1, height: 3 }} style={{ background: HARDWARE.vermilion }} />
          </View>

          {/* Header Row */}
          <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <View layout={{ gap: 4 }}>
              <View layout={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                <Text fontSize={isWide ? 30 : 22} fontWeight="bold" color={HARDWARE.ink}>
                  JUNO-60
                </Text>
                <Text fontSize={isWide ? 13 : 10} fontWeight="semibold" color={HARDWARE.inkMuted}>
                  PROGRAMMABLE POLYPHONIC
                </Text>
              </View>
              <Text fontSize={isWide ? 12 : 10} fontWeight="semibold" color={HARDWARE.inkMuted}>
                {`${currentPreset.ledCode}  ${currentPreset.name}  ·  ${lastNoteLabel}`}
              </Text>
            </View>

            {/* Right: Recessed Smoked-Acrylic Patch LED + Large Wide CRT on iPad Landscape */}
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View
                layout={{
                  borderWidth: 1,
                  width: isWide ? 74 : 58,
                  height: isWide ? 54 : 42,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
                style={{
                  background: HARDWARE.ledBezel,
                  cornerRadius: 4,
                  borderColor: HARDWARE.ruleStrong,
                }}
              >
                <Text fontSize={isWide ? 30 : 22} fontWeight="bold" color={HARDWARE.ledRed}>
                  {currentPreset.ledCode}
                </Text>
              </View>

              {isWide && !isPortraitPad && (
                <View
                  layout={{ borderWidth: 1, width: scopeWidth, height: scopeHeight, overflow: 'hidden' }}
                  style={{
                    background: '#0A100C',
                    cornerRadius: 5,
                    borderColor: HARDWARE.ruleStrong,
                  }}
                >
                  <NativeCanvasView
                    nativeViewAddress={scopeHandle}
                    layout={{ width: scopeWidth, height: scopeHeight }}
                  />
                  <View
                    isUserInteractionEnabled={false}
                    layout={{
                      position: 'absolute',
                      bottom: 5,
                      left: 10,
                      right: 10,
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text fontSize={10} fontWeight="semibold" color="rgba(232, 229, 220, 0.55)">
                      CRT MONITOR · 120Hz
                    </Text>
                    <Text fontSize={10} fontWeight="bold" color="rgba(232, 229, 220, 0.80)">
                      {NATIVE_SCOPE_FX.label}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* Full-Width Recessed Tektronix CRT Monitor on iPhone & iPad Portrait */}
          {(!isWide || isPortraitPad) && (
            <View
              layout={{ borderWidth: 1, width: '100%', height: scopeHeight, overflow: 'hidden' }}
              style={{
                background: '#0A100C',
                cornerRadius: 4,
                borderColor: HARDWARE.ruleStrong,
              }}
            >
              <NativeCanvasView
                nativeViewAddress={scopeHandle}
                layout={{ width: '100%', height: scopeHeight }}
              />
              <View
                isUserInteractionEnabled={false}
                layout={{
                  position: 'absolute',
                  bottom: 5,
                  left: 9,
                  right: 9,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                }}
              >
                <Text fontSize={8} fontWeight="medium" color="rgba(232, 229, 220, 0.48)">
                  CRT MONITOR · 120Hz
                </Text>
                <Text fontSize={8} fontWeight="semibold" color="rgba(232, 229, 220, 0.68)">
                  {NATIVE_SCOPE_FX.label}
                </Text>
              </View>
            </View>
          )}

          {/* Authentic Roland Patch Memory Keycap Bank (Cream / Cobalt / Ochre / Vermilion) */}
          <View
            layout={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <View layout={{ flexDirection: 'row', gap: isWide ? 8 : 6 }}>
              {JUNO_PRESETS.map((p, i) => (
                <JunoButton
                  key={p.id}
                  label={p.ledCode}
                  sublabel={isWide ? p.name.split(' ')[0] : undefined}
                  variant={BANK_VARIANTS[i] ?? 'cream'}
                  compact={!isWide}
                  active={presetIndex === i}
                  onPress={() => selectPreset(i)}
                />
              ))}
            </View>

            {isWide && (
              <View
                layout={{
                  borderWidth: 1,
                  width: scopeWidth,
                  height: 36,
                  paddingHorizontal: 14,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
                style={{
                  background: HARDWARE.panelRecessed,
                  cornerRadius: 4,
                  borderColor: HARDWARE.rule,
                }}
              >
                <Text fontSize={12} fontWeight="semibold" color={HARDWARE.inkMuted}>
                  44.1 kHz
                </Text>
                <View layout={{ width: 1, height: 12 }} style={{ background: HARDWARE.ruleStrong }} />
                <Text fontSize={12} fontWeight="semibold" color={HARDWARE.inkMuted}>
                  {telemetry.zeroCopy ? '0-COPY PCM' : 'PCM'}
                </Text>
                <View layout={{ width: 1, height: 12 }} style={{ background: HARDWARE.ruleStrong }} />
                <View layout={{ width: 76, alignItems: 'center' }}>
                  <Text fontSize={12} fontWeight="semibold" color={HARDWARE.ink}>
                    {`${(telemetry.renderUs / 1000).toFixed(2)} ms`}
                  </Text>
                </View>
                <View layout={{ width: 1, height: 12 }} style={{ background: HARDWARE.ruleStrong }} />
                <View layout={{ width: 92, alignItems: 'flex-end' }}>
                  <Text fontSize={12} fontWeight="bold" color={HARDWARE.ink}>
                    {NATIVE_AUDIO_FX.reverbName}
                  </Text>
                </View>
              </View>
            )}
          </View>
        </View>

        {/* MIDDLE SECTION: Full Wired Hardware Surface */}
        {isWide ? (
          <View layout={{ flexDirection: 'row', gap: 10 }}>
            {lfoModule}
            {dcoModule}
            {vcfModule}
            {envModule}
            {fxModule}
          </View>
        ) : (
          <View layout={{ gap: 10 }}>
            {/* Clean 4-Section Selector */}
            <View layout={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
              <JunoButton
                label="VCF"
                compact
                variant="vermilion"
                showLed={false}
                active={rackTab === 'vcf'}
                onPress={() => setRackTab('vcf')}
              />
              <JunoButton
                label="DCO"
                compact
                variant="cobalt"
                showLed={false}
                active={rackTab === 'dco'}
                onPress={() => setRackTab('dco')}
              />
              <JunoButton
                label="ENV"
                compact
                variant="slate"
                showLed={false}
                active={rackTab === 'env'}
                onPress={() => setRackTab('env')}
              />
              <JunoButton
                label="CHORUS"
                compact
                variant="ochre"
                showLed={false}
                active={rackTab === 'fx'}
                onPress={() => setRackTab('fx')}
              />
            </View>

            {rackTab === 'vcf' && vcfModule}
            {rackTab === 'dco' && dcoModule}
            {rackTab === 'env' && (
              <View layout={{ flexDirection: 'row', gap: 8 }}>
                <View layout={{ flex: 1.75 }}>{envModule}</View>
                <View layout={{ flex: 1 }}>{lfoModule}</View>
              </View>
            )}
            {rackTab === 'fx' && fxModule}
          </View>
        )}

        {/* LOWER SECTION: Etched Aluminum Nameplate Rail + Performance Bay + Recessed Keybed */}
        <View layout={{ gap: isWide ? 10 : 8 }}>
          {/* Classic Roland Brushed-Metal Divider Rail right above the Keybed */}
          <View
            layout={{
              borderWidth: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 10,
              paddingVertical: 6,
            }}
            style={{
              background: HARDWARE.panelRecessed,
              cornerRadius: 3,
              borderColor: HARDWARE.rule,
            }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View layout={{ width: 16, height: 3 }} style={{ background: HARDWARE.vermilion }} />
              <View layout={{ width: 12, height: 3 }} style={{ background: HARDWARE.cobalt }} />
              <Text fontSize={isWide ? 12 : 10} fontWeight="bold" color={HARDWARE.ink}>
                {isWide ? 'JUNO-60  ·  POLYPHONIC SYNTHESIZER' : currentPreset.name}
              </Text>
            </View>
            <Text fontSize={isWide ? 11 : 10} fontWeight="semibold" color={HARDWARE.inkMuted}>
              {isWide ? `PATCH ${currentPreset.ledCode}  ·  ${currentPreset.tag.toUpperCase()}` : specReadout}
            </Text>
          </View>

          {/* Compact Performance Switches on iPhone */}
          {!isWide && (
            <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <View layout={{ flexDirection: 'row', gap: 6, alignItems: 'flex-end' }}>
                <JunoButton
                  label="AXEL F"
                  compact
                  variant="vermilion"
                  active={arpRunning}
                  onPress={() => setArpRunning((v) => !v)}
                />
                <JunoButton
                  label="CHORD"
                  compact
                  variant="cobalt"
                  active={chordMode}
                  onPress={() => setChordMode((v) => !v)}
                />
                <JunoButton
                  label="STEM"
                  compact
                  variant="cream"
                  showLed={false}
                  onPress={triggerAsyncDemoChord}
                />
              </View>
              <View layout={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <JunoButton
                  label="-8va"
                  compact
                  variant="slate"
                  showLed={false}
                  active={octaveOffset < 0}
                  onPress={() => setOctaveOffset((o) => Math.max(-2, o - 1))}
                />
                <Text fontSize={9} fontWeight="bold" color={HARDWARE.inkMuted}>
                  {octaveOffset >= 0 ? `+${octaveOffset}` : `${octaveOffset}`}
                </Text>
                <JunoButton
                  label="+8va"
                  compact
                  variant="slate"
                  showLed={false}
                  active={octaveOffset > 0}
                  onPress={() => setOctaveOffset((o) => Math.min(2, o + 1))}
                />
              </View>
            </View>
          )}

          {/* Keybed + Left Performance Bay on iPad */}
          <View layout={{ flexDirection: 'row', gap: 14, alignItems: 'stretch' }}>
            {isWide && (
              <View
                layout={{
                  borderWidth: 1,
                  width: perfBayW,
                  padding: 10,
                  justifyContent: 'space-between',
                }}
                style={{
                  background: HARDWARE.panelSurface,
                  cornerRadius: 4,
                  borderColor: HARDWARE.rule,
                }}
              >
                <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View layout={{ width: 10, height: 2 }} style={{ background: HARDWARE.vermilion }} />
                  <Text fontSize={8} fontWeight="bold" color={HARDWARE.inkMuted}>
                    ARPEGGIO · HOLD
                  </Text>
                </View>
                <JunoButton
                  label={arpRunning ? 'AXEL F ON' : 'AXEL F'}
                  compact
                  variant="vermilion"
                  active={arpRunning}
                  onPress={() => setArpRunning((v) => !v)}
                />
                <JunoButton
                  label={chordMode ? 'CHORD ON' : 'CHORD MEM'}
                  compact
                  variant="cobalt"
                  active={chordMode}
                  onPress={() => setChordMode((v) => !v)}
                />
                <JunoButton
                  label="ASYNC STEM"
                  compact
                  variant="cream"
                  showLed={false}
                  onPress={triggerAsyncDemoChord}
                />
                <View layout={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
                  <JunoButton
                    label="-8va"
                    compact
                    variant="slate"
                    showLed={false}
                    active={octaveOffset < 0}
                    onPress={() => setOctaveOffset((o) => Math.max(-2, o - 1))}
                  />
                  <JunoButton
                    label="+8va"
                    compact
                    variant="slate"
                    showLed={false}
                    active={octaveOffset > 0}
                    onPress={() => setOctaveOffset((o) => Math.min(2, o + 1))}
                  />
                </View>
              </View>
            )}

            <JunoKeyboard
              startMidi={startMidi}
              whiteKeyCount={whiteKeyCount}
              keyboardWidth={keyboardWidth}
              height={keyboardHeight}
              activeMidis={activeMidis}
              onPlayNote={(midi, name) => playNote(midi, name, false)}
              onReleaseNote={releaseNote}
            />
          </View>
        </View>
      </View>
      <NStudioActionBarMark />
    </View>
  )
}
