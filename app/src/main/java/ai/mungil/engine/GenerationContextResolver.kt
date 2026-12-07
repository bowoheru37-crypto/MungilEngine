package ai.mungil.engine

import java.text.Normalizer
import java.util.Locale
import kotlin.math.abs

/**
 * Multi-disciplinary prompt & visual-design resolver for MUNGIL generators.
 *
 * Synthesizes Loomis figure proportions, camera framing, art medium cues,
 * textile/hair styling, kinetic skill silhouettes, and behavioral AI stances
 * into a concrete [ResolvedGenerationProfile] and rich descriptive backend prompts.
 */
data class ResolvedGenerationProfile(
    val cleanPrompt: String,
    val context: GenerationContext,
    val archetype: String,
    val isHumanCharacter: Boolean,
    val objectKind: String,
    val skinHex: String,
    val hairHex: String,
    val primaryHex: String,
    val cloakHex: String,
    val accentHex: String,
    val outlineHex: String,
    val eyeHex: String,
    val weapon: String,
    val moodExpression: String,
    val lightingCue: String,
    val descriptivePrompt: String
)

object GenerationContextResolver {
    private val NON_HUMAN_SUBJECTS = mapOf(
        "sword" to listOf("sword", "pedang", "katana", "blade", "claymore", "excalibur"),
        "lantern" to listOf("lantern", "lentera", "torch", "obor", "lamp"),
        "crystal" to listOf("crystal", "kristal", "shard", "gem", "relic", "orb"),
        "potion" to listOf("potion", "ramuan", "elixir", "flask", "vial"),
        "chest" to listOf("chest", "peti", "treasure", "crate", "box"),
        "ship" to listOf("spaceship", "ship", "kapal", "pesawat", "jet", "starfighter", "mecha drone"),
        "dragon" to listOf("dragon", "naga", "wyvern", "griffin"),
        "slime" to listOf("slime", "wisp", "golem", "monster", "creature")
    )

    private val HUMAN_CUES = listOf(
        "hero", "pahlawan", "character", "karakter", "knight", "ksatria", "mage", "penyihir",
        "wizard", "sorcerer", "rogue", "ninja", "assassin", "ranger", "archer", "pemanah",
        "girl", "gadis", "woman", "wanita", "boy", "pemuda", "man", "pria", "princess", "putri",
        "samurai", "cyber", "cyborg", "guardian", "penjaga", "bowo", "chibi", "anime",
        "dress", "gaun", "kimono", "qipao", "armor", "zirah", "hair", "rambut", "portrait",
        "monk", "paladin", "healer", "cleric", "brawler", "summoner", "hunter", "pirate", "idol"
    )

    fun mapArtStyleToPaletteId(artStyle: ArtStyle, fallback: ArtStyleId = ArtStyleId.PIXEL): ArtStyleId =
        artStyle.mappedStyleId ?: when (artStyle) {
            ArtStyle.STYLIZED_PAINTERLY -> ArtStyleId.WATERCOLOR
            ArtStyle.PHOTOREAL_MOBILE -> ArtStyleId.LOWPOLY
            ArtStyle.AUTO -> fallback
            else -> fallback
        }

