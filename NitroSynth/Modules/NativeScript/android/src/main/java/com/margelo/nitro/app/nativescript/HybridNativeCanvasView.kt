package com.margelo.nitro.app.nativescript

import android.content.Context
import android.view.View
import android.widget.FrameLayout
import com.margelo.nitro.ui.renderer.LayoutNode

class HybridNativeCanvasView(context: Context) : HybridNativeCanvasViewSpec() {
  override val view: View = FrameLayout(context)
  override val layoutNode: LayoutNode = LayoutNode()
  override var nativeViewAddress: Double = 0.0

  companion object : HybridNativeCanvasViewSpec.Companion {
    override fun constructor(context: Context): HybridNativeCanvasView {
      return HybridNativeCanvasView(context)
    }
  }
}
