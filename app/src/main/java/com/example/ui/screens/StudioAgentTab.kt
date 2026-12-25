package com.example.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ai.mungil.engine.*
import com.example.ui.AppUiState
import com.example.ui.GeminiBlueprintUiState
import com.example.ui.GeminiChatUiState
import com.example.ui.GeminiStudioViewModel
import com.example.ui.MainViewModel

@Composable
fun StudioAgentTab(
    state: AppUiState,
    viewModel: MainViewModel,
    geminiViewModel: GeminiStudioViewModel,
    onExportFile: (String, String, ByteArray) -> Unit
) {
    var section by remember { mutableIntStateOf(0) } // 0=Qolbu AI & Wizard, 1=Local MCP Hub, 2=3D & Modules, 3=Qolbu Audit

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(vertical = 14.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf("AI & Wizard", "MCP (16 Tools)", "3D & Modules", "Qolbu Audit").forEachIndexed { idx, lbl ->
                    FilterChip(
                        selected = section == idx,
                        onClick = { section = idx },
                        label = { Text(lbl) },
                        modifier = Modifier.minimumInteractiveComponentSize().testTag("agent_sec_$idx")
                    )
                }
            }
        }

        when (section) {
            0 -> {
                item {
                    val chatState by geminiViewModel.chatState.collectAsStateWithLifecycle()
                    val chatHistory by geminiViewModel.chatHistory.collectAsStateWithLifecycle()
                    val bpState by geminiViewModel.blueprintState.collectAsStateWithLifecycle()
                    var geminiPrompt by remember { mutableStateOf("") }
                    var bpPrompt by remember { mutableStateOf("Stealth lantern knight defending an archipelago village") }

                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Gemini AI Studio Architect", style = MaterialTheme.typography.titleMedium)
                                    Text(
                                        "Firebase AI Logic · gemini-4-hydrogen + flash-lite failover",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }
                                if (chatHistory.isNotEmpty()) {
                                    TextButton(
                                        onClick = { geminiViewModel.clearChat() },
                                        modifier = Modifier.minimumInteractiveComponentSize().testTag("gemini_clear_chat_btn")
                                    ) { Text("Clear") }
                                }
                            }

                            OutlinedTextField(
                                value = geminiPrompt,
                                onValueChange = { geminiPrompt = it },
                                label = { Text("Ask Gemini about mechanics, bosses, or code") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("gemini_chat_input")
                            )

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Button(
                                    onClick = {
                                        val q = geminiPrompt.trim().ifBlank { "Give me 3 tips to make Bowo's Boss Kala fight exciting at 60 FPS." }
                                        geminiViewModel.sendChat(q)
                                        geminiPrompt = ""
                                    },
                                    enabled = chatState !is GeminiChatUiState.Loading && chatState !is GeminiChatUiState.Streaming,
                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("gemini_send_btn")
                                ) {
                                    Text(
                                        when (chatState) {
                                            is GeminiChatUiState.Loading -> "Thinking..."
                                            is GeminiChatUiState.Streaming -> "Streaming..."
                                            else -> "Ask Gemini"
                                        }
                                    )
                                }
                                OutlinedButton(
                                    onClick = {
                                        geminiViewModel.sendChat("Suggest a fun crafting progression update for the Island Survival Sandbox.")
                                    },
                                    enabled = chatState !is GeminiChatUiState.Loading && chatState !is GeminiChatUiState.Streaming,
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("gemini_idea_btn")
                                ) { Text("Island Idea") }
                            }

                            when (val cs = chatState) {
                                is GeminiChatUiState.Loading -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                is GeminiChatUiState.Streaming -> {
                                    Surface(
                                        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.45f),
                                        shape = RoundedCornerShape(10.dp)
                                    ) {
                                        Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                            Text("Gemini (Streaming)", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
                                            Text(cs.text, style = MaterialTheme.typography.bodySmall)
                                        }
                                    }
                                }
                                is GeminiChatUiState.Error -> {
                                    Text(
                                        text = "Gemini Error: ${cs.message}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }
                                else -> Unit
                            }

                            chatHistory.takeLast(4).reversed().forEach { turn ->
                                Surface(
                                    color = if (turn.isUser) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
                                    else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Column(modifier = Modifier.fillMaxWidth().padding(10.dp)) {
                                        Text(
                                            if (turn.isUser) "You" else "Gemini",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                        Text(turn.text, style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                            }

                            HorizontalDivider()
                            Text("Structured Game Blueprint Generator (JSON Schema)", style = MaterialTheme.typography.titleSmall)
                            OutlinedTextField(
                                value = bpPrompt,
                                onValueChange = { bpPrompt = it },
                                label = { Text("Game concept for Gemini Blueprint") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("gemini_bp_input")
                            )
                            Button(
                                onClick = { geminiViewModel.generateBlueprint(bpPrompt, state.activeMungilModuleId) },
                                enabled = bpState !is GeminiBlueprintUiState.Loading && bpPrompt.isNotBlank(),
                                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gemini_bp_generate_btn")
                            ) {
                                Text(if (bpState is GeminiBlueprintUiState.Loading) "Generating Structured Blueprint..." else "Generate Playable Blueprint")
                            }

                            when (val bs = bpState) {
                                is GeminiBlueprintUiState.Loading -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                is GeminiBlueprintUiState.Error -> {
                                    Text(
                                        text = "Blueprint Error: ${bs.message}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }
                                is GeminiBlueprintUiState.Success -> {
                                    val r = bs.result
                                    Surface(
                                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                                        shape = RoundedCornerShape(10.dp)
                                    ) {
                                        Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text(r.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                            Text(r.tagline, style = MaterialTheme.typography.bodySmall)
                                            Text(
                                                "${r.genreId} · ${r.styleId.uppercase()} · ${r.renderMode} · ${r.physicsMode} · ${r.weather}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.primary
                                            )
                                            r.levelQuests.forEachIndexed { idx, q ->
                                                Text("${idx + 1}. $q", style = MaterialTheme.typography.labelSmall)
                                            }
                                            r.designTips.forEach { tip ->
                                                Text("• $tip", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                            FilledTonalButton(
                                                onClick = { viewModel.launchBlueprint(r.blueprint) },
                                                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gemini_bp_launch_btn")
                                            ) { Text("Launch in Game Engine") }
                                        }
                                    }
                                }
                                else -> Unit
                            }
                        }
                    }
                }

                item {
                    GeminiScriptGeneratorCard(
                        activeGenreId = state.activeGenreId,
                        geminiViewModel = geminiViewModel,
                        onApplyToEngine = { res ->
                            viewModel.applyGeneratedScriptRules(res.eventRules, res.scriptTitle)
                            viewModel.openStudioTab(StudioTab.LAB)
                        }
                    )
                }

                item {
                    GeminiProceduralAssetCard(
                        styleId = state.styleId,
                        geminiViewModel = geminiViewModel,
                        onApplyAsset = { viewModel.applyGeneratedProceduralAsset(it) },
                        onExportSprite = onExportFile
                    )
                }

                item {
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Offline Qolbu AI Assistant & Router", style = MaterialTheme.typography.titleMedium)
                            var prompt by remember { mutableStateOf("") }
                            var chatHistory by remember {
                                mutableStateOf(
                                    listOf(AgentChatMessage("Qolbu AI", "Tanyakan tentang Zero-GC, Physics Preset, Boss Kala, atau minta saya membuat game baru!"))
                                )
                            }
                            OutlinedTextField(
                                value = prompt,
                                onValueChange = { prompt = it },
                                label = { Text("Ask Qolbu or prompt a game") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("qolbu_chat_input")
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                Button(
                                    onClick = {
                                        val q = prompt.trim().ifBlank { "Bagaimana cara mengalahkan Boss Kala?" }
                                        val (reply, tool, tab) = AiMcpAgent.routePromptWithTrace(
                                            prompt = q,
                                            activeLevel = state.activeLevel,
                                            onSwitchConnector = { conn -> viewModel.updateSettings { it.copy(perspectiveConnector = conn) } },
                                            onSwitchAiMode = { mode -> viewModel.updateSettings { it.copy(aiMode = mode) } },
                                            onSetGameName = { title -> viewModel.updateSettings { it.copy(gameName = title) } }
                                        )
                                        chatHistory = (listOf(
                                            AgentChatMessage("Qolbu AI", reply, tab, tool),
                                            AgentChatMessage("You", q)
                                        ) + chatHistory).take(8)
                                        prompt = ""
                                    },
                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("qolbu_chat_send_btn")
                                ) { Text("Send Prompt") }
                                OutlinedButton(
                                    onClick = {
                                        val (reply, tab) = AiMcpAgent.askQolbuAgent("itel gc memory")
                                        chatHistory = (listOf(AgentChatMessage("Qolbu AI", reply, tab, "mcp.explain_engine")) + chatHistory).take(8)
                                    },
                                    modifier = Modifier.minimumInteractiveComponentSize()
                                ) { Text("A70 Tip") }
                            }
                            chatHistory.forEach { msg ->
                                Surface(
                                    color = if (msg.from == "You") MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Column(modifier = Modifier.fillMaxWidth().padding(8.dp)) {
                                        Text("${msg.from}${msg.toolUsed?.let { " [$it]" } ?: ""}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                                        Text(msg.text, style = MaterialTheme.typography.bodySmall)
                                        msg.recommendedTab?.let { target ->
                                            TextButton(
                                                onClick = { viewModel.openStudioTab(target) },
                                                modifier = Modifier.minimumInteractiveComponentSize()
                                            ) { Text("Open ${target.id.uppercase()} Tab") }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item {
                    val gguf = state.localGguf
                    var localPrompt by remember { mutableStateOf("Buat rancangan game platformer sederhana dengan kontrol sentuh dan aturan permainan yang aman.") }
                    val importLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
                        if (uri != null) viewModel.importLocalGguf(uri, gguf.modelIdInput, gguf.licenseInput)
                    }
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Local GGUF Model Manager", style = MaterialTheme.typography.titleMedium)
                            Text("Runtime llama.cpp CPU di perangkat. Model disimpan privat, diverifikasi sebelum dimuat, dan tidak otomatis beralih ke cloud.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            OutlinedTextField(value = gguf.modelIdInput, onValueChange = { viewModel.updateLocalGgufDraft(modelId = it) }, label = { Text("ID model") }, singleLine = true, modifier = Modifier.fillMaxWidth().testTag("gguf_model_id"))
                            OutlinedTextField(value = gguf.licenseInput, onValueChange = { viewModel.updateLocalGgufDraft(license = it) }, label = { Text("Lisensi model (wajib)") }, singleLine = true, modifier = Modifier.fillMaxWidth().testTag("gguf_license"))
                            OutlinedTextField(value = gguf.sourceUrlInput, onValueChange = { viewModel.updateLocalGgufDraft(sourceUrl = it) }, label = { Text("URL HTTPS Hugging Face (opsional)") }, singleLine = true, modifier = Modifier.fillMaxWidth().testTag("gguf_source_url"))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(onClick = { importLauncher.launch(arrayOf("*/*")) }, enabled = !gguf.busy && gguf.modelIdInput.isNotBlank() && gguf.licenseInput.isNotBlank(), modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("gguf_import")) { Text("Impor GGUF") }
                                OutlinedButton(onClick = { viewModel.downloadLocalGguf(gguf.modelIdInput, gguf.sourceUrlInput, gguf.licenseInput) }, enabled = !gguf.busy && gguf.modelIdInput.isNotBlank() && gguf.licenseInput.isNotBlank() && gguf.sourceUrlInput.startsWith("https://"), modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("gguf_download")) { Text("Unduh") }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(onClick = { viewModel.refreshLocalGgufModels() }, enabled = !gguf.busy, modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("gguf_refresh")) { Text("Refresh") }
                                if (gguf.loaded) {
                                    Button(onClick = { viewModel.unloadLocalGgufModel() }, enabled = !gguf.busy, modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("gguf_unload")) { Text("Unload") }
                                } else {
                                    Button(onClick = { viewModel.loadLocalGgufModel(gguf.selectedModelId) }, enabled = !gguf.busy && gguf.selectedModelId.isNotBlank(), modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("gguf_load")) { Text("Load + Benchmark") }
                                }
                            }
                            if (gguf.loadedModelId != null) {
                                Text("Model aktif: ${gguf.loadedModelId}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            }
                            if (gguf.models.isNotEmpty()) {
                                Text("Model tersimpan (${gguf.models.size})", style = MaterialTheme.typography.titleSmall)
                                gguf.models.forEach { model ->
                                    Row(modifier = Modifier.fillMaxWidth().clickable { viewModel.updateLocalGgufDraft(selectedModelId = model.id) }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        RadioButton(selected = gguf.selectedModelId == model.id, onClick = { viewModel.updateLocalGgufDraft(selectedModelId = model.id) })
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(model.id, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                                            Text("${model.format} · ${model.quantization ?: "quantization tidak tercatat"} · ${model.sizeBytes / (1024L * 1024L)} MiB", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        TextButton(onClick = { viewModel.deleteLocalGgufModel(model.id) }, enabled = !gguf.busy && gguf.loadedModelId != model.id) { Text("Hapus") }
                                    }
                                }
                            }
                            gguf.benchmark?.let { benchmark ->
                                Text("Benchmark: ${if (benchmark.passed) "PASS" else "FAIL"} · ${benchmark.elapsedMs} ms · estimasi ${benchmark.estimatedTokensPerSecond.toInt()} token/detik", style = MaterialTheme.typography.labelSmall, color = if (benchmark.passed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error)
                            }
                            OutlinedTextField(value = localPrompt, onValueChange = { localPrompt = it.take(LocalLlmRequest.MAX_PROMPT_CHARS) }, label = { Text("Prompt inferensi offline") }, modifier = Modifier.fillMaxWidth().testTag("gguf_prompt"))
                            Button(onClick = { viewModel.generateWithLocalGguf(localPrompt) }, enabled = gguf.loaded && !gguf.busy && localPrompt.isNotBlank(), modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gguf_generate")) { Text(if (gguf.busy) "Memproses..." else "Jalankan inferensi lokal") }
                            Button(
                                onClick = { viewModel.runLocalGgufGamePlan(localPrompt) },
                                enabled = gguf.loaded && !gguf.busy && localPrompt.isNotBlank(),
                                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gguf_build_game_spec")
                            ) { Text("Buat GameSpec tervalidasi + Blueprint") }
                            gguf.lastHybridResult?.let { plan ->
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("GameSpec tervalidasi: ${plan.spec.title}", style = MaterialTheme.typography.titleSmall)
                                    Text("${plan.spec.genre} · ${plan.spec.perspective} · ${plan.spec.visualStyle}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(
                                        if (plan.enhancement != null) "Review lokal terstruktur tervalidasi."
                                        else "Tier-0 tetap otoritatif; review model tidak tersedia.",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Button(
                                        onClick = { viewModel.applyLocalGgufPlanToGame() },
                                        enabled = !gguf.busy,
                                        modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gguf_apply_blueprint")
                                    ) { Text("Terapkan ke game preview") }
                                    Text(
                                        "Memori lokal tersimpan: ${gguf.approvedLearningCount} pola",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Button(
                                        onClick = { viewModel.saveCurrentLocalGgufPatternToLocalMemory() },
                                        enabled = !gguf.busy && !gguf.approvedLearningSaving,
                                        modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gguf_save_learning")
                                    ) {
                                        Text(if (gguf.approvedLearningSaving) "Menyimpan pola..." else "Setujui & simpan pola ke memori lokal")
                                    }
                                    Text(
                                        "Hanya metadata desain tervalidasi dan fingerprint yang disimpan; prompt mentah dan respons model tidak disimpan.",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            gguf.response?.let { response ->
                                Surface(color = MaterialTheme.colorScheme.surfaceVariant, shape = RoundedCornerShape(10.dp)) {
                                    Text(response, modifier = Modifier.fillMaxWidth().padding(10.dp), style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            Text(gguf.statusMessage, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (gguf.downloadTotalBytes > 0L && gguf.busy) {
                                LinearProgressIndicator(
                                    progress = (gguf.downloadBytes.toFloat() / gguf.downloadTotalBytes.toFloat()).coerceIn(0f, 1f),
                                    modifier = Modifier.fillMaxWidth()
                                )
                            } else if (gguf.busy) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                        }
                    }
                }

                item {
                    val lmState = state.lmStudio
                    var lmPrompt by remember { mutableStateOf("Platformer 2.5D dengan pahlawan lentera untuk HP ringan") }
                    var lmToken by remember { mutableStateOf("") } // Ephemeral in-memory only; never persisted
                    var showToken by remember { mutableStateOf(false) }
                    var enableEnhancement by remember { mutableStateOf(true) }
                    var modelQuantization by remember { mutableStateOf("Q4_K_M") }

                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Optional Local AI (LM Studio / Ollama) & Hybrid Planner", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Tier 0 LocalAiCore stays authoritative. Connect LM Studio (port 1234) or Ollama (port 11434) over HTTPS or explicit private LAN for optional structured design review.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            OutlinedTextField(
                                value = lmState.endpointUrl,
                                onValueChange = { viewModel.updateLmStudioDraft(endpointUrl = it) },
                                label = { Text("Local AI Endpoint Origin") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("lm_studio_endpoint_input")
                            )
                            OutlinedTextField(
                                value = lmState.modelId,
                                onValueChange = { viewModel.updateLmStudioDraft(modelId = it) },
                                label = { Text("Model ID") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("lm_studio_model_input")
                            )
                            OutlinedTextField(
                                value = lmToken,
                                onValueChange = { lmToken = it.take(512) },
                                label = { Text("Bearer Token (optional, memory only)") },
                                singleLine = true,
                                visualTransformation = if (showToken) VisualTransformation.None else PasswordVisualTransformation(),
                                trailingIcon = {
                                    TextButton(onClick = { showToken = !showToken }) {
                                        Text(if (showToken) "Hide" else "Show")
                                    }
                                },
                                modifier = Modifier.fillMaxWidth().testTag("lm_studio_token_input")
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Allow HTTP Private LAN / Loopback", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                                Switch(
                                    checked = lmState.allowPrivateNetwork,
                                    onCheckedChange = { viewModel.updateLmStudioDraft(allowPrivateNetwork = it) }
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Attach Optional Local AI Review", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                                Switch(
                                    checked = enableEnhancement,
                                    onCheckedChange = { enableEnhancement = it }
                                )
                            }
                            if (lmState.discoveredModels.isNotEmpty()) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    lmState.discoveredModels.forEach { modelName ->
                                        FilterChip(
                                            selected = lmState.modelId == modelName,
                                            onClick = { viewModel.updateLmStudioDraft(modelId = modelName) },
                                            label = { Text(modelName) },
                                            modifier = Modifier.minimumInteractiveComponentSize()
                                        )
                                    }
                                }
                            }
                            if (lmState.endpointUrl.contains(":11434")) {
                                Text("Ollama model selection", style = MaterialTheme.typography.titleSmall)
                                Text("Use Probe Models to discover installed Ollama models. Native Ollama pull/list management is not yet connected here.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                Text("LM Studio model management", style = MaterialTheme.typography.titleSmall)
                                Text("Catalog, download, load and unload use LM Studio native API.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(
                                    onClick = { viewModel.refreshLmStudioCatalog(lmState.endpointUrl, lmState.modelId, lmState.allowPrivateNetwork, lmToken) },
                                    enabled = !lmState.modelManagementBusy && !lmState.probing,
                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("lm_studio_catalog_btn")
                                ) { Text(if (lmState.modelManagementBusy) "Working..." else "Refresh Catalog") }
                                OutlinedButton(
                                    onClick = { viewModel.downloadLmStudioModel(lmState.modelId, modelQuantization.takeIf { it.isNotBlank() }, lmState.endpointUrl, lmState.allowPrivateNetwork, lmToken) },
                                    enabled = !lmState.modelManagementBusy && lmState.modelId.isNotBlank(),
                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("lm_studio_download_btn")
                                ) { Text("Download Model") }
                            }
                            OutlinedTextField(
                                value = modelQuantization,
                                onValueChange = { modelQuantization = it.filter { ch -> ch.isLetterOrDigit() || ch == '_' || ch == '-' }.take(32) },
                                label = { Text("Download quantization (e.g. Q4_K_M)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("lm_studio_quantization_input")
                            )
                            lmState.downloadStatus?.let { download ->
                                Text(
                                    "Download ${download.status}" + (download.downloadedBytes?.let { done -> download.totalSizeBytes?.let { total -> " · ${(done / 1_048_576)} / ${(total / 1_048_576)} MiB" } } ?: ""),
                                    style = MaterialTheme.typography.labelSmall
                                )
                                if (download.jobId != null && download.status in setOf("downloading", "paused")) {
                                    OutlinedButton(
                                        onClick = { viewModel.refreshLmStudioDownloadStatus(lmState.endpointUrl, lmState.modelId, lmState.allowPrivateNetwork, lmToken) },
                                        enabled = !lmState.modelManagementBusy,
                                        modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("lm_studio_download_status_btn")
                                    ) { Text("Refresh Download Status") }
                                }
                            }
                            lmState.catalogModels.forEach { model ->
                                Surface(color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f), shape = RoundedCornerShape(10.dp)) {
                                    Column(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(model.displayName, style = MaterialTheme.typography.labelLarge)
                                        Text("${model.key} · ${model.type}" + (model.sizeBytes?.let { " · ${(it / 1_048_576)} MiB" } ?: ""), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text("${if (model.supportsVision) "Vision" else "Text"} · ${if (model.supportsToolUse) "Tool-capable" else "No tool metadata"} · Loaded instances: ${model.loadedInstanceIds.size}", style = MaterialTheme.typography.labelSmall)
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            OutlinedButton(
                                                onClick = { viewModel.updateLmStudioDraft(modelId = model.key) },
                                                modifier = Modifier.weight(1f).minimumInteractiveComponentSize()
                                            ) { Text(if (lmState.modelId == model.key) "Selected" else "Select") }
                                            if (model.loadedInstanceIds.isEmpty()) {
                                                Button(
                                                    onClick = { viewModel.loadLmStudioModel(model.key, lmState.endpointUrl, lmState.allowPrivateNetwork, lmToken) },
                                                    enabled = !lmState.modelManagementBusy,
                                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("lm_studio_load_${model.key.hashCode()}")
                                                ) { Text("Load") }
                                            } else {
                                                OutlinedButton(
                                                    onClick = { viewModel.unloadLmStudioModel(model.loadedInstanceIds.first(), lmState.endpointUrl, model.key, lmState.allowPrivateNetwork, lmToken) },
                                                    enabled = !lmState.modelManagementBusy,
                                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize()
                                                ) { Text("Unload") }
                                            }
                                        }
                                    }
                                }
                            }
                            }
                            OutlinedTextField(
                                value = lmPrompt,
                                onValueChange = { lmPrompt = it },
                                label = { Text("Game Concept Prompt") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("lm_studio_prompt_input")
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(
                                    onClick = {
                                        viewModel.probeLmStudio(
                                            endpointUrl = lmState.endpointUrl,
                                            modelId = lmState.modelId,
                                            allowPrivateNetwork = lmState.allowPrivateNetwork,
                                            ephemeralToken = lmToken
                                        )
                                    },
                                    enabled = !lmState.probing && !lmState.generating,
                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("lm_studio_probe_btn")
                                ) { Text(if (lmState.probing) "Probing..." else "Probe Models") }
                                Button(
                                    onClick = {
                                        viewModel.runHybridLmStudioPlan(
                                            prompt = lmPrompt,
                                            endpointUrl = lmState.endpointUrl,
                                            modelId = lmState.modelId,
                                            allowPrivateNetwork = lmState.allowPrivateNetwork,
                                            ephemeralToken = lmToken,
                                            enableEnhancement = enableEnhancement
                                        )
                                    },
                                    enabled = !lmState.probing && !lmState.generating,
                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("lm_studio_plan_btn")
                                ) { Text(if (lmState.generating) "Planning..." else "Hybrid Plan") }
                            }
                            Text(
                                lmState.statusMessage,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (lmState.reachable) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            lmState.lastHybridResult?.let { plan ->
                                Surface(
                                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(
                                            "${plan.spec.title} · ${plan.spec.genre} (${plan.source.name})",
                                            style = MaterialTheme.typography.titleSmall
                                        )
                                        Text(
                                            "Tasks: ${plan.tasks.size} · Perspective: ${plan.spec.perspective} · Style: ${plan.spec.visualStyle}",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        plan.enhancement?.let { enh ->
                                            Text("Local AI Review: ${enh.summary}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                                            enh.suggestions.forEach { tip ->
                                                Text("• $tip", style = MaterialTheme.typography.labelSmall)
                                            }
                                        }
                                        Button(
                                            onClick = { viewModel.applyHybridPlanToGame() },
                                            modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("lm_studio_launch_game_btn")
                                        ) { Text("Launch Playable Blueprint in Game") }
                                    }
                                }
                            }
                        }
                    }
                }

                item {
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("5-Step Game Creation Wizard", style = MaterialTheme.typography.titleMedium)
                            var wizName by remember { mutableStateOf("Lentera Nusantara") }
                            var wizGenre by remember { mutableStateOf("Arena") }
                            var wizHero by remember { mutableStateOf("Bowo Kilat") }
                            var wizPreset by remember { mutableStateOf("NORMAL") }
                            var wizAi by remember { mutableStateOf("Bareng") }
                            var wizDiff by remember { mutableStateOf("Normal") }

                            OutlinedTextField(value = wizName, onValueChange = { wizName = it }, label = { Text("1. Game Title") }, singleLine = true, modifier = Modifier.fillMaxWidth().testTag("wiz_name_input"))
                            OutlinedTextField(value = wizHero, onValueChange = { wizHero = it }, label = { Text("2. Hero Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())

                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                listOf("Platformer", "Arena", "RPG", "Runner").forEach { g ->
                                    FilterChip(selected = wizGenre == g, onClick = { wizGenre = g }, label = { Text(g) }, modifier = Modifier.weight(1f).minimumInteractiveComponentSize())
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                listOf("NORMAL", "BOUNCY", "SLIPPERY").forEach { p ->
                                    FilterChip(selected = wizPreset == p, onClick = { wizPreset = p }, label = { Text(p) }, modifier = Modifier.weight(1f).minimumInteractiveComponentSize())
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                listOf("Sendiri", "Bareng", "Lawan").forEach { m ->
                                    FilterChip(selected = wizAi == m, onClick = { wizAi = m }, label = { Text(m) }, modifier = Modifier.weight(1f).minimumInteractiveComponentSize())
                                }
                            }
                            Button(
                                onClick = {
                                    val spec = AiMcpAgent.buildWizardGameSpec(wizName, wizGenre, "Bowo", wizHero, wizPreset, "Desa Fajar", 3, 4, wizAi, wizDiff, 90, state.myWizardGames.map { it.id })
                                    val next = listOf(spec) + state.myWizardGames
                                    viewModel.updateSettings { it.copy(myWizardGames = next) }
                                    viewModel.playWizardGame(spec)
                                },
                                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("wiz_create_play_btn")
                            ) { Text("Create & Play in Arena AI") }
                        }
                    }
                }

                item { Text("My Wizard Games (${state.myWizardGames.size})", style = MaterialTheme.typography.titleMedium) }
                items(state.myWizardGames, key = { it.id }) { g ->
                    Card(shape = RoundedCornerShape(12.dp)) {
                        Row(modifier = Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(g.name, style = MaterialTheme.typography.titleSmall)
                                Text("${g.genre} · ${g.preset} · AI: ${g.aiMode} · ${g.difficulty}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Button(onClick = { viewModel.playWizardGame(g) }, modifier = Modifier.minimumInteractiveComponentSize().testTag("wiz_play_${g.id}")) { Text("Play") }
                                TextButton(
                                    onClick = { viewModel.updateSettings { s -> s.copy(myWizardGames = s.myWizardGames.filter { it.id != g.id }) } },
                                    modifier = Modifier.minimumInteractiveComponentSize()
                                ) { Text("Del") }
                            }
                        }
                    }
                }

                item { Text("10-Step Interactive Guide", style = MaterialTheme.typography.titleMedium) }
                items(AiMcpAgent.TUTORIAL_STEPS, key = { it.step }) { step ->
                    Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.clickable { viewModel.openStudioTab(step.targetTab) }) {
                        Row(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("${step.step}. ${step.title}", style = MaterialTheme.typography.titleSmall)
                                Text(step.desc, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Text(step.targetTab.id.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }

            1 -> {
                item {
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Local Offline MCP Hub (${AiMcpAgent.IMPLEMENTED_MCP_TOOL_IDS.size} Ready / ${AiMcpAgent.LOCAL_MCP_TOOLS.size - AiMcpAgent.IMPLEMENTED_MCP_TOOL_IDS.size} Planned)", style = MaterialTheme.typography.titleMedium)
                            state.mcpLogs.take(5).forEach { log ->
                                Text(log, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
                            }
                        }
                    }
                }
                items(AiMcpAgent.LOCAL_MCP_TOOLS, key = { it.id }) { tool ->
                    Card(shape = RoundedCornerShape(12.dp)) {
                        Row(modifier = Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                Text(tool.name, style = MaterialTheme.typography.titleSmall)
                                Text(tool.desc, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    if (AiMcpAgent.isToolImplemented(tool.id)) "READY" else "PLANNED",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (AiMcpAgent.isToolImplemented(tool.id)) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                FilledTonalButton(
                                    onClick = { viewModel.executeLocalMcpTool(tool.id) },
                                    enabled = AiMcpAgent.isToolImplemented(tool.id),
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("mcp_run_${tool.id}")
                                ) { Text(if (AiMcpAgent.isToolImplemented(tool.id)) "Run" else "Soon") }
                            }
                        }
                    }
                }
            }

            2 -> {
                item {
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("QolbuSpace3D: Camera & 5 Hybrid Modes", style = MaterialTheme.typography.titleMedium)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                QolbuSpace3DMath.CAMERA_3_PRESETS.forEach { cam ->
                                    FilterChip(
                                        selected = state.cameraPreset == cam.id,
                                        onClick = { viewModel.updateSettings { it.copy(cameraPreset = cam.id) } },
                                        label = { Text(cam.id.id.uppercase()) },
                                        modifier = Modifier.weight(1f).minimumInteractiveComponentSize()
                                    )
                                }
                            }
                            QolbuSpace3DMath.HYBRID_5_MODES.forEach { hm ->
                                Row(
                                    modifier = Modifier.fillMaxWidth().clickable { viewModel.updateSettings { it.copy(hybridMode = hm.id) } }.padding(vertical = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(hm.label, style = MaterialTheme.typography.bodyMedium, fontWeight = if (state.hybridMode == hm.id) FontWeight.Bold else FontWeight.Normal)
                                        Text(hm.desc, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    RadioButton(selected = state.hybridMode == hm.id, onClick = { viewModel.updateSettings { it.copy(hybridMode = hm.id) } })
                                }
                            }
                        }
                    }
                }

                item {
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("10 Perspective Connectors & 4 Quality Profiles", style = MaterialTheme.typography.titleMedium)
                            QolbuCore.VISUAL_QUALITY_PROFILES.forEach { vp ->
                                FilterChip(
                                    selected = state.visualQuality == vp.id,
                                    onClick = { viewModel.updateSettings { it.copy(visualQuality = vp.id) } },
                                    label = { Text("${vp.label} (${(vp.resolutionScale * 100).toInt()}% scale, ${vp.maxParticles} particles)") },
                                    modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize()
                                )
                            }
                            QolbuCore.ENGINE_CONNECTORS.forEach { conn ->
                                Row(
                                    modifier = Modifier.fillMaxWidth().clickable { viewModel.updateSettings { it.copy(perspectiveConnector = conn.id) } }.padding(vertical = 3.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${conn.title} (${conn.drawCallBudget} DC)", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                                        Text("${conn.subsystemModule} · ${conn.summary}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    RadioButton(selected = state.perspectiveConnector == conn.id, onClick = { viewModel.updateSettings { it.copy(perspectiveConnector = conn.id) } })
                                }
                            }
                        }
                    }
                }

                item {
                    var moduleQuery by remember { mutableStateOf("") }
                    var moduleCategory by remember { mutableStateOf(MungilModuleCategory.ALL) }
                    var modules by remember { mutableStateOf(Catalogs.MUNGIL_ECOSYSTEM_MODULES) }
                    val moduleStatus = "${modules.size}/${Catalogs.MUNGIL_ECOSYSTEM_MODULES.size} Native Mungil Ecosystem Modules"

                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Mungil Ecosystem Module Hub", style = MaterialTheme.typography.titleMedium)
                            OutlinedTextField(
                                value = moduleQuery,
                                onValueChange = {
                                    moduleQuery = it
                                    modules = Catalogs.filterMungilModules(it, moduleCategory)
                                },
                                label = { Text("Filter Mungil Modules") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("module_search_input")
                            )
                            Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                MungilModuleCategory.entries.forEach { cat ->
                                    FilterChip(
                                        selected = moduleCategory == cat,
                                        onClick = {
                                            moduleCategory = cat
                                            modules = Catalogs.filterMungilModules(moduleQuery, cat)
                                        },
                                        label = { Text(cat.label) },
                                        modifier = Modifier.minimumInteractiveComponentSize()
                                    )
                                }
                            }
                            Text(moduleStatus, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            modules.take(8).forEach { m ->
                                Row(modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f).padding(end = 6.dp)) {
                                        Text("${m.name} (${m.badgeLabel})", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold)
                                        Text(m.capabilitySummary, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    FilledTonalButton(
                                        onClick = {
                                            viewModel.updateSettings {
                                                it.copy(
                                                    activeMungilModuleId = m.id,
                                                    hybridMode = m.recommendedHybridMode,
                                                    cameraPreset = m.recommendedCamera
                                                )
                                            }
                                            viewModel.showBanner("Activated module ${m.name}")
                                        },
                                        modifier = Modifier.minimumInteractiveComponentSize()
                                    ) { Text(if (state.activeMungilModuleId == m.id) "Active" else "Use") }
                                }
                            }
                        }
                    }
                }
            }

            else -> {
                item {
                    var auditReport by remember { mutableStateOf(QolbuCore.runQolbu8StageAudit(state.hud.drawCalls, state.hud.heapMb)) }
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("Qolbu v13.0 8-Stage Audit & 10k Fuzz", style = MaterialTheme.typography.titleMedium)
                                Button(
                                    onClick = { auditReport = QolbuCore.runQolbu8StageAudit(state.hud.drawCalls, state.hud.heapMb) },
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("qolbu_run_audit_btn")
                                ) { Text("Re-Run") }
                            }
                            Text(
                                text = if (auditReport.allPassed) "ALL 8 STAGES PASSED (${auditReport.fuzzBlockedCount}/${auditReport.fuzzEventsTested} fuzz blocked)" else "AUDIT WARNING",
                                style = MaterialTheme.typography.labelLarge,
                                color = if (auditReport.allPassed) Color(0xFF34D399) else Color(0xFFF43F5E)
                            )
                            auditReport.stages.forEach { st ->
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("${st.stage}. ${st.name}", style = MaterialTheme.typography.bodySmall)
                                    Text("${if (st.passed) "PASS" else "FAIL"} (${st.detail})", style = MaterialTheme.typography.labelSmall, color = if (st.passed) Color(0xFF34D399) else Color(0xFFF43F5E))
                                }
                            }
                        }
                    }
                }
                item {
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("12-Layer Cleanroom Stack", style = MaterialTheme.typography.titleMedium)
                            QolbuCore.LAYER_ARCHITECTURE_12.forEach { (num, title) ->
                                Text("Layer $num: $title", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
    }
}
