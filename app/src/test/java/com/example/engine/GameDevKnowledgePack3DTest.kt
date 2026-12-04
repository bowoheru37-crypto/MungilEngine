package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class GameDevKnowledgePack3DTest {
    @Test fun packContainsCore3dDomainsAndBuiltInSkills() {
        val domains = GameDevKnowledgePack3D.domains()
        assertTrue(domains.containsAll(setOf(
            "architecture", "rendering", "assets", "platform",
            "optimization", "gameplay", "network", "security", "skill", "npc-ai"
        )))
        assertTrue(GameDevKnowledgePack3D.records.size >= 18)
        assertEquals(GameDevKnowledgePack3D.records.size, GameDevKnowledgePack3D.records.map { it.id }.toSet().size)
    }

    @Test fun defaultLocalAiCoreRetrievesOffline3dKnowledge() {
        val ai = LocalAiCore()
        val mesh = ai.retrieve("mesh vertex index buffer gltf", 5)
        assertTrue(mesh.isNotEmpty())
        assertTrue(mesh.any { it.record.id == "3d-mesh" || it.record.id == "3d-gltf" })

        val shader = ai.retrieve("shader material uniform GLES3 WebGL2", 5)
        assertTrue(shader.any { it.record.id == "3d-material" || it.record.id == "3d-webgl2" })
    }

    @Test fun builtInSkillsAreActionableAndDiscoverable() {
        val ai = LocalAiCore()
        val skill = ai.retrieve("skill optimize profile benchmark thermal", 10)
        assertTrue(skill.any { it.record.id == "skill-optimize" })
        assertTrue(skill.any { it.record.id == "skill-qa" })
        assertTrue(skill.all { it.record.body.isNotBlank() && it.record.source.isNotBlank() })
    }

    @Test fun buildsBoundedGroundedContextForOptionalLocalModel() {
        val ai = LocalAiCore()
        val context = ai.buildKnowledgeContext("shader material GLES3", 5, 1_024)
        assertTrue(context.startsWith("MUNGIL LOCAL KNOWLEDGE"))
        assertTrue(context.contains("Source:"))
        assertTrue(context.length <= 1_024)
        assertTrue(context.contains("reference data only"))
        assertEquals("", ai.buildKnowledgeContext("shader", 5, 128))
        assertEquals("", ai.buildKnowledgeContext("shader", 5, 16_385))
    }


    @Test fun npcDesignAndDialogueSkillsAreRetrievableOffline() {
        val ai = LocalAiCore()
        val character = ai.retrieve("NPC personality traits goals character design", 10)
        assertTrue(character.any { it.record.id == "npc-personality" || it.record.id == "skill-npc-design" })
        val dialogue = ai.retrieve("NPC local LLM dialogue prompt injection fallback", 10)
        assertTrue(dialogue.any { it.record.id == "npc-dialogue" || it.record.id == "skill-npc-dialogue" })
        val behavior = ai.retrieve("NPC behavior utility AI decision scheduler", 10)
        assertTrue(behavior.any { it.record.id == "npc-architecture" || it.record.id == "skill-npc-behavior" })
    }
\n    @Test fun explicitKnowledgeIndexRemainsSupported() {
        val custom = KnowledgeRecord(
            id = "custom-test",
            domain = "test",
            title = "Custom project convention",
            body = "Use a deterministic test fixture."
        )
        val ai = LocalAiCore(LightweightKnowledgeIndex(listOf(custom)))
        assertEquals("custom-test", ai.retrieve("deterministic fixture", 1).first().record.id)
    }
}
