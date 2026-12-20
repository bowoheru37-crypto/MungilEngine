package com.example

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import java.io.ByteArrayOutputStream
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ai.mungil.engine.AndroidRuntimeMonitor
import ai.mungil.engine.GameShellState
import ai.mungil.engine.RuntimeDiagnostics
import ai.mungil.engine.RuntimeEventCode
import ai.mungil.engine.SaveImportGuard
import ai.mungil.engine.SoundEngine
import com.example.ui.GeminiStudioViewModel
import com.example.ui.MainViewModel
import com.example.ui.screens.GameShellScreen
import com.example.ui.screens.LandingScreen
import com.example.ui.screens.SandboxScreen
import com.example.ui.screens.StudioWorkspaceScreen
import com.example.ui.theme.MungilEngineTheme

class MainActivity : ComponentActivity() {
    private val viewModel: MainViewModel by viewModels()
    private val geminiViewModel: GeminiStudioViewModel by viewModels()
    private lateinit var runtimeMonitor: AndroidRuntimeMonitor

    private var pendingExportBytes: ByteArray? = null

    private val createDocumentLauncher =
        registerForActivityResult(MimeAwareCreateDocument()) { uri: Uri? ->
            val exportBytes = pendingExportBytes
            pendingExportBytes = null
            if (uri != null && exportBytes != null) {
                try {
                    val output = contentResolver.openOutputStream(uri)
                        ?: error("Could not open the selected export destination.")
                    output.use { it.write(exportBytes) }
                    viewModel.showBanner("Exported file (${exportBytes.size} bytes)")
                } catch (t: Exception) {
                    viewModel.showBanner("Export failed: ${t.message}")
                }
            } else if (uri != null) {
                viewModel.showBanner("Export data is no longer available. Please export again.")
            }
        }

    private val openDocumentLauncher =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
            if (uri != null) {
                try {
                    val text = readBoundedImport(uri)
                    viewModel.showBanner(viewModel.importSaveJson(text))
                } catch (t: Exception) {
                    viewModel.showBanner("Import failed: ${t.message}")
                }
            }
        }

    private fun readBoundedImport(uri: Uri): String {
        val maxBytes = SaveImportGuard.MAX_IMPORT_BYTES
        val input = contentResolver.openInputStream(uri) ?: return ""
        input.use { stream ->
            val output = ByteArrayOutputStream(8 * 1024)
            val buffer = ByteArray(4 * 1024)
            var total = 0
            while (true) {
                val count = stream.read(buffer)
                if (count < 0) break
                total += count
                require(total <= maxBytes) { "Selected file exceeds the 64 KB import limit." }
                output.write(buffer, 0, count)
            }
            return String(output.toByteArray(), Charsets.UTF_8)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        configureAppCheck(this, intent)
        enableEdgeToEdge()
        runtimeMonitor = AndroidRuntimeMonitor(applicationContext, window) { level ->
            when (level) {
                android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN,
                android.content.ComponentCallbacks2.TRIM_MEMORY_COMPLETE,
                android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL -> {
                    SoundEngine.suspend()
                }
                android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW,
                android.content.ComponentCallbacks2.TRIM_MEMORY_MODERATE,
                android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND -> {
                    SoundEngine.stopTracker()
                }
            }
        }
        RuntimeDiagnostics.recordEvent(RuntimeEventCode.APP_STARTED)

        setContent {
            val state by viewModel.state.collectAsStateWithLifecycle()
            val lifecycleOwner = LocalLifecycleOwner.current
            val snackbarHostState = remember { SnackbarHostState() }

            DisposableEffect(lifecycleOwner) {
                val observer = LifecycleEventObserver { _, event ->
                    when (event) {
                        Lifecycle.Event.ON_PAUSE -> {
                            viewModel.autoSaveIfPlaying()
                            SoundEngine.suspend()
                        }
                        Lifecycle.Event.ON_RESUME -> SoundEngine.resume()
                        else -> Unit
                    }
                }
                lifecycleOwner.lifecycle.addObserver(observer)
                onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
            }

            LaunchedEffect(state.statusBanner) {
                val msg = state.statusBanner ?: return@LaunchedEffect
                snackbarHostState.showSnackbar(msg)
                viewModel.clearBanner()
            }

            MungilEngineTheme(
                darkTheme = state.darkTheme,
                highContrast = state.highContrast,
                fontSizePx = state.fontSizePx
            ) {
                Scaffold(
                    snackbarHost = { SnackbarHost(snackbarHostState) }
                ) { innerPadding ->
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(innerPadding)
                    ) {
                        when (state.shellState) {
                            GameShellState.LANDING -> LandingScreen(
                                state = state,
                                onSelectLevel = { lvl -> viewModel.updateSettings { it.copy(activeLevel = lvl) } },
                                onStartPlay = { viewModel.startOrRestartLevel(state.activeLevel) },
                                onStartSandbox = { loadSaved -> viewModel.startSandbox(loadSaved = loadSaved) },
                                onContinueSaved = {
                                    state.latestSave?.let { sv ->
                                        if (sv.exists) viewModel.loadProgress(sv.id, launchImmediately = true)
                                    }
                                },
                                onOpenTitleStage = { viewModel.openTitleStage() },
                                onOpenStudioTab = { tab -> viewModel.openStudioTab(tab) },
                                onChangeLanguage = { lang -> viewModel.updateSettings { it.copy(lang = lang) } },
                                onToggleTheme = { viewModel.updateSettings { it.copy(darkTheme = !it.darkTheme) } },
                                onToggleMute = { viewModel.updateSettings { it.copy(muted = !it.muted) } }
                            )
                            GameShellState.SANDBOX -> SandboxScreen(state = state, viewModel = viewModel)
                            GameShellState.STUDIO -> StudioWorkspaceScreen(
                                state = state,
                                viewModel = viewModel,
                                geminiViewModel = geminiViewModel,
                                onExportFile = { filename, mime, bytes ->
                                    pendingExportBytes = bytes
                                    try {
                                        createDocumentLauncher.launch(ExportDocumentRequest(filename, mime))
                                    } catch (t: Exception) {
                                        pendingExportBytes = null
                                        viewModel.showBanner("Export failed: ${t.message}")
                                    }
                                },
                                onCopyText = { label, text ->
                                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    cm.setPrimaryClip(ClipData.newPlainText(label, text))
                                    viewModel.showBanner("Copied $label to clipboard")
                                },
                                onImportSaveFile = {
                                    openDocumentLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
                                }
                            )
                            else -> GameShellScreen(state = state, viewModel = viewModel)
                        }
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (::runtimeMonitor.isInitialized) runtimeMonitor.start()
    }

    override fun onPause() {
        if (::runtimeMonitor.isInitialized) runtimeMonitor.stop()
        super.onPause()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (::runtimeMonitor.isInitialized) runtimeMonitor.recordMemoryTrim(level)
    }

    override fun onLowMemory() {
        super.onLowMemory()
        if (::runtimeMonitor.isInitialized) runtimeMonitor.recordLowMemory()
    }

    override fun onDestroy() {
        if (::runtimeMonitor.isInitialized) runtimeMonitor.close()
        super.onDestroy()
    }
}