    fun resolve(
        prompt: String,
        seed: Int,
        explicitContext: GenerationContext = GenerationContext(),
        fallbackStyleId: ArtStyleId = ArtStyleId.PIXEL
    ): ResolvedGenerationProfile {
        val clean = sanitizeText(prompt).ifBlank { "Guardian of Light Bowo" }
        val lower = normalizeAscii(clean)
        val rng = BytecodeVm.createSeedRng(seed xor clean.hashCode())

        val camera = if (explicitContext.cameraPerspective != CameraPerspective.AUTO) {
            explicitContext.cameraPerspective
        } else {
            inferCameraPerspective(lower, rng)
        }

        val artStyle = if (explicitContext.artStyle != ArtStyle.AUTO) {
            explicitContext.artStyle
        } else {
            inferArtStyle(lower, fallbackStyleId)
        }

        val skill = if (explicitContext.skillMovement != SkillMovement.AUTO) {
            explicitContext.skillMovement
        } else {
            inferSkillMovement(lower, rng)
        }

        val behavior = if (explicitContext.behavioralStyle != BehavioralStyle.AUTO) {
            explicitContext.behavioralStyle
        } else {
            inferBehavioralStyle(lower, rng)
        }

        val dress = if (explicitContext.dressStyle != DressStyle.AUTO) {
            explicitContext.dressStyle
        } else {
            inferDressStyle(lower, skill, rng)
        }

        val hair = if (explicitContext.hairStyle != HairStyle.AUTO) {
            explicitContext.hairStyle
        } else {
            inferHairStyle(lower, dress, rng)
        }

        val dimension = if (explicitContext.dimensionMode != DimensionMode.AUTO) {
            explicitContext.dimensionMode
        } else {
            inferDimensionMode(lower, camera, artStyle)
        }

        val silhouette = if (explicitContext.bodySilhouette != BodySilhouette.AUTO) {
            explicitContext.bodySilhouette
        } else {
            inferBodySilhouette(lower, artStyle, dress, skill)
        }

        val archetype = inferArchetype(lower, dress, skill)
        val detectedObject = detectNonHumanSubject(lower)
        val hasHumanCue = HUMAN_CUES.any { lower.contains(it) } ||
            explicitContext.hairStyle != HairStyle.AUTO ||
            explicitContext.dressStyle != DressStyle.AUTO ||
            explicitContext.bodySilhouette != BodySilhouette.AUTO
        val isHuman = hasHumanCue || detectedObject == null
        val objectKind = detectedObject ?: "emblem"

        val weapon = explicitContext.propOrWeapon.trim().take(48).ifBlank {
            inferWeapon(lower, skill, dress, rng)
        }
        val mood = explicitContext.moodExpression.trim().take(48).ifBlank {
            inferMood(lower, behavior)
        }
        val lighting = explicitContext.lightingCue.trim().take(64).ifBlank {
            inferLighting(lower, artStyle, behavior)
        }

        val palette = resolveDiversePalette(lower, seed, artStyle, dress, skill, behavior, rng, explicitContext.colorMood)

        val resolvedContext = GenerationContext(
            cameraPerspective = camera,
            artStyle = artStyle,
            skillMovement = skill,
            behavioralStyle = behavior,
            dressStyle = dress,
            hairStyle = hair,
            bodySilhouette = silhouette,
            dimensionMode = dimension,
            moodExpression = mood,
            lightingCue = lighting,
            propOrWeapon = weapon,
            colorMood = explicitContext.colorMood.trim().take(128)
        )

        val descriptivePrompt = buildDescriptivePrompt(
            basePrompt = clean,
            context = resolvedContext,
            mediaKind = MediaKind.IMAGE,
            aspectRatio = "1:1",
            isHuman = isHuman,
            objectKind = objectKind,
            archetype = archetype,
            primaryHex = palette.primary,
            hairHex = palette.hair,
            accentHex = palette.accent
        )

        return ResolvedGenerationProfile(
            cleanPrompt = clean,
            context = resolvedContext,
            archetype = archetype,
            isHumanCharacter = isHuman,
            objectKind = objectKind,
            skinHex = palette.skin,
            hairHex = palette.hair,
            primaryHex = palette.primary,
            cloakHex = palette.cloak,
            accentHex = palette.accent,
            outlineHex = palette.outline,
            eyeHex = palette.eye,
            weapon = weapon,
            moodExpression = mood,
            lightingCue = lighting,
            descriptivePrompt = descriptivePrompt
        )
    }

