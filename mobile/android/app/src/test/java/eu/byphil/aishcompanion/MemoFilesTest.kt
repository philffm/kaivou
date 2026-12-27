package eu.byphil.aishcompanion

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MemoFilesTest {
    private val live = setOf("n_kept")
    private val waiting = setOf("n_waiting")

    @Test fun aSyncLeavesTheRecordingUnderWayAlone() {
        assertFalse(MemoFiles.isLeftover("rec-1766800000000.m4a", live, waiting))
    }

    @Test fun onlySoundsWithoutANoteAreLeftovers() {
        assertTrue(MemoFiles.isLeftover("n_gone.m4a", live, waiting))
        assertFalse(MemoFiles.isLeftover("n_kept.m4a", live, waiting))
        assertFalse(MemoFiles.isLeftover("n_waiting.m4a", live, waiting))
        assertFalse(MemoFiles.isLeftover("n_gone.txt", live, waiting))
    }
}
