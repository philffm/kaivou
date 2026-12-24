import AVFoundation
import Speech

/// Speaking a note: the phone's own speech recognition, on the device only (nothing leaves it).
/// Offered only where the system can recognise the reader's language without the network.
@MainActor @Observable
final class Dictation {
    private(set) var listening = false
    /// Set when the reader said no to the microphone or speech recognition, or it broke off.
    private(set) var problem: String?

    @ObservationIgnored private let engine = AVAudioEngine()
    @ObservationIgnored private var request: SFSpeechAudioBufferRecognitionRequest?
    @ObservationIgnored private var task: SFSpeechRecognitionTask?
    /// Counts the sessions, so words that arrive after a cancel (the note was saved) are dropped.
    @ObservationIgnored private var session = 0

    /// The recognizer for the reader's language, if it works offline on this device.
    nonisolated static func recognizer(_ locale: Locale = .current) -> SFSpeechRecognizer? {
        guard let r = SFSpeechRecognizer(locale: locale), r.supportsOnDeviceRecognition else { return nil }
        return r
    }

    nonisolated static var isSupported: Bool { recognizer() != nil }

    /// What the field holds while speaking: what was written before, then what is said, with one space between.
    nonisolated static func join(_ base: String, _ spoken: String) -> String {
        let said = spoken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !said.isEmpty else { return base }
        guard let last = base.last else { return said }
        return last.isWhitespace ? base + said : base + " " + said
    }

    /// Starts listening; `update` gets the whole text (base + what was said so far) as it grows.
    func start(base: String, update: @escaping (String) -> Void) async {
        guard !listening, let recognizer = Self.recognizer(), recognizer.isAvailable else { return }
        problem = nil
        guard await Self.allowed() else {
            problem = String(localized: "Allow the microphone and speech recognition in Settings to speak notes.")
            return
        }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = true
        request.addsPunctuation = true
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: [.duckOthers])
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let input = engine.inputNode
            input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buffer, _ in request.append(buffer) }
            engine.prepare()
            try engine.start()
        } catch {
            finish()
            problem = String(localized: "The microphone could not be started.")
            return
        }
        self.request = request
        listening = true
        session += 1
        let mine = session
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            let text = result?.bestTranscription.formattedString
            let done = error != nil || (result?.isFinal ?? false)
            Task { @MainActor in
                guard let self, mine == self.session else { return }
                if let text { update(Self.join(base, text)) }
                if done { self.finish() }
            }
        }
    }

    func clearProblem() { problem = nil }

    /// Stops listening; what was recognised so far stays in the field.
    func stop() {
        guard listening else { return }
        request?.endAudio()
        finish()
    }

    /// Stops listening and drops what is still on its way: the note was saved or the view went away.
    func cancel() {
        session += 1
        task?.cancel()
        finish()
    }

    private func finish() {
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.finish()
        task = nil; request = nil
        listening = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private static func allowed() async -> Bool {
        let speech = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
            SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) }
        }
        guard speech else { return false }
        return await AVAudioApplication.requestRecordPermission()
    }
}
