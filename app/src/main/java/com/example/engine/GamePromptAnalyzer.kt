package com.example.engine

import java.text.Normalizer
import java.util.Locale

/**
 * Lightweight, deterministic prompt understanding for MUNGIL.
 *
 * This parser extracts only evidence-backed fields. It does not invent
 * mechanics, claim unsupported capabilities, or require a network/model.
 * Optional LLM providers may enrich a later plan, but this result remains
 * the canonical Tier-0 interpretation.
 */
data class PromptAnalysis(
    val spec: GameSpec,
    val confidence: Map<String, Double>,
    val detectedTerms: Map<String, String>,
    val missingDetails: List<String>,
    val warnings: List<String>
)

class GamePromptAnalyzer {
    private data class Match(val value: String, val phrase: String, val confidence: Double)

    private val genres = linkedMapOf(
        "tower-defense" to listOf("tower defense", "tower-defense", "menara pertahanan"),
        "platformer" to listOf("platformer", "platform game", "permainan platform", "lompat platform"),
        "racing" to listOf("racing", "race game", "balapan", "permainan balap", "driving game"),
        "shooter" to listOf("first person shooter", "third person shooter", "shooter", "shooting game", "tembak", "menembak"),
        "puzzle" to listOf("match 3", "match-3", "puzzle", "teka teki", "teka-teki", "susun kata", "cocokkan"),
        "rpg" to listOf("role playing game", "role-playing game", "rpg", "permainan peran"),
        "strategy" to listOf("real time strategy", "turn based strategy", "strategy", "strategi", "tactical game"),
        "runner" to listOf("endless runner", "endless run", "runner", "lari tanpa akhir"),
        "simulation" to listOf("simulation", "simulator", "simulasi", "farming game", "city builder"),
        "adventure" to listOf("adventure", "petualangan", "exploration game", "explorasi"),
        "fighting" to listOf("fighting game", "beat em up", "beat-em-up", "pertarungan", "berkelahi"),
        "card" to listOf("card game", "trading card", "permainan kartu"),
        "board" to listOf("board game", "permainan papan"),
        "survival" to listOf("survival", "bertahan hidup", "crafting survival"),
        "horror" to listOf("horror", "horor", "survival horror")
    )

    private val perspectives = linkedMapOf(
        "first-person" to listOf("first person", "first-person", "orang pertama", "fps"),
        "third-person" to listOf("third person", "third-person", "orang ketiga", "tps"),
        "isometric" to listOf("isometric", "isometrik"),
        "top-down" to listOf("top down", "top-down", "dari atas", "bird's eye"),
        "side-view" to listOf("side scrolling", "side-scrolling", "side view", "side-view", "tampak samping", "samping"),
        "2.5d" to listOf("2.5d", "pseudo 3d", "pseudo-3d", "fake 3d"),
        "3d" to listOf("3d", "three dimensional", "tiga dimensi"),
        "2d" to listOf("2d", "two dimensional", "dua dimensi")
    )

    private val visualStyles = linkedMapOf(
        "pixel-art" to listOf("pixel art", "pixel-art", "pixel", "8-bit", "16-bit"),
        "low-poly" to listOf("low poly", "low-poly", "lowpoly"),
        "anime" to listOf("anime", "manga"),
        "hand-drawn" to listOf("hand drawn", "hand-drawn", "gambar tangan"),
        "voxel" to listOf("voxel", "blocky"),
        "realistic" to listOf("realistic", "realistis", "photorealistic"),
        "cartoon" to listOf("cartoon", "kartun", "cel shaded", "cel-shaded"),
        "minimal" to listOf("minimal", "minimalist", "minimalis"),
        "retro" to listOf("retro", "vintage")
    )

