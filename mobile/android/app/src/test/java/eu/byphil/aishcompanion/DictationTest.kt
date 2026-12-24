package eu.byphil.aishcompanion

import org.junit.Assert.assertEquals
import org.junit.Test

class DictationTest {
    @Test fun spokenTextFollowsWhatWasWritten() {
        assertEquals("Hello there", Dictation.join("", "Hello there"))
        assertEquals("Idea: buy milk", Dictation.join("Idea:", " buy milk "))
        assertEquals("Line\nnext", Dictation.join("Line\n", "next"))
        assertEquals("Keep", Dictation.join("Keep", "   "))
    }
}
