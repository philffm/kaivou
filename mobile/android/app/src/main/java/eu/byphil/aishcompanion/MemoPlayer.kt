package eu.byphil.aishcompanion

import android.media.MediaPlayer
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PauseCircle
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import eu.byphil.aishcompanion.sync.MemoAudio
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File

/** Plays one voice memo at a time; a podcast pauses for it. */
object MemoPlayer {
    var playing by mutableStateOf<String?>(null); private set
    private var player: MediaPlayer? = null

    fun play(id: String, file: File) {
        stop()
        if (PodcastPlayer.playing) PodcastPlayer.pause()
        val p = MediaPlayer()
        try {
            p.setDataSource(file.absolutePath); p.prepare()
            p.setOnCompletionListener { if (player === it) stop() }
            p.start(); player = p; playing = id
        } catch (_: Exception) { p.release() }
    }

    fun progress(id: String): Float = player?.takeIf { playing == id && it.duration > 0 }?.let { it.currentPosition.toFloat() / it.duration } ?: 0f

    fun stop() { player?.runCatching { stop() }; player?.release(); player = null; playing = null }
}

/** The play line of a voice memo. [load] gives the sound's file, taken down from the library where needed; null when it is not up yet. */
@Composable
fun MemoLine(id: String, audio: MemoAudio, load: suspend () -> File?) {
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    var progress by remember { mutableFloatStateOf(0f) }
    val on = MemoPlayer.playing == id
    LaunchedEffect(on) { while (on) { progress = MemoPlayer.progress(id); delay(250) }; progress = 0f }
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            IconButton(onClick = {
                if (on) { MemoPlayer.stop(); return@IconButton }
                problem = null; loading = true
                scope.launch {
                    val f = try { load() } catch (_: Exception) { problem = "The voice memo could not be loaded."; null }
                    loading = false
                    if (f != null) MemoPlayer.play(id, f) else if (problem == null) problem = "Not uploaded yet: the phone that recorded it sends it with its next sync."
                }
            }) {
                if (loading) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                else Icon(if (on) Icons.Filled.PauseCircle else Icons.Filled.PlayCircle, contentDescription = if (on) "Pause voice memo" else "Play voice memo, ${formatMemoTime(audio.dur)}", Modifier.size(32.dp))
            }
            LinearProgressIndicator(progress = { progress }, modifier = Modifier.weight(1f), color = LocalContentColor.current, trackColor = LocalContentColor.current.copy(alpha = 0.2f))
            Text(formatMemoTime(audio.dur), style = MaterialTheme.typography.labelMedium)
        }
        problem?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
    }
}
