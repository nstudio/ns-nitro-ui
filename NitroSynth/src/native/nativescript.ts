import {
  installNativeScript,
  getNativeScriptStats,
  unwrapNativeHandle,
  wrapPointerAsArrayBuffer,
  readPointerAt,
  type NativeScriptInstallResult,
} from 'app-nativescript'

// Minimal ambient typings for the iOS SDK symbols we call directly from TypeScript
// through NativeScript's Objective-C JSI bridge (zero Swift modules required).
declare global {
  const interop: {
    Pointer: new (value: number) => { toNumber(): number }
    Reference: new <T = unknown>(value?: T) => { value: T }
    handleof(obj: unknown): { toNumber(): number }
    sizeof(type: unknown): number
  }
  const UIDevice: {
    currentDevice: {
      name: string
      model: string
      systemName: string
      systemVersion: string
      identifierForVendor?: { UUIDString: string }
    }
  }
  const NSProcessInfo: {
    processInfo: {
      processorCount: number
      activeProcessorCount: number
      physicalMemory: number
      operatingSystemVersionString: string
    }
  }
  const NSString: {
    stringWithUTF8String(str: string): {
      length: number
      UTF8String: string
      uppercaseString: string
    }
  }
  const NSNumber: {
    numberWithDouble(v: number): { doubleValue: number }
  }
  const NSData: {
    dataWithBytesLength(bytes: unknown, length: number): unknown
  }
  const UIImpactFeedbackGenerator: {
    alloc(): {
      initWithStyle(style: number): {
        prepare(): void
        impactOccurred(): void
        impactOccurredWithIntensity(intensity: number): void
      }
    }
  }
  const UISelectionFeedbackGenerator: {
    new (): {
      prepare(): void
      selectionChanged(): void
    }
  }
  const UINotificationFeedbackGenerator: {
    new (): {
      prepare(): void
      notificationOccurred(type: number): void
    }
  }
  const UIView: {
    new (): any
    alloc(): { initWithFrame(rect: any): any }
  }
  const UIColor: {
    colorWithRedGreenBlueAlpha(r: number, g: number, b: number, a: number): any
    clearColor: any
  }
  const CAShapeLayer: {
    layer(): any
  }
  const CAGradientLayer: {
    layer(): any
  }
  const UIBezierPath: {
    bezierPath(): any
  }
  const CATransaction: {
    begin(): void
    setDisableActions(flag: boolean): void
    commit(): void
  }
  const AVAudioSession: {
    sharedInstance(): {
      setCategoryModeOptionsError(category: string, mode: string, options: number, err: unknown): boolean
      setActiveError(active: boolean, err: unknown): boolean
      sampleRate: number
      outputLatency: number
    }
  }
  const AVAudioEngine: {
    new (): any
    'new'(): any
  }
  const AVAudioPlayerNode: {
    new (): any
    'new'(): any
  }
  const AVAudioMixerNode: {
    new (): any
    'new'(): any
  }
  const AVAudioUnitReverb: {
    new (): any
    'new'(): any
  }
  const AVAudioFormat: {
    alloc(): {
      initStandardFormatWithSampleRateChannels(sampleRate: number, channels: number): any
    }
  }
  const AVAudioPCMBuffer: {
    alloc(): {
      initWithPCMFormatFrameCapacity(format: any, capacity: number): any
    }
  }
  const CHHapticEngine: {
    capabilitiesForHardware(): { supportsHaptics: boolean; supportsAudio: boolean }
  }
  function CGRectMake(x: number, y: number, w: number, h: number): any
  function CGPointMake(x: number, y: number): any
  function CGSizeMake(w: number, h: number): any
  function CC_SHA256(data: unknown, len: number, md: unknown): unknown
}

let cachedInstall: NativeScriptInstallResult | null = null

export function ensureNativeScript(): NativeScriptInstallResult {
  if (cachedInstall && cachedInstall.installed) {
    return cachedInstall
  }
  cachedInstall = installNativeScript()
  if (!cachedInstall.installed) {
    console.error('[NativeScript] Failed to install JSI runtime:', cachedInstall.error)
  }
  return cachedInstall
}

export interface LiveDeviceTelemetry {
  deviceName: string
  deviceModel: string
  systemName: string
  systemVersion: string
  processorCount: number
  memoryGB: number
  audioSampleRate: number
  supportsHaptics: boolean
}

export function readLiveDeviceTelemetry(): LiveDeviceTelemetry {
  const install = ensureNativeScript()
  if (!install.installed || typeof UIDevice === 'undefined') {
    return {
      deviceName: 'Unavailable',
      deviceModel: 'Unavailable',
      systemName: 'iOS',
      systemVersion: '—',
      processorCount: 0,
      memoryGB: 0,
      audioSampleRate: 44100,
      supportsHaptics: false,
    }
  }
  const dev = UIDevice.currentDevice
  const proc = NSProcessInfo.processInfo
  let sampleRate = 44100
  try {
    sampleRate = AVAudioSession.sharedInstance().sampleRate || 44100
  } catch {
    sampleRate = 44100
  }
  let supportsHaptics = false
  try {
    supportsHaptics = Boolean(CHHapticEngine.capabilitiesForHardware().supportsHaptics)
  } catch {
    supportsHaptics = false
  }
  return {
    deviceName: String(dev.name),
    deviceModel: String(dev.model),
    systemName: String(dev.systemName),
    systemVersion: String(dev.systemVersion),
    processorCount: Number(proc.processorCount),
    memoryGB: Number(proc.physicalMemory) / (1024 * 1024 * 1024),
    audioSampleRate: sampleRate,
    supportsHaptics,
  }
}

let lightImpact: ReturnType<ReturnType<typeof UIImpactFeedbackGenerator.alloc>['initWithStyle']> | null = null
let mediumImpact: ReturnType<ReturnType<typeof UIImpactFeedbackGenerator.alloc>['initWithStyle']> | null = null
let selectionGen: ReturnType<typeof UISelectionFeedbackGenerator['prototype']['constructor']> | null = null

export function triggerHaptic(kind: 'key' | 'pad' | 'detent' | 'success'): void {
  const status = ensureNativeScript()
  if (!status.installed || typeof UIImpactFeedbackGenerator === 'undefined') {
    return
  }
  try {
    if (kind === 'key') {
      if (!lightImpact) {
        lightImpact = UIImpactFeedbackGenerator.alloc().initWithStyle(0) // UIImpactFeedbackStyleLight
      }
      lightImpact.impactOccurredWithIntensity(0.72)
    } else if (kind === 'pad') {
      if (!mediumImpact) {
        mediumImpact = UIImpactFeedbackGenerator.alloc().initWithStyle(1) // UIImpactFeedbackStyleMedium
      }
      mediumImpact.impactOccurred()
    } else if (kind === 'detent') {
      if (!selectionGen) {
        selectionGen = new UISelectionFeedbackGenerator()
      }
      selectionGen.selectionChanged()
    } else {
      const notif = new UINotificationFeedbackGenerator()
      notif.notificationOccurred(0) // UINotificationFeedbackTypeSuccess
    }
  } catch {
    // Ignore haptic errors on simulators without Taptic Engine
  }
}

export {
  getNativeScriptStats,
  unwrapNativeHandle,
  wrapPointerAsArrayBuffer,
  readPointerAt,
}
