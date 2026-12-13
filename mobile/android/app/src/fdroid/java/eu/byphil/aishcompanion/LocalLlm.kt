package eu.byphil.aishcompanion

import android.content.Context

/**
 * The F-Droid build has no on-device model: the runtime is only available as ready-made binaries. Same functions as the one
 * in src/full, so the rest of the app only has to ask [SUPPORTED] where it would offer the model.
 */
object LocalLlm {
    const val SUPPORTED = false
    fun installed(context: Context): Boolean = false
    fun session(context: Context, block: (ask: (String, String) -> String?) -> Unit): Boolean = false
    fun sessionWithStream(context: Context, block: (ask: (String, String) -> String?, stream: (String, String, (String) -> Unit) -> String?) -> Unit): Boolean = false

    /** Some models (Qwen3) think out loud between <think> tags first; that part is never shown or spoken, also while it is still being written. */
    fun clean(reply: String): String {
        var s = reply.replace(Regex("(?s)<think>.*?</think>"), "")
        val open = s.indexOf("<think>")
        if (open >= 0) s = s.substring(0, open)
        return s.trimStart()
    }

    fun speedTest(context: Context): Double? = null
    fun generate(context: Context, system: String, prompt: String): String? = null
    fun narrate(context: Context, items: List<BriefingItem>, readingUnread: Int, hour: Int, mode: NewsMode = NewsMode.ALL): String? = null
}
