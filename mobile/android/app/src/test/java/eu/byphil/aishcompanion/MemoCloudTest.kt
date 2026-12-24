package eu.byphil.aishcompanion

import eu.byphil.aishcompanion.sync.SyncCrypto
import org.junit.Assert.assertEquals
import org.junit.Test

/** The same bytes and names as the extension's encryptBytes / nameOf (plugin/tests/test321.mjs), so a memo recorded here plays there. */
class MemoCloudTest {
    private val keys = SyncCrypto.subKeys(ByteArray(32) { 7 })
    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    @Test fun encryptsAsTheExtensionDoes() {
        assertEquals("01010101010101010101010101aa59e4da62ad71c22c965c79285490a790ee47e3", hex(SyncCrypto.encryptBytes(keys, "memo".toByteArray(), ByteArray(12) { 1 })))
        assertEquals("ee2cea95195a173dec2a0ff6936ed25b6a2929e850b560b96754c4e5f5c91c74", SyncCrypto.nameOf(keys, "memo", "n_abc123"))
        assertEquals("memo", String(SyncCrypto.decryptBytes(keys, SyncCrypto.encryptBytes(keys, "memo".toByteArray()))))
    }

    @Test fun memoTimes() {
        assertEquals("0:42", formatMemoTime(42.9)); assertEquals("12:05", formatMemoTime(725.0))
    }
}
