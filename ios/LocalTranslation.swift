import Foundation
import WebKit
#if canImport(Translation) && compiler(>=6.2)
import Translation
#endif

/// Converts text only; it neither displays nor confirms any caption.
@MainActor
final class LocalTranslation: NSObject, WKScriptMessageHandlerWithReply {
  var origin: URL?

  private static let languages: Set<String> = [
    "ar", "bn", "de", "en", "es", "fr", "hi", "id", "ja", "ko", "mr", "pt",
    "ru", "ta", "te", "th", "tr", "vi", "zh",
  ]
  private static let maxTextBytes = 4_000
  private var inProgress = false

  func userContentController(
    _ controller: WKUserContentController,
    didReceive message: WKScriptMessage,
    replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void
  ) {
    guard message.frameInfo.isMainFrame, let origin, message.frameInfo.request.url == origin,
          let body = message.body as? [String: String],
          let action = body["action"], action == "status" || action == "translate",
          let source = body["source"], Self.languages.contains(source),
          let target = body["target"], Self.languages.contains(target) else {
      replyHandler(nil, "Invalid translation request.")
      return
    }
    guard source != target else {
      replyHandler(["state": "unsupported"], nil)
      return
    }
    let input: String?
    if action == "translate" {
      guard let text = body["text"], text.utf8.count <= Self.maxTextBytes,
            !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
        replyHandler(nil, "Provide non-empty text of at most 4,000 UTF-8 bytes.")
        return
      }
      input = text
    } else {
      input = nil
    }

    #if canImport(Translation) && compiler(>=6.2)
    if #available(iOS 26.0, *) {
      guard !inProgress else {
        replyHandler(["state": "busy"], nil)
        return
      }
      inProgress = true
      Task { @MainActor in
        defer { inProgress = false }
        let result = await process(source: source, target: target, input: input)
        replyHandler(result, nil)
      }
      return
    }
    #endif
    replyHandler(["state": "unavailable"], nil)
  }

  #if canImport(Translation) && compiler(>=6.2)
  @available(iOS 26.0, *)
  private func process(source: String, target: String, input: String?) async -> [String: String] {
    let from = Locale.Language(identifier: source)
    let to = Locale.Language(identifier: target)
    let availability = LanguageAvailability()
    switch await availability.status(from: from, to: to) {
    case .installed:
      guard let input else { return ["state": "ready"] }
      // Unlike a SwiftUI translation task, this session cannot request downloads.
      let session = TranslationSession(installedSource: from, target: to)
      do {
        let result = try await session.translate(input)
        guard !result.targetText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
          return ["state": "failed"]
        }
        return ["state": "ready", "text": result.targetText]
      } catch {
        // Language availability can change after the initial check.
        if await availability.status(from: from, to: to) == .supported { return missingPacks }
        return ["state": "failed"]
      }
    case .supported:
      return missingPacks
    case .unsupported:
      return ["state": "unsupported"]
    @unknown default:
      return ["state": "unavailable"]
    }
  }

  private var missingPacks: [String: String] {
    [
      "state": "missingPacks",
      "message": "Download both languages in iPhone Settings → Apps → Translate → Languages, then check again.",
    ]
  }
  #endif
}
