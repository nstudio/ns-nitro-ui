internal import Foundation

private let cachedMetadataPathCString: UnsafePointer<CChar>? = {
  guard let path = Bundle.module.path(forResource: "metadata-ios-sim", ofType: "nsmd") else {
    return nil
  }
  return UnsafePointer(strdup(path))
}()

@_cdecl("ns_nitroui_metadata_path")
public func nsNitroUIMetadataPath() -> UnsafePointer<CChar>? {
  return cachedMetadataPathCString
}
