import Foundation

/// The sounds of voice memos on this device, one file per note, named by the note's id; and the memos still to be put up.
/// Unlike books these files can be the only copy (not uploaded yet), so they are kept in the backup and stay when a
/// library is left.
enum MemoFiles {
    static var folder: URL { LibraryStore.folder.appending(path: "memos", directoryHint: .isDirectory) }

    /// nil for anything that is not a note id (`n_` and letters or digits).
    static func url(id: String, in folder: URL = folder) -> URL? {
        guard id.hasPrefix("n_"), id.count <= 48, id.dropFirst(2).allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }) else { return nil }
        return folder.appending(path: id + ".m4a")
    }

    static func exists(_ id: String) -> Bool { url(id: id).map { FileManager.default.fileExists(atPath: $0.path) } ?? false }

    /// Moves a recording in under the note's id.
    static func keep(_ recording: URL, as id: String) throws {
        guard let file = url(id: id) else { throw CocoaError(.fileWriteInvalidFileName) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: file)
        try FileManager.default.moveItem(at: recording, to: file)
    }

    static func write(_ data: Data, id: String, in folder: URL = folder) throws {
        guard let file = url(id: id, in: folder) else { throw CocoaError(.fileWriteInvalidFileName) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try data.write(to: file, options: .atomic)
    }

    static func remove(_ id: String) {
        if let file = url(id: id) { try? FileManager.default.removeItem(at: file) }
        pending.remove(id)
    }

    // MARK: - Still to be put up

    private static let pendingKey = "memosToUpload"
    static var pending: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: pendingKey) ?? []) }
        set { UserDefaults.standard.set(newValue.sorted(), forKey: pendingKey) }
    }

    /// "Voice memo · 0:42": the text of a memo until the phone has recognised what was said.
    static func placeholder(_ seconds: Double) -> String {
        String(localized: "Voice memo · \(time(seconds))")
    }

    /// "0:42", "12:05", "1:02:09".
    static func time(_ seconds: Double) -> String {
        let s = max(0, Int(seconds)), h = s / 3600, m = (s % 3600) / 60, r = s % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%d:%02d", m, r)
    }
}
