# Voice memos in the library — format v1

A voice memo is a note with a sound file. The note is an ordinary `note` sync record; the sound lies beside the records,
encrypted, as books do (`book-v1.md`).

| Part | Where |
| --- | --- |
| The note: `kind: 'note'`, `text`, `tags`, `created` … plus `audio` | `r/<name>`, a sync record as every note |
| The sound (AAC in MP4, mono, about 32 kbit/s) | `a/<nameOf(keys, 'memo', noteId)>.m4a`, `encryptBytes` |

## The record

`audio: { mime: 'audio/mp4', dur: <seconds, one decimal>, size: <bytes of the sound before encryption> }`

- `kind` stays `'note'` and `text` is never empty: apps that do not know `audio` show the note as text and keep the field
  (all three engines carry fields they do not know). The text is "Voice memo · 0:42" in the language of the recording
  device, or what the iPhone recognised from the sound on the device itself (only while the text is still the placeholder).
- The sound's name comes from the note's id alone, so a device that only gets the tombstone of a deleted memo knows which file
  goes with it.

## Rules

- Recorded on the iPhone and on Android; the extension plays them (fetched when Play is pressed, nothing kept).
- At most an hour and 15 MB: the cloud takes files of up to 16 MB.
- A memo stays on the device that made it until that device writes to a library (iOS: write-back on, not a Files folder).
  It waits there; the record can reach other devices before the sound does: they say "not uploaded yet" and try again.
- Deleting the note deletes the sound in the library, on the device that deletes it. A device that pulls the tombstone only
  drops its own copy. A sound whose note was deleted elsewhere while it was not yet uploaded never goes up.
- No memo is sent anywhere else; no LLM transcription.

## State

1. Done: recording (iOS `App/Notes/MemoRecorder.swift`, Android `MemoRecorder.kt`), `memoCloud.js`, Android `MemoCloud.kt`.
2. Open: confirm on the byPhil Cloud server that it accepts the `a/` folder (as for `b/`, see `book-v1.md`).
3. Open: sounds left in the library when a note was deleted on a device that could not reach it are not cleaned up yet.
