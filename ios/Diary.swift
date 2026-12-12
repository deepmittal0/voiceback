import Foundation
import WebKit

// Opt-in, device-only self-reports. No biometric data or network transport.
@MainActor
final class Diary: NSObject, WKScriptMessageHandlerWithReply {
  var origin: URL?
  private let maxSize = 24 * 1024
  private let feelings: Set<String> = ["Comfortable", "Happy", "Calm", "Sad", "Frustrated", "Worried", "Need a pause"]
  private func valid(_ data: Data) -> Bool {
    guard data.count <= maxSize,
          let entries = (try? JSONDecoder().decode([String:String].self, from: data)),
          entries.count <= 366 else { return false }
    return entries.allSatisfy { key, value in
      let parts = value.split(separator:"|",omittingEmptySubsequences:false)
      guard let feeling=parts.first, feelings.contains(String(feeling)), parts.count<=2,
            key.range(of: #"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"#, options: .regularExpression) != nil else { return false }
      return parts.count==1 || ["1","2","3","4","5"].contains(String(parts[1]))
    }
  }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    guard message.frameInfo.isMainFrame, let origin, message.frameInfo.request.url == origin,
          let body = message.body as? [String:String] else { replyHandler(nil,"Invalid diary request."); return }
    do {
      let fm = FileManager.default
      let base = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
      var folder = base.appendingPathComponent("VoicebackPrivate", isDirectory: true)
      var file = folder.appendingPathComponent("self-reports.json")
      switch body["action"] {
      case "load":
        do {
          let data = try Data(contentsOf: file)
          guard valid(data), let value = String(data:data,encoding:.utf8) else { replyHandler(nil,"Invalid diary."); return }
          replyHandler(value,nil)
        } catch let error as NSError where error.domain == NSCocoaErrorDomain && error.code == NSFileReadNoSuchFileError {
          replyHandler("{}",nil)
        }
      case "save":
        guard let value=body["value"],let data=value.data(using:.utf8),valid(data) else { replyHandler(nil,"Invalid diary."); return }
        try fm.createDirectory(at:folder,withIntermediateDirectories:true)
        var excluded = URLResourceValues(); excluded.isExcludedFromBackup = true
        try folder.setResourceValues(excluded)
        try data.write(to:file,options:[.atomic,.completeFileProtection])
        try file.setResourceValues(excluded)
        replyHandler(true,nil)
      case "delete":
        do { try fm.removeItem(at:file) }
        catch let error as NSError where error.domain == NSCocoaErrorDomain && error.code == NSFileNoSuchFileError {}
        replyHandler(true,nil)
      default: replyHandler(nil,"Unknown diary request.")
      }
    } catch { replyHandler(nil,"Private diary storage unavailable.") }
  }
}
