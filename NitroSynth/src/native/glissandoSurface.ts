import { ensureNativeScript, unwrapNativeHandle } from './nativescript'

export interface KeyHitBox {
  midi: number
  note: string
  isBlack: boolean
  x: number
  y: number
  w: number
  h: number
}

interface GlissandoCallbacks {
  getHitBoxes: () => KeyHitBox[]
  onNoteOn: (midi: number, note: string) => void
  onNoteOff: (midi: number) => void
}

const GLOBAL_CLASS_KEY = '__nsJunoGlissandoViewClass'

function getGlissandoViewClass(): any {
  const g = globalThis as any
  if (g[GLOBAL_CLASS_KEY]) {
    return g[GLOBAL_CLASS_KEY]
  }
  if (typeof UIView === 'undefined' || typeof (UIView as any).extend !== 'function') {
    return null
  }

  const Cls = (UIView as any).extend(
    {
      touchesBeganWithEvent(touches: any, _event: any) {
        this._handleTouches(touches, 'began')
      },
      touchesMovedWithEvent(touches: any, _event: any) {
        this._handleTouches(touches, 'moved')
      },
      touchesEndedWithEvent(touches: any, _event: any) {
        this._handleTouches(touches, 'ended')
      },
      touchesCancelledWithEvent(touches: any, _event: any) {
        this._handleTouches(touches, 'ended')
      },
      _hitTestKey(x: number, y: number): KeyHitBox | null {
        const cb: GlissandoCallbacks | undefined = this._cb
        if (!cb) return null
        const boxes = cb.getHitBoxes()
        // Check black ebony keys first since they sit visually on top of white keys
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i]!
          if (b.isBlack && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
            return b
          }
        }
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i]!
          if (!b.isBlack && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
            return b
          }
        }
        return null
      },
      _handleTouches(touches: any, phase: 'began' | 'moved' | 'ended') {
        const cb: GlissandoCallbacks | undefined = this._cb
        if (!cb || !touches) return
        if (!this._touchMap) {
          this._touchMap = new Map<number, number>()
        }
        const map: Map<number, number> = this._touchMap
        const all = touches.allObjects
        const count = Number(all?.count ?? 0)

        for (let i = 0; i < count; i++) {
          const touch = all.objectAtIndex(i)
          if (!touch) continue
          const tid = unwrapNativeHandle(touch)
          if (phase === 'ended') {
            const prevMidi = map.get(tid)
            if (prevMidi !== undefined) {
              map.delete(tid)
              cb.onNoteOff(prevMidi)
            }
            continue
          }

          const pt = touch.locationInView(this)
          const x = Number(pt?.x ?? -1)
          const y = Number(pt?.y ?? -1)
          const hit = this._hitTestKey(x, y)
          const prevMidi = map.get(tid)

          if (!hit) {
            if (prevMidi !== undefined) {
              map.delete(tid)
              cb.onNoteOff(prevMidi)
            }
            continue
          }

          if (phase === 'began' || prevMidi !== hit.midi) {
            if (prevMidi !== undefined && prevMidi !== hit.midi) {
              cb.onNoteOff(prevMidi)
            }
            map.set(tid, hit.midi)
            cb.onNoteOn(hit.midi, hit.note)
          }
        }
      },
    },
    {
      name: 'NSJunoGlissandoView',
    },
  )

  g[GLOBAL_CLASS_KEY] = Cls
  return Cls
}

/**
 * Pure-TypeScript NativeScript multi-touch glissando surface (UIView subclass).
 * Enables zero-latency touch-down, multi-finger chords, and continuous glissando
 * dragging across both white ivory and black ebony keys — with zero Swift written.
 */
export class NativeGlissandoController {
  private view: any = null
  private handle = 0

  constructor(callbacks: GlissandoCallbacks) {
    const status = ensureNativeScript()
    if (!status.installed) return
    try {
      const Cls = getGlissandoViewClass()
      if (!Cls) return
      const v = Cls.alloc().initWithFrame(CGRectMake(0, 0, 300, 150))
      v.backgroundColor = UIColor.clearColor
      v.multipleTouchEnabled = true
      v.exclusiveTouch = false
      v._cb = callbacks
      v._touchMap = new Map<number, number>()
      this.view = v
      this.handle = unwrapNativeHandle(v)
    } catch (e) {
      console.error('[NativeGlissando] Failed to create UIView subclass:', e)
    }
  }

  updateCallbacks(callbacks: GlissandoCallbacks): void {
    if (this.view) {
      this.view._cb = callbacks
    }
  }

  getViewHandle(): number {
    return this.handle
  }

  dispose(): void {
    if (this.view) {
      this.view._cb = undefined
      this.view._touchMap?.clear()
      this.view = null
    }
    this.handle = 0
  }
}
