package com.example.engine

import ai.mungil.engine.GameSimulationData
import ai.mungil.engine.legacy.BytecodeVm
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.floatOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin

object Generators {
    private val ATELIER_PRESETS: Map<String, AtelierSetupSpec> = mapOf(
        "guardian_mint" to AtelierSetupSpec("guardian_mint", "Guardian Mint", "#b3ffe0", 1.0f, 1.0f, 0.25f, mapOf("bone_1" to 0f, "bone_2" to 4f, "bone_3" to -6f), """{"app":"CharacterAtelier","settings":{"tint":"#b3ffe0","sy":1.0,"animSpeed":1.0}}"""),
        "cobalt_knight" to AtelierSetupSpec("cobalt_knight", "Cobalt Knight", "#b9c8ff", 1.05f, 0.9f, 0.30f, mapOf("bone_1" to 2f, "bone_2" to -8f, "bone_3" to 8f), """{"app":"CharacterAtelier","settings":{"tint":"#b9c8ff","sy":1.05,"animSpeed":0.9}}"""),
        "amber_rogue" to AtelierSetupSpec("amber_rogue", "Amber Rogue", "#fde68a", 0.95f, 1.25f, 0.20f, mapOf("bone_1" to -5f, "bone_2" to 10f, "bone_3" to -12f), """{"app":"CharacterAtelier","settings":{"tint":"#fde68a","sy":0.95,"animSpeed":1.25}}""")
    )

    fun listAtelierPresets(): List<AtelierSetupSpec> = ATELIER_PRESETS.values.toList()

    fun generateCharacter(
        seed: Int,
        dimension: String,
        archetype: String,
        context: GenerationContext = GenerationContext(),
        prompt: String = archetype
    ): GeneratedCharacterSpec {
        val resolved = GenerationContextResolver.resolve(
            prompt = prompt.ifBlank { archetype },
            seed = seed,
            explicitContext = context
        )
        val grid = buildCharacterSpriteGrid16(resolved)
        val hpBonus = when (resolved.context.bodySilhouette) {
            BodySilhouette.ARMORED_BROAD, BodySilhouette.TOWERING_GOLEM -> 25
            BodySilhouette.PETITE_CHIBI -> 10
            else -> 15
        }
        val speedMul = when (resolved.context.skillMovement) {
            SkillMovement.AGILE_DASH_PARRY, SkillMovement.STEALTH_ASSASSIN, SkillMovement.ACROBATIC_AERIAL -> 1.18f
            SkillMovement.HEAVY_VANGUARD -> 0.92f
            SkillMovement.MECH_THRUSTER -> 1.22f
            else -> 1.02f
        }
        return GeneratedCharacterSpec(
            id = "char_${seed}_${resolved.archetype.lowercase().replace(' ', '_')}",
            name = resolved.cleanPrompt.take(36).ifBlank { "${resolved.archetype} #${abs(seed) % 1000}" },
            seed = seed,
            dimension = resolved.context.dimensionMode.label.ifBlank { dimension },
            archetype = resolved.archetype,
            primaryColor = resolved.primaryHex,
            cloakColor = resolved.cloakHex,
            accentColor = resolved.accentHex,
            weapon = resolved.weapon,
            hpBonus = hpBonus,
            speedMul = speedMul,
            spriteGrid = grid,
            skinColor = resolved.skinHex,
            hairColor = resolved.hairHex,
            generationContext = resolved.context,
            descriptivePrompt = resolved.descriptivePrompt
        )
    }

    fun generateRig3DFromPrompt(
        seed: Int,
        prompt: String,
        presetId: String = "guardian_mint",
        context: GenerationContext = GenerationContext()
    ): GeneratedRig3DSpec {
        val atelier = ATELIER_PRESETS[presetId] ?: ATELIER_PRESETS.getValue("guardian_mint")
        val resolved = GenerationContextResolver.resolve(prompt, seed, context)
        val dimLabel = when (resolved.context.dimensionMode) {
            DimensionMode.DIM_2D -> "2D"
            DimensionMode.DIM_3D -> "3D-Stack"
            else -> "3D-Stack"
        }
        val base = generateCharacter(
            seed = seed,
            dimension = dimLabel,
            archetype = resolved.archetype,
            context = resolved.context,
            prompt = prompt
        )
        val finalCloak = if (presetId == "guardian_mint" && prompt.isNotBlank()) base.cloakColor else atelier.tint
        return GeneratedRig3DSpec(
            character = base.copy(
                name = prompt.trim().take(48).ifBlank { base.name },
                cloakColor = finalCloak
            ),
            atelier = atelier
        )
    }

    fun parseAtelierSetupJson(rawJson: String): Pair<Boolean, GeneratedCharacterSpec?> {
        return try {
            val root = Json.parseToJsonElement(rawJson).jsonObject
            val settings = root["settings"]?.jsonObject ?: return false to null
            val tint = settings["tint"]?.jsonPrimitive?.content ?: "#b3ffe0"
            val sy = settings["sy"]?.jsonPrimitive?.floatOrNull ?: 1f
            val base = generateCharacter(777, "3D-Stack", "Guardian")
            true to base.copy(cloakColor = tint, speedMul = (1f / sy.coerceIn(0.6f, 1.5f)))
        } catch (_: Exception) {
            false to null
        }
    }

