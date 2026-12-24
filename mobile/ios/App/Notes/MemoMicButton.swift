import AVFoundation
import SwiftUI

/// The mic in the note composer. Tap: dictation where the phone recognises speech offline (otherwise a hint).
/// Hold: a voice memo is recorded; let go to keep it, slide up to lock it (it goes on, also in the background), slide left
/// to throw it away. A locked memo shows here again when Notes is opened while it records.
struct MemoMicButton: View {
    var canDictate: Bool
    var dictating: Bool
    var onTap: () -> Void
    var onMemo: (URL, Double) -> Void

    @State private var pressedAt: Date?
    @State private var drag: CGSize = .zero
    @State private var holdTask: Task<Void, Never>?
    @State private var hint: LocalizedStringKey?
    private var recorder: MemoRecorder { .shared }
    @Environment(Speaker.self) private var speaker

    private static let lockDistance: CGFloat = 70
    private static let cancelDistance: CGFloat = 110
    private static let holdTime = 0.28

    var body: some View {
        // recording and no finger on the mic: it was locked (or Notes was opened again while it records)
        if recorder.recording && pressedAt == nil { lockedBar } else { mic }
    }

    private var mic: some View {
        Image(systemName: recorder.recording ? "mic.fill" : dictating ? "stop.circle.fill" : "mic")
            .font(.title2)
            .foregroundStyle(recorder.recording ? Color.red : KaivoTokens.accent)
            .symbolEffect(.pulse, isActive: dictating)
            .frame(minWidth: 44, minHeight: 44)
            .contentShape(Rectangle())
            .offset(x: recorder.recording ? min(0, drag.width) : 0, y: recorder.recording ? min(0, drag.height) : 0)
            .overlay(alignment: .top) {
                if recorder.recording {
                    Image(systemName: drag.height < -Self.lockDistance / 2 ? "lock.fill" : "lock.open")
                        .font(.footnote)
                        .padding(8)
                        .background(.thinMaterial, in: Capsule())
                        .offset(y: -56)
                        .accessibilityHidden(true)
                }
            }
            .overlay(alignment: .topTrailing) {
                if let hint {
                    Text(hint).font(.footnote).padding(.horizontal, 10).padding(.vertical, 6)
                        .background(.thinMaterial, in: Capsule()).fixedSize().offset(y: -50)
                        .transition(.opacity)
                }
            }
            .gesture(press)
            .accessibilityElement()
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(dictating ? Text("Stop dictating") : canDictate ? Text("Dictate") : Text("Record a voice memo"))
            .accessibilityAction { if canDictate || dictating { onTap() } else { Task { await startLocked() } } }
            .accessibilityAction(named: Text("Record voice memo")) { Task { await startLocked() } }
            .accessibilityIdentifier("dictate")
            .alert(Text("Voice memo"), isPresented: Binding(get: { recorder.problem != nil }, set: { if !$0 { recorder.clearProblem() } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(verbatim: recorder.problem ?? "")
            }
    }

    /// Recording, locked: the time, throw away, keep.
    private var lockedBar: some View {
        HStack(spacing: 12) {
            Button { recorder.discard(); Haptic.removed() } label: {
                Image(systemName: "trash").font(.title3)
            }
            .frame(minWidth: 44, minHeight: 44)
            .accessibilityLabel(Text("Discard voice memo"))
            TimelineView(.periodic(from: .now, by: 1)) { _ in
                Text(verbatim: MemoFiles.time(recorder.elapsed))
                    .monospacedDigit()
                    .foregroundStyle(.red)
                    .accessibilityLabel(Text("Recording"))
            }
            Button { keep() } label: {
                Image(systemName: "arrow.up.circle.fill").font(.title)
            }
            .frame(minWidth: 44, minHeight: 44)
            .accessibilityLabel(Text("Save voice memo"))
        }
        .onAppear { recorder.onLimit = { keep() } }
    }

    private var press: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if pressedAt == nil {
                    pressedAt = .now
                    holdTask = Task {
                        try? await Task.sleep(for: .seconds(Self.holdTime))
                        guard !Task.isCancelled, pressedAt != nil, !dictating else { return }
                        // the question about the microphone would end the hold: ask it now, record on the next hold
                        guard AVAudioApplication.shared.recordPermission == .granted else {
                            pressedAt = nil
                            _ = await AVAudioApplication.requestRecordPermission()
                            return
                        }
                        quiet()
                        if await recorder.start() { Haptic.light(); recorder.onLimit = { keep() } }
                    }
                }
                guard recorder.recording else { return }
                drag = value.translation
                if value.translation.height < -Self.lockDistance { pressedAt = nil; drag = .zero; Haptic.light() }
                else if value.translation.width < -Self.cancelDistance { recorder.discard(); drag = .zero; Haptic.removed() }
            }
            .onEnded { _ in
                holdTask?.cancel(); holdTask = nil
                let held = pressedAt.map { Date.now.timeIntervalSince($0) }
                drag = .zero
                guard let held else { return }   // locked: the bar takes over
                pressedAt = nil
                if recorder.recording { keep() }
                else if held < Self.holdTime { tapped() }
            }
    }

    private func tapped() {
        if canDictate || dictating { onTap(); return }
        withAnimation { hint = "Hold to record a voice memo" }
        Task { try? await Task.sleep(for: .seconds(2.5)); withAnimation { hint = nil } }
    }

    /// VoiceOver: a memo starts locked, as a hold is no gesture there.
    private func startLocked() async {
        quiet()
        if await recorder.start() { recorder.onLimit = { keep() } }
    }

    /// Read-aloud and podcasts pause while a memo is recorded.
    private func quiet() {
        speaker.remotePause()
        if AudioPlayer.shared.playing { AudioPlayer.shared.pause() }
    }

    private func keep() {
        if let memo = recorder.finish() { Haptic.done(); onMemo(memo.url, memo.seconds) }
    }
}
