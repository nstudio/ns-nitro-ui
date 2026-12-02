import { NitroModules } from 'nitro-core'
import { NativeScriptRuntime } from './NativeScriptRuntime.nitro'

export { NativeCanvasView, type NativeCanvasViewProps } from './NativeCanvasView'
export { NativeScriptRuntime } from './NativeScriptRuntime.nitro'

export function getRegisteredHybridClasses(): string[] {
  return NitroModules.getAllHybridClassNames()
}

export interface NativeScriptInstallResult {
  installed: boolean
  alreadyInstalled: boolean
  attachMs: number
  metadataBytes: number
  engine: string
  error?: string
}

interface NativeScriptRuntimeRaw extends NativeScriptRuntime {
  installRuntime(): NativeScriptInstallResult
  unwrapNativeHandle(objcObject: unknown): number
  wrapPointerAsArrayBuffer(address: number, byteLength: number): ArrayBuffer
  readPointerAt(pointerAddress: number, index: number): number
}

let singletonRuntime: NativeScriptRuntimeRaw | null = null

function getRuntime(): NativeScriptRuntimeRaw {
  if (singletonRuntime == null) {
    singletonRuntime = new NativeScriptRuntime() as NativeScriptRuntimeRaw
  }
  return singletonRuntime
}

/**
 * Attaches NativeScript's Objective-C JSI bridge directly to NitroUI's live
 * Static Hermes runtime. Zero second JS engine, zero patches to NitroUI.
 */
export function installNativeScript(): NativeScriptInstallResult {
  return getRuntime().installRuntime()
}

/** Returns the raw Objective-C pointer address (UIView* / id) for a NativeScript object. */
export function unwrapNativeHandle(objcObject: unknown): number {
  return getRuntime().unwrapNativeHandle(objcObject)
}

/**
 * Wraps a raw native memory pointer as a zero-copy JS ArrayBuffer so Nitro v1 C++
 * HybridObjects can read/write directly into platform buffers (e.g. AVAudioPCMBuffer).
 */
export function wrapPointerAsArrayBuffer(address: number, byteLength: number): ArrayBuffer {
  return getRuntime().wrapPointerAsArrayBuffer(address, byteLength)
}

/** Reads a 64-bit pointer from a C pointer array (e.g. float** floatChannelData[channel]). */
export function readPointerAt(pointerAddress: number, index: number): number {
  return getRuntime().readPointerAt(pointerAddress, index)
}

export function getNativeScriptStats(): {
  isInstalled: boolean
  lastAttachMs: number
  metadataBytes: number
  runtimeEngine: string
} {
  const rt = getRuntime()
  return {
    isInstalled: rt.isInstalled,
    lastAttachMs: rt.lastAttachMs,
    metadataBytes: rt.metadataBytes,
    runtimeEngine: rt.runtimeEngine,
  }
}