    fun buildDescriptivePrompt(
        basePrompt: String,
        context: GenerationContext,
        mediaKind: MediaKind = MediaKind.IMAGE,
        aspectRatio: String = "1:1",
        isHuman: Boolean = true,
        objectKind: String = "character",
        archetype: String = "Hero",
        primaryHex: String? = null,
        hairHex: String? = null,
        accentHex: String? = null
    ): String {
        val cleanBase = sanitizeText(basePrompt).ifBlank { "Fantasy Hero" }
        val parts = ArrayList<String>(10)
        parts.add(cleanBase)
        parts.add("Dimension: ${context.dimensionMode.label} (${context.cameraPerspective.label}: ${context.cameraPerspective.promptFragment})")
        parts.add("Art direction: ${context.artStyle.label}: ${context.artStyle.promptFragment}")
        if (context.colorMood.isNotBlank()) parts.add("Color mood: ${context.colorMood}")

        if (mediaKind == MediaKind.IMAGE) {
            if (isHuman) {
                val proportionHint = when (context.bodySilhouette) {
                    BodySilhouette.PETITE_CHIBI -> "3.5-head chibi figure proportion, expressive large iris catchlights"
                    BodySilhouette.ARMORED_BROAD -> "6.5-head broad-shouldered heroic anatomy, squared silhouette stability"
                    BodySilhouette.TOWERING_GOLEM -> "8-head imposing towering silhouette, dramatic ground weight"
                    BodySilhouette.AGILE_SLIM -> "6-head lithe acrobatic silhouette with tapered S-curve posture"
                    else -> "5.5-head balanced Loomis figure construction, expressive facial plane anatomy"
                }
                parts.add("Subject & anatomy: $archetype, $proportionHint")
                parts.add("Hair: ${context.hairStyle.promptFragment}${hairHex?.let { " ($it tone)" } ?: ""}")
                parts.add("Outfit & dress: ${context.dressStyle.promptFragment}${primaryHex?.let { ", primary palette $it" } ?: ""}")
            } else {
                parts.add("Prop/creature focus: detailed $objectKind game asset with distinct silhouette${primaryHex?.let { ", palette $it" } ?: ""}")
            }
        }

        if (context.propOrWeapon.isNotBlank()) {
            parts.add("Signature gear/prop: ${context.propOrWeapon}${accentHex?.let { " with $it accent glow" } ?: ""}")
        }
        parts.add("Action & skill choreography: ${context.skillMovement.promptFragment}")
        parts.add("Behavioral persona: ${context.behavioralStyle.promptFragment}")
        if (context.moodExpression.isNotBlank()) {
            parts.add("Expression: ${context.moodExpression}")
        }
        if (context.lightingCue.isNotBlank()) {
            parts.add("Lighting & atmosphere: ${context.lightingCue}")
        }
        if (aspectRatio != "auto" && aspectRatio.isNotBlank()) {
            parts.add("Framing ratio: $aspectRatio, clean focal readability for mobile viewport")
        }

        return parts.joinToString(". ")
            .replace(Regex("\\s+"), " ")
            .take(7_600)
    }

    private fun inferCameraPerspective(lower: String, rng: () -> Float): CameraPerspective = when {
        lower.hasAny("first person", "first-person", "fps", "orang pertama") -> CameraPerspective.FIRST_PERSON
        lower.hasAny("isometric", "isometrik", "iso ", "diorama") -> CameraPerspective.ISOMETRIC
        lower.hasAny("top down", "top-down", "overhead", "dari atas") -> CameraPerspective.TOP_DOWN
        lower.hasAny("third person", "third-person", "tps", "over the shoulder") -> CameraPerspective.THIRD_PERSON_ORBIT
        lower.hasAny("portrait", "potret", "avatar", "bust", "close up", "closeup") -> CameraPerspective.PORTRAIT_BUST
        lower.hasAny("side scroll", "side-scroll", "2d side", "tampak samping", "platformer") -> CameraPerspective.SIDE_SCROLL_2D
        lower.hasAny("2.5d", "parallax", "pseudo 3d") -> CameraPerspective.PARALLAX_2_5D
        lower.hasAny("dynamic", "action", "tilt", "dramatic") -> CameraPerspective.DYNAMIC_ACTION
        lower.hasAny("3/4", "three quarter", "tiga perempat") -> CameraPerspective.THREE_QUARTER
        else -> {
            val pool = listOf(
                CameraPerspective.THREE_QUARTER,
                CameraPerspective.SIDE_SCROLL_2D,
                CameraPerspective.ISOMETRIC,
                CameraPerspective.PARALLAX_2_5D,
                CameraPerspective.DYNAMIC_ACTION
            )
            pool[(rng() * pool.size).toInt().coerceIn(0, pool.lastIndex)]
        }
    }

