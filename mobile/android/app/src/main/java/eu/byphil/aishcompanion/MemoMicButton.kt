package eu.byphil.aishcompanion

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.LockOpen
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.StopCircle
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.offset
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File

/**
 * The mic in the note composer. Tap: dictation where the phone recognises speech on the device (otherwise a hint).
 * Hold: a voice memo is recorded; let go to keep it, slide up to lock it (it goes on in the background), slide left to throw it away.
 * [ensureMic] asks for the microphone when needed and answers whether it may be used now.
 */
@Composable
fun MemoMicButton(dictating: Boolean, canDictate: Boolean, onTap: () -> Unit, ensureMic: () -> Boolean, onMemo: (File, Double) -> Unit) {
    val context = LocalContext.current
    val view = androidx.compose.ui.platform.LocalView.current
    val scope = rememberCoroutineScope()
    // a memo still recording when Notes is opened again was locked: its bar shows
    var locked by remember { mutableStateOf(MemoRecorder.recording) }
    var drag by remember { mutableStateOf(Offset.Zero) }
    fun keep() { locked = false; MemoRecorder.finish(context)?.let { (f, s) -> Haptic.done(view); onMemo(f, s) } }
    LaunchedEffect(Unit) { MemoRecorder.onLimit = { scope.launch { keep() } } }

    if (locked) {
        var now by remember { mutableLongStateOf(0L) }
        LaunchedEffect(Unit) { while (true) { now = MemoRecorder.elapsedMs(); delay(500) } }
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { MemoRecorder.discard(context); locked = false; Haptic.removed(view) }) { Icon(Icons.Outlined.Delete, contentDescription = "Discard voice memo") }
            Text(formatMemoTime(now / 1000.0), color = MaterialTheme.colorScheme.error)
            IconButton(onClick = { keep() }) { Icon(Icons.AutoMirrored.Outlined.Send, contentDescription = "Save voice memo") }
        }
        return
    }
    val recording = MemoRecorder.recording
    Box(
        Modifier.size(48.dp)
            .offset { if (recording) IntOffset(drag.x.coerceAtMost(0f).toInt(), drag.y.coerceAtMost(0f).toInt()) else IntOffset.Zero }
            .semantics {
                contentDescription = if (dictating) "Stop dictating" else if (canDictate) "Dictate" else "Record a voice memo"
                onClick { if (canDictate || dictating) onTap() else if (ensureMic() && MemoRecorder.start(context)) locked = true; true }
                customActions = listOf(CustomAccessibilityAction("Record voice memo") { if (ensureMic() && MemoRecorder.start(context)) locked = true; true })
            }
            .pointerInput(dictating) {
                awaitEachGesture {
                    val down = awaitFirstDown()
                    val at = System.currentTimeMillis()
                    var hold: Job? = scope.launch {
                        delay(280)
                        if (!dictating && ensureMic() && MemoRecorder.start(context)) Haptic.light(view)
                    }
                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id } ?: break
                        if (!change.pressed) break
                        if (MemoRecorder.recording) {
                            drag = change.position - down.position
                            if (drag.y < -LOCK_PX) { locked = true; drag = Offset.Zero; Haptic.light(view); break }
                            if (drag.x < -CANCEL_PX) { MemoRecorder.discard(context); drag = Offset.Zero; Haptic.removed(view) }
                        }
                    }
                    hold?.cancel(); hold = null
                    drag = Offset.Zero
                    if (!locked) {
                        if (MemoRecorder.recording) keep()
                        else if (System.currentTimeMillis() - at < 280) {
                            if (canDictate || dictating) onTap()
                            else android.widget.Toast.makeText(context, "Hold to record a voice memo", android.widget.Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            },
        contentAlignment = Alignment.Center
    ) {
        Icon(when { recording -> Icons.Filled.Mic; dictating -> Icons.Outlined.StopCircle; else -> Icons.Outlined.Mic }, contentDescription = null,
            tint = if (recording) MaterialTheme.colorScheme.error else if (dictating) MaterialTheme.colorScheme.primary else LocalContentColor.current)
        if (recording) Icon(if (drag.y < -LOCK_PX / 2) Icons.Outlined.Lock else Icons.Outlined.LockOpen, contentDescription = null,
            modifier = Modifier.offset(y = (-48).dp).size(18.dp))
    }
}

private const val LOCK_PX = 180f
private const val CANCEL_PX = 280f

/** "0:42", "12:05". */
fun formatMemoTime(seconds: Double): String { val s = seconds.toLong().coerceAtLeast(0); return "%d:%02d".format(s / 60, s % 60) }
