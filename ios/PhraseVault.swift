import Foundation
import WebKit

// Web Crypto encrypts before this bridge. The native side only sees a sealed envelope.
// Unlike WebView IndexedDB, this survives the companion's per-launch loopback origin.
@MainActor
final class PhraseVault: NSObject, WKScriptMessageHandlerWithReply {
  var origin: URL?
  private let sizeLimit = 4_001_024
  private struct Envelope: Decodable {
    let version: Int
    let salt: String
    let iv: String
    let ciphertext: String
  }
  private func valid(_ data: Data) -> Bool {
    guard data.count <= sizeLimit,
          let env = try? JSONDecoder().decode(Envelope.self,from:data),env.version == 1,
          env.salt.utf8.count == 32,env.iv.utf8.count == 24,
          env.ciphertext.utf8.count >= 32,env.ciphertext.utf8.count % 2 == 0 else { return false }
    return [env.salt,env.iv,env.ciphertext].allSatisfy {
      $0.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
    }
  }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    guard message.frameInfo.isMainFrame,let origin,message.frameInfo.request.url == origin,
          let body=message.body as? [String:String] else { replyHandler(nil,"Invalid vault request.");return }
    do {
      let fm = FileManager.default
      let base = try fm.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:false)
      var folder=base.appendingPathComponent("VoicebackPrivate",isDirectory:true)
      var file=folder.appendingPathComponent("sealed-phrases.json")
      switch body["action"] {
      case "read":
        do {
          let data=try Data(contentsOf:file)
          guard valid(data),let text=String(data:data,encoding:.utf8) else {replyHandler(nil,"Invalid vault.");return}
          replyHandler(text,nil)
        } catch let e as NSError where e.domain == NSCocoaErrorDomain && e.code == NSFileReadNoSuchFileError {
          replyHandler(NSNull(),nil)
        }
      case "save":
        guard let text=body["value"],let data=text.data(using:.utf8),valid(data) else { replyHandler(nil,"Invalid vault envelope.");return }
        try fm.createDirectory(at:folder,withIntermediateDirectories:true)
        var values=URLResourceValues();values.isExcludedFromBackup=true
        try folder.setResourceValues(values)
        try data.write(to:file,options:[.atomic,.completeFileProtection])
        replyHandler(true,nil)
      case "delete":
        do { try fm.removeItem(at:file) }
        catch let e as NSError where e.domain == NSCocoaErrorDomain && e.code == NSFileNoSuchFileError {}
        replyHandler(true,nil)
      default: replyHandler(nil,"Unknown vault action.")
      }
    } catch { replyHandler(nil,"Device vault is unavailable.") }
  }
}
