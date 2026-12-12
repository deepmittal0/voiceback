import MWDATCore
import MWDATCamera
import UIKit
import WebKit

// Appended to DisplayViewModel.swift by the project generator. Both capabilities
// select the same device and share its already-started session.
extension DisplayViewModel {
  func showVoicebackCaption(_ text: String) async throws {
    guard isConnected, let display else { throw CameraUnavailable.disconnected }
    try await display.send(FlexBox(direction: .column) { MWDATDisplay.Text(text, style: .heading) })
  }
  private enum CameraUnavailable: Error { case disconnected }
  var voicebackSession: DeviceSession? { deviceSession as? DeviceSession }
}

@MainActor
final class GlassesCamera: NSObject, WKScriptMessageHandlerWithReply {
  let display: DisplayViewModel
  var origin: URL?
  private var camera: MWDATCamera.Camera?
  private let tokens = ListenerTokenBag()
  private var latest: Data?
  private var epoch = 0
  init(_ display: DisplayViewModel) {
    self.display = display
    super.init()
    NotificationCenter.default.addObserver(self, selector: #selector(leaving(_:)), name: UIApplication.willResignActiveNotification, object: nil)
  }
  @objc private func leaving(_ notification: Notification) { stop() }
  func stop() {
    epoch += 1
    tokens.clear()
    camera?.stop()
    camera = nil
    latest = nil
  }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    guard message.frameInfo.isMainFrame, let origin, message.frameInfo.request.url == origin else {
      replyHandler(nil, "Unexpected origin"); return
    }
    switch message.body as? String {
    case "stop": stop(); replyHandler(true,nil)
    case "frame":
      guard camera != nil, display.isConnected else { stop(); replyHandler(nil,"Camera disconnected."); return }
      let data = latest
      latest = nil
      replyHandler(data?.base64EncodedString(),nil)
    case "start":
      stop()
      let ticket = epoch
      Task {
        do {
          let wearables = Wearables.shared
          if try await wearables.checkPermissionStatus(.camera) != .granted {
            guard try await wearables.requestPermission(.camera) == .granted else { throw CameraIssue.permission }
          }
          guard ticket == epoch else { throw CameraIssue.retry }
          if !display.isConnected { await display.attachToDisplay() }
          for _ in 0..<100 {
            if display.isConnected || ticket != epoch { break }
            try await Task.sleep(for: .milliseconds(100))
          }
          guard ticket == epoch, display.isConnected, let session = display.voicebackSession,
                let capability = try session.addCamera(config: StreamConfiguration(videoCodec: .raw, resolution: .low, frameRate: 15)) else { throw CameraIssue.retry }
          camera = capability
          capability.stream.videoFramePublisher.listen { [weak self] frame in
            guard let jpeg = frame.makeUIImage()?.jpegData(compressionQuality: 0.65) else { return }
            Task { @MainActor in if let self, self.epoch == ticket { self.latest = jpeg } }
          }.store(in: tokens)
          capability.stream.start()
          replyHandler(true,nil)
        } catch { replyHandler(nil,error.localizedDescription) }
      }
    default: replyHandler(nil,"Unknown camera action.")
    }
  }
  enum CameraIssue: LocalizedError {
    case permission, retry
    var errorDescription: String? {
      switch self {
      case .permission: return "Glasses camera permission was denied."
      case .retry: return "Check registration and display connection, then start the camera again."
      }
    }
  }
}
