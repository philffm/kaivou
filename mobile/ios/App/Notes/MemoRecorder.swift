import AVFoundation

/// Recording a voice memo: AAC, mono, 32 kbit/s (about 240 KB a minute). Goes on in the background (UIBackgroundModes audio)
/// while it is locked; the file lands in the memo folder once it is kept.
@MainActor @Observable
final class MemoRecorder: NSObject, AVAudioRecorderDelegate {
    /// One for the app: a locked memo goes on while Notes is closed.
    static let shared = MemoRecorder()
    private(set) var recording = false
    private(set) var started: Date?
    /// The sound level now, 0…1, for the bars while recording.
    private(set) var level: Double = 0
    private(set) var problem: String?

    /// A memo may be at most this long: the library's files stay under the cloud's 16 MB.
    static let longest: TimeInterval = 60 * 60

    @ObservationIgnored private var recorder: AVAudioRecorder?
    @ObservationIgnored private var meter: Timer?
    @ObservationIgnored private var file: URL?

    static var settings: [String: Any] {
        [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 22_050, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 32_000,
         AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue]
    }

    var elapsed: TimeInterval { started.map { Date.now.timeIntervalSince($0) } ?? 0 }

    func start() async -> Bool {
        guard !recording else { return true }
        problem = nil
        guard await AVAudioApplication.requestRecordPermission() else {
            problem = String(localized: "Allow the microphone in Settings to record voice memos.")
            return false
        }
        // straight into the app's own folder: until it is uploaded, this file is the only copy
        try? FileManager.default.createDirectory(at: MemoFiles.folder, withIntermediateDirectories: true)
        let url = MemoFiles.folder.appending(path: "rec-\(UUID().uuidString).m4a")
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .spokenAudio, options: [.defaultToSpeaker, .allowBluetooth])
            try session.setActive(true, options: [])
            let r = try AVAudioRecorder(url: url, settings: Self.settings)
            r.delegate = self
            r.isMeteringEnabled = true
            guard r.record(forDuration: Self.longest) else { throw CocoaError(.fileWriteUnknown) }
            recorder = r; file = url
        } catch {
            problem = String(localized: "The microphone could not be started.")
            return false
        }
        recording = true
        started = .now
        meter = Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, let r = self.recorder else { return }
                r.updateMeters()
                self.level = max(0, min(1, (Double(r.averagePower(forChannel: 0)) + 50) / 50))
            }
        }
        return true
    }

    /// Stops and hands over the recording (file, seconds); nil when it was too short to be meant.
    func finish() -> (url: URL, seconds: Double)? {
        guard recording, let r = recorder, let url = file else { return nil }
        let seconds = r.currentTime
        r.stop()
        end()
        guard seconds >= 0.7 else { try? FileManager.default.removeItem(at: url); return nil }
        return (url, seconds)
    }

    /// Stops and throws the recording away.
    func discard() {
        recorder?.stop()
        recorder?.deleteRecording()
        end()
    }

    private func end() {
        meter?.invalidate(); meter = nil
        recorder = nil; file = nil
        recording = false; started = nil; level = 0
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    func clearProblem() { problem = nil }

    /// Called when the hour is full and the recorder stopped by itself: the memo is kept as it is.
    @ObservationIgnored var onLimit: (() -> Void)?

    nonisolated func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
        Task { @MainActor in if self.recording, self.recorder === recorder, recorder.currentTime == 0 { self.onLimit?() } }
    }
}
