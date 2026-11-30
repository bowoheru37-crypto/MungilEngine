package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AiMcpAgentTest {
    @Test
    fun promptAnalysisUsesOfflineCoreAndProducesBoundedBuildPlan() {
        val (spec, plan) = AiMcpAgent.analyzeGamePrompt(
            "Buatkan game platformer Android 2D pixel art dengan lompat dan kumpulkan koin"
        )

        assertEquals("platformer", spec.genre)
        assertEquals("mobile", spec.platform)
        assertEquals("pixel-art", spec.visualStyle)
        assertTrue("touch" in spec.controls)
        assertTrue("jump" in spec.mechanics)
        assertTrue("collect" in spec.mechanics)
        assertEquals(7, plan.size)
        assertEquals("spec", plan.first().id)
        assertEquals("export", plan.last().id)
    }

    @Test
    fun gamePromptRouteUsesParsedBlueprintInsteadOfGenericFallback() {
        var title = ""
        var connector: PerspectiveConnectorId? = null
        var mode: AiPlayMode? = null

        val (reply, trace, tab) = AiMcpAgent.routePromptWithTrace(
            prompt = "Create an isometric RPG game for Android with pixel art",
            activeLevel = 1,
            onSwitchConnector = { connector = it },
            onSwitchAiMode = { mode = it },
            onSetGameName = { title = it }
        )

        assertTrue(title.contains("Isometric"))
        assertEquals(PerspectiveConnectorId.ISOMETRIC, connector)
        assertEquals(AiPlayMode.COOP, mode)
        assertEquals("local_ai.parse_prompt", trace)
        assertEquals(StudioTab.PLAY, tab)
        assertTrue(reply.contains("Genre: rpg"))
        assertTrue(reply.contains("platform: mobile"))
        assertTrue(reply.contains("7 tahap"))
    }

    @Test
    fun onlyToolsWithConcreteHandlersAreEnabled() {
        assertEquals(16, AiMcpAgent.LOCAL_MCP_TOOLS.size)
        assertEquals(7, AiMcpAgent.IMPLEMENTED_MCP_TOOL_IDS.size)
        assertEquals("7/16 tools implemented; remaining tools are planned and disabled.", AiMcpAgent.mcpStatusSummary())
        assertTrue(AiMcpAgent.isToolImplemented("validate_game"))
        assertTrue(AiMcpAgent.isToolImplemented("spawn_entity"))
        assertFalse(AiMcpAgent.isToolImplemented("create_game"))
        assertFalse(AiMcpAgent.isToolImplemented("generate_asset"))
    }
}