    private fun inferArtStyle(lower: String, fallback: ArtStyleId): ArtStyle = when {
        lower.hasAny("cyberpunk", "neon", "synthwave", "sci-fi", "scifi", "futur") -> ArtStyle.CYBERPUNK_NEON
        lower.hasAny("watercolor", "cat air", "painterly", "lukis") -> ArtStyle.WATERCOLOR_WASH
        lower.hasAny("anime", "manga", "cel", "waifu", "shonen") -> ArtStyle.ANIME_CEL
        lower.hasAny("chibi", "cute", "kawaii", "pastel", "imut") -> ArtStyle.CHIBI_PASTEL
        lower.hasAny("low poly", "low-poly", "lowpoly", "3d mesh") -> ArtStyle.LOW_POLY_3D
        lower.hasAny("voxel", "blocky", "kubus") -> ArtStyle.VOXEL_CUBE
        lower.hasAny("cartoon", "kartun", "comic") -> ArtStyle.CARTOON_BOLD
        lower.hasAny("noir", "silhouette", "siluet", "shadow") -> ArtStyle.NOIR_SILHOUETTE
        lower.hasAny("isometric", "isometrik") -> ArtStyle.ISOMETRIC_DIORAMA
        lower.hasAny("retro", "arcade", "crt", "8-bit") -> ArtStyle.RETRO_CRT
        lower.hasAny("realistic", "realistis", "photoreal", "pbr") -> ArtStyle.PHOTOREAL_MOBILE
        lower.hasAny("minimal", "vector", "flat") -> ArtStyle.MINIMAL_VECTOR
        lower.hasAny("pixel", "16-bit", "sprite") -> ArtStyle.PIXEL_RETRO
        else -> ArtStyle.entries.firstOrNull { it.mappedStyleId == fallback } ?: ArtStyle.PIXEL_RETRO
    }

    private fun inferSkillMovement(lower: String, rng: () -> Float): SkillMovement = when {
        lower.hasAny("mage", "penyihir", "wizard", "magic", "sihir", "rune", "staff", "spell") -> SkillMovement.ARCANE_CASTER
        lower.hasAny("ninja", "assassin", "rogue", "stealth", "bayangan", "dagger", "blink") -> SkillMovement.STEALTH_ASSASSIN
        lower.hasAny("archer", "pemanah", "bow", "busur", "sniper", "marksman", "gun", "blaster") -> SkillMovement.RANGED_MARKSMAN
        lower.hasAny("knight", "ksatria", "paladin", "heavy", "hammer", "shield", "tank", "cleave") -> SkillMovement.HEAVY_VANGUARD
        lower.hasAny("mecha", "mech", "jet", "thruster", "cyber", "robot", "space") -> SkillMovement.MECH_THRUSTER
        lower.hasAny("summon", "wisp", "spirit", "tactician", "necromancer", "pet") -> SkillMovement.SUMMONER_TACTICIAN
        lower.hasAny("jump", "lompat", "aerial", "wing", "sayap", "fly", "terbang") -> SkillMovement.ACROBATIC_AERIAL
        lower.hasAny("dash", "parry", "katana", "samurai", "sword", "pedang", "lunge") -> SkillMovement.AGILE_DASH_PARRY
        else -> {
            val pool = SkillMovement.entries.filter { it != SkillMovement.AUTO }
            pool[(rng() * pool.size).toInt().coerceIn(0, pool.lastIndex)]
        }
    }

    private fun inferBehavioralStyle(lower: String, rng: () -> Float): BehavioralStyle = when {
        lower.hasAny("berserk", "fury", "rage", "marah", "ganas", "demon", "ibiis") -> BehavioralStyle.BERSERK_PREDATOR
        lower.hasAny("healer", "support", "cleric", "priest", "ramah", "penyembuh") -> BehavioralStyle.SUPPORT_ALTRUIST
        lower.hasAny("guardian", "penjaga", "protector", "knight", "paladin", "shield") -> BehavioralStyle.STALWART_GUARDIAN
        lower.hasAny("stealth", "assassin", "ninja", "rogue", "stalker", "spy") -> BehavioralStyle.STEALTH_STALKER
        lower.hasAny("archer", "mage", "tactical", "strategist", "sniper", "kite") -> BehavioralStyle.TACTICAL_KITER
        lower.hasAny("companion", "chibi", "cute", "friend", "teman", "happy", "senyum") -> BehavioralStyle.CURIOUS_COMPANION
        lower.hasAny("attack", "rusher", "warrior", "fighter", "boss", "aggressive") -> BehavioralStyle.AGGRESSIVE_RUSHER
        else -> {
            val pool = BehavioralStyle.entries.filter { it != BehavioralStyle.AUTO }
            pool[(rng() * pool.size).toInt().coerceIn(0, pool.lastIndex)]
        }
    }

