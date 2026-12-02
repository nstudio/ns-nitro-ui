import { ensureNativeScript, unwrapNativeHandle } from './nativescript'
import { applyLiveNativeScopeStyle, type NativeFxSnapshot } from './liveNativeFx'

/**
 * Real UIKit + CoreAnimation (CAShapeLayer + CAGradientLayer) 120fps CRT Oscilloscope
 * constructed 100% in TypeScript via NativeScript and mounted directly inside NitroUI's
 * Starlight layout tree via <NativeCanvasView>.
 *
 * ZERO Swift UIView code written!
 * Editing src/native/liveNativeFx.ts hot-reloads the live CoreAnimation layers in < 350ms.
 */
export class NativeOscilloscopeController {
  private rootView: any = null
  private bgGradient: any = null
  private gridLayer: any = null
  private bloomLayer: any = null
  private echoLayer: any = null
  private traceLayer: any = null
  private handle = 0
  private lastW = 0
  private lastH = 0

  constructor() {
    this.createNativeLayers()
  }

  private createNativeLayers(): void {
    const status = ensureNativeScript()
    if (!status.installed || typeof UIView === 'undefined') {
      return
    }

    try {
      const view = UIView.alloc().initWithFrame(CGRectMake(0, 0, 280, 72))
      view.backgroundColor = UIColor.colorWithRedGreenBlueAlpha(0.03, 0.04, 0.08, 1.0)
      view.clipsToBounds = true

      const layer = view.layer

      const bg = CAGradientLayer.layer()
      bg.startPoint = CGPointMake(0, 0)
      bg.endPoint = CGPointMake(1, 1)
      layer.addSublayer(bg)

      const grid = CAShapeLayer.layer()
      grid.fillColor = UIColor.clearColor.CGColor
      grid.lineWidth = 0.75
      layer.addSublayer(grid)

      const bloom = CAShapeLayer.layer()
      bloom.fillColor = UIColor.clearColor.CGColor
      bloom.lineCap = 'round'
      bloom.lineJoin = 'round'
      layer.addSublayer(bloom)

      const echo = CAShapeLayer.layer()
      echo.fillColor = UIColor.clearColor.CGColor
      echo.lineWidth = 1.4
      echo.lineCap = 'round'
      echo.lineJoin = 'round'
      layer.addSublayer(echo)

      const trace = CAShapeLayer.layer()
      trace.fillColor = UIColor.clearColor.CGColor
      trace.lineCap = 'round'
      trace.lineJoin = 'round'
      layer.addSublayer(trace)

      this.rootView = view
      this.bgGradient = bg
      this.gridLayer = grid
      this.bloomLayer = bloom
      this.echoLayer = echo
      this.traceLayer = trace
      this.handle = unwrapNativeHandle(view)

      this.syncLiveStyle()
    } catch (e) {
      console.error('[NativeOscilloscope] Failed to build UIKit/QuartzCore layers:', e)
    }
  }

  getViewHandle(): number {
    return this.handle
  }

  /** Re-applies live hot-reloaded CoreAnimation styling from liveNativeFx.ts immediately. */
  syncLiveStyle(): NativeFxSnapshot | null {
    if (!this.traceLayer) {
      return null
    }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    const snap = applyLiveNativeScopeStyle({
      bgGradient: this.bgGradient,
      gridLayer: this.gridLayer,
      bloomLayer: this.bloomLayer,
      echoLayer: this.echoLayer,
      traceLayer: this.traceLayer,
    })
    CATransaction.commit()
    return snap
  }

  /** Renders waveform samples (-1..+1) straight into CoreAnimation CAShapeLayers. */
  renderSamples(samples: number[], amplitude = 1.0): void {
    if (!this.rootView || !this.traceLayer || samples.length < 2) {
      return
    }

    try {
      const bounds = this.rootView.bounds
      const w = Number(bounds.size.width)
      const h = Number(bounds.size.height)
      if (w < 8 || h < 8) {
        return
      }

      CATransaction.begin()
      CATransaction.setDisableActions(true)

      if (Math.abs(w - this.lastW) > 0.5 || Math.abs(h - this.lastH) > 0.5) {
        this.lastW = w
        this.lastH = h
        const frame = CGRectMake(0, 0, w, h)
        this.bgGradient.frame = frame
        this.gridLayer.frame = frame
        this.bloomLayer.frame = frame
        this.echoLayer.frame = frame
        this.traceLayer.frame = frame
        this.rebuildGrid(w, h)
      }

      const padX = 6
      const usableW = Math.max(4, w - padX * 2)
      const midY = h * 0.5
      const scaleY = h * 0.40 * Math.max(0.12, Math.min(1.12, amplitude))
      const n = samples.length

      const mainPath = UIBezierPath.bezierPath()
      const echoPath = UIBezierPath.bezierPath()

      let prevX = padX
      let prevY = midY - (samples[0] ?? 0) * scaleY
      let prevEchoY = midY - (samples[0] ?? 0) * scaleY * 0.62 + 2.5
      mainPath.moveToPoint(CGPointMake(prevX, prevY))
      echoPath.moveToPoint(CGPointMake(prevX, prevEchoY))

      for (let i = 1; i < n; i++) {
        const x = padX + (i / (n - 1)) * usableW
        const s = samples[i] ?? 0
        const y = midY - s * scaleY
        const echoY = midY - s * scaleY * 0.62 + 2.5

        if (i === n - 1) {
          mainPath.addQuadCurveToPointControlPoint(CGPointMake(x, y), CGPointMake(prevX, prevY))
          echoPath.addQuadCurveToPointControlPoint(CGPointMake(x, echoY), CGPointMake(prevX, prevEchoY))
        } else {
          const midPtX = (prevX + x) * 0.5
          mainPath.addQuadCurveToPointControlPoint(
            CGPointMake(midPtX, (prevY + y) * 0.5),
            CGPointMake(prevX, prevY),
          )
          echoPath.addQuadCurveToPointControlPoint(
            CGPointMake(midPtX, (prevEchoY + echoY) * 0.5),
            CGPointMake(prevX, prevEchoY),
          )
        }
        prevX = x
        prevY = y
        prevEchoY = echoY
      }

      const cgMain = mainPath.CGPath
      this.bloomLayer.path = cgMain
      this.traceLayer.path = cgMain
      this.echoLayer.path = echoPath.CGPath

      CATransaction.commit()
    } catch {
      // Ignore transient frame geometry glitches
    }
  }

  private rebuildGrid(w: number, h: number): void {
    const path = UIBezierPath.bezierPath()
    for (const frac of [0.25, 0.5, 0.75]) {
      path.moveToPoint(CGPointMake(0, h * frac))
      path.addLineToPoint(CGPointMake(w, h * frac))
    }
    for (let i = 1; i < 8; i++) {
      const x = (w * i) / 8
      path.moveToPoint(CGPointMake(x, 0))
      path.addLineToPoint(CGPointMake(x, h))
    }
    this.gridLayer.path = path.CGPath
  }

  dispose(): void {
    this.rootView = null
    this.bgGradient = null
    this.gridLayer = null
    this.bloomLayer = null
    this.echoLayer = null
    this.traceLayer = null
    this.handle = 0
  }
}
