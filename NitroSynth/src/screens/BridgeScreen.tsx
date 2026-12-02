import { useEffect, useState } from 'react'
import { getRegisteredHybridClasses } from 'app-nativescript'
import { ScrollView, ScrollViewContent, Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { JunoButton } from '../components/JunoButton'
import { NStudioActionBarMark } from '../components/NStudioActionBarMark'
import { junoAudio, type ReverbHallPreset } from '../native/audioEngine'
import { NATIVE_AUDIO_FX, NATIVE_SCOPE_FX } from '../native/liveNativeFx'
import {
  ensureNativeScript,
  getNativeScriptStats,
  readLiveDeviceTelemetry,
  triggerHaptic,
  type LiveDeviceTelemetry,
} from '../native/nativescript'
import { HARDWARE } from '../theme/hardware'

function SpecRow({
  label,
  value,
  accent,
  divider = true,
}: {
  label: string
  value: string
  accent?: string
  divider?: boolean
}) {
  return (
    <View>
      <View
        layout={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingVertical: 9,
          gap: 12,
        }}
      >
        <Text fontSize={14} color={HARDWARE.inkMuted}>
          {label}
        </Text>
        <Text fontSize={14} fontWeight="semibold" color={accent ?? HARDWARE.ink}>
          {value}
        </Text>
      </View>
      {divider && <View layout={{ height: 1, width: '100%' }} style={{ background: HARDWARE.ruleSubtle }} />}
    </View>
  )
}

const HALL_OPTIONS: { id: ReverbHallPreset; label: string }[] = [
  { id: 'mediumHall', label: 'HALL' },
  { id: 'largeHall', label: 'LARGE' },
  { id: 'cathedral', label: 'CATHEDRAL' },
  { id: 'plate', label: 'PLATE' },
]

