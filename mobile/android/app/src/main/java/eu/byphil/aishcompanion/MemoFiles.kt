package eu.byphil.aishcompanion

import android.content.Context
import eu.byphil.aishcompanion.sync.LibrarySync
import eu.byphil.aishcompanion.sync.MemoCloud
import eu.byphil.aishcompanion.sync.NotesRepo
import eu.byphil.aishcompanion.sync.SyncCrypto
import eu.byphil.aishcompanion.sync.SyncStore
import java.io.File

/**
 * The sounds of voice memos on this phone, one file per note (`memos/<note id>.m4a` in the app's files: until it is uploaded,
 * it is the only copy), and the memos still to be put up. They stay when a library is disconnected.
 */
class MemoFiles(context: Context) {
    private val dir = File(context.filesDir, "memos")
    private val prefs = context.getSharedPreferences("memos", Context.MODE_PRIVATE)

    fun file(id: String): File? = if (Regex("^n_[a-z0-9]{1,40}$").matches(id)) File(dir, "$id.m4a") else null
    fun has(id: String) = file(id)?.exists() == true

    var pending: Set<String>
        get() = prefs.getStringSet(PENDING, emptySet())!!.toSet()
        set(v) { prefs.edit().putStringSet(PENDING, v).apply() }

    /** Moves a finished recording in under the note's id and queues it. */
    fun keep(recording: File, id: String) {
        val to = file(id) ?: return
        dir.mkdirs()
        if (!recording.renameTo(to)) { recording.copyTo(to, overwrite = true); recording.delete() }
        pending = pending + id
    }

    fun write(id: String, bytes: ByteArray) { val to = file(id) ?: return; dir.mkdirs(); to.writeBytes(bytes) }

    fun remove(id: String) { file(id)?.delete(); pending = pending - id }

    /** After every run: puts the memos recorded here up, and drops sounds whose notes were deleted (here before upload, or elsewhere). */
    fun flush(lib: LibrarySync, store: SyncStore, keys: SyncCrypto.Keys) {
        val live = NotesRepo(lib).list().filter { it.audio != null }.map { it.id }.toSet()
        val cloud = MemoCloud(store, keys)
        for (id in pending) {
            if (id !in live) { remove(id); continue }
            val f = file(id)
            if (f == null || !f.exists()) { pending = pending - id; continue }
            cloud.put(id, f.readBytes())   // false: too large for the cloud, it stays on this phone only
            pending = pending - id
        }
        val waiting = pending
        dir.list()?.filter { isLeftover(it, live, waiting) }?.forEach { File(dir, it).delete() }
    }

    companion object {
        private const val PENDING = "pending"
        /** A sound whose note is gone. Only files named after a note: a recording under way (`rec-….m4a`) is in the same folder and has no note yet. */
        fun isLeftover(name: String, live: Set<String>, waiting: Set<String>): Boolean {
            if (!name.startsWith("n_") || !name.endsWith(".m4a")) return false
            val id = name.removeSuffix(".m4a")
            return id !in live && id !in waiting
        }
        /** "Voice memo · 0:42": the text of a memo. */
        fun placeholder(seconds: Double) = "Voice memo · ${formatMemoTime(seconds)}"
    }
}