    private fun inferDressStyle(lower: String, skill: SkillMovement, rng: () -> Float): DressStyle = when {
        lower.hasAny("kimono", "qipao", "samurai", "shrine", "batik", "yukata") -> DressStyle.KIMONO_QIPAO
        lower.hasAny("dress", "gaun", "princess", "putri", "gown", "skirt", "rok") -> DressStyle.NOBLE_DRESS
        lower.hasAny("armor", "zirah", "knight", "ksatria", "plate", "paladin") -> DressStyle.PLATE_ARMOR
        lower.hasAny("robe", "jubah penyihir", "mage", "wizard", "cleric", "sorcerer") -> DressStyle.ARCANE_ROBE
        lower.hasAny("cyber", "mech", "sci-fi", "neon", "suit", "android") -> DressStyle.CYBER_SUIT
        lower.hasAny("jacket", "jaket", "hoodie", "street", "modern", "urban") -> DressStyle.STREET_JACKET
        lower.hasAny("cloak", "cape", "jubah", "assassin", "ninja", "rogue", "ranger") -> DressStyle.TACTICAL_CLOAK
        lower.hasAny("tunic", "petualang", "adventurer", "bowo") -> DressStyle.ADVENTURER_TUNIC
        else -> when (skill) {
            SkillMovement.HEAVY_VANGUARD -> DressStyle.PLATE_ARMOR
            SkillMovement.ARCANE_CASTER, SkillMovement.SUMMONER_TACTICIAN -> DressStyle.ARCANE_ROBE
            SkillMovement.STEALTH_ASSASSIN -> DressStyle.TACTICAL_CLOAK
            SkillMovement.MECH_THRUSTER -> DressStyle.CYBER_SUIT
            else -> {
                val pool = DressStyle.entries.filter { it != DressStyle.AUTO }
                pool[(rng() * pool.size).toInt().coerceIn(0, pool.lastIndex)]
            }
        }
    }

    private fun inferHairStyle(lower: String, dress: DressStyle, rng: () -> Float): HairStyle = when {
        lower.hasAny("twin tail", "twintail", "twin-tail", "kuncir dua") -> HairStyle.TWIN_TAILS
        lower.hasAny("ponytail", "kuncir") -> HairStyle.PONYTAIL
        lower.hasAny("braid", "kepang") -> HairStyle.BRAIDED
        lower.hasAny("bob", "sebahu") -> HairStyle.BOB_CUT
        lower.hasAny("spiky", "landak", "punk") -> HairStyle.SPIKY
        lower.hasAny("hood", "kerudung", "cloaked") -> HairStyle.HOODED
        lower.hasAny("long hair", "rambut panjang", "flowing", "princess", "putri") -> HairStyle.LONG_FLOWING
        lower.hasAny("short hair", "rambut pendek", "crop") -> HairStyle.SHORT_CROP
        dress == DressStyle.TACTICAL_CLOAK -> HairStyle.HOODED
        dress == DressStyle.NOBLE_DRESS -> HairStyle.LONG_FLOWING
        dress == DressStyle.KIMONO_QIPAO -> HairStyle.PONYTAIL
        else -> {
            val pool = HairStyle.entries.filter { it != HairStyle.AUTO }
            pool[(rng() * pool.size).toInt().coerceIn(0, pool.lastIndex)]
        }
    }

    private fun inferDimensionMode(lower: String, camera: CameraPerspective, artStyle: ArtStyle): DimensionMode = when {
        lower.hasAny("3d", "low-poly", "lowpoly", "voxel") -> DimensionMode.DIM_3D
        lower.hasAny("2.5d", "isometric", "pseudo") -> DimensionMode.DIM_2_5D
        lower.hasAny("2d", "pixel", "sprite") -> DimensionMode.DIM_2D
        artStyle == ArtStyle.LOW_POLY_3D || artStyle == ArtStyle.VOXEL_CUBE || camera == CameraPerspective.THIRD_PERSON_ORBIT -> DimensionMode.DIM_3D
        camera == CameraPerspective.ISOMETRIC || camera == CameraPerspective.PARALLAX_2_5D -> DimensionMode.DIM_2_5D
        else -> DimensionMode.DIM_2_5D
    }