    fun generateImageSpriteFromPrompt(
        seed: Int,
        prompt: String,
        styleId: ArtStyleId,
        context: GenerationContext = GenerationContext()
    ): GeneratedImageSpriteSpec {
        val resolved = GenerationContextResolver.resolve(
            prompt = prompt.ifBlank { "Guardian Hero" },
            seed = seed,
            explicitContext = context,
            fallbackStyleId = styleId
        )
        // Palette tokens '1'..'8':
        // 1=Primary Outfit, 2=Cloak/Shadow, 3=Accent/VFX/Weapon, 4=Skin,
        // 5=Hair, 6=Outline, 7=Eye/Catchlight, 8=Metal/Boots
        val palette = listOf(
            resolved.primaryHex,
            resolved.cloakHex,
            resolved.accentHex,
            resolved.skinHex,
            resolved.hairHex,
            resolved.outlineHex,
            resolved.eyeHex,
            "#cbd5e1"
        )
        val grid = buildDiversifiedSpriteGrid24(resolved)
        val summary = buildString {
            append(resolved.context.artStyle.label)
            append(" · ")
            append(resolved.context.cameraPerspective.label)
            append(" · ")
            append(resolved.context.hairStyle.label)
            append(" / ")
            append(resolved.context.dressStyle.label)
            append(" · ")
            append(resolved.context.skillMovement.label)
        }
        return GeneratedImageSpriteSpec(
            seed = seed,
            prompt = resolved.cleanPrompt,
            size = 24,
            palette = palette,
            grid = grid,
            generationContext = resolved.context,
            descriptivePrompt = resolved.descriptivePrompt,
            styleSummary = summary
        )
    }

    private fun buildCharacterSpriteGrid16(resolved: ResolvedGenerationProfile): List<String> {
        val grid = Array(16) { CharArray(16) { '.' } }
        val ctx = resolved.context
        val isChibi = ctx.bodySilhouette == BodySilhouette.PETITE_CHIBI || ctx.artStyle == ArtStyle.CHIBI_PASTEL
        val isBroad = ctx.bodySilhouette == BodySilhouette.ARMORED_BROAD || ctx.bodySilhouette == BodySilhouette.TOWERING_GOLEM
        val isTopDown = ctx.cameraPerspective == CameraPerspective.TOP_DOWN
        val isSide = ctx.cameraPerspective == CameraPerspective.SIDE_SCROLL_2D
        val centerX = if (isSide) 7.2f else 7.5f

        fun put(x: Int, y: Int, ch: Char) {
            if (x in 0..15 && y in 0..15) grid[y][x] = ch
        }

        val headCy = if (isTopDown) 6f else if (isChibi) 5f else 4.5f
        val headRx = if (isChibi) 3.8f else 3.1f
        val headRy = if (isTopDown) 3.5f else if (isChibi) 3.6f else 3.0f

        // 1. Hair back layer
        when (ctx.hairStyle) {
            HairStyle.LONG_FLOWING, HairStyle.BRAIDED -> {
                for (y in 3..11) for (x in 4..11) {
                    if (abs(x - centerX) > 2.2f || y <= 5) put(x, y, 'R')
                }
            }
            HairStyle.PONYTAIL -> {
                for (y in 2..9) put(12, y, 'R')
                for (y in 3..8) put(13, y, 'R')
            }
            HairStyle.TWIN_TAILS -> {
                for (y in 3..10) {
                    put(3, y, 'R')
                    put(12, y, 'R')
                }
            }
            HairStyle.BOB_CUT -> {
                for (y in 3..8) for (x in 3..12) {
                    if (abs(x - centerX) > 2.3f) put(x, y, 'R')
                }
            }
            HairStyle.SPIKY -> {
                listOf(4 to 1, 6 to 0, 8 to 0, 10 to 1, 11 to 2).forEach { (hx, hy) -> put(hx, hy, 'R') }
            }
            HairStyle.HOODED -> {
                for (y in 1..6) for (x in 3..12) {
                    if (hypot((x - centerX) / 4.2f, (y - headCy) / 3.4f) <= 1.05f) put(x, y, 'C')
                }
            }
            else -> Unit
        }

        // 2. Torso & Dress / Armor
        val torsoTop = if (isChibi) 8 else 7
        val torsoBottom = if (isTopDown) 11 else 12
        val halfShoulder = if (isBroad) 4 else 3
        for (y in torsoTop..torsoBottom) {
            val progress = (y - torsoTop).toFloat() / (torsoBottom - torsoTop).coerceAtLeast(1)
            val halfW = when (ctx.dressStyle) {
                DressStyle.NOBLE_DRESS, DressStyle.ARCANE_ROBE -> (halfShoulder - 1 + progress * 2.8f).roundToInt()
                DressStyle.KIMONO_QIPAO -> (halfShoulder + progress * 1.4f).roundToInt()
                DressStyle.PLATE_ARMOR -> if (y <= torsoTop + 1) halfShoulder + 1 else halfShoulder
                else -> halfShoulder
            }
            for (x in (centerX.roundToInt() - halfW)..(centerX.roundToInt() + halfW)) {
                val ch = when {
                    ctx.dressStyle == DressStyle.TACTICAL_CLOAK && x <= centerX.roundToInt() - 1 -> 'C'
                    ctx.dressStyle == DressStyle.CYBER_SUIT && x == centerX.roundToInt() -> 'H'
                    ctx.dressStyle == DressStyle.KIMONO_QIPAO && y == torsoTop + 2 -> 'H'
                    else -> 'B'
                }
                put(x, y, ch)
            }
        }

        // 3. Legs / Boots
        if (ctx.dressStyle != DressStyle.ARCANE_ROBE && ctx.dressStyle != DressStyle.NOBLE_DRESS) {
            val legStart = torsoBottom + 1
            for (y in legStart..(legStart + 1)) {
                put(centerX.roundToInt() - 2, y, 'L')
                put(centerX.roundToInt() + 1, y, 'L')
            }
        } else {
            for (x in 5..10) put(x, torsoBottom + 1, 'B')
        }

        // 4. Head (skin 'S' + face + eyes 'E' + hair crown 'R')
        for (y in 1..8) {
            for (x in 3..12) {
                val d = hypot((x - centerX) / headRx, (y - headCy) / headRy)
                if (d <= 1.0f) {
                    val isCrown = y < headCy - 0.8f
                    put(x, y, if (isCrown) 'R' else 'B'.takeIf { ctx.dressStyle == DressStyle.CYBER_SUIT && y > headCy + 1.5f } ?: 'S')
                }
            }
        }
        // Eyes / Visor
        val eyeY = headCy.roundToInt()
        if (isSide) {
            put(centerX.roundToInt() + 1, eyeY, 'E')
        } else {
            put(centerX.roundToInt() - 1, eyeY, 'E')
            put(centerX.roundToInt() + 1, eyeY, 'E')
        }

        // 5. Weapon / Skill VFX
        when (ctx.skillMovement) {
            SkillMovement.ARCANE_CASTER, SkillMovement.SUMMONER_TACTICIAN -> {
                for (y in 5..12) put(13, y, 'C')
                put(13, 4, 'H')
                put(14, 3, 'H')
            }
            SkillMovement.RANGED_MARKSMAN -> {
                for (y in 5..11) put(13, y, 'H')
                put(14, 8, 'H')
            }
            SkillMovement.MECH_THRUSTER -> {
                for (y in 7..10) {
                    put(2, y, 'H')
                    put(13, y, 'H')
                }
            }
            else -> {
                for (y in 4..10) put(13, y, 'H')
            }
        }

        return grid.map { String(it) }
    }

