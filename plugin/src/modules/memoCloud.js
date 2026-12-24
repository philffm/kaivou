// modules/memoCloud.js — the sounds of voice memos in the library's place (plugin/formats/memo-v1.md): `a/<name>.m4a`,
// encrypted. Not sync records: engines list `r/` only. `open()` → { store, keys, place } of the library, or null.
import { encryptBytes, decryptBytes, nameOf } from './syncCrypto.js';

export const MEMO_DIR = 'a';
export const MEMO_MAX_BYTES = 15 * 1024 * 1024;   // the cloud takes files of up to 16 MB, encryption adds 29 bytes
export const MEMO_MIME = 'audio/mp4';

const fail = (kind, message) => Object.assign(new Error(message || kind), { kind });

/** The `audio` field of a note, cleaned; null when it is no memo. */
export function cleanAudio(a) {
    if (!a || typeof a !== 'object') return null;
    const dur = Math.round(Number(a.dur) * 10) / 10, size = Math.round(Number(a.size));
    if (!(dur > 0) || dur > 4 * 3600 || !(size > 0) || size > MEMO_MAX_BYTES) return null;
    return { mime: MEMO_MIME, dur, size };
}

/** "0:42", "12:05", "1:02:09". */
export function memoTime(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

export function createMemoCloud({ open }) {
    const need = async () => { const lib = await open(); if (!lib) throw fail('noLibrary', 'no library'); return lib; };
    const pathOf = async (keys, noteId) => `${MEMO_DIR}/${await nameOf(keys, 'memo', String(noteId))}.m4a`;

    /** Puts a memo's sound up. → { uploaded: true } or { uploaded: false, reason: 'tooBig' } (it then stays on the device). */
    async function put(noteId, bytes) {
        if (!noteId || !bytes || !bytes.length) throw fail('empty', 'empty memo');
        if (bytes.length > MEMO_MAX_BYTES) return { uploaded: false, reason: 'tooBig' };
        const { store, keys } = await need();
        try {
            await store.put(await pathOf(keys, noteId), await encryptBytes(keys, bytes), { contentType: 'application/octet-stream' });
        } catch (e) {
            if (/too large|413/i.test(String(e && e.message))) return { uploaded: false, reason: 'tooBig' };
            throw e;
        }
        return { uploaded: true };
    }

    /** → the sound's bytes; error kind 'notYet' when the recording device has not put it up (yet). */
    async function fetch(noteId) {
        const { store, keys } = await need();
        const got = await store.get(await pathOf(keys, noteId));
        if (!got) throw fail('notYet', 'not uploaded yet');
        return decryptBytes(keys, got.bytes);
    }

    /** Deletes the sound of a deleted memo; a sound that is not there is fine. */
    async function remove(noteId) {
        const { store, keys } = await need();
        await store.remove(await pathOf(keys, noteId));
    }

    return { put, fetch, remove, pathOf };
}
