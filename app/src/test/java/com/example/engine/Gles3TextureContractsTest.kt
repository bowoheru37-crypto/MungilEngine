package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class Gles3TextureContractsTest {
    @Test fun rgba8ByteBudgetIncludesMipChain() {
        val base = Gles3TextureUpload(64, 64)
        val mip = Gles3TextureUpload(64, 64, generateMipmaps = true)
        assertEquals(16_384L, base.requiredBytes())
        assertTrue(mip.requiredBytes() > base.requiredBytes())
        assertTrue(mip.requiredBytes() < base.requiredBytes() * 2L)
    }

    @Test fun rejectsInvalidDimensionsAndBudget() {
        assertFalse(Gles3TextureUpload(0, 64).isValid(4096, 1_000_000))
        assertFalse(Gles3TextureUpload(64, 64).isValid(32, 1_000_000))
        assertFalse(Gles3TextureUpload(64, 64).isValid(4096, 100))
        assertTrue(Gles3TextureUpload(64, 64).isValid(4096, 20_000))
    }

    @Test fun contentIdentityMustBeSha256Hex() {
        assertTrue(Gles3TextureUpload(8, 8, contentHash = "a".repeat(64)).isValid(4096, 4096))
        assertFalse(Gles3TextureUpload(8, 8, contentHash = "not-a-hash").isValid(4096, 4096))
    }

    @Test fun mipmapFilterIsNotValidForNonMipmapTexturePolicy() {
        val descriptor = Gles3SamplerDescriptor(minFilter = Gles3TextureFilter.LINEAR_MIPMAP_LINEAR)
        assertFalse(descriptor.isValid(textureHasMipmaps = false))
        assertTrue(descriptor.isValid(textureHasMipmaps = true))
        assertFalse(Gles3SamplerDescriptor(magFilter = Gles3TextureFilter.LINEAR_MIPMAP_LINEAR)
            .isValid(textureHasMipmaps = true))
    }
}
