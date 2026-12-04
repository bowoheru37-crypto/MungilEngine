package com.example.engine

import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class SceneSerializationCodecTest {
    private fun sample() = listOf(
        SceneNodeRecord("root", "Root", null, px = 1f),
        SceneNodeRecord("child", "Child", "root", py = 2f, sx = 2f)
    )

    @Test fun roundTripsHierarchyAndTransforms() {
        val encoded = SceneSerializationCodec.encode(sample())!!
        val decoded = SceneSerializationCodec.decode(encoded)
        assertTrue(decoded.error ?: "expected valid scene", decoded.valid)
        assertEquals("root", decoded.nodes!![1].parentId)
        assertEquals(2f, decoded.nodes[1].py)
        assertEquals(2f, decoded.nodes[1].sx)
    }

    @Test fun rejectsUnknownParentAndForwardParent() {
        assertNull(SceneSerializationCodec.encode(listOf(SceneNodeRecord("child", "Child", "missing"))))
        val forward = listOf(SceneNodeRecord("child", "Child", "root"), SceneNodeRecord("root", "Root", null))
        assertNull(SceneSerializationCodec.encode(forward))
    }

    @Test fun rejectsDuplicateIdsAndInvalidTransforms() {
        assertNull(SceneSerializationCodec.encode(listOf(SceneNodeRecord("x", "X", null), SceneNodeRecord("x", "Again", null))))
        assertNull(SceneSerializationCodec.encode(listOf(SceneNodeRecord("x", "X", null, qw = 0f))))
        assertNull(SceneSerializationCodec.encode(listOf(SceneNodeRecord("x", "X", null, px = Float.NaN))))
    }

    @Test fun rejectsChecksumAndLengthCorruption() {
        val corrupt = SceneSerializationCodec.encode(sample())!!.also { it[it.lastIndex] = (it.last().toInt() xor 1).toByte() }
        assertFalse(SceneSerializationCodec.decode(corrupt).valid)
        val badLength = SceneSerializationCodec.encode(sample())!!.also {
            ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN).putInt(8, 1)
        }
        assertFalse(SceneSerializationCodec.decode(badLength).valid)
    }

    @Test fun rejectsTruncatedAndOversizedData() {
        assertFalse(SceneSerializationCodec.decode(byteArrayOf(1, 2)).valid)
        assertFalse(SceneSerializationCodec.decode(ByteArray(SceneSerializationCodec.MAX_BYTES + 1)).valid)
    }

    @Test fun enforcesNodeCapacity() {
        val tooMany = (0..SceneSerializationCodec.MAX_NODES).map { SceneNodeRecord("n$it", "Node $it", null) }
        assertNull(SceneSerializationCodec.encode(tooMany))
    }
}
