package com.example.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.engine.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun MultimediaAiGeneratorPanel(
    onExportFile: (String, String, ByteArray) -> Unit,
    scrollable: Boolean = true
) {
    var kind by remember { mutableStateOf(MediaKind.IMAGE) }
    var prompt by remember { mutableStateOf("") }
    var negative by remember { mutableStateOf("") }
    var endpoint by remember { mutableStateOf("") }
    var token by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var aspect by remember { mutableStateOf("1:1") }
    var duration by remember { mutableIntStateOf(5) }
    var genContext by remember { mutableStateOf(GenerationContext()) }
    var status by remember { mutableStateOf<GenerationState>(GenerationState.Idle) }
    var output by remember { mutableStateOf("") }
    var errorText by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    val resolvedPreview = remember(prompt, kind, aspect, genContext) {
        if (prompt.isBlank()) {
            ""
        } else {
            val resolved = GenerationContextResolver.resolve(prompt, 101, genContext)
            GenerationContextResolver.buildDescriptivePrompt(
                basePrompt = prompt,
                context = resolved.context,
                mediaKind = kind,
                aspectRatio = aspect,
                isHuman = resolved.isHumanCharacter,
                objectKind = resolved.objectKind,
                archetype = resolved.archetype,
                primaryHex = resolved.primaryHex,
                hairHex = resolved.hairHex,
                accentHex = resolved.accentHex
            )
        }
    }

    val containerModifier = if (scrollable) {
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)
    } else {
        Modifier.fillMaxWidth().padding(14.dp)
    }

    Column(containerModifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("AI Multimedia Generator", style = MaterialTheme.typography.titleLarge)
        Text("Connect a compatible gateway. The bearer token is kept in memory only.", style = MaterialTheme.typography.bodySmall)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            MediaKind.entries.forEach { k -> FilterChip(selected = kind == k, onClick = {
                kind = k
                status = GenerationState.Idle
            }, label = { Text(k.name) }) }
        }
        OutlinedTextField(endpoint, { endpoint = it }, label = { Text("Gateway HTTPS URL") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(token, { token = it }, label = { Text("Bearer token (optional)") }, visualTransformation = PasswordVisualTransformation(), singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(model, { model = it }, label = { Text("Model ID (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(prompt, { prompt = it }, label = { Text("Generation prompt") }, minLines = 3, modifier = Modifier.fillMaxWidth())
        GenerationContextControls(context = genContext, onChange = { genContext = it })
        if (resolvedPreview.isNotBlank()) {
            Text(
                text = "Enriched prompt: $resolvedPreview",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        OutlinedTextField(negative, { negative = it }, label = { Text("Negative prompt (optional)") }, minLines = 2, modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("1:1", "16:9", "9:16", "4:3").forEach { v -> FilterChip(selected = aspect == v, onClick = { aspect = v }, label = { Text(v) }) }
        }
        if (kind != MediaKind.IMAGE) {
            Text("Duration: $duration seconds")
            Slider(value = duration.toFloat(), onValueChange = { duration = it.toInt() }, valueRange = 3f..30f, steps = 8)
        }
        Button(
            enabled = !busy && prompt.isNotBlank() && (endpoint.startsWith("https://") || endpoint.startsWith("http://10.0.2.2") || endpoint.startsWith("http://127.0.0.1")),
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                scope.launch {
                    busy = true
                    errorText = ""
                    output = ""
                    try {
                        val modes = when (kind) {
                            MediaKind.IMAGE -> setOf(GenerationMode.TEXT_TO_MEDIA, GenerationMode.IMAGE_TO_IMAGE)
                            MediaKind.VIDEO -> setOf(GenerationMode.TEXT_TO_MEDIA, GenerationMode.IMAGE_TO_VIDEO, GenerationMode.VIDEO_EDIT)
                            MediaKind.AUDIO -> setOf(GenerationMode.TEXT_TO_AUDIO, GenerationMode.TEXT_TO_SPEECH)
                        }
                        val p = HttpMultimediaGeneratorProvider(endpoint, token, GeneratorProvider("user-gateway", "User Gateway", setOf(kind), modes, true, true))
                        status = p.submit(MediaGenerationRequest(
                            kind = kind,
                            mode = when (kind) {
                                MediaKind.IMAGE -> GenerationMode.TEXT_TO_MEDIA
                                MediaKind.VIDEO -> GenerationMode.TEXT_TO_MEDIA
                                MediaKind.AUDIO -> GenerationMode.TEXT_TO_AUDIO
                            },
                            prompt = prompt.trim(),
                            negativePrompt = negative.trim(),
                            aspectRatio = aspect,
                            durationSeconds = duration.takeIf { kind != MediaKind.IMAGE },
                            providerId = "user-gateway",
                            modelId = model.trim().ifBlank { null },
                            generationContext = genContext
                        ))
                        val job = when (val s = status) {
                            is GenerationState.Queued -> s.jobId
                            is GenerationState.Running -> s.jobId
                            is GenerationState.Completed -> { output = s.outputUri; null }
                            is GenerationState.Failed -> error(s.message)
                            else -> null
                        }
                        if (job != null) {
                            var finished = false
                            repeat(60) {
                                if (!finished) {
                                    delay(3000)
                                    status = p.poll(job)
                                    when (val s = status) {
                                        is GenerationState.Completed -> { output = s.outputUri; finished = true }
                                        is GenerationState.Failed -> error(s.message)
                                        else -> Unit
                                    }
                                }
                            }
                        }
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (t: Exception) {
                        errorText = t.message ?: "Generation request failed."
                        status = GenerationState.Failed(null, errorText, true)
                    } finally { busy = false }
                }
            }
        ) { Text(if (busy) "Generating / checking status…" else "Generate with AI") }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        when (val s = status) {
            is GenerationState.Queued -> Text("Queued · ${s.jobId}")
            is GenerationState.Running -> Text("Running · ${s.progress?.let { "$it%" } ?: "provider processing"}")
            is GenerationState.Completed -> Text("Completed · ${s.mimeType}")
            is GenerationState.Failed -> Text("Failed · ${s.message}", color = MaterialTheme.colorScheme.error)
            else -> Text("Ready · no generation submitted")
        }
        if (errorText.isNotBlank()) Text(errorText, color = MaterialTheme.colorScheme.error)
        if (output.isNotBlank()) {
            Text("Output URL: $output")
            OutlinedButton(onClick = { onExportFile("mungil_output_link.txt", "text/plain", output.toByteArray()) }) { Text("Export output link") }
        }
        Text("Gateway API: POST /v1/generations; GET /v1/generations/{id}; DELETE /v1/generations/{id}. Return JSON id/status and output_url on completion.", style = MaterialTheme.typography.bodySmall)
    }
}