    private fun buildDiversifiedSpriteGrid24(resolved: ResolvedGenerationProfile): List<String> {
        val grid = Array(24) { CharArray(24) { '.' } }
        val ctx = resolved.context

        fun setPx(x: Int, y: Int, token: Char) {
            if (x in 0..23 && y in 0..23) grid[y][x] = token
        }

        fun fillEllipse(cx: Float, cy: Float, rx: Float, ry: Float, token: Char) {
            val minY = (cy - ry - 1).toInt().coerceAtLeast(1)
            val maxY = (cy + ry + 1).toInt().coerceAtMost(22)
            val minX = (cx - rx - 1).toInt().coerceAtLeast(1)
            val maxX = (cx + rx + 1).toInt().coerceAtMost(22)
            for (y in minY..maxY) {
                for (x in minX..maxX) {
                    val nx = (x - cx) / rx.coerceAtLeast(0.5f)
                    val ny = (y - cy) / ry.coerceAtLeast(0.5f)
                    if (nx * nx + ny * ny <= 1.0f) setPx(x, y, token)
                }
            }
        }

        if (!resolved.isHumanCharacter) {
            drawNonHumanObject24(resolved.objectKind, ctx, ::setPx, ::fillEllipse)
        } else {
            drawHumanCharacter24(resolved, ::setPx, ::fillEllipse)
        }

        // Selective 1px silhouette outline ('6')
        val snapshot = Array(24) { r -> grid[r].clone() }
        for (y in 1..22) {
            for (x in 1..22) {
                if (snapshot[y][x] != '.') continue
                val adj = snapshot[y - 1][x] != '.' ||
                    snapshot[y + 1][x] != '.' ||
                    snapshot[y][x - 1] != '.' ||
                    snapshot[y][x + 1] != '.'
                if (adj) grid[y][x] = '6'
            }
        }
        return grid.map { String(it) }
    }

