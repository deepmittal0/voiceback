@preconcurrency import AVFoundation
@preconcurrency import Speech
import UIKit
import WebKit

// SFSpeech accepts audio buffers on the audio thread. This wrapper carries just
// that documented, thread-safe operation; lifecycle/UI remain on the main actor.
private final class OnDeviceSpeechFeed: @unchecked Sendable {
  let request = SFSpeechAudioBufferRecognitionRequest()
  func append(_ buffer: AVAudioPCMBuffer) { request.append(buffer) }
}

@MainActor
final class LocalSpeech: NSObject, WKScriptMessageHandlerWithReply {
  var origin: URL?
  private enum MicError: Error { case invalidFormat }
  private var epoch = 0
  private var engine: AVAudioEngine?
  private var feed: OnDeviceSpeechFeed?
  private var speechTask: SFSpeechRecognitionTask?
  private var recognizer: SFSpeechRecognizer?
  private var transcript = ""
  private var status = "Listener microphone off."
  private var sessionActive = false
  private var previousAudio: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
  private var isStarting = false
  private static let locales: Set<String> = ["en-US","zh-CN","hi-IN","es-ES","ar-SA","fr-FR","bn-IN","pt-BR","id-ID","ur-PK","ru-RU","de-DE","ja-JP","pcm-NG","arz-EG","mr-IN","vi-VN","te-IN","sw-KE","ha-NG","tr-TR","pnb-Arab-PK","tl-PH","ta-IN","yue-HK","wuu-CN","fa-IR","ko-KR","am-ET","th-TH"]

  override init() {
    super.init()
    NotificationCenter.default.addObserver(self, selector: #selector(backgrounded(_:)),
      name: UIApplication.didEnterBackgroundNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(audioInterrupted(_:)),
      name: AVAudioSession.interruptionNotification, object: nil)
  }

  @objc private func backgrounded(_ notification: Notification) { stop() }

  @objc private func audioInterrupted(_ notification: Notification) {
    guard let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
          AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
    stop()
  }

  func stop() {
    end("Listener microphone off.", clear: true)
  }

  private func end(_ message: String, clear: Bool) {
    epoch += 1
    isStarting = false
    if let engine {
      engine.stop()
      engine.inputNode.removeTap(onBus: 0)
    }
    engine = nil
    feed?.request.endAudio()
    feed = nil
    speechTask?.cancel()
    speechTask = nil
    recognizer = nil
    let audio = AVAudioSession.sharedInstance()
    if sessionActive {
      sessionActive = false
      try? audio.setActive(false, options: .notifyOthersOnDeactivation)
    }
    if let previousAudio {
      self.previousAudio = nil
      try? audio.setCategory(previousAudio.0, mode: previousAudio.1, options: previousAudio.2)
    }
    if clear { transcript = "" }
    status = message
  }

  func userContentController(
    _ controller: WKUserContentController,
    didReceive message: WKScriptMessage,
    replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void
  ) {
    guard message.frameInfo.isMainFrame, let origin, message.frameInfo.request.url == origin,
          let body = message.body as? [String: String] else { replyHandler(nil, "Invalid speech request."); return }
    switch body["action"] {
    case "stop":
      stop()
      replyHandler(true, nil)
    case "state":
      let state: [String: Any] = ["active": engine != nil || isStarting, "text": transcript, "status": status]
      replyHandler(state, nil)
    case "start":
      guard let locale = body["locale"], Self.locales.contains(locale),
            let speech = SFSpeechRecognizer(locale: Locale(identifier: locale)),
            speech.supportsOnDeviceRecognition else {
        replyHandler(nil, "This language does not have on-device recognition here.")
        return
      }
      stop()
      isStarting = true
      let ticket = epoch
      Task { @MainActor in
        let authorized = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
          SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
        }
        guard ticket == epoch else { replyHandler(nil, "Listener microphone stopped."); return }
        guard authorized else {
          end("Speech recognition permission was denied.", clear: true)
          replyHandler(nil, status)
          return
        }
        let canRecord = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
          AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) }
        }
        guard ticket == epoch else { replyHandler(nil, "Listener microphone stopped."); return }
        guard canRecord, speech.isAvailable, speech.supportsOnDeviceRecognition,
              UIApplication.shared.applicationState == .active else {
          end("Local recognition or microphone permission is unavailable.", clear: true)
          replyHandler(nil, status)
          return
        }
        do {
          try start(speech, ticket: ticket)
          isStarting = false
          replyHandler(true, nil)
          // Prevent indefinite capture if the embedded page stops polling.
          Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(45))
            guard let self, self.epoch == ticket else { return }
            self.end("Local listening limit reached. Start again if needed.", clear: false)
          }
        } catch {
          end("The local microphone or speech engine could not start.", clear: true)
          replyHandler(nil, status)
        }
      }
    default:
      replyHandler(nil, "Unknown speech request.")
    }
  }

  private func start(_ speech: SFSpeechRecognizer, ticket: Int) throws {
    let audio = AVAudioSession.sharedInstance()
    previousAudio = (audio.category, audio.mode, audio.categoryOptions)
    try audio.setCategory(.record, mode: .measurement)
    try audio.setActive(true)
    sessionActive = true
    let engine = AVAudioEngine()
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw MicError.invalidFormat }

    let feed = OnDeviceSpeechFeed()
    // Setting this property alone is insufficient: callers verify recognizer support, too.
    feed.request.requiresOnDeviceRecognition = true
    feed.request.shouldReportPartialResults = true
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
      feed.append(buffer)
    }
    self.engine = engine
    self.feed = feed
    self.recognizer = speech
    try engine.start()
    status = "Listening on this iPhone only. No cloud fallback."
    speechTask = speech.recognitionTask(with: feed.request) { [weak self] result, error in
      let text = result?.bestTranscription.formattedString
      let final = result?.isFinal == true
      let failed = error != nil
      Task { @MainActor [weak self] in
        guard let self, self.epoch == ticket else { return }
        if let text { self.transcript = String(text.suffix(2000)) }
        if final || failed {
          self.end(failed ? "Local transcription ended." : "Listener microphone off.", clear: false)
        }
      }
    }
  }
}
