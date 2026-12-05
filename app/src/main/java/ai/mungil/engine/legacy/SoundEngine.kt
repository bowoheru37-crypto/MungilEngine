package ai.mungil.engine.legacy

import ai.mungil.engine.*

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random

data class LevelTrackConfig(
    val level: Int,
    val title: String,
    val bpm: Int,
    val leadWave: String,
    val bassWave: String,
    val lead: List<Float>,
    val bass: List<Float>,
    val perc: List<Int>
)

/**
 * Lock-free, non-queuing audio voice cap. Saturation drops the new one-shot voice
 * instead of building an unbounded coroutine/AudioTrack backlog.
 */
internal class BoundedVoiceLimiter(private val maximumVoices: Int) {
    private val active = AtomicInteger(0)

    init {
        require(maximumVoices > 0)
    }

    fun tryAcquire(): Boolean {
        while (true) {
            val current = active.get()
            if (current >= maximumVoices) return false
            if (active.compareAndSet(current, current + 1)) return true
        }
    }

    fun release(): Boolean {
        while (true) {
            val current = active.get()
            if (current <= 0) return false
            if (active.compareAndSet(current, current - 1)) return true
        }
    }

    fun activeCount(): Int = active.get()
}

/** Per-worker scratch storage; callers must finish the synchronous AudioTrack write before reuse. */
internal class PcmScratchBuffer(private val maxSamples: Int) {
    private val localBuffer = object : ThreadLocal<ShortArray>() {
        override fun initialValue(): ShortArray = ShortArray(maxSamples)
    }

    init {
        require(maxSamples > 0)
    }

    fun acquire(sampleCount: Int): ShortArray {
        require(sampleCount in 1..maxSamples)
        return localBuffer.get() ?: ShortArray(maxSamples).also(localBuffer::set)
    }
}

object SoundEngine {
    private const val SAMPLE_RATE = 22050
    private const val MAX_PCM_SAMPLES = SAMPLE_RATE / 2
    private const val MAX_TRACK_STEPS = 64
    private const val TRACKER_PCM_GUARD_MS = 40L
    private const val MAX_TRACKER_PCM_MS = 160L
    private const val MIN_TRACKER_PCM_MS = 40L
    private const val MAX_CONCURRENT_AUDIO_VOICES = 4
    private val pcmScratch = PcmScratchBuffer(MAX_PCM_SAMPLES)
    private val voiceLimiter = BoundedVoiceLimiter(MAX_CONCURRENT_AUDIO_VOICES)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @Volatile private var muted = false
    @Volatile private var bgmEnabled = true
    @Volatile private var suspended = false
    @Volatile private var duckUntilMs = 0L

    @Volatile private var activeLevel = 1
    @Volatile private var customTrack: LevelTrackConfig? = null
    private var bgmJob: Job? = null
    private var bgmStep = 0
    private var lastUiHoverMs = -70L
    @Volatile private var tts: TextToSpeech? = null
    @Volatile private var ttsReady = false
    @Volatile private var ttsGeneration = 0

    val LEVEL_TRACKS: Map<Int, LevelTrackConfig> = mapOf(
        1 to LevelTrackConfig(
            1, "Dawn Village Breeze", 118, "triangle", "sine",
            listOf(261.63f, 329.63f, 392f, 523.25f, 440f, 392f, 329.63f, 293.66f, 261.63f, 329.63f, 392f, 440f, 523.25f, 440f, 392f, 329.63f),
            listOf(130.81f, 0f, 130.81f, 164.81f, 196f, 0f, 146.83f, 164.81f, 130.81f, 0f, 174.61f, 0f, 196f, 0f, 146.83f, 0f),
            listOf(1, 0, 2, 0, 1, 0, 2, 1, 1, 0, 2, 0, 1, 2, 1, 2)
        ),
        2 to LevelTrackConfig(
            2, "Storm Bridge Pulse", 136, "square", "triangle",
            listOf(220f, 261.63f, 329.63f, 440f, 392f, 349.23f, 329.63f, 293.66f, 220f, 293.66f, 349.23f, 440f, 493.88f, 440f, 392f, 329.63f),
            listOf(110f, 110f, 0f, 146.83f, 164.81f, 0f, 130.81f, 146.83f, 110f, 110f, 0f, 174.61f, 196f, 0f, 164.81f, 146.83f),
            listOf(1, 2, 1, 2, 1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 1)
        ),
        3 to LevelTrackConfig(
            3, "Menara Kala — Three Shadows", 150, "sawtooth", "sawtooth",
            listOf(196f, 207.65f, 293.66f, 392f, 369.99f, 311.13f, 293.66f, 233.08f, 196f, 261.63f, 311.13f, 392f, 466.16f, 415.3f, 392f, 293.66f),
            listOf(98f, 98f, 130.81f, 98f, 116.54f, 98f, 146.83f, 130.81f, 98f, 98f, 155.56f, 130.81f, 146.83f, 116.54f, 98f, 87.31f),
            listOf(1, 2, 1, 1, 1, 2, 1, 2, 1, 2, 1, 1, 1, 2, 1, 2)
        )
    )