    private fun drawHumanCharacter24(
        resolved: ResolvedGenerationProfile,
        setPx: (Int, Int, Char) -> Unit,
        fillEllipse: (Float, Float, Float, Float, Char) -> Unit
    ) {
        val ctx = resolved.context
        val isChibi = ctx.bodySilhouette == BodySilhouette.PETITE_CHIBI || ctx.artStyle == ArtStyle.CHIBI_PASTEL
        val isBroad = ctx.bodySilhouette == BodySilhouette.ARMORED_BROAD || ctx.bodySilhouette == BodySilhouette.TOWERING_GOLEM
        val isPortrait = ctx.cameraPerspective == CameraPerspective.PORTRAIT_BUST
        val isTopDown = ctx.cameraPerspective == CameraPerspective.TOP_DOWN
        val isSide = ctx.cameraPerspective == CameraPerspective.SIDE_SCROLL_2D
        val isIso = ctx.cameraPerspective == CameraPerspective.ISOMETRIC
        val leanX = when (ctx.skillMovement) {
            SkillMovement.AGILE_DASH_PARRY, SkillMovement.STEALTH_ASSASSIN -> 1.2f
            SkillMovement.HEAVY_VANGUARD -> -0.6f
            else -> if (isSide) -0.5f else 0f
        }
        val cx = 11.5f + leanX * 0.4f

        val headY = when {
            isPortrait -> 8.5f
            isTopDown -> 8.8f
            isChibi -> 8.2f
            else -> 6.8f
        }
        val headRx = when {
            isPortrait -> 5.2f
            isChibi -> 5.0f
            isTopDown -> 4.8f
            isSide -> 3.8f
            else -> 4.0f
        }
        val headRy = when {
            isPortrait -> 5.4f
            isChibi -> 4.8f
            isTopDown -> 4.0f
            else -> 4.2f
        }

        // Hair back layer (ponytail, twin-tails, long hair, braid)
        when (ctx.hairStyle) {
            HairStyle.PONYTAIL -> {
                fillEllipse(cx + headRx + 2.2f, headY + 1.5f, 2.1f, 4.6f, '5')
                fillEllipse(cx + headRx + 2.5f, headY + 0.5f, 1.0f, 2.2f, '3')
            }
            HairStyle.TWIN_TAILS -> {
                fillEllipse(cx - headRx - 1.6f, headY + 2.2f, 1.8f, 4.8f, '5')
                fillEllipse(cx + headRx + 1.6f, headY + 2.2f, 1.8f, 4.8f, '5')
            }
            HairStyle.LONG_FLOWING -> {
                fillEllipse(cx, headY + 4.4f, headRx + 1.6f, 6.0f, '5')
            }
            HairStyle.BRAIDED -> {
                for (step in 0..7) {
                    fillEllipse(cx - headRx - (if (step % 2 == 0) 0.4f else 0.9f), headY + step * 1.1f, 1.2f, 1.0f, '5')
                }
            }
            HairStyle.BOB_CUT -> {
                fillEllipse(cx, headY + 1.2f, headRx + 1.3f, 3.2f, '5')
            }
            else -> Unit
        }

        // Cloak / Cape back layer
        if (ctx.dressStyle == DressStyle.TACTICAL_CLOAK || ctx.dressStyle == DressStyle.ARCANE_ROBE || ctx.skillMovement == SkillMovement.ACROBATIC_AERIAL) {
            val sway = if (isSide) -3.4f else -2.2f
            fillEllipse(cx + sway, headY + 8.5f, 5.2f, 5.8f, '2')
        }

        // Body & Dress / Armor (skip legs if portrait bust)
        if (!isPortrait) {
            val torsoY = headY + headRy + (if (isTopDown) 2.8f else 4.0f)
            val torsoRx = when {
                isBroad -> 4.8f
                ctx.bodySilhouette == BodySilhouette.AGILE_SLIM -> 3.0f
                isTopDown -> 4.4f
                else -> 3.6f
            }
            val torsoRy = if (isTopDown) 3.2f else 4.5f

            // Legs / Skirt / Boots
            if (ctx.dressStyle == DressStyle.NOBLE_DRESS || ctx.dressStyle == DressStyle.ARCANE_ROBE) {
                fillEllipse(cx, torsoY + 4.2f, torsoRx + 2.2f, 3.8f, '1')
                fillEllipse(cx + 0.8f, torsoY + 5.0f, torsoRx + 1.0f, 2.2f, '2')
            } else {
                val stride = if (ctx.skillMovement == SkillMovement.AGILE_DASH_PARRY || ctx.skillMovement == SkillMovement.ACROBATIC_AERIAL) 2.2f else 1.4f
                fillEllipse(cx - stride, torsoY + 4.8f, 1.3f, 2.8f, '2')
                fillEllipse(cx + stride, torsoY + 4.8f, 1.3f, 2.8f, '2')
                fillEllipse(cx - stride, torsoY + 6.9f, 1.5f, 1.0f, '8')
                fillEllipse(cx + stride, torsoY + 6.9f, 1.5f, 1.0f, '8')
            }

            // Torso fill + dress details
            fillEllipse(cx, torsoY, torsoRx, torsoRy, '1')
            if (ctx.dressStyle == DressStyle.PLATE_ARMOR) {
                fillEllipse(cx - torsoRx, torsoY - 2.2f, 2.0f, 1.6f, '8')
                fillEllipse(cx + torsoRx, torsoY - 2.2f, 2.0f, 1.6f, '8')
                fillEllipse(cx, torsoY - 0.5f, 1.6f, 2.0f, '3')
            } else if (ctx.dressStyle == DressStyle.KIMONO_QIPAO) {
                for (k in -2..2) setPx((cx + k).toInt(), (torsoY + 0.5f).toInt(), '3')
                fillEllipse(cx, torsoY + 1.4f, torsoRx * 0.8f, 1.0f, '2')
            } else if (ctx.dressStyle == DressStyle.CYBER_SUIT) {
                setPx(cx.toInt(), torsoY.toInt(), '3')
                setPx(cx.toInt(), (torsoY - 1).toInt(), '3')
                setPx((cx - 2).toInt(), (torsoY - 2).toInt(), '7')
                setPx((cx + 2).toInt(), (torsoY - 2).toInt(), '7')
            }
        } else {
            // Portrait shoulders + collar
            fillEllipse(cx, headY + headRy + 4.5f, 6.8f, 4.2f, '1')
            fillEllipse(cx, headY + headRy + 2.8f, 3.0f, 1.4f, '3')
        }

        // Loomis Head
        fillEllipse(cx, headY, headRx, headRy, '4')
        // Hair crown & bangs
        when (ctx.hairStyle) {
            HairStyle.HOODED -> {
                fillEllipse(cx, headY - 1.0f, headRx + 0.9f, headRy + 0.6f, '2')
                fillEllipse(cx, headY + 0.8f, headRx * 0.72f, headRy * 0.72f, '4')
            }
            HairStyle.SPIKY -> {
                fillEllipse(cx, headY - headRy * 0.55f, headRx * 1.05f, headRy * 0.52f, '5')
                for (dx in listOf(-3, -1, 1, 3)) {
                    setPx((cx + dx).toInt(), (headY - headRy - 1.4f).toInt(), '5')
                    setPx((cx + dx).toInt(), (headY - headRy - 0.4f).toInt(), '5')
                }
            }
            else -> {
                fillEllipse(cx, headY - headRy * 0.55f, headRx * 1.02f, headRy * 0.50f, '5')
                setPx((cx - headRx * 0.65f).toInt(), (headY + 0.5f).toInt(), '5')
                setPx((cx + headRx * 0.65f).toInt(), (headY + 0.5f).toInt(), '5')
            }
        }

        // Eyes with white sclera/catchlight & iris color
        val eyeY = (headY + (if (isTopDown) 0.8f else 0.4f)).roundToInt()
        if (isSide) {
            setPx((cx + 1.6f).roundToInt(), eyeY, '7')
        } else if (isIso) {
            setPx((cx - 1.0f).roundToInt(), eyeY, '7')
            setPx((cx + 1.8f).roundToInt(), eyeY, '7')
        } else {
            setPx((cx - 1.7f).roundToInt(), eyeY, '7')
            setPx((cx + 1.7f).roundToInt(), eyeY, '7')
        }
        // Subtle smile / expression pixel
        if (ctx.behavioralStyle == BehavioralStyle.CURIOUS_COMPANION || ctx.behavioralStyle == BehavioralStyle.SUPPORT_ALTRUIST) {
            setPx(cx.roundToInt(), eyeY + 2, '3')
        }

        // Skill & Weapon Signature VFX
        val wX = (cx + 5.6f).roundToInt()
        when (ctx.skillMovement) {
            SkillMovement.ARCANE_CASTER, SkillMovement.SUMMONER_TACTICIAN -> {
                for (y in 5..18) setPx(wX, y, '2')
                fillEllipse(wX.toFloat(), 5f, 1.8f, 1.8f, '3')
                setPx(wX - 2, 3, '7')
                setPx(wX + 2, 4, '7')
            }
            SkillMovement.RANGED_MARKSMAN -> {
                for (y in 6..16) setPx(wX + if (y in 9..13) 1 else 0, y, '3')
                for (x in wX - 3..wX + 2) setPx(x, 11, '8')
            }
            SkillMovement.MECH_THRUSTER -> {
                fillEllipse(cx - 5.5f, headY + 6.5f, 1.5f, 2.8f, '8')
                fillEllipse(cx + 5.5f, headY + 6.5f, 1.5f, 2.8f, '8')
                setPx((cx - 6).toInt(), (headY + 10).toInt(), '3')
                setPx((cx + 6).toInt(), (headY + 10).toInt(), '3')
            }
            SkillMovement.STEALTH_ASSASSIN -> {
                for (d in 0..3) {
                    setPx((cx - 4 - d).toInt(), (headY + 7 + d).toInt(), '8')
                    setPx((cx + 4 + d).toInt(), (headY + 7 + d).toInt(), '8')
                }
            }
            else -> {
                for (y in 5..14) setPx(wX, y, '8')
                setPx(wX - 1, 12, '3')
                setPx(wX + 1, 12, '3')
            }
        }
    }

