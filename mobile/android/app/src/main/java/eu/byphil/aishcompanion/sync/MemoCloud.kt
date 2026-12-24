package eu.byphil.aishcompanion.sync

/** The sounds of voice memos in the library's place (plugin/formats/memo-v1.md): `a/<nameOf(keys, "memo", noteId)>.m4a`, encrypted. */
class MemoCloud(private val store: SyncStore, private val keys: SyncCrypto.Keys) {
    fun path(noteId: String) = "$DIR/${SyncCrypto.nameOf(keys, "memo", noteId)}.m4a"

    /** True when it went up; false when it is too large for the cloud (it then stays on this phone). */
    fun put(noteId: String, bytes: ByteArray): Boolean {
        if (bytes.size > MAX_BYTES) return false
        return try { store.put(path(noteId), SyncCrypto.encryptBytes(keys, bytes)); true }
        catch (e: Exception) { if (Regex("too large|413", RegexOption.IGNORE_CASE).containsMatchIn(e.message.orEmpty())) false else throw e }
    }

    /** The sound, or null when the recording device has not put it up (yet). */
    fun fetch(noteId: String): ByteArray? = store.get(path(noteId))?.let { SyncCrypto.decryptBytes(keys, it.bytes) }

    fun remove(noteId: String) { store.remove(path(noteId)) }

    companion object {
        const val DIR = "a"
        const val MAX_BYTES = 15 * 1024 * 1024
    }
}
