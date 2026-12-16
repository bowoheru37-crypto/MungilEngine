package com.example.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ai.mungil.engine.ArtStyles
import ai.mungil.engine.ArtStyleId
import ai.mungil.engine.SoundEngine
import com.example.ui.GeminiProceduralAssetResult
import com.example.ui.GeminiProceduralAssetUiState
import com.example.ui.GeminiScriptResult
import com.example.ui.GeminiScriptUiState
import com.example.ui.GeminiStudioViewModel

@Composable
fun GeminiScriptGeneratorCard(
    activeGenreId: String,
    geminiViewModel: GeminiStudioViewModel,
    onApplyToEngine: (GeminiScriptResult) -> Unit
) {
    val scriptState by geminiViewModel.scriptState.collectAsStateWithLifecycle()
    var scriptPrompt by remember { mutableStateOf("Spawn 2 shadow guardians, reward shard pickup, and burst attack wave") }

    Card(shape = RoundedCornerShape(16.dp)) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Gemini Game Script Logic Generator", style = MaterialTheme.typography.titleMedium)
            Text(
                "Generates validated 16-bit Mungil VM bytecode, WHEN -> THEN rules, and FSM transitions on demand.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            OutlinedTextField(
                value = scriptPrompt,
                onValueChange = { scriptPrompt = it },
                label = { Text("Describe gameplay logic or boss behavior") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth().testTag("gemini_script_input")
            )
            Button(
                onClick = { geminiViewModel.generateGameScript(scriptPrompt, activeGenreId) },
                enabled = scriptState !is GeminiScriptUiState.Loading &&
                    scriptState !is GeminiScriptUiState.Streaming &&
                    scriptPrompt.isNotBlank(),
                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gemini_script_generate_btn")
            ) {
                Text(
                    when (scriptState) {
                        is GeminiScriptUiState.Loading -> "Synthesizing Script..."
                        is GeminiScriptUiState.Streaming -> "Streaming Bytecode & Rules..."
                        else -> "Generate Game Script"
                    }
                )
            }

            when (val s = scriptState) {
                is GeminiScriptUiState.Loading -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                is GeminiScriptUiState.Streaming -> {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.45f),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text(
                            text = s.previewText.takeLast(280),
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier.fillMaxWidth().padding(10.dp)
                        )
                    }
                }
                is GeminiScriptUiState.Error -> {
                    Text(
                        text = "Script Error: ${s.message}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
                is GeminiScriptUiState.Success -> {
                    val res = s.result
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(res.scriptTitle, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text(res.summary, style = MaterialTheme.typography.bodySmall)
                            Surface(color = Color(0xFF070D19), shape = RoundedCornerShape(8.dp)) {
                                Text(
                                    text = res.bytecodeSource,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFFCBD5E1),
                                    fontFamily = FontFamily.Monospace,
                                    modifier = Modifier.fillMaxWidth().padding(10.dp)
                                )
                            }
                            res.vmResult?.let { vm ->
                                Text(
                                    text = "VM Verified · Halted=${vm.halted} · Steps=${vm.steps} · R0=${vm.registers[0]} R1=${vm.registers[1]} R2=${vm.registers[2]}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                            if (res.eventRules.isNotEmpty()) {
                                Text(
                                    text = res.eventRules.joinToString(" | ") { "WHEN ${it.condition} -> ${it.action}" },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.secondary
                                )
                            }
                            if (res.fsmDsl.isNotBlank()) {
                                Text(
                                    text = "FSM: ${res.fsmDsl}",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                            FilledTonalButton(
                                onClick = { onApplyToEngine(res) },
                                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gemini_script_apply_btn")
                            ) { Text("Load into VM & Event Sheet") }
                        }
                    }
                }
                is GeminiScriptUiState.Idle -> Unit
            }
        }
    }
}