    private fun drawNonHumanObject24(
        kind: String,
        ctx: GenerationContext,
        setPx: (Int, Int, Char) -> Unit,
        fillEllipse: (Float, Float, Float, Float, Char) -> Unit
    ) {
        when (kind) {
            "sword" -> {
                for (i in 3..15) {
                    setPx(i, 20 - i, '8')
                    setPx(i + 1, 20 - i, '7')
                }
                for (k in -2..2) setPx(7 + k, 15 + k, '3')
                for (h in 0..3) setPx(5 - h, 17 + h, '2')
            }
            "lantern" -> {
                fillEllipse(12f, 5f, 2.5f, 1.2f, '8')
                fillEllipse(12f, 12f, 4.5f, 5.5f, '2')
                fillEllipse(12f, 12f, 2.8f, 3.6f, '3')
                fillEllipse(12f, 12f, 1.2f, 1.5f, '7')
                fillEllipse(12f, 19f, 3.8f, 1.2f, '8')
            }
            "crystal" -> {
                for (y in 3..20) {
                    val half = ((1.0f - abs(y - 11.5f) / 9.5f) * 5.2f).roundToInt().coerceAtLeast(1)
                    for (x in (12 - half)..(12 + half)) {
                        setPx(x, y, if (x < 12) '7' else if (x == 12) '3' else '1')
                    }
                }
            }
            "potion" -> {
                fillEllipse(12f, 6f, 2.0f, 1.5f, '3')
                fillEllipse(12f, 15f, 5.5f, 5.0f, '1')
                fillEllipse(10.5f, 13.5f, 2.0f, 1.8f, '7')
            }
            "ship" -> {
                for (y in 4..19) {
                    val wing = if (y in 12..17) 7 else ((y - 3) / 3).coerceIn(1, 4)
                    for (x in (12 - wing)..(12 + wing)) {
                        setPx(x, y, if (abs(x - 12) <= 1 && y in 7..11) '7' else if (y > 16) '3' else '1')
                    }
                }
            }
            "dragon" -> {
                fillEllipse(12f, 14f, 4.5f, 5.0f, '1')
                fillEllipse(12f, 7f, 3.2f, 2.6f, '2')
                fillEllipse(5f, 11f, 3.5f, 2.5f, '3')
                fillEllipse(19f, 11f, 3.5f, 2.5f, '3')
                setPx(11, 6, '7')
                setPx(13, 6, '7')
            }
            else -> {
                val r = if (ctx.cameraPerspective == CameraPerspective.ISOMETRIC) 6.5f else 5.8f
                fillEllipse(12f, 13f, r, 5.0f, '1')
                fillEllipse(10.5f, 11.5f, 1.8f, 1.2f, '7')
                setPx(9, 13, '7')
                setPx(14, 13, '7')
            }
        }
    }