    private val audioStyles = linkedMapOf(
        "chiptune" to listOf("chiptune", "8-bit music", "musik 8 bit"),
        "orchestral" to listOf("orchestral", "orkestra", "symphonic"),
        "ambient" to listOf("ambient", "atmospheric", "atmosferik"),
        "electronic" to listOf("electronic music", "musik elektronik", "synthwave"),
        "silence" to listOf("no music", "without music", "tanpa musik", "silent")
    )

    fun analyze(prompt: String, deviceTier: String = "eco"): PromptAnalysis {
        require(prompt.length <= LocalAiCore.MAX_PROMPT_CHARS) {
            "Prompt exceeds the ${LocalAiCore.MAX_PROMPT_CHARS} character limit."
        }
        val raw = prompt.trim()
        val normalized = normalize(raw)
        val tier = deviceTier.trim().take(LocalAiCore.MAX_DEVICE_TIER_CHARS).ifBlank { "eco" }

        val genre = choose(normalized, genres)
        val perspective = choose(normalized, perspectives)
        val visual = choose(normalized, visualStyles)
        val audio = choose(normalized, audioStyles, allowNegated = true)
        val mobile = containsPositiveAny(normalized, listOf("android", "mobile", "smartphone", "phone", "ponsel", "hp", "handphone", "tablet"))
        val desktop = containsPositiveAny(normalized, listOf("desktop", "pc game", "computer", "browser", "web game", "keyboard"))
        val platform = when {
            mobile -> "mobile"
            desktop -> "browser"
            else -> "browser"
        }

        val controls = buildList {
            if (containsPositiveAny(normalized, listOf("touch", "tap", "swipe", "drag", "sentuh", "ketuk", "geser"))) add("touch")
            if (containsPositiveAny(normalized, listOf("keyboard", "key board", "wasd", "arrow keys", "tombol panah", "papan ketik"))) add("keyboard")
            if (containsPositiveAny(normalized, listOf("gamepad", "controller", "joystick", "kontroler"))) add("gamepad")
            if (isEmpty()) add(if (platform == "mobile") "touch" else "keyboard")
        }.distinct()

        val mechanicTerms = linkedMapOf(
            "movement" to listOf("move", "movement", "walk", "run", "bergerak", "jalan", "lari", "navigasi"),
            "jump" to listOf("jump", "lompat", "melompat"),
            "combat" to listOf("combat", "attack", "fight", "serang", "bertarung", "memukul"),
            "shooting" to listOf("shoot", "shooting", "fire weapon", "tembak", "menembak"),
            "collect" to listOf("collect", "coin", "item", "gather", "kumpulkan", "mengumpulkan"),
            "puzzle" to listOf("solve puzzle", "puzzle", "teka teki", "memecahkan teka"),
            "building" to listOf("build", "craft", "construct", "membangun", "merakit"),
            "dialogue" to listOf("dialogue", "dialog", "conversation", "percakapan", "pilihan cerita"),
            "progression" to listOf("level", "stage", "chapter", "upgrade", "progression", "tingkat", "bab"),
            "resource-management" to listOf("resource", "inventory", "manage resources", "sumber daya", "inventaris")
        )
        val mechanics = mechanicTerms.filterValues { words -> containsPositiveAny(normalized, words) }.keys.toList()
            .ifEmpty { listOf("movement", "objective", "progression") }

        val title = raw.split(Regex("\\s+")).take(5).joinToString(" ")
            .take(48).ifBlank { "MUNGIL Starter Game" }
        val facts = buildList {
            add("prompt:$raw")
            add("platform:$platform")
            add("genre:${genre?.value ?: "arcade"}")
            if (perspective != null) add("perspective:${perspective.value}")
            if (visual != null) add("visualStyle:${visual.value}")
            if (audio != null) add("audioStyle:${audio.value}")
        }
        val proposals = buildList {
            add("Use Canvas2D fallback when device capability is constrained")
            add("Keep initial scene, texture sizes, audio voices, and active entities within the selected device tier")
            if (genre == null) add("Confirm the intended game genre before generating specialized systems")
        }

        val confidence = linkedMapOf(
            "genre" to (genre?.confidence ?: 0.15),
            "perspective" to (perspective?.confidence ?: 0.20),
            "platform" to if (mobile || desktop) 0.95 else 0.45,
            "visualStyle" to (visual?.confidence ?: 0.20),
            "audioStyle" to (audio?.confidence ?: 0.20)
        )
        val detected = linkedMapOf<String, String>()
        genre?.let { detected["genre"] = it.phrase }
        perspective?.let { detected["perspective"] = it.phrase }
        visual?.let { detected["visualStyle"] = it.phrase }
        audio?.let { detected["audioStyle"] = it.phrase }

        val missing = buildList {
            if (genre == null) add("genre")
            if (!containsAny(normalized, listOf("goal", "objective", "misi", "tujuan", "save", "rescue", "survive", "kalahkan"))) add("core objective")
            if (!containsAny(normalized, listOf("enemy", "musuh", "obstacle", "rintangan", "opponent", "lawan", "none", "tanpa musuh"))) add("challenge or opposition")
            if (!containsAny(normalized, listOf("score", "scoring", "skor", "poin", "timer", "waktu", "win", "menang", "lose", "kalah"))) add("win/lose or scoring rules")
        }
        val warnings = buildList {
            if (mobile && desktop) add("PLATFORM_AMBIGUOUS")
            if (containsAny(normalized, listOf("online", "multiplayer", "online multiplayer")) &&
                containsAny(normalized, listOf("offline only", "offline saja", "tanpa internet"))) {
                add("NETWORK_REQUIREMENTS_CONFLICT")
            }
        }

        return PromptAnalysis(
            spec = GameSpec(
                title = title,
                genre = genre?.value ?: "arcade",
                platform = platform,
                perspective = perspective?.value ?: "2d",
                controls = controls,
                mechanics = mechanics,
                visualStyle = visual?.value ?: "clean-stylized",
                audioStyle = audio?.value ?: "procedural-lightweight",
                performanceTier = tier,
                userFacts = facts,
                proposals = proposals
            ),
            confidence = confidence,
            detectedTerms = detected,
            missingDetails = missing,
            warnings = warnings
        )
    }

