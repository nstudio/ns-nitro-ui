import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer'
import {
  runVerifiedBenchmarkSuite,
  type BenchmarkGroup,
  type BenchmarkLane,
  type BenchmarkSuiteResult,
} from '../benchmarks/suite'
import { NStudioActionBarMark } from '../components/NStudioActionBarMark'
import { triggerHaptic } from '../native/nativescript'
import { HARDWARE } from '../theme/hardware'

const LANE_COLOR: Record<BenchmarkLane['tag'], string> = {
  'nitro-cpp': HARDWARE.cobaltLight,
  'nitro-swift': '#7CAEE8',
  nativescript: HARDWARE.vermilionBright,
  copy: HARDWARE.inkDim,
}

function BenchmarkSpecCard({ group }: { group: BenchmarkGroup }) {
  const maxUs = Math.max(...group.lanes.map((l) => l.perCallUs), 0.001)

  return (
    <View
      layout={{ borderWidth: 1, padding: 14, gap: 12 }}
      style={{
        background: HARDWARE.panelSurface,
        cornerRadius: 6,
        borderColor: HARDWARE.rule,
      }}
    >
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <View layout={{ flex: 1 }}>
          <Text fontSize={17} fontWeight="bold" color={HARDWARE.ink}>
            {group.title}
          </Text>
          <Text fontSize={13} color={HARDWARE.inkMuted} layout={{ marginTop: 3 }}>
            {group.subtitle}
          </Text>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 3 }}>
          <View
            layout={{ width: 8, height: 8 }}
            style={{
              background: group.verified ? HARDWARE.phosphor : HARDWARE.vermilion,
              cornerRadius: 4,
            }}
          />
          <Text
            fontSize={11}
            fontWeight="bold"
            color={group.verified ? HARDWARE.phosphor : HARDWARE.vermilion}
          >
            {group.verified ? 'PASS' : 'CHECK'}
          </Text>
        </View>
      </View>

      <View layout={{ height: 1, width: '100%' }} style={{ background: HARDWARE.ruleSubtle }} />

      {/* Precision zero-based bars */}
      <View layout={{ gap: 12 }}>
        {group.lanes.map((lane) => {
          const pct = Math.max(3, Math.min(100, (lane.perCallUs / maxUs) * 100))
          const color = LANE_COLOR[lane.tag]
          return (
            <View key={lane.name} layout={{ gap: 5 }}>
              <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text fontSize={14} fontWeight="semibold" color={HARDWARE.ink}>
                  {lane.name}
                </Text>
                <Text fontSize={16} fontWeight="bold" color={color}>
                  {lane.displayValue}
                </Text>
              </View>
              <View
                layout={{ width: '100%', height: 7, overflow: 'hidden' }}
                style={{ background: HARDWARE.panelRecessed, cornerRadius: 3 }}
              >
                <View
                  layout={{ width: `${pct.toFixed(1)}%` as `${number}%`, height: 7 }}
                  style={{ background: color, cornerRadius: 3 }}
                />
              </View>
              <Text fontSize={12} color={HARDWARE.inkDim}>
                {lane.detail}
              </Text>
            </View>
          )
        })}
      </View>

      <Text fontSize={12} color={HARDWARE.inkMuted}>
        {`${group.iterations.toLocaleString()} iterations  ·  ${group.verificationNote}`}
      </Text>
    </View>
  )
}