    fun generateMusicTrack(seed: Int, scale: String, bpm: Int): GeneratedTrackSpec {
        val rng = BytecodeVm.createSeedRng(seed)
        val notes = when (scale) {
            "dorian" -> listOf(220f, 246.94f, 261.63f, 293.66f, 329.63f, 369.99f, 392f, 440f)
            "phrygian" -> listOf(196f, 207.65f, 246.94f, 261.63f, 293.66f, 311.13f, 349.23f, 392f)
            else -> listOf(261.63f, 293.66f, 329.63f, 392f, 440f, 523.25f)
        }
        val lead = List(16) { i ->
            if (i % 4 == 3 && rng() < 0.35f) 0f
            else notes[(rng() * notes.size).toInt().coerceIn(0, notes.lastIndex)]
        }
        val bass = List(16) { i ->
            if (i % 2 == 1 && rng() < 0.4f) 0f else notes[i % 3] * 0.5f
        }
        val perc = List(16) { i -> if (i % 4 == 0) 1 else if (i % 2 == 1) 2 else 0 }
        return GeneratedTrackSpec(seed, "Proc ${scale.replaceFirstChar { it.uppercase() }} #$seed", scale, bpm.coerceIn(85, 180), lead, bass, perc)
    }

    fun generateSfxSpec(seed: Int, preset: String): GeneratedSfxSpec {
        val rng = BytecodeVm.createSeedRng(seed)
        val j = 0.9f + rng() * 0.2f
        return when (preset) {
            "slash" -> GeneratedSfxSpec(seed, "Slash", preset, "sawtooth", 480f * j, 150f * j, 0.11f, 0.2f)
            "coin" -> GeneratedSfxSpec(seed, "Coin", preset, "sine", 660f * j, 1080f * j, 0.12f, 0.2f)
            "laser" -> GeneratedSfxSpec(seed, "Laser", preset, "square", 920f * j, 220f * j, 0.15f, 0.18f)
            "impact" -> GeneratedSfxSpec(seed, "Impact", preset, "sawtooth", 180f * j, 55f * j, 0.18f, 0.24f)
            "ui_chime" -> GeneratedSfxSpec(seed, "UI Chime", preset, "triangle", 520f * j, 780f * j, 0.09f, 0.15f)
            else -> GeneratedSfxSpec(seed, "Jump", preset, "triangle", 300f * j, 590f * j, 0.12f, 0.2f)
        }
    }

