package com.example.ui

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import ai.mungil.engine.ArtStyleId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

private const val VM_TAG = "GeminiStudioViewModel"

class GeminiStudioViewModel(
    private val geminiGateway: GeminiAiGateway = GeminiAiService()
) : ViewModel() {

    private var chatJob: Job? = null
    private var blueprintJob: Job? = null
    private var scriptJob: Job? = null
    private var proceduralAssetJob: Job? = null
    private var imageJob: Job? = null

    private val _chatState = MutableStateFlow<GeminiChatUiState>(GeminiChatUiState.Idle)
    val chatState: StateFlow<GeminiChatUiState> = _chatState.asStateFlow()

    private val _chatHistory = MutableStateFlow<List<GeminiChatTurn>>(emptyList())
    val chatHistory: StateFlow<List<GeminiChatTurn>> = _chatHistory.asStateFlow()

    private val _blueprintState = MutableStateFlow<GeminiBlueprintUiState>(GeminiBlueprintUiState.Idle)
    val blueprintState: StateFlow<GeminiBlueprintUiState> = _blueprintState.asStateFlow()

    private val _scriptState = MutableStateFlow<GeminiScriptUiState>(GeminiScriptUiState.Idle)
    val scriptState: StateFlow<GeminiScriptUiState> = _scriptState.asStateFlow()

    private val _proceduralAssetState = MutableStateFlow<GeminiProceduralAssetUiState>(GeminiProceduralAssetUiState.Idle)
    val proceduralAssetState: StateFlow<GeminiProceduralAssetUiState> = _proceduralAssetState.asStateFlow()

    private val _imageState = MutableStateFlow<GeminiImageUiState>(GeminiImageUiState.Idle)
    val imageState: StateFlow<GeminiImageUiState> = _imageState.asStateFlow()

    fun sendChat(prompt: String) {
        val clean = prompt.trim().take(2_048)
        if (clean.isBlank()) return
        chatJob?.cancel()
        val historySnapshot = _chatHistory.value
        _chatHistory.value = (historySnapshot + GeminiChatTurn(isUser = true, text = clean)).takeLast(14)
        _chatState.value = GeminiChatUiState.Loading
        chatJob = viewModelScope.launch {
            try {
                val reply = geminiGateway.streamChatTurn(historySnapshot, clean) { partial ->
                    _chatState.value = GeminiChatUiState.Streaming(partial)
                }
                if (reply.isNotBlank()) {
                    _chatHistory.update { turns ->
                        (turns + GeminiChatTurn(isUser = false, text = reply)).takeLast(14)
                    }
                    _chatState.value = GeminiChatUiState.Success(reply)
                } else {
                    _chatState.value = GeminiChatUiState.Error("Gemini returned an empty response.")
                }
            } catch (e: TimeoutCancellationException) {
                Log.e(VM_TAG, "Gemini chat timed out after fallback attempt", e)
                _chatState.value = GeminiChatUiState.Error("Generation timed out. Please try again.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(VM_TAG, "Gemini chat failed", e)
                _chatState.value = GeminiChatUiState.Error(e.localizedMessage ?: "Gemini request failed.")
            }
        }
    }

    fun clearChat() {
        chatJob?.cancel()
        _chatHistory.value = emptyList()
        _chatState.value = GeminiChatUiState.Idle
    }

    fun generateBlueprint(conceptPrompt: String, activeMungilModuleId: String) {
        val clean = conceptPrompt.trim().take(1_024)
        if (clean.isBlank()) return
        blueprintJob?.cancel()
        _blueprintState.value = GeminiBlueprintUiState.Loading
        blueprintJob = viewModelScope.launch {
            try {
                val result = geminiGateway.generateStructuredBlueprint(clean, activeMungilModuleId)
                _blueprintState.value = GeminiBlueprintUiState.Success(result)
            } catch (e: TimeoutCancellationException) {
                Log.e(VM_TAG, "Gemini blueprint generation timed out", e)
                _blueprintState.value = GeminiBlueprintUiState.Error("Blueprint generation timed out. Please try again.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(VM_TAG, "Gemini blueprint generation failed", e)
                _blueprintState.value = GeminiBlueprintUiState.Error(e.localizedMessage ?: "Failed to generate blueprint.")
            }
        }
    }

    fun generateGameScript(prompt: String, targetGenre: String) {
        val clean = prompt.trim().take(1_024)
        if (clean.isBlank()) return
        scriptJob?.cancel()
        _scriptState.value = GeminiScriptUiState.Loading
        scriptJob = viewModelScope.launch {
            try {
                val result = geminiGateway.generateGameScript(clean, targetGenre) { partial ->
                    _scriptState.value = GeminiScriptUiState.Streaming(partial)
                }
                _scriptState.value = GeminiScriptUiState.Success(result)
            } catch (e: TimeoutCancellationException) {
                Log.e(VM_TAG, "Gemini game script generation timed out", e)
                _scriptState.value = GeminiScriptUiState.Error("Script generation timed out. Please try again.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(VM_TAG, "Gemini game script generation failed", e)
                _scriptState.value = GeminiScriptUiState.Error(e.localizedMessage ?: "Failed to generate game script.")
            }
        }
    }

    fun generateProceduralAsset(prompt: String, styleId: ArtStyleId) {
        val clean = prompt.trim().take(1_024)
        if (clean.isBlank()) return
        proceduralAssetJob?.cancel()
        _proceduralAssetState.value = GeminiProceduralAssetUiState.Loading
        proceduralAssetJob = viewModelScope.launch {
            try {
                val result = geminiGateway.generateProceduralAsset(clean, styleId) { partial ->
                    _proceduralAssetState.value = GeminiProceduralAssetUiState.Streaming(partial)
                }
                _proceduralAssetState.value = GeminiProceduralAssetUiState.Success(result)
            } catch (e: TimeoutCancellationException) {
                Log.e(VM_TAG, "Gemini procedural asset generation timed out", e)
                _proceduralAssetState.value = GeminiProceduralAssetUiState.Error("Procedural asset generation timed out. Please try again.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(VM_TAG, "Gemini procedural asset generation failed", e)
                _proceduralAssetState.value = GeminiProceduralAssetUiState.Error(e.localizedMessage ?: "Failed to generate procedural asset.")
            }
        }
    }

    fun generateConceptArt(prompt: String) {
        val clean = prompt.trim().take(1_024)
        if (clean.isBlank()) return
        imageJob?.cancel()
        _imageState.value = GeminiImageUiState.Loading
        imageJob = viewModelScope.launch {
            try {
                val bitmap = geminiGateway.generateConceptArt(clean)
                if (bitmap != null) {
                    _imageState.value = GeminiImageUiState.Success(bitmap, clean)
                } else {
                    _imageState.value = GeminiImageUiState.Error("No image was returned by the model.")
                }
            } catch (e: TimeoutCancellationException) {
                Log.e(VM_TAG, "Gemini image generation timed out", e)
                _imageState.value = GeminiImageUiState.Error("Image generation timed out after 60 seconds.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(VM_TAG, "Gemini image generation failed", e)
                _imageState.value = GeminiImageUiState.Error(e.localizedMessage ?: "Image generation failed.")
            }
        }
    }

    override fun onCleared() {
        chatJob?.cancel()
        blueprintJob?.cancel()
        scriptJob?.cancel()
        proceduralAssetJob?.cancel()
        imageJob?.cancel()
        super.onCleared()
    }
}