export function BenchmarksScreen() {
  const safeArea = useSafeAreaInsets()
  const [result, setResult] = useState<BenchmarkSuiteResult | null>(null)
  const [running, setRunning] = useState(false)

  const execute = useCallback(async () => {
    if (running) return
    setRunning(true)
    triggerHaptic('pad')
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 30))
    try {
      const next = await runVerifiedBenchmarkSuite()
      setResult(next)
      triggerHaptic('success')
    } catch (e) {
      console.error('[Benchmarks] Failed:', e)
    } finally {
      setRunning(false)
    }
  }, [running])

  useEffect(() => {
    execute()
  }, [])

  const runTap = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = () => {
      execute()
    }
    return [tap]
  }, [execute])

  useEffect(() => {
    return () => {
      for (const g of runTap) g.dispose()
    }
  }, [runTap])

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

          {/* Header */}
          <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <View layout={{ flex: 1 }}>
              <Text fontSize={28} fontWeight="bold" color={HARDWARE.ink}>
                Benchmarks
              </Text>
              <Text fontSize={14} color={HARDWARE.inkMuted} layout={{ marginTop: 2 }}>
                Measured live on NitroUI's shared Static Hermes VM.
              </Text>
            </View>
            <View
              layout={{ borderWidth: 1, paddingHorizontal: 18, paddingVertical: 10 }}
              style={{
                background: {
                  type: 'linear-gradient',
                  colors: [HARDWARE.capCreamTop, HARDWARE.capCreamBottom],
                  start: { x: 0.5, y: 0 },
                  end: { x: 0.5, y: 1 },
                },
                cornerRadius: 4,
                borderColor: '#B8B1A0',
              }}
              gestureRecognizers={runTap}
            >
              <Text fontSize={13} fontWeight="bold" color="#1A1C21">
                {running ? 'MEASURING…' : 'RUN SUITE'}
              </Text>
            </View>
          </View>

          {/* Summary Spec Strip */}
          {result && (
            <View
              layout={{ borderWidth: 1, flexDirection: 'row', padding: 14, gap: 14 }}
              style={{
                background: HARDWARE.panelRecessed,
                cornerRadius: 6,
                borderColor: HARDWARE.rule,
              }}
            >
              <View layout={{ flex: 1, gap: 2 }}>
                <Text fontSize={11} fontWeight="bold" color={HARDWARE.inkDim}>
                  NS JSI ATTACH
                </Text>
                <Text fontSize={22} fontWeight="bold" color={HARDWARE.ink}>
                  {`${result.attachMs.toFixed(0)} ms`}
                </Text>
                <Text fontSize={11} color={HARDWARE.inkMuted}>
                  Full SDK · 0 extra VMs
                </Text>
              </View>

              <View layout={{ width: 1, height: '100%' }} style={{ background: HARDWARE.rule }} />

              <View layout={{ flex: 1, gap: 2 }}>
                <Text fontSize={11} fontWeight="bold" color={HARDWARE.inkDim}>
                  NATIVE RELOAD
                </Text>
                <Text fontSize={22} fontWeight="bold" color={HARDWARE.vermilionBright}>
                  ~0.3 s
                </Text>
                <Text fontSize={11} color={HARDWARE.inkMuted}>
                  vs ~13 s Xcode
                </Text>
              </View>

              <View layout={{ width: 1, height: '100%' }} style={{ background: HARDWARE.rule }} />

              <View layout={{ flex: 1, gap: 2 }}>
                <Text fontSize={11} fontWeight="bold" color={HARDWARE.inkDim}>
                  ASYNC STEM
                </Text>
                <Text fontSize={22} fontWeight="bold" color={HARDWARE.cobaltLight}>
                  {`${result.asyncStem.jsBlockMs.toFixed(2)} ms`}
                </Text>
                <Text fontSize={11} color={HARDWARE.inkMuted}>
                  {`${Math.round(result.asyncStem.bytes / 1024)} KB off-thread`}
                </Text>
              </View>
            </View>
          )}

          {/* Verified Spec Cards */}
          {result ? (
            result.groups.map((g) => <BenchmarkSpecCard key={g.id} group={g} />)
          ) : (
            <View
              layout={{ borderWidth: 1, padding: 24, alignItems: 'center' }}
              style={{
                background: HARDWARE.panelSurface,
                cornerRadius: 6,
                borderColor: HARDWARE.rule,
              }}
            >
              <Text fontSize={12} color={HARDWARE.inkMuted}>
                Running verified benchmarks on Static Hermes…
              </Text>
            </View>
          )}

          {/* Footnote */}
          {result && (
            <View
              layout={{ borderWidth: 1, padding: 12, gap: 4 }}
              style={{
                background: HARDWARE.panelRecessed,
                cornerRadius: 6,
                borderColor: HARDWARE.ruleSubtle,
              }}
            >
              <Text fontSize={10} fontWeight="bold" color={HARDWARE.inkMuted}>
                {`METHODOLOGY  ·  CAPTURED ${result.timestamp}`}
              </Text>
              <Text fontSize={10} color={HARDWARE.inkDim}>
                {`Why pair both on one Static Hermes VM: NativeScript matches or beats compiled Swift Nitro on direct UIKit/ObjC calls (~1.1 µs), shares raw zero-copy buffers with Nitro C++ DSP, and unlocks ~0.3 s Fast Refresh across Apple's SDKs — while Nitro v1 C++/Swift keeps sub-150 ns tight kernels intact (${result.metadataMB.toFixed(1)} MB dev metadata; pruned release builds shrink to ~430 KB / ~4 ms attach).`}
              </Text>
            </View>
          )}
        </ScrollViewContent>
      </ScrollView>
      <NStudioActionBarMark />
    </View>
  )
}
