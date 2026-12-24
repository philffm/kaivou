package eu.byphil.aishcompanion

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.annotation.RequiresApi

/** Speaking a note: the phone's own speech recognition, on the device only (nothing leaves it). Android 12+ where it is installed. */
object Dictation {
    fun isSupported(context: Context): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

    /** What the field holds while speaking: what was written before, then what is said, with one space between. */
    fun join(base: String, spoken: String): String {
        val said = spoken.trim()
        if (said.isEmpty()) return base
        if (base.isEmpty()) return said
        return if (base.last().isWhitespace()) base + said else "$base $said"
    }
}

/**
 * One listening session. `onText` gets the whole field text (base + what was said so far) as it grows; `onEnd` runs when it stops,
 * with a problem to show, if any. The recognizer stops by itself after a pause in speaking.
 */
@RequiresApi(Build.VERSION_CODES.S)
class DictationSession(context: Context, private val base: String, private val onText: (String) -> Unit, private val onEnd: (problem: String?) -> Unit) {
    private val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
    private var ended = false

    fun start() {
        recognizer.setRecognitionListener(object : RecognitionListener {
            override fun onPartialResults(partial: Bundle?) { text(partial) }
            override fun onResults(results: Bundle?) { text(results); end(null) }
            override fun onError(error: Int) {
                end(when (error) {
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT, SpeechRecognizer.ERROR_CLIENT -> null
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Allow the microphone to speak notes."
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "Speech recognition on this phone does not offer your language offline yet."
                    else -> "Dictation stopped."
                })
            }
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        recognizer.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        })
    }

    /** Stops listening; what was recognised so far stays, the last words still arrive. */
    fun stop() { if (!ended) recognizer.stopListening() }

    /** Stops and drops what is still on its way: the note was saved or the screen went away. */
    fun cancel() { if (!ended) { recognizer.cancel(); end(null) } }

    private fun text(bundle: Bundle?) {
        if (ended) return
        val said = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
        onText(Dictation.join(base, said))
    }

    private fun end(problem: String?) {
        if (ended) return
        ended = true
        recognizer.destroy()
        onEnd(problem)
    }
}
