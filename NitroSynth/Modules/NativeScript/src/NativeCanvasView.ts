import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeCanvasView as NativeCanvasViewHybrid } from './NativeCanvasView.nitro'

export interface NativeCanvasViewProps extends SharedViewProps {
  /** Raw UIView* handle returned by unwrapNativeHandle(objcView), or 0 to clear. */
  nativeViewAddress?: number
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    NativeCanvasView: { view: NativeCanvasViewHybrid; props: NativeCanvasViewProps }
  }
}

/**
 * Mounts any UIView created directly in TypeScript via NativeScript inside
 * NitroUI's Starlight layout tree.
 */
export const NativeCanvasView = registerView(
  'NativeCanvasView',
  () => new NativeCanvasViewHybrid(),
  {
    ...viewPropsSetters,
    nativeViewAddress: (view, address) => {
      view.nativeViewAddress = address ?? 0
    },
  },
)