    private fun inferBodySilhouette(
        lower: String,
        artStyle: ArtStyle,
        dress: DressStyle,
        skill: SkillMovement
    ): BodySilhouette = when {
        artStyle == ArtStyle.CHIBI_PASTEL || lower.hasAny("chibi", "anak", "kid", "petite") -> BodySilhouette.PETITE_CHIBI
        lower.hasAny("golem", "giant", "raksasa", "colossus", "titan") -> BodySilhouette.TOWERING_GOLEM
        dress == DressStyle.PLATE_ARMOR || skill == SkillMovement.HEAVY_VANGUARD -> BodySilhouette.ARMORED_BROAD
        dress == DressStyle.TACTICAL_CLOAK || skill == SkillMovement.STEALTH_ASSASSIN -> BodySilhouette.AGILE_SLIM
        else -> BodySilhouette.ATHLETIC
    }

    private fun inferArchetype(lower: String, dress: DressStyle, skill: SkillMovement): String = when {
        lower.hasAny("knight", "ksatria", "paladin") || dress == DressStyle.PLATE_ARMOR -> "Knight"
        lower.hasAny("mage", "penyihir", "wizard") || dress == DressStyle.ARCANE_ROBE -> "Mage"
        lower.hasAny("ninja", "rogue", "assassin") || dress == DressStyle.TACTICAL_CLOAK -> "Rogue"
        lower.hasAny("cyber", "mech", "cyborg") || dress == DressStyle.CYBER_SUIT -> "Cyber Unit"
        lower.hasAny("samurai", "ronin") || dress == DressStyle.KIMONO_QIPAO -> "Blademaster"
        lower.hasAny("archer", "pemanah", "ranger") || skill == SkillMovement.RANGED_MARKSMAN -> "Ranger"
        lower.hasAny("princess", "putri", "idol") || dress == DressStyle.NOBLE_DRESS -> "Valkyrie"
        else -> "Guardian"
    }

    private fun detectNonHumanSubject(lower: String): String? {
        for ((kind, keys) in NON_HUMAN_SUBJECTS) {
            if (keys.any { lower.contains(it) }) return kind
        }
        return null
    }

    private fun inferWeapon(lower: String, skill: SkillMovement, dress: DressStyle, rng: () -> Float): String = when {
        lower.hasAny("katana") -> "Moonlight Katana"
        lower.hasAny("pedang", "sword", "blade") -> "Light Blade"
        lower.hasAny("staff", "tongkat", "wand") -> "Rune Staff"
        lower.hasAny("bow", "busur") -> "Starlight Bow"
        lower.hasAny("dagger", "belati", "sai") -> "Twin Shadow Sai"
        lower.hasAny("hammer", "palu", "axe", "kapak") -> "Titan Hammer"
        lower.hasAny("shield", "perisai") -> "Aegis Shield & Spear"
        lower.hasAny("gun", "blaster", "rifle", "laser") -> "Plasma Blaster"
        lower.hasAny("lantern", "lentera") -> "Lantern Halberd"
        skill == SkillMovement.ARCANE_CASTER -> "Astral Grimoire Staff"
        skill == SkillMovement.RANGED_MARKSMAN -> "Solar Recurve Bow"
        skill == SkillMovement.STEALTH_ASSASSIN -> "Twin Obsidian Sai"
        skill == SkillMovement.HEAVY_VANGUARD -> "Bastion Greatsword"
        skill == SkillMovement.MECH_THRUSTER -> "Photon Pulse Blade"
        dress == DressStyle.KIMONO_QIPAO -> "Sakura Katana"
        else -> {
            val pool = listOf("Lantern Spear", "Sunfire Blade", "Crystal Halberd", "Wind Fan")
            pool[(rng() * pool.size).toInt().coerceIn(0, pool.lastIndex)]
        }
    }