    private fun choose(text: String, catalog: Map<String, List<String>>, allowNegated: Boolean = false): Match? {
        var best: Match? = null
        catalog.forEach { (value, aliases) ->
            aliases.forEach { alias ->
                if (if (allowNegated) containsPhrase(text, alias) else containsPositivePhrase(text, alias)) {
                    val candidate = Match(value, alias, if (alias.length >= 8) 0.92 else 0.82)
                    if (best == null || candidate.phrase.length > best!!.phrase.length) best = candidate
                }
            }
        }
        return best
    }

    private fun containsAny(text: String, values: List<String>): Boolean =
        values.any { containsPhrase(text, it) }

    private fun containsPositiveAny(text: String, values: List<String>): Boolean =
        values.any { containsPositivePhrase(text, it) }

    private fun containsPositivePhrase(text: String, phrase: String): Boolean {
        val needle = normalize(phrase)
        val padded = " $text "
        var from = 0
        while (true) {
            val index = padded.indexOf(" $needle ", from)
            if (index < 0) return false
            val prefix = padded.substring(0, index + 1).takeLast(32)
            val negated = Regex("(?:^|\\b)(?:no|not|without|tanpa|jangan|tidak|bukan)(?:\\s+\\w+){0,2}\\s*$")
                .containsMatchIn(prefix)
            if (!negated) return true
            from = index + needle.length + 1
        }
    }

    private fun containsPhrase(text: String, phrase: String): Boolean =
        " $text ".contains(" ${normalize(phrase)} ")

    private fun normalize(value: String): String =
        Normalizer.normalize(value.lowercase(Locale.ROOT), Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .replace(Regex("[^\\p{L}\\p{N}]+"), " ")
            .trim()
}
