package ai.mungil.engine

import kotlinx.serialization.json.float
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GenerationContextTest {
    @Test
    fun `resolver infers bilingual traits and honors explicit context overrides`() {
        val inferred = GenerationContextResolver.resolve(
            prompt = "Penyihir chibi kuncir dua bawa tongkat sihir isometric",
            seed = 101
        )
        assertEquals(CameraPerspective.ISOMETRIC, inferred.context.cameraPerspective)
        assertEquals(ArtStyle.CHIBI_PASTEL, inferred.context.artStyle)
        assertEquals(HairStyle.TWIN_TAILS, inferred.context.hairStyle)
        assertEquals(SkillMovement.ARCANE_CASTER, inferred.context.skillMovement)
        assertTrue(inferred.isHumanCharacter)

        val overridden = GenerationContextResolver.resolve(
            prompt = "Penyihir chibi kuncir dua",
            seed = 101,
            explicitContext = GenerationContext(
                cameraPerspective = CameraPerspective.FIRST_PERSON,
                artStyle = ArtStyle.CYBERPUNK_NEON,
                skillMovement = SkillMovement.MECH_THRUSTER,
                behavioralStyle = BehavioralStyle.BERSERK_PREDATOR,
                dressStyle = DressStyle.PLATE_ARMOR,
                hairStyle = HairStyle.SPIKY
            )
        )
        assertEquals(CameraPerspective.FIRST_PERSON, overridden.context.cameraPerspective)
        assertEquals(ArtStyle.CYBERPUNK_NEON, overridden.context.artStyle)
        assertEquals(SkillMovement.MECH_THRUSTER, overridden.context.skillMovement)
        assertEquals(BehavioralStyle.BERSERK_PREDATOR, overridden.context.behavioralStyle)
        assertEquals(DressStyle.PLATE_ARMOR, overridden.context.dressStyle)
        assertEquals(HairStyle.SPIKY, overridden.context.hairStyle)
    }

    @Test
    fun `character and sprite generators produce genuinely diverse grids and traits`() {
        val knight = Generators.generateCharacter(
            seed = 11,
            dimension = "3D-Stack",
            archetype = "Knight",
            context = GenerationContext(
                cameraPerspective = CameraPerspective.ISOMETRIC,
                artStyle = ArtStyle.PIXEL_RETRO,
                skillMovement = SkillMovement.HEAVY_VANGUARD,
                behavioralStyle = BehavioralStyle.STALWART_GUARDIAN,
                dressStyle = DressStyle.PLATE_ARMOR,
                hairStyle = HairStyle.SPIKY
            ),
            prompt = "Gold Armor Knight"
        )
        val shrineMaid = Generators.generateCharacter(
            seed = 42,
            dimension = "2D",
            archetype = "Blademaster",
            context = GenerationContext(
                cameraPerspective = CameraPerspective.SIDE_SCROLL_2D,
                artStyle = ArtStyle.ANIME_CEL,
                skillMovement = SkillMovement.ARCANE_CASTER,
                behavioralStyle = BehavioralStyle.SUPPORT_ALTRUIST,
                dressStyle = DressStyle.NOBLE_DRESS,
                hairStyle = HairStyle.TWIN_TAILS
            ),
            prompt = "Crimson Twin-Tail Princess Mage"
        )

        assertEquals(16, knight.spriteGrid.size)
        assertEquals(16, shrineMaid.spriteGrid.size)
        assertTrue(knight.spriteGrid.any { it.contains('S') })
        assertTrue(knight.spriteGrid.any { it.contains('E') })
        assertNotEquals(knight.spriteGrid, shrineMaid.spriteGrid)
        assertNotEquals(knight.primaryColor, shrineMaid.primaryColor)
        assertNotEquals(knight.weapon, shrineMaid.weapon)

        val portraitSprite = Generators.generateImageSpriteFromPrompt(
            seed = 202,
            prompt = "Sakura Kimono Samurai",
            styleId = ArtStyleId.PIXEL,
            context = GenerationContext(
                cameraPerspective = CameraPerspective.PORTRAIT_BUST,
                artStyle = ArtStyle.ANIME_CEL,
                dressStyle = DressStyle.KIMONO_QIPAO,
                hairStyle = HairStyle.PONYTAIL,
                skillMovement = SkillMovement.AGILE_DASH_PARRY
            )
        )
        val lanternSprite = Generators.generateImageSpriteFromPrompt(
            seed = 203,
            prompt = "Glowing Crystal Lantern",
            styleId = ArtStyleId.PIXEL
        )
        val spaceshipSprite = Generators.generateImageSpriteFromPrompt(
            seed = 204,
            prompt = "Cyberpunk Neon Starfighter Spaceship",
            styleId = ArtStyleId.CYBERPUNK
        )

        assertEquals(24, portraitSprite.size)
        assertEquals(24, portraitSprite.grid.size)
        assertEquals(8, portraitSprite.palette.size)
        assertNotEquals(portraitSprite.grid, lanternSprite.grid)
        assertNotEquals(lanternSprite.grid, spaceshipSprite.grid)
        assertTrue(portraitSprite.descriptivePrompt.contains("Anime"))
        assertTrue(portraitSprite.styleSummary.contains("Portrait"))
    }

    @Test
    fun `http provider forwards image prompt and generation context json`() {
        val provider = HttpMultimediaGeneratorProvider(
            baseUrl = "https://example.invalid",
            bearerToken = "",
            descriptor = GeneratorProvider(
                id = "test",
                displayName = "Test Gateway",
                supportedKinds = setOf(MediaKind.IMAGE),
                supportedModes = setOf(GenerationMode.TEXT_TO_MEDIA),
                requiresRemoteBackend = true,
                enabled = true
            )
        )

        val payloadWithContext = provider.buildRequestPayload(
            MediaGenerationRequest(
                kind = MediaKind.IMAGE,
                mode = GenerationMode.TEXT_TO_MEDIA,
                prompt = "Cyber Ninja",
                aspectRatio = "16:9",
                seed = 77,
                generationContext = GenerationContext(
                    cameraPerspective = CameraPerspective.DYNAMIC_ACTION,
                    artStyle = ArtStyle.CYBERPUNK_NEON,
                    skillMovement = SkillMovement.STEALTH_ASSASSIN,
                    behavioralStyle = BehavioralStyle.STEALTH_STALKER,
                    dressStyle = DressStyle.TACTICAL_CLOAK,
                    hairStyle = HairStyle.HOODED,
                    colorMood = "Crimson and teal"
                )
            )
        )

        val promptSent = payloadWithContext["prompt"]!!.jsonPrimitive.content
        val ctxObj = payloadWithContext["generationContext"]!!.jsonObject

        assertEquals("Cyber Ninja", promptSent)
        assertEquals("dynamic_action", ctxObj["CameraPerspective"]!!.jsonPrimitive.content)
        assertEquals("cyberpunk_neon", ctxObj["ArtStyle"]!!.jsonPrimitive.content)
        assertEquals("stealth_assassin", ctxObj["SkillMovement"]!!.jsonPrimitive.content)
        assertEquals("stealth_stalker", ctxObj["BehavioralStyle"]!!.jsonPrimitive.content)
        assertEquals("tactical_cloak", ctxObj["DressStyle"]!!.jsonPrimitive.content)
        assertEquals("hooded", ctxObj["HairStyle"]!!.jsonPrimitive.content)
        assertEquals("Crimson and teal", ctxObj["ColorMood"]!!.jsonPrimitive.content)

        val plainPayload = provider.buildRequestPayload(
            MediaGenerationRequest(
                kind = MediaKind.IMAGE,
                mode = GenerationMode.TEXT_TO_MEDIA,
                prompt = "Simple Potion"
            )
        )
        assertEquals("Simple Potion", plainPayload["prompt"]!!.jsonPrimitive.content)
        assertFalse("generationContext" in plainPayload)
    }

    @Test
    fun `blueprint generator respects explicit camera perspective and art style`() {
        val resolved = GenerationContextResolver.resolve(
            prompt = "Forest Adventure",
            seed = 909,
            explicitContext = GenerationContext(
                cameraPerspective = CameraPerspective.TOP_DOWN,
                artStyle = ArtStyle.LOW_POLY_3D,
                dimensionMode = DimensionMode.DIM_3D
            )
        )
        assertEquals(CameraPerspective.TOP_DOWN, resolved.context.cameraPerspective)
        assertEquals(ArtStyle.LOW_POLY_3D, resolved.context.artStyle)
        assertEquals(DimensionMode.DIM_3D, resolved.context.dimensionMode)
        assertEquals(
            ArtStyleId.LOWPOLY,
            GenerationContextResolver.mapArtStyleToPaletteId(resolved.context.artStyle)
        )
    }

    @Test
    fun `color mood is preserved in the resolved context and visual prompt`() {
        val resolved = GenerationContextResolver.resolve(
            prompt = "A guardian character",
            seed = 17,
            explicitContext = GenerationContext(colorMood = "Crimson red and moonlit teal")
        )
        assertEquals("Crimson red and moonlit teal", resolved.context.colorMood)
        assertTrue(resolved.descriptivePrompt.contains("Color mood: Crimson red and moonlit teal"))
    }

    @Test
    fun `image gateway payload forwards provider seed salt context and sampler controls`() {
        val provider = HttpMultimediaGeneratorProvider(
            baseUrl = "https://example.invalid",
            bearerToken = "",
            descriptor = GeneratorProvider(
                id = "test",
                displayName = "Test Gateway",
                supportedKinds = setOf(MediaKind.IMAGE),
                supportedModes = setOf(GenerationMode.TEXT_TO_MEDIA),
                enabled = true
            )
        )
        val payload = provider.buildRequestPayload(
            MediaGenerationRequest(
                kind = MediaKind.IMAGE,
                mode = GenerationMode.TEXT_TO_MEDIA,
                prompt = "A moonlit bronze fox",
                negativePrompt = "blurry",
                aspectRatio = "16:9",
                seed = 99,
                providerId = "comfyui",
                modelId = "checkpoint.safetensors",
                generationContext = GenerationContext(colorMood = "Moonlit bronze and teal"),
                variationSalt = 123,
                steps = 32,
                cfgScale = 6.5f,
                guidanceScale = 5.5f,
                sampler = "DPM++ 2M",
                scheduler = "karras",
                denoise = 0.8f
            )
        )
        assertEquals("comfyui", payload["provider"]?.jsonPrimitive?.content)
        assertEquals(99L, payload["seed"]?.jsonPrimitive?.long)
        assertEquals(123L, payload["variationSalt"]?.jsonPrimitive?.long)
        assertEquals(1024, payload["width"]?.jsonPrimitive?.int)
        assertEquals(576, payload["height"]?.jsonPrimitive?.int)
        assertEquals(32, payload["steps"]?.jsonPrimitive?.int)
        assertEquals(6.5f, payload["cfgScale"]?.jsonPrimitive?.float ?: 0f, 0.001f)
        assertEquals("DPM++ 2M", payload["sampler"]?.jsonPrimitive?.content)
        assertEquals("Moonlit bronze and teal", payload["generationContext"]?.jsonObject?.get("ColorMood")?.jsonPrimitive?.content)
        assertEquals("A moonlit bronze fox", payload["prompt"]?.jsonPrimitive?.content)
    }

    @Test
    fun `art style palette mapping is total across the expanded style enum`() {
        ArtStyle.values().forEach { style ->
            val mapped = GenerationContextResolver.mapArtStyleToPaletteId(style)
            assertTrue(ArtStyleId.values().any { it.name == mapped.name })
        }
        assertEquals(
            ArtStyleId.WATERCOLOR,
            GenerationContextResolver.mapArtStyleToPaletteId(ArtStyle.STYLIZED_PAINTERLY)
        )
        assertEquals(
            ArtStyleId.LOWPOLY,
            GenerationContextResolver.mapArtStyleToPaletteId(ArtStyle.PHOTOREAL_MOBILE)
        )
        assertEquals(
            ArtStyleId.PIXEL,
            GenerationContextResolver.mapArtStyleToPaletteId(ArtStyle.AUTO)
        )
    }

}