    private fun inferMood(lower: String, behavior: BehavioralStyle): String = when {
        lower.hasAny("smile", "senyum", "happy", "ceria", "ramah") -> "warm confident smile"
        lower.hasAny("angry", "marah", "fierce", "rage") -> "fierce focused battle brow"
        lower.hasAny("calm", "tenang", "serene") -> "serene stoic poise"
        lower.hasAny("sad", "sedih", "melancholy") -> "wistful determined gaze"
        else -> when (behavior) {
            BehavioralStyle.BERSERK_PREDATOR, BehavioralStyle.AGGRESSIVE_RUSHER -> "intense battle determination"
            BehavioralStyle.SUPPORT_ALTRUIST, BehavioralStyle.CURIOUS_COMPANION -> "bright hopeful expression"
            BehavioralStyle.STEALTH_STALKER -> "cool narrowed observant gaze"
            else -> "resolute hero focus"
        }
    }

    private fun inferLighting(lower: String, artStyle: ArtStyle, behavior: BehavioralStyle): String = when {
        lower.hasAny("moon", "bulan", "night", "malam") -> "cool silver moonlight rim with warm lantern bounce"
        lower.hasAny("fire", "api", "lava", "sunset", "fajar") -> "golden sunset rim highlight with warm shadow falloff"
        artStyle == ArtStyle.CYBERPUNK_NEON -> "electric cyan key light and magenta neon rim"
        artStyle == ArtStyle.NOIR_SILHOUETTE -> "stark dramatic backlight with luminous silhouette halo"
        artStyle == ArtStyle.WATERCOLOR_WASH -> "soft diffused daylight with pastel ambient bounce"
        behavior == BehavioralStyle.BERSERK_PREDATOR -> "high-contrast crimson energy glow"
        else -> "three-point stylized studio lighting with crisp rim accent"
    }

    private data class PaletteBundle(
        val skin: String,
        val hair: String,
        val primary: String,
        val cloak: String,
        val accent: String,
        val outline: String,
        val eye: String
    )

