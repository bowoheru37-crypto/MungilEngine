package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class RenderResourceContractsTest {
    private fun texture(bytes: Long = 1024L) = RenderResourceDescriptor(
        kind = RenderResourceKind.TEXTURE, byteSize = bytes, width = 16, height = 16, format = 1
    )

    @Test fun allocatesAndPublishesOnlyForCurrentContext() {
        val registry = RenderResourceRegistry(capacity = 2)
        val handle = registry.allocate(texture())!!
        assertEquals(RenderResourceState.QUEUED, registry.state(handle))
        assertFalse(registry.markReady(handle, 2, 7))
        assertTrue(registry.markReady(handle, 1, 7))
        assertEquals(7, registry.backendId(handle))
    }

    @Test fun rejectsInvalidAndOverBudgetDescriptors() {
        val registry = RenderResourceRegistry(capacity = 1, maxResourceBytes = 2048, maxTextureDimension = 64)
        assertNull(registry.allocate(texture(2049)))
        assertNull(registry.allocate(texture().copy(width = 65)))
        assertNull(registry.allocate(texture().copy(width = -1)))
        assertNull(registry.allocate(texture().copy(byteSize = 0)))
        assertNotNull(registry.allocate(texture()))
    }

    @Test fun staleHandleCannotAliasReusedSlot() {
        val registry = RenderResourceRegistry(capacity = 1)
        val first = registry.allocate(texture())!!
        assertTrue(registry.queueRelease(first))
        assertTrue(registry.confirmReleased(first))
        assertNull(registry.state(first))
        val second = registry.allocate(texture())!!
        assertEquals(first.slot, second.slot)
        assertNotEquals(first.generation, second.generation)
        assertNull(registry.state(first))
        assertEquals(RenderResourceState.QUEUED, registry.state(second))
    }

    @Test fun contextLossInvalidatesBackendIdsAndRestoresWithinBudget() {
        val registry = RenderResourceRegistry(capacity = 3)
        val a = registry.allocate(texture(100))!!
        val b = registry.allocate(texture(200))!!
        assertTrue(registry.markReady(a, 1, 11))
        assertTrue(registry.markReady(b, 1, 12))
        assertTrue(registry.onContextLost(2))
        assertNull(registry.backendId(a))
        assertFalse(registry.onContextLost(2))
        assertEquals(1, registry.requeueLost(150))
        assertEquals(RenderResourceState.QUEUED, registry.state(a))
        assertEquals(RenderResourceState.LOST, registry.state(b))
        assertFalse(registry.markReady(a, 1, 21))
        assertTrue(registry.markReady(a, 2, 21))
    }

    @Test fun queuedResourcesAreInvalidatedAndCanBeRequeuedAfterContextLoss() {
        val registry = RenderResourceRegistry(capacity = 1)
        val pending = registry.allocate(texture(128))!!
        assertEquals(RenderResourceState.QUEUED, registry.state(pending))
        assertTrue(registry.onContextLost(2))
        assertEquals(RenderResourceState.LOST, registry.state(pending))
        assertFalse(registry.markReady(pending, 1, 99))
        assertEquals(1, registry.requeueLost(128))
        assertEquals(RenderResourceState.QUEUED, registry.state(pending))
        assertTrue(registry.markReady(pending, 2, 100))
    }

    @Test fun staleFailureCallbackCannotFailResourceRequeuedOnNewContext() {
        val registry = RenderResourceRegistry(capacity = 1)
        val pending = registry.allocate(texture(128))!!
        assertTrue(registry.onContextLost(2))
        assertEquals(1, registry.requeueLost(128))
        assertFalse(registry.markFailed(pending, 1))
        assertEquals(RenderResourceState.QUEUED, registry.state(pending))
        assertTrue(registry.markFailed(pending, 2))
        assertEquals(RenderResourceState.FAILED, registry.state(pending))
    }

    @Test fun releaseQueuedResourceIsFinalizedWhenItsContextIsLost() {
        val registry = RenderResourceRegistry(capacity = 1)
        val ready = registry.allocate(texture())!!
        assertTrue(registry.markReady(ready, 1, 77))
        assertTrue(registry.queueRelease(ready))
        assertTrue(registry.onContextLost(2))
        assertNull(registry.state(ready))
        assertNull(registry.backendId(ready))
        assertFalse(registry.confirmReleased(ready))
        val replacement = registry.allocate(texture())!!
        assertEquals(ready.slot, replacement.slot)
        assertNotEquals(ready.generation, replacement.generation)
        assertEquals(RenderResourceState.QUEUED, registry.state(replacement))
    }

    @Test fun failedCreationMustBeReleasedBeforeSlotReuse() {
        val registry = RenderResourceRegistry(capacity = 1)
        val failed = registry.allocate(texture())!!
        assertTrue(registry.markFailed(failed, 1))
        assertNull(registry.allocate(texture()))
        assertTrue(registry.queueRelease(failed))
        assertTrue(registry.confirmReleased(failed))
        assertNotNull(registry.allocate(texture()))
    }

    @Test fun renderPassValidationRejectsUnsafeStateCombinations() {
        val opaque = RenderPassDescriptor(
            RenderPassKind.OPAQUE, viewportWidth = 1280, viewportHeight = 720,
            clearColor = true, clearDepth = true
        )
        val transparent = RenderPassDescriptor(
            RenderPassKind.TRANSPARENT, viewportWidth = 1280, viewportHeight = 720,
            depthWrite = false, blending = true
        )
        val overlay = RenderPassDescriptor(
            RenderPassKind.OVERLAY, viewportWidth = 1280, viewportHeight = 720,
            depthTest = false, depthWrite = false, blending = true
        )
        assertTrue(opaque.isValid(4096))
        assertTrue(transparent.isValid(4096))
        assertTrue(overlay.isValid(4096))
        assertFalse(transparent.copy(depthWrite = true).isValid(4096))
        assertFalse(overlay.copy(depthTest = true).isValid(4096))
        assertFalse(opaque.copy(blending = true).isValid(4096))
        assertFalse(opaque.copy(viewportWidth = 0).isValid(4096))
        assertFalse(opaque.copy(viewportX = 4000).isValid(4096))
        assertFalse(opaque.copy(viewportY = Int.MAX_VALUE).isValid(4096))
        assertTrue(opaque.copy(viewportX = 2816, viewportY = 0, viewportWidth = 1280).isValid(4096))
        val wrongTarget = RenderResourceHandle(RenderResourceKind.TEXTURE, 0, 1)
        assertFalse(opaque.copy(targetHandle = wrongTarget).isValid(4096))
    }

    @Test fun registryCapacityIsStrictlyBounded() {
        val registry = RenderResourceRegistry(capacity = 1)
        assertNotNull(registry.allocate(texture()))
        assertNull(registry.allocate(texture()))
    }
    @Test fun releaseRequestedAfterContextLossDoesNotStrandLostSlot() {
        val registry = RenderResourceRegistry(capacity = 1)
        val old = registry.allocate(texture())!!
        assertTrue(registry.markReady(old, 1, 55))
        assertTrue(registry.onContextLost(2))
        assertEquals(RenderResourceState.LOST, registry.state(old))

        assertTrue(registry.queueRelease(old))
        assertNull(registry.state(old))
        assertNull(registry.backendId(old))
        assertFalse(registry.confirmReleased(old))

        val replacement = registry.allocate(texture())!!
        assertEquals(old.slot, replacement.slot)
        assertNotEquals(old.generation, replacement.generation)
        assertNull(registry.state(old))
        assertEquals(RenderResourceState.QUEUED, registry.state(replacement))
    }

    @Test fun rejectsInvalidCapacityBeforeRegistryAllocation() {
        assertThrows(IllegalArgumentException::class.java) {
            RenderResourceRegistry(capacity = 0)
        }
        assertThrows(IllegalArgumentException::class.java) {
            RenderResourceRegistry(capacity = -1)
        }
        assertThrows(IllegalArgumentException::class.java) {
            RenderResourceRegistry(capacity = 4097)
        }
        assertNotNull(RenderResourceRegistry(capacity = 4096))
    }

}