    @Synchronized
    fun initTts(context: Context) {
        if (tts != null) return
        val generation = ++ttsGeneration
        tts = TextToSpeech(context.applicationContext) { status ->
            if (generation == ttsGeneration) {
                ttsReady = status == TextToSpeech.SUCCESS
            }
        }
    }

    /** Releases the process-wide TTS engine when the owning ViewModel is permanently cleared. */
    @Synchronized
    fun shutdownTts() {
        ttsGeneration++
        ttsReady = false
        val engine = tts
        tts = null
        try {
            engine?.stop()
        } catch (_: Exception) {
            // The platform engine may already be shutting down.
        }
        try {
            engine?.shutdown()
        } catch (_: Exception) {
            // Shutdown is best-effort and must not crash the host activity.
        }
    }

    fun speakText(text: String, langCode: String = "id", pitch: Float = 1f, rate: Float = 1f) {
        if (muted || !ttsReady || text.isBlank()) return
        val engine = tts ?: return
        try {
            engine.language = Locale.forLanguageTag(if (langCode == "id") "id-ID" else langCode)
            engine.setPitch(if (pitch.isFinite()) pitch.coerceIn(0.6f, 1.6f) else 1f)
            engine.setSpeechRate(if (rate.isFinite()) rate.coerceIn(0.6f, 1.6f) else 1f)
            // Android TTS engines commonly cap a single utterance at 4,000 characters.
            engine.speak(text.take(4_000), TextToSpeech.QUEUE_FLUSH, null, "mungil_dub_${System.currentTimeMillis()}")
        } catch (_: Exception) {
            // TTS can become unavailable while the app is backgrounded or the service restarts.
        }
    }

    fun getTrackConfig(level: Int): LevelTrackConfig = LEVEL_TRACKS[level.coerceIn(1, 3)] ?: LEVEL_TRACKS.getValue(1)

    @Synchronized
    fun setMuted(value: Boolean) {
        muted = value
        if (value) stopTracker()
    }

    fun isMuted(): Boolean = muted

    @Synchronized
    fun setBgmEnabled(enabled: Boolean) {
        bgmEnabled = enabled
        if (!enabled) stopTracker()
    }

    @Synchronized
    fun suspend() {
        suspended = true
        stopTracker()
    }

    @Synchronized
    fun resume() {
        suspended = false
    }

    @Synchronized
    fun startTracker(level: Int) {
        val clamped = level.coerceIn(1, 3)
        val changed = activeLevel != clamped
        activeLevel = clamped
        customTrack = null
        if (muted || !bgmEnabled || suspended) return
        if (changed) stopTracker()
        if (bgmJob?.isActive == true) return
        launchTrackerLoop()
    }

    @Synchronized
    fun playCustomTrack(spec: GeneratedTrackSpec) {
        stopTracker()
        customTrack = normalizeTrackSpec(spec)
        if (!muted && bgmEnabled && !suspended) {
            launchTrackerLoop()
        }
    }

