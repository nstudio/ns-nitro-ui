import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeCanvasView'

/**
 * A NitroUI native view container that hosts any UIView constructed directly
 * from TypeScript via NativeScript's JSI ObjC bridge.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeCanvasView' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeCanvasView' } })
export declare class NativeCanvasView extends View {
  public constructor()
  /** Raw UIView* address obtained from unwrapNativeHandle(view), or 0 to unmount. */
  nativeViewAddress: number
}