    fun generateCutsceneSpec(seed: Int, weather: WeatherKind): GeneratedCutsceneSpec {
        return GeneratedCutsceneSpec(
            seed = seed,
            title = "Babak Lentera #$seed",
            durationSec = 6f,
            weather = weather,
            keyframes = listOf(
                CutsceneKeyframe(0f, CharacterAnimState.IDLE, 0.18f, 0.72f, "Bowo mengamati cakrawala.", "none"),
                CutsceneKeyframe(1.2f, CharacterAnimState.WALK, 0.35f, 0.72f, "Melangkah menuju Jembatan Badai.", "dust"),
                CutsceneKeyframe(2.4f, CharacterAnimState.JUMP, 0.50f, 0.48f, "Melompati jurang bayangan!", "spark"),
                CutsceneKeyframe(3.6f, CharacterAnimState.DASH, 0.68f, 0.65f, "Dash Parry menembus proyektil!", "flash"),
                CutsceneKeyframe(4.8f, CharacterAnimState.ATTACK, 0.80f, 0.70f, "Tebasan Lentera Cahaya!", "shake"),
                CutsceneKeyframe(6.0f, CharacterAnimState.IDLE, 0.84f, 0.72f, "Gerbang Timur bersinar terang.", "glow")
            )
        )
    }

    fun composeMovieFromPrompt(prompt: String, seed: Int, weather: WeatherKind): GeneratedCutsceneSpec {
        val verbs = prompt.lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (verbs.isEmpty()) return generateCutsceneSpec(seed, weather)
        val keyframes = verbs.take(8).mapIndexed { i, v ->
            val pose = when {
                v.contains("lompat") || v.contains("jump") -> CharacterAnimState.JUMP
                v.contains("dash") -> CharacterAnimState.DASH
                v.contains("serang") || v.contains("attack") || v.contains("burst") -> CharacterAnimState.ATTACK
                v.contains("jalan") || v.contains("walk") -> CharacterAnimState.WALK
                else -> CharacterAnimState.IDLE
            }
            val effect = when (pose) {
                CharacterAnimState.ATTACK -> "shake"
                CharacterAnimState.DASH -> "flash"
                CharacterAnimState.JUMP -> "spark"
                else -> "glow"
            }
            CutsceneKeyframe(
                timeSec = i * 1.1f,
                pose = pose,
                xNorm = (0.16f + i * 0.1f).coerceAtMost(0.86f),
                yNorm = if (pose == CharacterAnimState.JUMP) 0.48f else 0.72f,
                caption = "Action: ${v.uppercase()}",
                effect = effect
            )
        }
        return GeneratedCutsceneSpec(seed, "Movie: ${prompt.take(28)}", (keyframes.size * 1.1f).coerceAtLeast(2f), weather, keyframes)
    }

    fun generateTerrainSpec(seed: Int, mode: String, biome: String): GeneratedTerrainSpec {
        val rng = BytecodeVm.createSeedRng(seed)
        val heights = List(48) { i ->
            val wave = sin(i * 0.24 + seed * 0.1) * 28.0 + sin(i * 0.55) * 14.0
            (64 + wave + (rng() - 0.5f) * 18f).roundToInt().coerceIn(22, 132)
        }
        val platforms = listOf(
            GeneratedTerrainPlatform(90, 210, 120),
            GeneratedTerrainPlatform(250, 165, 130),
            GeneratedTerrainPlatform(400, 195, 110)
        )
        return GeneratedTerrainSpec(seed, "${biome.replaceFirstChar { it.uppercase() }} Ridge #$seed", mode, biome, heights, platforms)
    }

    fun generatePropAsset(seed: Int, kind: String): GeneratedPropSpec {
        val color = when (kind) {
            "potion" -> "#f43f5e"
            "chest" -> "#fbbf24"
            "crystal" -> "#38bdf8"
            else -> "#f97316"
        }
        val grid = when (kind) {
            "potion" -> listOf(
                "...####...",
                "....##....",
                "...####...",
                "..######..",
                ".########.",
                ".########.",
                ".########.",
                "..######..",
                "..######..",
                ".........."
            )
            "chest" -> listOf(
                "..........",
                ".########.",
                "##########",
                "####..####",
                "##########",
                ".##.##.##.",
                ".########.",
                ".########.",
                "..........",
                ".........."
            )
            "lantern" -> listOf(
                "...####...",
                "....##....",
                "..######..",
                ".##....##.",
                ".#..##..#.",
                ".#..##..#.",
                ".##....##.",
                "..######..",
                "...####...",
                ".........."
            )
            else -> listOf(
                "....##....",
                "...####...",
                "..######..",
                ".########.",
                ".########.",
                "..######..",
                "..######..",
                "...####...",
                "....##....",
                ".........."
            )
        }
        return GeneratedPropSpec(seed, "${kind.replaceFirstChar { it.uppercase() }} #$seed", kind, color, grid)
    }

