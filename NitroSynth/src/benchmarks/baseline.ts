import { CxxBench, PlatformBench } from 'app-synthengine'
import { getNativeScriptStats } from '../native/nativescript'

export interface PreAttachNitroBaseline {
  capturedBeforeAttach: boolean
  rounds: number
  itersPerRound: number
  cxxAddUs: number
  swiftAddUs: number
  cxxRoundsUs: number[]
  swiftRoundsUs: number[]
}

let cachedBaseline: PreAttachNitroBaseline | null = null

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length === 0) return 0
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

export function measureAlternatingPair(
  rounds: number,
  itersPerRound: number,
  runA: (iters: number) => void,
  runB: (iters: number) => void,
): { aUs: number; bUs: number; aRoundsUs: number[]; bRoundsUs: number[] } {
  const aRoundsUs: number[] = []
  const bRoundsUs: number[] = []
  for (let r = 0; r < rounds; r++) {
    if (r % 2 === 0) {
      const t0 = performance.now()
      runA(itersPerRound)
      aRoundsUs.push(((performance.now() - t0) * 1000) / itersPerRound)

      const t1 = performance.now()
      runB(itersPerRound)
      bRoundsUs.push(((performance.now() - t1) * 1000) / itersPerRound)
    } else {
      const t1 = performance.now()
      runB(itersPerRound)
      bRoundsUs.push(((performance.now() - t1) * 1000) / itersPerRound)

      const t0 = performance.now()
      runA(itersPerRound)
      aRoundsUs.push(((performance.now() - t0) * 1000) / itersPerRound)
    }
  }
  return {
    aUs: median(aRoundsUs),
    bUs: median(bRoundsUs),
    aRoundsUs,
    bRoundsUs,
  }
}

/**
 * Measures unmodified Nitro v1 C++ & Swift tight-loop latency at module load
 * strictly BEFORE NativeScript's JSI runtime is attached to the shared Hermes VM.
 */
export function capturePreAttachNitroBaseline(): PreAttachNitroBaseline {
  if (cachedBaseline) return cachedBaseline

  const capturedBeforeAttach = !getNativeScriptStats().isInstalled
  const cxx = new CxxBench('baseline')
  const swift = new PlatformBench()

  // Warmup
  for (let i = 0; i < 2000; i++) {
    cxx.add(i, 1.5)
    swift.add(i, 1.5)
  }

  const rounds = 5
  const itersPerRound = 100000
  let sink = 0
  const measured = measureAlternatingPair(
    rounds,
    itersPerRound,
    (iters) => {
      for (let i = 0; i < iters; i++) sink += cxx.add(i, 1.5)
    },
    (iters) => {
      for (let i = 0; i < iters; i++) sink += swift.add(i, 1.5)
    },
  )
  // Keep sink observable so neither loop can be dead-code eliminated
  if (sink === -1) console.log(sink)

  cachedBaseline = {
    capturedBeforeAttach,
    rounds,
    itersPerRound,
    cxxAddUs: measured.aUs,
    swiftAddUs: measured.bUs,
    cxxRoundsUs: measured.aRoundsUs,
    swiftRoundsUs: measured.bRoundsUs,
  }
  return cachedBaseline
}

export function getPreAttachNitroBaseline(): PreAttachNitroBaseline | null {
  return cachedBaseline
}
