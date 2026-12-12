import SwiftUI
import WebKit
import Network
import MWDATDisplay

// Only immutable bundled assets are served, on a randomly assigned loopback port.
final class AssetServer: @unchecked Sendable {
  let listener: NWListener
  let files: [String: URL]
  init() throws {
    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: parameters)
    let root = Bundle.main.resourceURL!.appendingPathComponent("VoicebackSite")
    var index = [String: URL]()
    for folder in ["web", "assets"] {
      let directory = root.appendingPathComponent(folder)
      guard let items = FileManager.default.enumerator(at: directory, includingPropertiesForKeys: nil) else { throw CocoaError(.fileNoSuchFile) }
      for case let url as URL in items {
        index[String(url.path.dropFirst(root.path.count))] = url
      }
    }
    files = index
  }
  func start(ready: @escaping @Sendable (URL) -> Void) {
    listener.stateUpdateHandler = { [weak self] state in
      if case .ready = state, let port = self?.listener.port {
        ready(URL(string: "http://127.0.0.1:\(port.rawValue)/web/index.html")!)
      }
    }
    listener.newConnectionHandler = { [weak self] conn in
      conn.start(queue: .global()); self?.receive(conn, Data())
    }
    listener.start(queue: .global())
  }
  func stop() {
    listener.stateUpdateHandler = nil
    listener.newConnectionHandler = nil
    listener.cancel()
  }
  private func receive(_ c: NWConnection, _ previous: Data) {
    c.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] data,_,done,error in
      guard let self, let data, error == nil else { c.cancel(); return }
      let input = previous + data
      guard input.count <= 16384 else { c.cancel(); return }
      guard let header = String(data: input, encoding: .utf8), header.contains("\r\n\r\n") else {
        if done { c.cancel() } else { self.receive(c,input) }; return
      }
      let fields = header.components(separatedBy: "\r\n")[0].split(separator: " ")
      let file = fields.count == 3 && fields[0] == "GET" ? self.files[String(fields[1])] : nil
      let body = file.flatMap { try? Data(contentsOf: $0) }
      let types = ["html":"text/html", "js":"application/javascript","mjs":"application/javascript","wasm":"application/wasm"]
      let mime = types[file?.pathExtension ?? ""] ?? "application/octet-stream"
      let payload = body ?? Data()
      var response = Data("HTTP/1.1 \(body == nil ? "404 Not Found":"200 OK")\r\nContent-Type: \(mime)\r\nContent-Length: \(payload.count)\r\nConnection: close\r\n\r\n".utf8)
      response.append(payload)
      c.send(content: response, completion: .contentProcessed { _ in c.cancel() })
    }
  }
  deinit { listener.cancel() }
}

struct VoicebackPhoneView: UIViewRepresentable {
  let display: DisplayViewModel
  @MainActor final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    let display: DisplayViewModel
    let glasses: GlassesCamera
    var server: AssetServer?
    var origin: URL?
    init(_ display: DisplayViewModel) { self.display = display; self.glasses = GlassesCamera(display) }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
      decisionHandler(action.request.url == origin ? .allow : .cancel)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
      guard message.frameInfo.isMainFrame, let origin, message.frameInfo.request.url == origin,
            let phrase = message.body as? String, !phrase.isEmpty, phrase.count <= 80 else { return }
      Task { await display.send(FlexBox(direction: .column) { MWDATDisplay.Text(phrase, style: .heading) }) }
    }
  }
  func makeCoordinator() -> Bridge { Bridge(display) }
  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.websiteDataStore = .nonPersistent()
    let bridge = context.coordinator
    config.userContentController.addScriptMessageHandler(bridge.glasses, contentWorld: .page, name: "glassesCamera")
    config.userContentController.add(bridge, name: "confirmedCaption")
    let view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = bridge
    do {
      let server = try AssetServer()
      bridge.server = server
      server.start { url in
        Task { @MainActor in bridge.origin = url; bridge.glasses.origin = url; view.load(URLRequest(url: url)) }
      }
    } catch { view.loadHTMLString("Local app could not start.", baseURL: nil) }
    return view
  }
  func updateUIView(_ view: WKWebView, context: Context) {}
  static func dismantleUIView(_ view: WKWebView, coordinator: Bridge) {
    view.configuration.userContentController.removeScriptMessageHandler(forName: "confirmedCaption")
    coordinator.glasses.stop()
    view.configuration.userContentController.removeScriptMessageHandler(forName: "glassesCamera", contentWorld: .page)
    coordinator.server?.stop()
  }
}