export function BridgeScreen() {
  const safeArea = useSafeAreaInsets()
  const [device, setDevice] = useState<LiveDeviceTelemetry | null>(null)
  const [hybridClasses, setHybridClasses] = useState<string[]>([])
  const [activeHall, setActiveHall] = useState<ReverbHallPreset>(() => junoAudio.getReverbPreset())
  const [attachMs, setAttachMs] = useState(0)
  const [metaMB, setMetaMB] = useState(0)

  useEffect(() => {
    const install = ensureNativeScript()
    const stats = getNativeScriptStats()
    setAttachMs(stats.lastAttachMs || install.attachMs)
    setMetaMB((stats.metadataBytes || install.metadataBytes) / (1024 * 1024))
    setDevice(readLiveDeviceTelemetry())
    try {
      setHybridClasses(getRegisteredHybridClasses())
    } catch {
      setHybridClasses([])
    }
  }, [])

  return (
    <View layout={{ flex: 1 }} style={{ background: HARDWARE.chassisBg }}>
      <ScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
        <ScrollViewContent
          layout={{
            paddingTop: safeArea.top + 8,
            paddingBottom: Math.max(28, safeArea.bottom + 16),
            paddingHorizontal: 20,
            gap: 14,
          }}
        >
          {/* Roland Twin Trim Line */}
          <View layout={{ flexDirection: 'row', height: 3, width: '100%' }}>
            <View layout={{ flex: 3, height: 3 }} style={{ background: HARDWARE.cobalt }} />
            <View layout={{ flex: 1, height: 3 }} style={{ background: HARDWARE.vermilion }} />
          </View>

          <View>
            <Text fontSize={28} fontWeight="bold" color={HARDWARE.ink}>
              Runtime & Bridge
            </Text>
            <Text fontSize={14} color={HARDWARE.inkMuted} layout={{ marginTop: 2 }}>
              One Static Hermes isolate shared by NitroUI React 19, Nitro v1 C++/Swift, and NativeScript ObjC JSI.
            </Text>
          </View>

          {/* Runtime Specification Sheet */}
          <View
            layout={{ borderWidth: 1, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }}
            style={{
              background: HARDWARE.panelSurface,
              cornerRadius: 6,
              borderColor: HARDWARE.rule,
            }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <View layout={{ width: 12, height: 2 }} style={{ background: HARDWARE.cobalt }} />
              <Text fontSize={10} fontWeight="bold" color={HARDWARE.ink}>
                SHARED HERMES ATTACHMENT (ZERO PATCHES)
              </Text>
            </View>
            <SpecRow label="JavaScript VM" value="Static Hermes + NS ObjC JSI" />
            <SpecRow label="JSI Attach Latency" value={`${attachMs.toFixed(2)} ms`} accent={HARDWARE.cobaltLight} />
            <SpecRow label="SDK Metadata" value={`${metaMB.toFixed(2)} MB (mmap)`} />
            <SpecRow label="Extra JS Engines" value="0" accent={HARDWARE.phosphor} />
            <SpecRow label="Hot-Reload CRT" value={NATIVE_SCOPE_FX.label} accent={HARDWARE.phosphor} />
            <SpecRow label="Hot-Reload Reverb" value={NATIVE_AUDIO_FX.reverbName} accent={HARDWARE.ochre} divider={false} />
          </View>

          {/* Direct Zero-Swift iOS Framework Reads */}
          {device && (
            <View
              layout={{ borderWidth: 1, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }}
              style={{
                background: HARDWARE.panelSurface,
                cornerRadius: 6,
                borderColor: HARDWARE.rule,
              }}
            >
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <View layout={{ width: 12, height: 2 }} style={{ background: HARDWARE.vermilion }} />
                <Text fontSize={10} fontWeight="bold" color={HARDWARE.ink}>
                  DIRECT iOS SDK READS (PURE TYPESCRIPT · 0 SWIFT)
                </Text>
              </View>
              <SpecRow label="UIDevice.name" value={device.deviceName} />
              <SpecRow label="UIDevice.model" value={device.deviceModel} />
              <SpecRow label="OS Version" value={`${device.systemName} ${device.systemVersion}`} />
              <SpecRow label="NSProcessInfo.cores" value={`${device.processorCount} cores`} />
              <SpecRow label="NSProcessInfo.memory" value={`${device.memoryGB.toFixed(1)} GB`} />
              <SpecRow label="AVAudioSession.rate" value={`${Math.round(device.audioSampleRate)} Hz`} />
              <SpecRow
                label="CHHapticEngine"
                value={device.supportsHaptics ? 'Hardware' : 'Simulator'}
                divider={false}
              />
            </View>
          )}

          {/* Zero-Swift Live Hardware Probes */}
          <View
            layout={{ borderWidth: 1, padding: 14, gap: 12 }}
            style={{
              background: HARDWARE.panelSurface,
              cornerRadius: 6,
              borderColor: HARDWARE.rule,
            }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View layout={{ width: 12, height: 2 }} style={{ background: HARDWARE.ochre }} />
              <Text fontSize={10} fontWeight="bold" color={HARDWARE.ink}>
                LIVE AVFAudio & UIKit PROBES
              </Text>
            </View>
            <View layout={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {HALL_OPTIONS.map((opt) => (
                <JunoButton
                  key={opt.id}
                  label={opt.label}
                  compact
                  variant="cream"
                  active={activeHall === opt.id}
                  onPress={() => {
                    setActiveHall(opt.id)
                    junoAudio.setReverbPreset(opt.id)
                  }}
                />
              ))}
            </View>
            <View layout={{ flexDirection: 'row', gap: 8 }}>
              <JunoButton label="KEY HAPTIC" compact variant="slate" showLed={false} onPress={() => triggerHaptic('key')} />
              <JunoButton label="PAD HAPTIC" compact variant="cobalt" showLed={false} onPress={() => triggerHaptic('pad')} />
              <JunoButton label="SUCCESS" compact variant="vermilion" showLed={false} onPress={() => triggerHaptic('success')} />
            </View>
          </View>

          {/* Registered Nitro v1 Hybrid Classes */}
          <View
            layout={{ borderWidth: 1, padding: 14, gap: 6 }}
            style={{
              background: HARDWARE.panelRecessed,
              cornerRadius: 6,
              borderColor: HARDWARE.ruleSubtle,
            }}
          >
            <Text fontSize={10} fontWeight="bold" color={HARDWARE.inkMuted}>
              {`REGISTERED NITRO v1 HYBRID CLASSES (${hybridClasses.length})`}
            </Text>
            <Text fontSize={10} color={HARDWARE.inkDim}>
              {hybridClasses.filter((c) => c.includes('app.') || c.includes('glass.')).join('  ·  ') || 'Loading…'}
            </Text>
          </View>
        </ScrollViewContent>
      </ScrollView>
      <NStudioActionBarMark />
    </View>
  )
}
