import AVFoundation
import SwiftUI

/// Plays one voice memo at a time; read-aloud and podcasts pause for it.
@MainActor @Observable
final class MemoPlayer: NSObject, AVAudioPlayerDelegate {
    static let shared = MemoPlayer()
    private(set) var playing: String?
    private(set) var loading: String?
    @ObservationIgnored private var player: AVAudioPlayer?

    func toggle(_ id: String, library: Library, speaker: Speaker) async throws {
        if playing == id { stop(); return }
        stop()
        loading = id
        defer { if loading == id { loading = nil } }
        let file = try await library.memoFile(id)
        guard loading == id else { return }
        speaker.remotePause()
        if AudioPlayer.shared.playing { AudioPlayer.shared.pause() }
        try AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        try AVAudioSession.sharedInstance().setActive(true, options: [])
        let p = try AVAudioPlayer(contentsOf: file)
        p.delegate = self
        p.play()
        player = p
        playing = id
    }

    func progress(_ id: String) -> Double {
        guard playing == id, let player, player.duration > 0 else { return 0 }
        return player.currentTime / player.duration
    }

    func stop() {
        player?.stop(); player = nil
        playing = nil
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in if self.player === player { self.stop() } }
    }
}

/// The play line of a voice memo in Notes.
struct MemoPlayerView: View {
    let id: String
    let seconds: Double
    @Environment(Library.self) private var library
    @Environment(Speaker.self) private var speaker
    @State private var problem: LocalizedStringKey?
    private var player: MemoPlayer { .shared }

    var body: some View {
        let on = player.playing == id
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 10) {
                Button {
                    problem = nil
                    Task {
                        do { try await player.toggle(id, library: library, speaker: speaker) }
                        catch { problem = Self.say(error) }
                    }
                } label: {
                    Group {
                        if player.loading == id { ProgressView() } else { Image(systemName: on ? "pause.circle.fill" : "play.circle.fill").font(.title) }
                    }
                    .frame(width: 44, height: 44)
                }
                .buttonStyle(.borderless)
                .accessibilityLabel(on ? Text("Pause voice memo") : Text("Play voice memo, \(MemoFiles.time(seconds))"))
                TimelineView(.periodic(from: .now, by: 0.25)) { _ in
                    ProgressView(value: player.progress(id)).tint(KaivoTokens.accent)
                }
                .accessibilityHidden(true)
                Text(verbatim: MemoFiles.time(seconds)).font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(.secondary) }
        }
    }

    private static func say(_ error: Error) -> LocalizedStringKey {
        let text = String(describing: error)
        if text.contains("not uploaded yet") { return "Not uploaded yet: the phone that recorded it sends it with its next sync." }
        return "The voice memo could not be loaded."
    }
}