    private fun resolveDiversePalette(
        lower: String,
        seed: Int,
        artStyle: ArtStyle,
        dress: DressStyle,
        skill: SkillMovement,
        behavior: BehavioralStyle,
        rng: () -> Float,
        colorMood: String = ""
    ): PaletteBundle {
        val styleSpec = ArtStyles.getStyleSpec(mapArtStyleToPaletteId(artStyle))
        val skinOptions = listOf("#f8d5b8", "#f1c29b", "#dfaa80", "#c48860")
        val skin = when {
            lower.hasAny("pale", "fair", "cerah", "snow") -> "#fae0cc"
            lower.hasAny("tan", "sawo", "bronze") -> "#cf9164"
            lower.hasAny("cyber", "robot", "golem") -> "#cbd5e1"
            else -> skinOptions[(abs(seed) + dress.ordinal) % skinOptions.size]
        }

        val hair = when {
            lower.hasAny("blonde", "pirang", "gold hair", "emas") -> "#eab308"
            lower.hasAny("silver hair", "white hair", "rambut putih", "perak") -> "#e2e8f0"
            lower.hasAny("red hair", "rambut merah", "crimson") -> "#dc2626"
            lower.hasAny("blue hair", "rambut biru") -> "#2563eb"
            lower.hasAny("pink hair", "rambut pink", "sakura") -> "#f472b6"
            lower.hasAny("green hair", "rambut hijau", "emerald") -> "#10b981"
            lower.hasAny("purple hair", "rambut ungu", "violet") -> "#8b5cf6"
            else -> {
                val hairBank = listOf("#282233", "#6d4530", "#d97706", "#1d4ed8", "#be185d", "#cbd5e1", "#0f766e", "#7c3aed")
                hairBank[(abs(seed) * 3 + hairBank.indexOfFirst { true } + skill.ordinal) % hairBank.size]
            }
        }

        val outfitColorBank = listOf(
            Triple("#38bdf8", "#0369a1", "#fde047"),
            Triple("#ef4444", "#991b1b", "#fcd34d"),
            Triple("#10b981", "#065f46", "#fef08a"),
            Triple("#8b5cf6", "#4c1d95", "#38bdf8"),
            Triple("#f59e0b", "#b45309", "#fef3c7"),
            Triple("#ec4899", "#831843", "#67e8f9"),
            Triple("#06b6d4", "#164e63", "#f43f5e"),
            Triple("#64748b", "#1e293b", "#38bdf8")
        )
        val moodColors = normalizeAscii(colorMood)
        val moodPrimary = when {
            moodColors.hasAny("merah", "red", "crimson", "fire", "api") -> Triple("#e11d48", "#881337", "#fde047")
            moodColors.hasAny("teal", "turquoise", "aqua", "cyan") -> Triple("#0d9488", "#134e4a", "#67e8f9")
            moodColors.hasAny("orange", "amber", "copper") -> Triple("#f97316", "#9a3412", "#fef3c7")
            moodColors.hasAny("magenta", "rose", "pink") -> Triple("#ec4899", "#9d174d", "#fef08a")
            moodColors.hasAny("indigo", "violet", "purple", "ungu") -> Triple("#7c3aed", "#3b0764", "#f472b6")
            moodColors.hasAny("biru", "blue", "ice", "es", "sapphire") -> Triple("#2563eb", "#1e3a8a", "#67e8f9")
            moodColors.hasAny("hijau", "green", "emerald", "forest", "hutan") -> Triple("#16a34a", "#14532d", "#fde047")
            moodColors.hasAny("emas", "gold", "yellow", "kuning", "solar", "sun") -> Triple("#eab308", "#854d0e", "#fef9c3")
            moodColors.hasAny("hitam", "black", "dark", "gelap", "obsidian") -> Triple("#334155", "#0f172a", "#f43f5e")
            moodColors.hasAny("putih", "white", "ivory", "holy", "silver") -> Triple("#e2e8f0", "#475569", "#fbbf24")
            else -> null
        }
        val promptPrimary = when {
            lower.hasAny("merah", "red", "crimson", "fire", "api") -> Triple("#e11d48", "#881337", "#fde047")
            lower.hasAny("biru", "blue", "ice", "es", "sapphire") -> Triple("#2563eb", "#1e3a8a", "#67e8f9")
            lower.hasAny("hijau", "green", "emerald", "forest", "hutan") -> Triple("#16a34a", "#14532d", "#fde047")
            lower.hasAny("ungu", "purple", "violet", "arcane", "shadow") -> Triple("#7c3aed", "#3b0764", "#f472b6")
            lower.hasAny("emas", "gold", "yellow", "kuning", "solar", "sun") -> Triple("#eab308", "#854d0e", "#fef9c3")
            lower.hasAny("pink", "rose", "sakura") -> Triple("#ec4899", "#9d174d", "#fef08a")
            lower.hasAny("hitam", "black", "dark", "gelap", "obsidian") -> Triple("#334155", "#0f172a", "#f43f5e")
            lower.hasAny("putih", "white", "ivory", "holy") -> Triple("#e2e8f0", "#475569", "#fbbf24")
            lower.hasAny("neon", "cyan", "cyber") -> Triple("#00f5d4", "#3b0764", "#ff2a85")
            else -> null
        }
        val explicitPrimary = moodPrimary ?: promptPrimary

        val chosen = explicitPrimary ?: run {
            val idx = ((rng() * outfitColorBank.size).toInt() + dress.ordinal + behavior.ordinal) % outfitColorBank.size
            outfitColorBank[idx]
        }

        val eye = when (behavior) {
            BehavioralStyle.BERSERK_PREDATOR -> "#f43f5e"
            BehavioralStyle.SUPPORT_ALTRUIST -> "#34d399"
            BehavioralStyle.STEALTH_STALKER -> "#a855f7"
            BehavioralStyle.AGGRESSIVE_RUSHER -> "#f59e0b"
            else -> styleSpec.palette[1]
        }
        val outline = if (artStyle == ArtStyle.NOIR_SILHOUETTE) "#f8fafc" else "#171521"
        return PaletteBundle(
            skin = skin,
            hair = hair,
            primary = chosen.first,
            cloak = chosen.second,
            accent = chosen.third,
            outline = outline,
            eye = eye ?: styleSpec.palette.getOrNull(1) ?: "#38bdf8"
        )
    }

    private fun sanitizeText(value: String): String =
        value.trim()
            .filter { !it.isISOControl() || it == ' ' }
            .replace(Regex("\\s+"), " ")
            .take(512)

    private fun normalizeAscii(value: String): String =
        Normalizer.normalize(value.lowercase(Locale.ROOT), Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")

    private fun String.hasAny(vararg needles: String): Boolean = needles.any { contains(it) }
}
