# Encrypted library place — format v1

How a Kaivou library lies on a server, and the rules every engine follows. Written down from the code on 2026-12-27; where
this text and the code differ, the code and its shared vectors win, and this text needs a fix.

| Engine | Code | Used by |
| --- | --- | --- |
| JavaScript | `plugin/src/modules/sync*.js` | the extension; the iPhone app runs the same modules in JavaScriptCore (`mobile/ios/js/appSync.js`) |
| Kotlin | `mobile/android/app/src/main/java/eu/byphil/aishcompanion/sync/` | the Android app |
| Lua | `koreader/aish.koplugin/aishlib/{library,stamps,crypto}.lua` | KOReader |

Shared vector: `plugin/tests/gen-sync-vector.mjs`. Two engines against one folder: `plugin/tests/xsync.mjs`.

## Files of a place

| Path | Content | Encrypted |
| --- | --- | --- |
| `meta.json` | how the key is derived, and a check of the key | no |
| `r/<name>` | one record | yes, JSON |
| `feeds.bin` | the feed list | yes, JSON |
| `b/<name>.card`, `b/<name>.epub` | books, see [book-v1.md](book-v1.md) | yes |
| `a/<name>.m4a` | sound of a voice memo, see [memo-v1.md](memo-v1.md) | yes, bytes |

An engine ignores paths it does not know. The server sees the number, size and times of the files, not what they are about.

## Keys

```
passphrase (canonical spelling) --PBKDF2-SHA256, salt, 600,000 rounds--> master key, 32 bytes
master --HKDF-SHA256, empty salt, info "aish-sync-enc-v1"--> AES-256-GCM key
master --HKDF-SHA256, empty salt, info "aish-sync-name-v1"--> HMAC-SHA256 key for file names
```

- `meta.json`: `{ aish: "sync/1", mode: "encrypted", kdf: "pbkdf2-sha256", iterations, salt, check }`. `salt` is 16 random
  bytes in Base64. `check` is the encrypted text `aish-sync-ok`: a wrong passphrase is noticed before anything is written.
- It is created with "only if absent". When two devices race, the loser reads the winner's file.
- A phrase of four or more words from the word list is lower-cased and joined by single spaces, whatever separated the
  words. Any other passphrase is used exactly as typed. A suggested phrase has six words (66 bits).
- `<name>` = hex of HMAC(name key, `"<type>:<id>"`). The types for names are those of the records, plus `book` and `memo`.

## Encrypted files

`01 | nonce, 12 random bytes | AES-GCM ciphertext and tag`. JSON files are gzipped before encryption (at most 64 MB after
unpacking); books and sounds are encrypted as they are.

## Records

```jsonc
{
  "aish": "rec/1",
  "key": "article:<id>",                 // article | hl | coll | note, then an id of [A-Za-z0-9_.:-], 1 to 200 characters
  "rev": { "t": 1760000000000, "d": "<device id>" },
  "f": { "title": { "t": 1760000000000, "h": "<hash>" } },   // a stamp for every field
  "values": { "title": "…" },
  "deleted": true                        // only on a deletion marker; then `f` is empty and there are no values
}
```

- **The name must belong to the key.** A reader recomputes `<name>` from `key` and refuses a file that lies elsewhere.
- **Unknown fields** are kept and carried on. That is how a field can be added without a new version.
- **Unknown types** (`[a-z]{2,20}:…`) with a valid shape are left alone: not read, changed or removed. KOReader writes one,
  `activity:<device>`, its reading time per day.
- A file that cannot be read, decrypted or checked is skipped and reported. It is never a deletion and never overwritten.

### Fields

- Sets are one field per element, so two devices can both add: `tag:<lower-case name>` → the spelling, `src:<article id>` →
  a source of a collection. A removed element is a stamp without a value.
- Never synced: fields that are local or derived (`LOCAL_ONLY` in `syncStamps.js`). Everything else is.
- Prepared questions travel as `prepared: [{ q, a? }]`, at most eight.
- Pruned or empty full text means "not on this device", never "deleted". On a push the server's copy of the field is kept.

### Stamps

