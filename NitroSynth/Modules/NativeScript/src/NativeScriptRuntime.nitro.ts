import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/NativeScriptRuntime'

@iOS({
  language: 'c++',
  implementation: {
    className: 'HybridNativeScriptRuntime',
    include: '"HybridNativeScriptRuntime.hpp"',
  },
})
@Android({
  language: 'c++',
  implementation: {
    className: 'HybridNativeScriptRuntime',
    include: '"HybridNativeScriptRuntime.hpp"',
  },
})
export declare class NativeScriptRuntime extends HybridObject {
  public constructor()
  readonly isInstalled: boolean
  readonly lastAttachMs: number
  readonly metadataBytes: number
  readonly runtimeEngine: string
}
