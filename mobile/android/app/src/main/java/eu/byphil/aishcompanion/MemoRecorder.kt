package eu.byphil.aishcompanion

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaRecorder
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.io.File

/**
 * Recording a voice memo: AAC in MP4, mono, 32 kbit/s (about 240 KB a minute), at most an hour so the library's file stays
 * under the cloud's 16 MB. A foreground service (type microphone) keeps it going while the app is in the background.
 */
object MemoRecorder {
    const val LONGEST_MS = 60 * 60 * 1000
    const val MAX_BYTES = 15_000_000L
    var recording by mutableStateOf(false); private set
    var startedAt by mutableLongStateOf(0L); private set
    private var recorder: MediaRecorder? = null
    private var file: File? = null
    /** Called when the hour is full: the memo is kept as it is. */
    var onLimit: (() -> Unit)? = null

    fun elapsedMs(): Long = if (recording) SystemClock.elapsedRealtime() - startedAt else 0

    /** Needs RECORD_AUDIO granted. False when the microphone could not be started. */
    fun start(context: Context): Boolean {
        if (recording) return true
        if (PodcastPlayer.playing) PodcastPlayer.pause()
        // straight into the app's own files: until it is uploaded, this is the only copy
        val out = File(File(context.filesDir, "memos").apply { mkdirs() }, "rec-${System.currentTimeMillis()}.m4a")
        val r = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
        return try {
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            r.setAudioChannels(1)
            r.setAudioSamplingRate(22_050)
            r.setAudioEncodingBitRate(32_000)
            r.setMaxDuration(LONGEST_MS)
            r.setMaxFileSize(MAX_BYTES)   // some phones record above the bitrate asked for
            r.setOnInfoListener { _, what, _ -> if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED || what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED) onLimit?.invoke() }
            r.setOutputFile(out.absolutePath)
            r.prepare(); r.start()
            recorder = r; file = out
            startedAt = SystemClock.elapsedRealtime(); recording = true
            MemoService.start(context)
            true
        } catch (_: Exception) {
            r.release(); out.delete(); false
        }
    }

    /** Stops and hands over the recording and its length in seconds; null when it was too short to be meant. */
    fun finish(context: Context): Pair<File, Double>? {
        val r = recorder ?: return null
        val out = file ?: return null
        val seconds = elapsedMs() / 1000.0
        val ok = runCatching { r.stop() }.isSuccess   // stop() throws when nothing was recorded yet
        end(context)
        if (!ok || seconds < 0.7) { out.delete(); return null }
        return out to seconds
    }

    fun discard(context: Context) {
        runCatching { recorder?.stop() }
        file?.delete()
        end(context)
    }

    private fun end(context: Context) {
        recorder?.release(); recorder = null; file = null
        recording = false; startedAt = 0
        MemoService.stop(context)
    }
}

/** Shows that the microphone is on, and lets the recording go on in the background. */
class MemoService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Voice memos", NotificationManager.IMPORTANCE_LOW).apply { setSound(null, null) })
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n: Notification = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("Recording a voice memo")
            .setUsesChronometer(true).setWhen(System.currentTimeMillis() - MemoRecorder.elapsedMs())
            .setContentIntent(open).setOngoing(true).setSilent(true)
            .build()
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
        ServiceCompat.startForeground(this, NOTIFICATION_ID, n, type)
        if (!MemoRecorder.recording) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf() }
        return START_NOT_STICKY
    }

    companion object {
        private const val CHANNEL = "memo"
        private const val NOTIFICATION_ID = 44
        fun start(context: Context) { try { ContextCompat.startForegroundService(context, Intent(context, MemoService::class.java)) } catch (_: Exception) {} }
        fun stop(context: Context) { context.stopService(Intent(context, MemoService::class.java)) }
    }
}
