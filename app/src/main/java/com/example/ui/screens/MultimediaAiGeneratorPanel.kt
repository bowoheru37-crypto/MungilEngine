package com.example.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.horizontalScroll
import android.util.Base64
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import ai.mungil.engine.*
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
    var imageProvider by remember { mutableStateOf("auto") }
    var seedText by remember { mutableStateOf("2026") }
    var variationSaltText by remember { mutableStateOf("") }
    var imageWidth by remember { mutableIntStateOf(1024) }
    var imageHeight by remember { mutableIntStateOf(1024) }
    var imageSteps by remember { mutableIntStateOf(28) }
    var cfgScale by remember { mutableFloatStateOf(7f) }
    var guidanceScale by remember { mutableFloatStateOf(7f) }
    var denoise by remember { mutableFloatStateOf(1f) }
    var sampler by remember { mutableStateOf("DPM++ 2M") }
    var scheduler by remember { mutableStateOf("karras") }
    var stylePreset by remember { mutableStateOf("") }
    var colorMood by remember { mutableStateOf("") }
    val genContext = remember(colorMood) { GenerationContext(colorMood = colorMood) }
    var status by remember { mutableStateOf<GenerationState>(GenerationState.Idle) }
    var output by remember { mutableStateOf("") }
    var outputDiagnostics by remember { mutableStateOf("") }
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
        Text("Connect a compatible gateway. The bearer token is kept in memory only; it is required when the server enforces MUNGIL_API_TOKEN.", style = MaterialTheme.typography.bodySmall)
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
        Text("Generation context: automatic defaults", style = MaterialTheme.typography.bodySmall)
        if (resolvedPreview.isNotBlank()) {
            Text(
                text = "Enriched prompt: $resolvedPreview",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        OutlinedTextField(negative, { negative = it }, label = { Text("Negative prompt (optional)") }, minLines = 2, modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("1:1", "16:9", "9:16", "3:2", "2:3", "4:5", "5:4", "21:9").forEach { v -> FilterChip(selected = aspect == v, onClick = { aspect = v; val ratio = v.split(":"); val rw = ratio[0].toFloat(); val rh = ratio[1].toFloat(); if (rw >= rh) { imageWidth = 1024; imageHeight = (1024f * rh / rw).toInt().coerceAtLeast(256) } else { imageWidth = (1024f * rw / rh).toInt().coerceAtLeast(256); imageHeight = 1024 } }, label = { Text(v) }) }
        }
        if (kind == MediaKind.IMAGE) {
            Text("Image provider", style = MaterialTheme.typography.labelMedium)
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(
                    "auto" to "Auto",
                    "local-fast-raster" to "Local Fast",
                    "stable-diffusion-webui" to "SD WebUI",
                    "comfyui" to "ComfyUI",
                    "cloudflare-workers-ai" to "Cloudflare",
                    "stability-ai" to "Stability",
                    "pollinations-ai" to "Pollinations"
                ).forEach { (id, label) ->
                    FilterChip(selected = imageProvider == id, onClick = { imageProvider = id }, label = { Text(label) })
                }
            }
            OutlinedTextField(colorMood, { colorMood = it.take(128) }, label = { Text("Color mood") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(seedText, { seedText = it.filter { ch -> ch.isDigit() || ch == '-' }.take(20) }, label = { Text("Base seed") }, singleLine = true, modifier = Modifier.weight(1f))
                OutlinedTextField(variationSaltText, { variationSaltText = it.filter(Char::isDigit).take(20) }, label = { Text("Variation salt (optional)") }, singleLine = true, modifier = Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(imageWidth.toString(), { imageWidth = it.toIntOrNull()?.coerceIn(256, 2048) ?: imageWidth }, label = { Text("Width") }, singleLine = true, modifier = Modifier.weight(1f))
                OutlinedTextField(imageHeight.toString(), { imageHeight = it.toIntOrNull()?.coerceIn(256, 2048) ?: imageHeight }, label = { Text("Height") }, singleLine = true, modifier = Modifier.weight(1f))
                OutlinedTextField(imageSteps.toString(), { imageSteps = it.toIntOrNull()?.coerceIn(1, 100) ?: imageSteps }, label = { Text("Steps") }, singleLine = true, modifier = Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) {
                    Text("CFG scale: $cfgScale", style = MaterialTheme.typography.labelSmall)
                    Slider(value = cfgScale, onValueChange = { cfgScale = it }, valueRange = 0f..30f)
                }
                Column(Modifier.weight(1f)) {
                    Text("Guidance: $guidanceScale", style = MaterialTheme.typography.labelSmall)
                    Slider(value = guidanceScale, onValueChange = { guidanceScale = it }, valueRange = 0f..30f)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(sampler, { sampler = it.take(80) }, label = { Text("Sampler") }, singleLine = true, modifier = Modifier.weight(1f))
                OutlinedTextField(scheduler, { scheduler = it.take(80) }, label = { Text("Scheduler") }, singleLine = true, modifier = Modifier.weight(1f))
            }
            Text("Denoise: $denoise", style = MaterialTheme.typography.labelSmall)
            Slider(value = denoise, onValueChange = { denoise = it }, valueRange = 0f..1f)
            OutlinedTextField(stylePreset, { stylePreset = it.take(80) }, label = { Text("Style preset (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        }
        if (kind != MediaKind.IMAGE) {
            Text("Duration: $duration seconds")
            Slider(value = duration.toFloat(), onValueChange = { duration = it.toInt() }, valueRange = 3f..30f, steps = 8)
        }
        Button(
            enabled = !busy && prompt.isNotBlank() && (endpoint.startsWith("https://") || endpoint.startsWith("http://")),
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                scope.launch {
                    busy = true
                    errorText = ""
                    output = ""
                    outputDiagnostics = ""
                    try {
                        val modes = when (kind) {
                            MediaKind.IMAGE -> setOf(GenerationMode.TEXT_TO_MEDIA)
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
                            providerId = if (kind == MediaKind.IMAGE) imageProvider else "user-gateway",
                            modelId = model.trim().ifBlank { null },
                            generationContext = genContext,
                            seed = seedText.toLongOrNull(),
                            variationSalt = variationSaltText.toLongOrNull(),
                            width = imageWidth,
                            height = imageHeight,
                            steps = imageSteps,
                            cfgScale = cfgScale,
                            guidanceScale = guidanceScale,
                            sampler = sampler,
                            scheduler = scheduler,
                            denoise = denoise,
                            stylePreset = stylePreset.takeIf { it.isNotBlank() }
                        ))
                        val job = when (val s = status) {
                            is GenerationState.Queued -> s.jobId
                            is GenerationState.Running -> s.jobId
                            is GenerationState.Completed -> { output = s.outputUri; outputDiagnostics = s.diagnostics.orEmpty(); null }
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
                                        is GenerationState.Completed -> { output = s.outputUri; outputDiagnostics = s.diagnostics.orEmpty(); finished = true }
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
        if (outputDiagnostics.isNotBlank()) Text(outputDiagnostics, style = MaterialTheme.typography.bodySmall)
        if (output.isNotBlank()) {
            if (kind == MediaKind.IMAGE && output.startsWith("data:image/")) {
                val mime = output.substringAfter("data:").substringBefore(';')
                val encoded = output.substringAfter("base64,", "")
                OutlinedButton(onClick = {
                    val bytes = Base64.decode(encoded, Base64.DEFAULT)
                    val extension = when (mime) { "image/jpeg" -> "jpg"; "image/webp" -> "webp"; "image/svg+xml" -> "svg"; else -> "png" }
                    onExportFile("mungil_generated_image.$extension", mime, bytes)
                }) { Text("Export generated image") }
                Text("Image generated and cached by the Mungil image gateway.", style = MaterialTheme.typography.bodySmall)
            } else {
                Text("Output URL: $output")
                OutlinedButton(onClick = { onExportFile("mungil_output_link.txt", "text/plain", output.toByteArray()) }) { Text("Export output link") }
            }
        }
        Text("Image requests: POST /api/images/generate. Other media jobs: POST /v1/generations; poll /v1/generations/{id}.", style = MaterialTheme.typography.bodySmall)
    }
}