@Composable
fun GeminiProceduralAssetCard(
    styleId: ArtStyleId,
    geminiViewModel: GeminiStudioViewModel,
    onApplyAsset: (GeminiProceduralAssetResult) -> Unit,
    onExportSprite: (String, String, ByteArray) -> Unit
) {
    val assetState by geminiViewModel.proceduralAssetState.collectAsStateWithLifecycle()
    var assetPrompt by remember { mutableStateOf("Luminous crystal lantern shrine relic with chime SFX") }

    Card(shape = RoundedCornerShape(16.dp)) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Gemini Procedural Asset Forge (16x16 + SFX)", style = MaterialTheme.typography.titleMedium)
            Text(
                "Generates ready-to-save 16x16 indexed pixel sprites, color palettes, and AudioPool16 SFX presets on demand.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            OutlinedTextField(
                value = assetPrompt,
                onValueChange = { assetPrompt = it },
                label = { Text("Describe procedural sprite or prop asset") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth().testTag("gemini_asset_input")
            )
            Button(
                onClick = { geminiViewModel.generateProceduralAsset(assetPrompt, styleId) },
                enabled = assetState !is GeminiProceduralAssetUiState.Loading &&
                    assetState !is GeminiProceduralAssetUiState.Streaming &&
                    assetPrompt.isNotBlank(),
                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gemini_asset_generate_btn")
            ) {
                Text(
                    when (assetState) {
                        is GeminiProceduralAssetUiState.Loading -> "Synthesizing Asset..."
                        is GeminiProceduralAssetUiState.Streaming -> "Streaming Sprite & SFX..."
                        else -> "Generate Procedural Asset"
                    }
                )
            }

            when (val s = assetState) {
                is GeminiProceduralAssetUiState.Loading -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                is GeminiProceduralAssetUiState.Streaming -> {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    Text(
                        text = s.previewText.takeLast(220),
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = FontFamily.Monospace
                    )
                }
                is GeminiProceduralAssetUiState.Error -> {
                    Text(
                        text = "Asset Error: ${s.message}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
                is GeminiProceduralAssetUiState.Success -> {
                    val asset = s.result
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(asset.assetName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                    Text(
                                        "${asset.category} · ${asset.estimatedBytes / 1024} KB · ${asset.paletteHex.joinToString(" ")}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }
                            }
                            Text(asset.description, style = MaterialTheme.typography.bodySmall)
                            Canvas(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(148.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFF080E1B))
                            ) {
                                val cell = minOf(size.width, size.height) * 0.85f / 16f
                                val startX = (size.width - cell * 16f) * 0.5f
                                val startY = (size.height - cell * 16f) * 0.5f
                                asset.spriteRows16.forEachIndexed { r, row ->
                                    row.forEachIndexed { c, ch ->
                                        if (ch in '1'..'4') {
                                            val col = ArtStyles.parseHexColor(asset.paletteHex[(ch - '1').coerceIn(0, 3)])
                                            drawRect(col, Offset(startX + c * cell, startY + r * cell), Size(cell, cell))
                                        }
                                    }
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(
                                    onClick = { SoundEngine.playCustomSfx(asset.sfxSpec) },
                                    modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("gemini_asset_sfx_btn")
                                ) { Text("Play SFX (${asset.sfxSpec.wave})") }
                                OutlinedButton(
                                    onClick = {
                                        val payload = buildString {
                                            appendLine("# ${asset.assetName} (${asset.category})")
                                            appendLine("palette=${asset.paletteHex.joinToString(",")}")
                                            asset.spriteRows16.forEach { appendLine(it) }
                                        }
                                        onExportSprite("${asset.assetId}.txt", "text/plain", payload.encodeToByteArray())
                                    },
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("gemini_asset_export_btn")
                                ) { Text("Export") }
                            }
                            FilledTonalButton(
                                onClick = { onApplyAsset(asset) },
                                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("gemini_asset_apply_btn")
                            ) { Text("Save to Pixel Editor & Register") }
                        }
                    }
                }
                is GeminiProceduralAssetUiState.Idle -> Unit
            }
        }
    }
}
