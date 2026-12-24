import Speech

/// What was said in a voice memo, recognised on this iPhone only (no server, no model elsewhere). nil where the phone
/// cannot do that offline for the reader's language, or the reader said no.
enum MemoTranscriber {
    static func text(of file: URL) async -> String? {
        guard let recognizer = Dictation.recognizer(), recognizer.isAvailable else { return nil }
        let allowed = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
            SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) }
        }
        guard allowed else { return nil }
        let request = SFSpeechURLRecognitionRequest(url: file)
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = false
        request.addsPunctuation = true
        return await withCheckedContinuation { (c: CheckedContinuation<String?, Never>) in
            var done = false
            recognizer.recognitionTask(with: request) { result, error in
                guard !done else { return }
                if let result, result.isFinal {
                    done = true
                    c.resume(returning: result.bestTranscription.formattedString.trimmingCharacters(in: .whitespacesAndNewlines))
                } else if error != nil {
                    done = true
                    c.resume(returning: nil)
                }
            }
        }
    }
}
