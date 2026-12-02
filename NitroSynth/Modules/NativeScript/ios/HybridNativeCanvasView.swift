internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Container UIView that keeps its hosted NativeScript-created UIView pinned to bounds.
final class NativeCanvasHostContainerView: UIView {
  weak var hostedView: UIView?

  override func layoutSubviews() {
    super.layoutSubviews()
    hostedView?.frame = bounds
  }
}

/// Hosts any UIView instantiated in TypeScript through NativeScript directly inside
/// NitroUI's Starlight layout tree.
final class HybridNativeCanvasView: HybridNativeCanvasViewSpec {
  typealias AllowedChildrenType = any View

  let view = NativeCanvasHostContainerView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var retainedHostedView: UIView?

  override init() throws {
    try super.init()
    view.clipsToBounds = true
    view.backgroundColor = .clear
  }

  deinit {
    let existing = retainedHostedView
    let container = view
    retainedHostedView = nil
    if Thread.isMainThread {
      if let existing, existing.superview === container {
        existing.removeFromSuperview()
      }
      container.hostedView = nil
    } else if let existing {
      DispatchQueue.main.async {
        if existing.superview === container {
          existing.removeFromSuperview()
        }
        container.hostedView = nil
      }
    }
  }

  var nativeViewAddress: Double = 0 {
    didSet {
      if nativeViewAddress == oldValue {
        return
      }
      detachHostedView()
      guard nativeViewAddress > 0,
            let rawPtr = UnsafeMutableRawPointer(bitPattern: UInt(nativeViewAddress))
      else {
        return
      }
      let targetView = Unmanaged<UIView>.fromOpaque(rawPtr).takeUnretainedValue()
      targetView.removeFromSuperview()
      targetView.frame = view.bounds
      targetView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      view.addSubview(targetView)
      view.hostedView = targetView
      retainedHostedView = targetView
      view.setNeedsLayout()
    }
  }

  private func detachHostedView() {
    if let existing = retainedHostedView {
      if existing.superview === view {
        existing.removeFromSuperview()
      }
      retainedHostedView = nil
    }
    view.hostedView = nil
  }

  func appendChild(child: any HybridViewSpec) throws {
    view.addSubview(child.view)
    child.parentReference = self
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    if child === beforeChild {
      return
    }
    view.insertSubview(child.view, belowSubview: beforeChild.view)
    child.parentReference = self
  }

  func removeChild(child: any HybridViewSpec) throws {
    child.view.removeFromSuperview()
    child.parentReference = nil
  }
}