    /** Sanitizes externally generated track data and bounds work per playback step. */
    internal fun normalizeTrackSpec(spec: GeneratedTrackSpec): LevelTrackConfig {
        val fallback = LEVEL_TRACKS.getValue(1)
        val lead = spec.leadNotes.asSequence()
            .take(MAX_TRACK_STEPS)
            .map { if (it.isFinite()) it.coerceIn(0f, 8_000f) else 0f }
            .toList()
            .ifEmpty { fallback.lead }
        val bass = spec.bassNotes.asSequence()
            .take(MAX_TRACK_STEPS)
            .map { if (it.isFinite()) it.coerceIn(0f, 4_000f) else 0f }
            .toList()
            .ifEmpty { fallback.bass }
        val percussion = spec.percHits.asSequence()
            .take(MAX_TRACK_STEPS)
            .map { it.coerceIn(0, 2) }
            .toList()
            .ifEmpty { fallback.perc }

        return LevelTrackConfig(
            level = 1,
            title = spec.title.take(80).ifBlank { fallback.title },
            bpm = spec.bpm.coerceIn(40, 240),
            leadWave = when (spec.scale) {
                "phrygian" -> "sawtooth"
                "dorian" -> "square"
                else -> "triangle"
            },
            bassWave = "triangle",
            lead = lead,
            bass = bass,
            perc = percussion
        )
    }

    @Synchronized
    fun stopTracker() {
        bgmJob?.cancel()
        bgmJob = null
    }

    private fun launchTrackerLoop() {
        bgmStep = 0
        bgmJob = scope.launch {
            while (isActive) {
                if (muted || !bgmEnabled || suspended) break
                val stepStartedAtMs = SystemClock.elapsedRealtime()
                val track = customTrack ?: getTrackConfig(activeLevel)
                val idx = bgmStep % track.lead.size
                val nowMs = SystemClock.elapsedRealtime()
                val duck = if (nowMs < duckUntilMs) 0.35f else 1f
                val stepMs = maxOf(115L, ((60_000f / track.bpm) / 2f).toLong())
                val pcmDurationMs = trackerPcmDurationMs(stepMs)

                val leadFreq = track.lead[idx]
                val bassFreq = track.bass[idx % track.bass.size]
                val percCode = track.perc[idx % track.perc.size]
                if (voiceLimiter.tryAcquire()) {
                    try {
                        playMixedStep(leadFreq, track.leadWave, bassFreq, track.bassWave, percCode, duck, pcmDurationMs)
                    } finally {
                        voiceLimiter.release()
                    }
                }

                bgmStep = (bgmStep + 1) % track.lead.size
                val elapsedMs = SystemClock.elapsedRealtime() - stepStartedAtMs
                delay(trackerRemainingDelayMs(stepMs, elapsedMs))
            }
        }
    }

    /** Keeps generated PCM shorter than the tracker interval so setup/playback can fit. */
    internal fun trackerPcmDurationMs(stepMs: Long): Long =
        (stepMs - TRACKER_PCM_GUARD_MS).coerceIn(MIN_TRACKER_PCM_MS, MAX_TRACKER_PCM_MS)

    /** Uses monotonic elapsed time, including synthesis and AudioTrack setup, to avoid double-waiting. */
    internal fun trackerRemainingDelayMs(stepMs: Long, elapsedMs: Long): Long =
        (stepMs - elapsedMs).coerceAtLeast(0L)

    private suspend fun playMixedStep(
        leadFreq: Float,
        leadWave: String,
        bassFreq: Float,
        bassWave: String,
        percCode: Int,
        duck: Float,
        durationMs: Long
    ) {
        val durSec = durationMs / 1_000f
        val samples = (SAMPLE_RATE * durSec).toInt()
        val pcm = pcmScratch.acquire(samples)
        var leadPhase = 0f
        var bassPhase = 0f
        var kickPhase = 0f
        var hatPhase = 0f
        for (i in 0 until samples) {
            val t = i.toFloat() / samples
            val env = (1f - t) * (1f - t)
            var v = 0f
            if (leadFreq > 0f) {
                leadPhase += leadFreq / SAMPLE_RATE
                v += waveSample(leadWave, leadPhase) * 0.09f * env * duck
            }
            if (bassFreq > 0f) {
                bassPhase += bassFreq / SAMPLE_RATE
                v += waveSample(bassWave, bassPhase) * 0.10f * env * duck
            }
            if (percCode == 1 && t < 0.45f) {
                val f = 115f * (1f - t * 1.4f).coerceAtLeast(0.35f)
                kickPhase += f / SAMPLE_RATE
                v += waveSample("sine", kickPhase) * 0.11f * (1f - t * 2f).coerceAtLeast(0f) * duck
            } else if (percCode == 2 && t < 0.22f) {
                val f = 980f - 520f * t
                hatPhase += f / SAMPLE_RATE
                v += waveSample("triangle", hatPhase) * 0.05f * (1f - t * 4f).coerceAtLeast(0f) * duck
            }
            pcm[i] = (v.coerceIn(-0.95f, 0.95f) * Short.MAX_VALUE).toInt().toShort()
        }
        writePcmStatic(pcm, samples)
    }

