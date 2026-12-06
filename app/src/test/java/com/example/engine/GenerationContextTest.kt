package com.example.engine

import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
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
    fun `http provider builds descriptive backend prompt and generation context json`() {
        val provider = HttpMultimediaGeneratorProvider(
            baseUrl = "https://example.invalid",
            bearerToken = "",
            descriptor = GeneratorProvider(
                id = "test",
                displayName = "Test Gateway",
                supportedKinds = setOf(MediaKind.IMAGE),
                supportedModes = setOf(GenerationMode.TEXT_TO_MEDIA),
                requiresNetwork = true,
                supportsPolling = true
            )
        )

        val payloadWithContext = provider.buildRequestPayload(
            MediaGenerationRequest(
                kind = MediaKind.IMAGE,
                mode = GenerationMode.TEXT_TO_MEDIA,
                prompt = "Cyber Ninja",
                aspectRatio = "16:9",
                seed = 9_007_199_254_740_993L,
                generationContext = GenerationContext(
                    cameraPerspective = CameraPerspective.DYNAMIC_ACTION,
                    artStyle = ArtStyle.CYBERPUNK_NEON,
                    skillMovement = SkillMovement.STEALTH_ASSASSIN,
                    behavioralStyle = BehavioralStyle.STEALTH_STALKER,
                    dressStyle = DressStyle.TACTICAL_CLOAK,
                    hairStyle = HairStyle.HOODED
                )
            )
        )

        val promptSent = payloadWithContext["prompt"]!!.jsonPrimitive.content
        val rawPrompt = payloadWithContext["raw_prompt"]!!.jsonPrimitive.content
        val ctxObj = payloadWithContext["generation_context"]!!.jsonObject

        assertEquals("Cyber Ninja", rawPrompt)
        assertEquals("9007199254740993", payloadWithContext["seed"]!!.jsonPrimitive.content)
        assertTrue(promptSent.contains("Cyber Ninja"))
        assertTrue(promptSent.contains("Cyberpunk", ignoreCase = true))
        assertTrue(promptSent.contains("dynamic", ignoreCase = true))
        assertEquals("dynamic_action", ctxObj["camera_perspective"]!!.jsonPrimitive.content)
        assertEquals("cyberpunk_neon", ctxObj["art_style"]!!.jsonPrimitive.content)
        assertEquals("stealth_assassin", ctxObj["skill_movement"]!!.jsonPrimitive.content)
        assertEquals("stealth_stalker", ctxObj["behavioral_style"]!!.jsonPrimitive.content)

        val plainPayload = provider.buildRequestPayload(
            MediaGenerationRequest(
                kind = MediaKind.IMAGE,
                mode = GenerationMode.TEXT_TO_MEDIA,
                prompt = "Simple Potion"
            )
        )
        assertEquals("Simple Potion", plainPayload["prompt"]!!.jsonPrimitive.content)
        assertFalse("generation_context" in plainPayload)
    }

    @Test
    fun `art style palette mapping is total across the expanded style enum`() {
        ArtStyle.values().forEach { style ->
            val mapped = GenerationContextResolver.mapArtStyleToPaletteId(style)
            assertTrue(ArtStyleId.values().any { it.name == mapped.name })
        }
        assertEquals(ArtStyleId.WATERCOLOR.name, GenerationContextResolver.mapArtStyleToPaletteId(ArtStyle.STYLIZED_PAINTERLY).name)
        assertEquals(ArtStyleId.LOWPOLY.name, GenerationContextResolver.mapArtStyleToPaletteId(ArtStyle.PHOTOREAL_MOBILE).name)
        assertEquals(ArtStyleId.PIXEL.name, GenerationContextResolver.mapArtStyleToPaletteId(ArtStyle.AUTO).name)
    }

    @Test
    fun `blueprint generator respects explicit camera perspective and art style`() {
        val bp = MeshAndBlueprintGenerators.generateCompleteGameBlueprint(
            seed = 909,
            prompt = "Forest Adventure",
            context = GenerationContext(
                cameraPerspective = CameraPerspective.TOP_DOWN,
                artStyle = ArtStyle.LOW_POLY_3D,
                dimensionMode = DimensionMode.DIM_3D
            )
        )
        assertEquals(PerspectiveConnectorId.TOP_DOWN, bp.cameraPreset)
        assertEquals(ArtStyleId.LOWPOLY, bp.styleId)
        assertTrue(bp.budgetReport.passesA70)
    }
}
