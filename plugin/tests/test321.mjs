// Voice memos: the note carries `audio`, the sound lies encrypted in a/ named after the note (modules/memoCloud.js, formats/memo-v1.md).
import { setup, imp } from './harness.mjs'; import assert from 'assert';
setup({});
const C = await imp('modules/syncCrypto.js');
const { createMemoCloud, cleanAudio, memoTime, MEMO_MAX_BYTES } = await imp('modules/memoCloud.js');
const keys = await C.subKeys(new Uint8Array(32).fill(7));
const files = new Map();
const store = {
    async get(p) { return files.has(p) ? { bytes: files.get(p), etag: 'e' } : null; },
    async put(p, bytes) { files.set(p, new Uint8Array(bytes)); return {}; },
    async remove(p) { return files.delete(p); },
};
const cloud = createMemoCloud({ open: async () => ({ store, keys }) });
const sound = new TextEncoder().encode('ftypM4A the sound of a memo');
assert.deepEqual(await cloud.put('n_abc123', sound), { uploaded: true });
const [path] = files.keys();
assert(/^a\/[0-9a-f]{64}\.m4a$/.test(path), 'opaque name, outside r/: ' + path);
assert.equal(path, await cloud.pathOf(keys, 'n_abc123'), 'the name comes from the note id alone');
assert(!Buffer.from(files.get(path)).toString('latin1').includes('sound of a memo'), 'nothing readable on the server');
assert.deepEqual(await cloud.fetch('n_abc123'), sound);
await assert.rejects(cloud.fetch('n_other'), (e) => e.kind === 'notYet', 'a memo whose sound is not up yet says so');
assert.deepEqual(await cloud.put('n_big', new Uint8Array(MEMO_MAX_BYTES + 1)), { uploaded: false, reason: 'tooBig' });
store.put = async () => { throw new Error('This file is too large for byPhil Cloud.'); };
assert.deepEqual(await cloud.put('n_413', sound), { uploaded: false, reason: 'tooBig' }, 'a 413 is no error that repeats');
await cloud.remove('n_abc123'); assert.equal(files.size, 0);
await assert.rejects(createMemoCloud({ open: async () => null }).fetch('n_x'), (e) => e.kind === 'noLibrary');

assert.deepEqual(cleanAudio({ dur: 42.37, size: 1000, mime: 'x' }), { mime: 'audio/mp4', dur: 42.4, size: 1000 });
assert.equal(cleanAudio({ dur: 0, size: 5 }), null); assert.equal(cleanAudio(null), null);
assert.equal(memoTime(42.9), '0:42'); assert.equal(memoTime(725), '12:05'); assert.equal(memoTime(3729), '1:02:09');

// the note keeps its audio through add and edits
const mem = {}; const storage = { get: async (k) => { if (Array.isArray(k)) return Object.fromEntries(k.filter((x) => x in mem).map((x) => [x, mem[x]])); const o = {}; for (const [x, d] of Object.entries(k)) o[x] = x in mem ? mem[x] : d; return o; }, set: async (o) => Object.assign(mem, o), remove: (k, cb) => { delete mem[k]; cb && cb(); } };
const { createNotesStore } = await imp('modules/notesStore.js');
const notes = createNotesStore({ storage, mark: async () => {} });
const rec = await notes.add({ text: 'Voice memo · 0:42', audio: { dur: 42, size: 600 } });
assert.deepEqual(rec.audio, { mime: 'audio/mp4', dur: 42, size: 600 });
assert.deepEqual((await notes.update(rec.id, { text: 'what was said' })).audio, rec.audio, 'an edit keeps the sound');
assert.equal((await notes.add({ text: 'plain', audio: { dur: -1 } })).audio, undefined);

// the bytes Android's SyncCrypto.encryptBytes must give for the same keys and nonce (MemoCloudTest.kt)
const fixed = await C.encryptBytes(keys, new TextEncoder().encode('memo'), new Uint8Array(12).fill(1));
assert.equal(Buffer.from(fixed).toString('hex'), '01010101010101010101010101aa59e4da62ad71c22c965c79285490a790ee47e3');
assert.equal(await C.nameOf(keys, 'memo', 'n_abc123'), 'ee2cea95195a173dec2a0ff6936ed25b6a2929e850b560b96754c4e5f5c91c74');
console.log('TEST 321 OK'); process.exit(0);