    /** Clamps model/user supplied synthesis values before they reach the audio hot path. */
    internal fun normalizeSfxSpec(spec: GeneratedSfxSpec): GeneratedSfxSpec {
        fun bounded(value: Float, fallback: Float, min: Float, max: Float): Float =
            if (value.isFinite()) value.coerceIn(min, max) else fallback

        val safeWave = when (spec.wave) {
            "sine", "triangle", "square", "sawtooth" -> spec.wave
            else -> "sine"
        }
        return spec.copy(
            wave = safeWave,
            freqStart = bounded(spec.freqStart, 440f, 40f, 8_000f),
            freqEnd = bounded(spec.freqEnd, 440f, 35f, 8_000f),
            durationSec = bounded(spec.durationSec, 0.08f, 0.03f, 0.5f),
            volume = bounded(spec.volume, 0.15f, 0.05f, 0.35f)
        )
    }

    fun playCustomSfx(spec: GeneratedSfxSpec) {
        if (muted || suspended) return
        val safeSpec = normalizeSfxSpec(spec)
        launchVoice {
            playTone(
                startFreq = safeSpec.freqStart,
                endFreq = safeSpec.freqEnd,
                durationSec = safeSpec.durationSec,
                wave = safeSpec.wave,
                volume = safeSpec.volume
            )
        }
    }

    @Synchronized
    fun playSfx(kind: String, panOffsetX: Float = 0f) {
        if (muted || suspended) return
        val nowMs = SystemClock.elapsedRealtime()
        if (kind == "ui_hover") {
            if (nowMs - lastUiHoverMs < 70L) return
            lastUiHoverMs = nowMs
        }
        val isUi = kind.startsWith("ui_")
        if (!isUi && kind != "footstep") {
            duckUntilMs = nowMs + 240L
        }
        val jitter = if (isUi) 1f else 0.92f + Random.nextFloat() * 0.16f
        val atten = if (isUi) 1f else (1f - (kotlin.math.abs(panOffsetX) / 480f).coerceIn(0f, 1f) * 0.55f).coerceAtLeast(0.35f)

        launchVoice {
            when (kind) {
                "footstep" -> playTone(145f * jitter, 82f * jitter, 0.045f, "triangle", 0.09f * atten)
                "land" -> playTone(135f * jitter, 58f * jitter, 0.08f, "sine", 0.14f * atten)
                "jump" -> playTone(310f * jitter, 560f * jitter, 0.11f, "triangle", 0.18f * atten)
                "dash" -> playTone(540f * jitter, 210f * jitter, 0.12f, "triangle", 0.16f * atten)
                "attack" -> playTone(420f * jitter, 190f * jitter, 0.09f, "square", 0.14f * atten)
                "hit" -> playTone(190f * jitter, 85f * jitter, 0.11f, "sawtooth", 0.20f * atten)
                "parry" -> playTone(760f * jitter, 1180f * jitter, 0.16f, "triangle", 0.22f * atten)
                "potion" -> {
                    playTone(440f, 880f, 0.14f, "sine", 0.18f)
                    delay(50)
                    playTone(660f, 1180f, 0.13f, "triangle", 0.14f)
                }
                "coin" -> playTone(680f * jitter, 1020f * jitter, 0.10f, "sine", 0.18f * atten)
                "shard" -> playTone(520f * jitter, 1040f * jitter, 0.20f, "triangle", 0.22f * atten)
                "switch" -> playTone(380f * jitter, 620f * jitter, 0.14f, "square", 0.16f * atten)
                "gate" -> playTone(280f * jitter, 740f * jitter, 0.25f, "triangle", 0.22f * atten)
                "burst" -> playTone(220f * jitter, 880f * jitter, 0.24f, "sawtooth", 0.22f * atten)
                "hurt" -> playTone(170f * jitter, 75f * jitter, 0.16f, "sawtooth", 0.22f * atten)
                "boss_phase" -> {
                    playTone(130f, 260f, 0.24f, "sawtooth", 0.22f)
                    delay(70)
                    playTone(196f, 392f, 0.20f, "square", 0.14f)
                }
                "level_clear" -> {
                    playTone(392f, 523.25f, 0.13f, "triangle", 0.20f)
                    delay(90)
                    playTone(523.25f, 659.25f, 0.15f, "triangle", 0.20f)
                    delay(90)
                    playTone(659.25f, 783.99f, 0.20f, "triangle", 0.22f)
                }
                "victory" -> {
                    playTone(523.25f, 587.33f, 0.13f, "triangle", 0.22f)
                    delay(100)
                    playTone(659.25f, 783.99f, 0.14f, "triangle", 0.22f)
                    delay(100)
                    playTone(783.99f, 1046.5f, 0.26f, "triangle", 0.24f)
                }
                "gameover" -> {
                    playTone(293.66f, 220f, 0.16f, "sawtooth", 0.20f)
                    delay(130)
                    playTone(220f, 146.83f, 0.20f, "sawtooth", 0.20f)
                    delay(130)
                    playTone(146.83f, 88f, 0.28f, "triangle", 0.18f)
                }
                "ui_tab" -> playTone(480f, 680f, 0.05f, "triangle", 0.11f)
                "ui_toggle" -> playTone(420f, 620f, 0.045f, "sine", 0.11f)
                "ui_error" -> playTone(210f, 140f, 0.11f, "square", 0.13f)
                else -> playTone(620f, 440f, 0.04f, "sine", 0.11f)
            }
        }
    }

