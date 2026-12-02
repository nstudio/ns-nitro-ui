/**
 * LIVE HOT-RELOADABLE NATIVE iOS API CODE (TypeScript -> NativeScript JSI -> AVFAudio / QuartzCore)
 *
 * Edit ANY native iOS API call below and hit Save (Cmd+S) while `bun run start` is running.
 * NitroUI Fast Refresh reloads this module inside the SAME Static Hermes runtime in ~0.3s,
 * mutating the live AVAudioUnitReverb and CoreAnimation CAShapeLayer CRT oscilloscope
 * with ZERO Xcode rebuild and ZERO app restart.
 */

export interface NativeFxSnapshot {
  label: string
  reverbName: string
  traceHex: string
  appliedAtMs: number
}

// ---------------------------------------------------------------------------
// 1. LIVE NATIVE AVFAudio (AVAudioUnitReverb) — edit preset & mix, hit Save!
//    Presets: 2 = MediumHall, 4 = LargeHall, 8 = Cathedral, 11 = Plate
// ---------------------------------------------------------------------------
export const NATIVE_AUDIO_FX = {
  reverbPreset: 2 as number, // Live hot-reload demo: change 2 (MediumHall) -> 8 (Cathedral)
  reverbName: 'HALL',
  reverbWetBoost: 0, // Add +20 on Save for instant cathedral acoustic bloom
}

// ---------------------------------------------------------------------------
// 2. LIVE NATIVE QuartzCore / UIKit (CAShapeLayer + CAGradientLayer CRT)
//    Default: 1982 Tektronix P31 Phosphor Green
//    Hot-Reload Demo: Swap to Warm Roland P3 Amber ([0.96, 0.62, 0.18, 1.0])!
// ---------------------------------------------------------------------------
export const NATIVE_SCOPE_FX = {
  label: 'P31 PHOSPHOR',
  traceHex: '#49D684',
  coreRgba: [0.32, 0.88, 0.56, 1.0] as readonly [number, number, number, number],
  bloomRgba: [0.22, 0.72, 0.44, 0.30] as readonly [number, number, number, number],
  echoRgba: [0.32, 0.88, 0.56, 0.22] as readonly [number, number, number, number],
  gridRgba: [0.46, 0.76, 0.58, 0.14] as readonly [number, number, number, number],
  bgTopRgba: [0.05, 0.08, 0.06, 1.0] as readonly [number, number, number, number],
  bgMidRgba: [0.04, 0.07, 0.05, 1.0] as readonly [number, number, number, number],
  bgBotRgba: [0.03, 0.05, 0.04, 1.0] as readonly [number, number, number, number],
  coreLineWidth: 1.9,
  bloomLineWidth: 5.0,
  shadowRadius: 4.5,
  shadowOpacity: 0.65,
}

/** Applies live native AVAudioUnitReverb settings directly through NativeScript ObjC interop. */
export function applyLiveNativeReverb(reverb: any, baseWetPercent: number): void {
  if (!reverb) return
  reverb.loadFactoryPreset(NATIVE_AUDIO_FX.reverbPreset)
  reverb.wetDryMix = Math.max(0, Math.min(100, baseWetPercent + NATIVE_AUDIO_FX.reverbWetBoost))
}

/** Applies live native CoreAnimation CAShapeLayer / CAGradientLayer CRT settings directly via NativeScript. */
export function applyLiveNativeScopeStyle(layers: {
  bgGradient: any
  gridLayer: any
  bloomLayer: any
  echoLayer: any
  traceLayer: any
}): NativeFxSnapshot {
  const t0 = performance.now()
  if (typeof UIColor !== 'undefined' && layers.traceLayer) {
    const coreColor = UIColor.colorWithRedGreenBlueAlpha(...NATIVE_SCOPE_FX.coreRgba).CGColor
    const bloomColor = UIColor.colorWithRedGreenBlueAlpha(...NATIVE_SCOPE_FX.bloomRgba).CGColor
    const echoColor = UIColor.colorWithRedGreenBlueAlpha(...NATIVE_SCOPE_FX.echoRgba).CGColor
    const gridColor = UIColor.colorWithRedGreenBlueAlpha(...NATIVE_SCOPE_FX.gridRgba).CGColor

    layers.traceLayer.strokeColor = coreColor
    layers.traceLayer.lineWidth = NATIVE_SCOPE_FX.coreLineWidth
    layers.traceLayer.shadowColor = coreColor
    layers.traceLayer.shadowRadius = NATIVE_SCOPE_FX.shadowRadius
    layers.traceLayer.shadowOpacity = NATIVE_SCOPE_FX.shadowOpacity
    layers.traceLayer.shadowOffset = CGSizeMake(0, 0)

    layers.bloomLayer.strokeColor = bloomColor
    layers.bloomLayer.lineWidth = NATIVE_SCOPE_FX.bloomLineWidth

    layers.echoLayer.strokeColor = echoColor
    layers.gridLayer.strokeColor = gridColor

    layers.bgGradient.colors = [
      UIColor.colorWithRedGreenBlueAlpha(...NATIVE_SCOPE_FX.bgTopRgba).CGColor,
      UIColor.colorWithRedGreenBlueAlpha(...NATIVE_SCOPE_FX.bgMidRgba).CGColor,
      UIColor.colorWithRedGreenBlueAlpha(...NATIVE_SCOPE_FX.bgBotRgba).CGColor,
    ]
  }
  return {
    label: NATIVE_SCOPE_FX.label,
    reverbName: NATIVE_AUDIO_FX.reverbName,
    traceHex: NATIVE_SCOPE_FX.traceHex,
    appliedAtMs: performance.now() - t0,
  }
}