- `t` is a hybrid clock: the wall clock in ms, but always above every stamp the device has made or seen. `d` breaks ties.
- `h` is the cyrb53 hash (base 36) of the value's canonical JSON (keys sorted, `undefined` written as `u`). It detects
  changes and is no protection. A field gets a new stamp only when its hash changes, so stamping twice changes nothing.
- `rev.t` is the largest `t` of the fields.

## Merge

1. Per field the later stamp wins; equal times are decided by the device id of the record.
2. Equal hashes: nothing to decide, the earlier stamp stays.
3. `progress` (how far an article was read): the larger number wins, whatever the stamps say.
4. A deletion marker beats an edit of the same or an earlier revision. A later edit brings the record back.
5. Two devices that each asked something about an article keep both questions (`syncQuestions.js`).

Only an explicit delete makes a marker. A record missing from storage or from the listing is not a deletion.

## A run

1. List `r/` and read every file whose ETag is not the one in the local ledger, newest first.
2. Merge. Store the merged stamps **first**, then the data, so that writing the data does not stamp it again.
3. Merge articles with the same URL identity (`syncIdentity.js`): the earliest saved one stays, the others become markers.
4. Write what is newer here, with `If-Match: <etag>` or `If-None-Match: *`. On 412: read, merge, try once more.
5. Remove deletion markers older than 90 days, only after a run without errors or open questions.

**Joining** a place that has data: where a field differs, the server wins; what exists only here is sent. Every record is read
once. A new salt in `meta.json` means another key: the run stops and changes nothing.

**Deletion guard.** From other devices at most max(10, a quarter of the live records here) deletions are carried out without
asking. The rest waits for an answer; while it waits, no further deletions are applied.

**Long absence.** A device that did not sync for more than 90 days sends only what changed since its last run, because the
markers it missed may be gone.

## Feed list

`feeds.bin`: `{ aish: "feeds/1", entries: [{ url, title, tags, updatedAt, removed? }] }`. The newer entry wins and a removal
stays as a marker. A phone changes which feeds there are, not the name or categories of one the library holds. A document
of an unknown kind is left as it is. Feed items and read state are not in it.

## Who does what

| | Extension | iPhone | Android | KOReader |
| --- | --- | --- | --- | --- |
| Reads `article`, `hl`, `coll`, `note` | yes | yes | yes | yes |
| Writes records | all | all, if writing is switched on | notes, and articles and highlights it made itself | highlights, notes, read state |
| `activity:<device>` | leaves it alone | leaves it alone | leaves it alone | reads and writes |
| Feed list | reads and writes | reads and writes | reads and writes | no |
| Books `b/` | reads and writes | reads | reads | reads |
| Voice memos `a/` | plays, deletes | records, plays, deletes | records, plays, deletes | no |
| Deletion guard, 90-day markers | yes | yes | yes | no: never removes a marker file |

## Phone code

The QR code or link by which a phone or reader joins. It holds secrets: made on request, shown briefly, never stored.

```
aish-library://v1?k=webdav&u=<address>&n=<user>&p=<app password>&r=<folder>[&w=<words>]
aish-library://v1?k=s3&u=<endpoint>&n=<key id>&p=<secret>&g=<region>&b=<bucket>&r=<folder>[&w=<words>]
aish-library://v1?k=cloud&r=<folder>[&w=<words>]      byphil Cloud: no login in it, the device signs in itself
```

## Stores

An engine needs four calls: `list(dir)`, `get(path)`, `put(path, bytes, { ifMatch | ifNoneMatch })`, `remove(path)`. `getMany`
and `putMany` are optional (byphil Cloud: 40 files or 2 MB per request in JavaScript and Kotlin). byphil Cloud takes files
of up to 16 MB and expects the version byte `01` at the start of every encrypted file.

## Changing the format

- A new **field** or **type** needs no new version. Give it a test in which an older engine carries it on.
- A new **folder** beside `r/` is invisible to older engines (books and memos were added this way).
- Anything that changes keys, the file header, stamps or merge rules is `sync/2`: all three engines and the vector change
  together, and an old engine must refuse the place instead of writing to it.

## Open

- Not confirmed on the byphil Cloud server: that it accepts `a/` and `b/`.
- Sounds whose note was deleted on a device without a connection stay in `a/`; nothing cleans them up yet.