    private suspend fun playTone(
        startFreq: Float,
        endFreq: Float,
        durationSec: Float,
        wave: String,
        volume: Float
    ) {
        val count = (SAMPLE_RATE * durationSec).toInt().coerceAtLeast(256)
        val pcm = pcmScratch.acquire(count)
        var phase = 0f
        for (i in 0 until count) {
            val t = i.toFloat() / count
            val freq = startFreq + (endFreq - startFreq) * t
            phase += freq / SAMPLE_RATE
            val env = (1f - t) * (1f - t)
            val s = waveSample(wave, phase) * volume * env
            pcm[i] = (s.coerceIn(-0.95f, 0.95f) * Short.MAX_VALUE).toInt().toShort()
        }
        writePcmStatic(pcm, count)
    }

    private fun waveSample(wave: String, phase: Float): Float {
        val p = phase - kotlin.math.floor(phase)
        return when (wave) {
            "square" -> if (p < 0.5f) 0.85f else -0.85f
            "sawtooth" -> (2f * p - 1f) * 0.8f
            "triangle" -> 1f - 4f * kotlin.math.abs(p - 0.5f)
            else -> sin(p * 2f * PI.toFloat())
        }
    }

    /**
     * One-shot static track with deterministic ownership. The caller holds one
     * bounded voice slot for the entire PCM generation + playback lifecycle.
     */
    private suspend fun writePcmStatic(pcm: ShortArray, sampleCount: Int) {
        if (sampleCount !in 1..pcm.size) return
        var track: AudioTrack? = null
        try {
            val byteSize = sampleCount * 2
            val createdTrack = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(byteSize)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            track = createdTrack
            if (createdTrack.state != AudioTrack.STATE_INITIALIZED) return
            if (createdTrack.write(pcm, 0, sampleCount) != sampleCount) return
            createdTrack.play()
            delay((sampleCount * 1000L / SAMPLE_RATE) + 40L)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // AudioTrack can be unavailable after focus loss or on headless JVM.
        } finally {
            val ownedTrack = track
            if (ownedTrack != null) {
                try {
                    if (ownedTrack.state == AudioTrack.STATE_INITIALIZED &&
                        ownedTrack.playState == AudioTrack.PLAYSTATE_PLAYING
                    ) {
                        ownedTrack.stop()
                    }
                } catch (_: Exception) {
                    // Stop is best-effort during interruption and cancellation.
                } finally {
                    try {
                        ownedTrack.release()
                    } catch (_: Exception) {
                        // Release is attempted exactly once for every created track.
                    }
                }
            }
        }
    }

    private fun launchVoice(block: suspend () -> Unit) {
        if (!voiceLimiter.tryAcquire()) return
        scope.launch {
            try {
                block()
            } finally {
                voiceLimiter.release()
            }
        }
    }
}