    fun generateStateMachineSpec(seed: Int, kind: String, prompt: String = "Hero"): GeneratedStateMachineSpec {
        return if (kind == "behavior") {
            GeneratedStateMachineSpec(
                seed, "behavior", "patrol",
                listOf("patrol", "alert", "chase", "telegraph", "attack", "retreat"),
                listOf(
                    FsmTransitionSpec("patrol", "player_in_180px", "alert", "hp > 0"),
                    FsmTransitionSpec("alert", "los_confirmed", "chase", "cooldown <= 0"),
                    FsmTransitionSpec("chase", "dist < 48px", "telegraph", "grounded"),
                    FsmTransitionSpec("telegraph", "windup_done", "attack", "true"),
                    FsmTransitionSpec("attack", "hp < 30%", "retreat", "isBoss == false")
                ),
                "SET 1\nSPAWN 2\nSAY 10\nEND"
            )
        } else {
            GeneratedStateMachineSpec(
                seed, "movement", "idle",
                listOf("idle", "walk", "jump", "fall", "dash", "attack"),
                listOf(
                    FsmTransitionSpec("idle", "moveX != 0", "walk", "grounded"),
                    FsmTransitionSpec("walk", "jumpPressed", "jump", "coyote > 0"),
                    FsmTransitionSpec("jump", "vy > 0", "fall", "!grounded"),
                    FsmTransitionSpec("fall", "dashPressed", "dash", "dashCd <= 0"),
                    FsmTransitionSpec("walk", "attackPressed", "attack", "atkCd <= 0")
                ),
                "SET 8\nADD 4\nSAY 1\nEND"
            )
        }
    }

    fun generateGameplaySceneAndRules(seed: Int, prompt: String): GeneratedGameplayBundleSpec {
        val q = prompt.lowercase()
        val genreId = when {
            q.contains("space") || q.contains("shooter") -> "shooter"
            q.contains("race") || q.contains("mode-7") || q.contains("turbo") -> "racing"
            q.contains("iso") || q.contains("rpg") -> "rpg"
            q.contains("rhythm") || q.contains("beat") -> "rhythm"
            q.contains("defense") || q.contains("tower") -> "tower_defense"
            else -> "platformer"
        }
        val simKind = GenreSimulationKind.valueOf(GameSimulationData.simKindForGenre(genreId).name)
        val phys = if (genreId == "shooter") PhysicsMode.ZERO_G else PhysicsMode.ARCADE
        val render = if (q.contains("2d")) RenderMode.MODE_2D else RenderMode.MODE_2_5D
        val weather = if (q.contains("badai") || q.contains("storm") || q.contains("rain")) WeatherKind.HUJAN else WeatherKind.CERAH
        return GeneratedGameplayBundleSpec(
            seed = seed,
            title = prompt.ifBlank { "Bowo Quest" },
            genreId = genreId,
            simKind = simKind,
            physicsMode = phys,
            renderMode = render,
            weather = weather,
            rules = listOf(
                EventRuleSpec("gen_1", "shard_collect", "score_100", true),
                EventRuleSpec("gen_2", "enemy_defeated", "heal_10", true),
                EventRuleSpec("gen_3", "switch_activated", "bonus_coin", true)
            ),
            uiHudTokens = listOf("HP_BAR", "ENERGY_RING", "SHARD_COUNTER", "COMBO_BADGE")
        )
    }

    fun generateDubbingSubtitleSpec(seed: Int, speaker: String, line: String, lang: String): GeneratedDubbingSpec {
        val cleanLine = line.ifBlank { "Nyalakan Lentera Cahaya sekarang!" }
        val dur = maxOf(1.6f, cleanLine.split(" ").size * 0.42f)
        val endSec = String.format("00:00:%02d,%03d", dur.toInt(), ((dur - dur.toInt()) * 1000).toInt())
        val vttEnd = endSec.replace(',', '.')
        val srt = "1\n00:00:00,000 --> $endSec\n$speaker: $cleanLine"
        val vtt = "WEBVTT\n\n00:00:00.000 --> $vttEnd\n$speaker: $cleanLine"
        return GeneratedDubbingSpec(seed, speaker.ifBlank { "Bowo" }, cleanLine, lang, dur, 1.0f, 1.0f, srt, vtt)
    }

    fun generatePlatformTargetSpec(seed: Int, target: String, appName: String): GeneratedPlatformTargetSpec {
        val cleanName = appName.ifBlank { "Bowo V7" }
        val pkg = "com.aistudio." + cleanName.lowercase().replace(Regex("[^a-z0-9]"), "").ifBlank { "mungil" }
        val cfg = when (target) {
            "apk" -> """{
  "appName": "$cleanName",
  "packageId": "$pkg",
  "minSdk": 24,
  "targetSdk": 36,
  "itelA70Profile": { "targetFps": 30, "heapLimitMb": 48, "drawCallsMax": 24 }
}"""
            "mcp" -> """{
  "server": "mungil-mcp-local",
  "tools": ["mungil.create_level", "mungil.run_qolbu_audit", "mungil.switch_perspective"],
  "appName": "$cleanName"
}"""
            "ai_engine" -> """{
  "engine": "Mungil-Qolbu-V7",
  "aiTickHz": 15,
  "soACapacity": 1024,
  "hybridModes": 5
}"""
            else -> """{
  "name": "$cleanName",
  "display": "standalone",
  "offlineCache": true
}"""
        }
        return GeneratedPlatformTargetSpec(seed, target, cleanName, pkg, "Target config ready for $target ($pkg)", cfg)
    }
}
