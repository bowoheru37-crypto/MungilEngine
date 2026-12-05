import { GeneratedSfxSpec, GeneratedTrackSpec } from './models';

export interface LevelTrackConfig {
  level: number;
  title: string;
  bpm: number;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  lead: number[];
  bass: number[];
  perc: number[];
}

export interface AudioPoolStats {
  activeVoices: number;
  maxVoices: number;
  droppedVoices: number;
  sampleRate: number;
  state: AudioContextState | 'uninitialized';
  compressorActive: boolean;
}

export const LEVEL_TRACKS: Record<number, LevelTrackConfig> = {
  1: {
    level: 1,
    title: 'Dawn Village Breeze',
    bpm: 118,
    leadWave: 'triangle',
    bassWave: 'sine',
    lead: [261.63, 329.63, 392, 523.25, 440, 392, 329.63, 293.66, 261.63, 329.63, 392, 440, 523.25, 440, 392, 329.63],
    bass: [130.81, 0, 130.81, 164.81, 196, 0, 146.83, 164.81, 130.81, 0, 174.61, 0, 196, 0, 146.83, 0],
    perc: [1, 0, 2, 0, 1, 0, 2, 1, 1, 0, 2, 0, 1, 2, 1, 2],
  },
  2: {
    level: 2,
    title: 'Storm Bridge Pulse',
    bpm: 136,
    leadWave: 'square',
    bassWave: 'triangle',
    lead: [220, 261.63, 329.63, 440, 392, 349.23, 329.63, 293.66, 220, 293.66, 349.23, 440, 493.88, 440, 392, 329.63],
    bass: [110, 110, 0, 146.83, 164.81, 0, 130.81, 146.83, 110, 110, 0, 174.61, 196, 0, 164.81, 146.83],
    perc: [1, 2, 1, 2, 1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 1],
  },
  3: {
    level: 3,
    title: 'Menara Kala — Three Shadows',
    bpm: 150,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    lead: [196, 207.65, 293.66, 392, 369.99, 311.13, 293.66, 233.08, 196, 261.63, 311.13, 392, 466.16, 415.3, 392, 293.66],
    bass: [98, 98, 130.81, 98, 116.54, 98, 146.83, 130.81, 98, 98, 155.56, 130.81, 146.83, 116.54, 98, 87.31],
    perc: [1, 2, 1, 1, 1, 2, 1, 2, 1, 2, 1, 1, 1, 2, 1, 2],
  },
};

class WebSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private muted = false;
  private bgmEnabled = true;
  private suspended = false;
  private activeLevel = 1;
  private customTrack: LevelTrackConfig | null = null;
  private trackerTimer: number | null = null;
  private bgmStep = 0;
  private duckUntilMs = 0;
  private lastUiHoverMs = 0;
  private activeVoices = 0;
  private droppedVoices = 0;
  private readonly maxVoices = 16;
  private lifecycleBound = false;

  private bindVisibilityLifecycle(): void {
    if (this.lifecycleBound || typeof document === 'undefined') return;
    this.lifecycleBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.suspend();
      } else if (!this.muted) {
        this.resume();
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.suspended || typeof window === 'undefined') return null;
    this.bindVisibilityLifecycle();
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.88, this.ctx.currentTime);
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-16, this.ctx.currentTime);
          comp.knee.setValueAtTime(18, this.ctx.currentTime);
          comp.ratio.setValueAtTime(6, this.ctx.currentTime);
          comp.attack.setValueAtTime(0.005, this.ctx.currentTime);
          comp.release.setValueAtTime(0.14, this.ctx.currentTime);
          this.masterGain.connect(comp);
          comp.connect(this.ctx.destination);
          this.masterCompressor = comp;
        } else {
          this.masterGain.connect(this.ctx.destination);
        }
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getAudioStats(): AudioPoolStats {
    return {
      activeVoices: this.activeVoices,
      maxVoices: this.maxVoices,
      droppedVoices: this.droppedVoices,
      sampleRate: this.ctx?.sampleRate ?? 48000,
      state: this.ctx?.state ?? 'uninitialized',
      compressorActive: Boolean(this.masterCompressor),
    };
  }

  getTrackConfig(level: number): LevelTrackConfig {
    return LEVEL_TRACKS[Math.min(3, Math.max(1, level))] ?? LEVEL_TRACKS[1];
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(value ? 0 : 0.88, this.ctx.currentTime, 0.015);
    }
    if (value) {
      this.stopTracker();
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    }
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (!enabled) this.stopTracker();
  }

  suspend(): void {
    this.suspended = true;
    this.stopTracker();
    try {
      this.ctx?.suspend();
    } catch {
      // ignore
    }
  }

  resume(): void {
    this.suspended = false;
    try {
      if (!this.muted) this.ctx?.resume();
    } catch {
      // ignore
    }
  }

  dispose(): void {
    this.stopTracker();
    this.activeVoices = 0;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    if (this.ctx) {
      try {
        this.masterGain?.disconnect();
        this.masterCompressor?.disconnect();
        this.ctx.close().catch(() => {});
      } catch {
        // ignore
      }
      this.ctx = null;
      this.masterGain = null;
      this.masterCompressor = null;
    }
  }

  startTracker(level: number): void {
    const clamped = Math.min(3, Math.max(1, level));
    const changed = this.activeLevel !== clamped;
    this.activeLevel = clamped;
    this.customTrack = null;
    if (this.muted || !this.bgmEnabled || this.suspended) return;
    if (changed) this.stopTracker();
    if (this.trackerTimer !== null) return;
    this.launchTrackerLoop();
  }

  playCustomTrack(spec: GeneratedTrackSpec): void {
    this.stopTracker();
    this.customTrack = {
      level: 1,
      title: spec.title,
      bpm: spec.bpm,
      leadWave: spec.scale === 'phrygian' ? 'sawtooth' : spec.scale === 'dorian' ? 'square' : 'triangle',
      bassWave: 'triangle',
      lead: spec.leadNotes,
      bass: spec.bassNotes,
      perc: spec.percHits,
    };
    if (!this.muted && this.bgmEnabled && !this.suspended) {
      this.launchTrackerLoop();
    }
  }

  stopTracker(): void {
    if (this.trackerTimer !== null) {
      window.clearInterval(this.trackerTimer);
      this.trackerTimer = null;
    }
  }

  private launchTrackerLoop(): void {
    this.bgmStep = 0;
    const track = this.customTrack ?? this.getTrackConfig(this.activeLevel);
    const stepMs = Math.max(115, Math.round(60000 / track.bpm / 2));
    this.trackerTimer = window.setInterval(() => {
      if (this.muted || !this.bgmEnabled || this.suspended) {
        this.stopTracker();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      const active = this.customTrack ?? this.getTrackConfig(this.activeLevel);
      const idx = this.bgmStep % active.lead.length;
      const duck = Date.now() < this.duckUntilMs ? 0.35 : 1;
      const leadFreq = active.lead[idx] ?? 0;
      const bassFreq = active.bass[idx % active.bass.length] ?? 0;
      const percCode = active.perc[idx % active.perc.length] ?? 0;
      if (leadFreq > 0) this.playTone(leadFreq, leadFreq, 0.14, active.leadWave, 0.06 * duck);
      if (bassFreq > 0) this.playTone(bassFreq, bassFreq, 0.15, active.bassWave, 0.07 * duck);
      if (percCode === 1) this.playTone(115, 48, 0.08, 'sine', 0.08 * duck);
      else if (percCode === 2) this.playTone(980, 460, 0.04, 'triangle', 0.03 * duck);
      this.bgmStep = (this.bgmStep + 1) % active.lead.length;
    }, stepMs);
  }

  playCustomSfx(spec: GeneratedSfxSpec): void {
    if (this.muted || this.suspended) return;
    this.playTone(
      Math.max(40, spec.freqStart),
      Math.max(35, spec.freqEnd),
      Math.min(0.5, Math.max(0.03, spec.durationSec)),
      spec.wave,
      Math.min(0.35, Math.max(0.05, spec.volume))
    );
  }

  playSfx(kind: string, panOffsetX = 0): void {
    if (this.muted || this.suspended) return;
    const nowMs = Date.now();
    if (kind === 'ui_hover') {
      if (nowMs - this.lastUiHoverMs < 70) return;
      this.lastUiHoverMs = nowMs;
    }
    const isUi = kind.startsWith('ui_');
    if (!isUi && kind !== 'footstep') {
      this.duckUntilMs = nowMs + 240;
    }
    const jitter = isUi ? 1 : 0.92 + Math.random() * 0.16;
    const atten = isUi ? 1 : Math.max(0.35, 1 - Math.min(1, Math.abs(panOffsetX) / 480) * 0.55);
    const pan = isUi ? 0 : Math.min(1, Math.max(-1, panOffsetX / 360));

    switch (kind) {
      case 'footstep': this.playTone(145 * jitter, 82 * jitter, 0.045, 'triangle', 0.07 * atten, pan); break;
      case 'land': this.playTone(135 * jitter, 58 * jitter, 0.08, 'sine', 0.11 * atten, pan); break;
      case 'jump': this.playTone(310 * jitter, 560 * jitter, 0.11, 'triangle', 0.15 * atten, pan); break;
      case 'dash': this.playTone(540 * jitter, 210 * jitter, 0.12, 'triangle', 0.13 * atten, pan); break;
      case 'attack': this.playTone(420 * jitter, 190 * jitter, 0.09, 'square', 0.11 * atten, pan); break;
      case 'hit': this.playTone(190 * jitter, 85 * jitter, 0.11, 'sawtooth', 0.16 * atten, pan); break;
      case 'parry': this.playTone(760 * jitter, 1180 * jitter, 0.16, 'triangle', 0.18 * atten, pan); break;
      case 'potion':
        this.playTone(440, 880, 0.14, 'sine', 0.14, 0, 0);
        this.playTone(660, 1180, 0.13, 'triangle', 0.12, 0, 0.05);
        break;
      case 'coin': this.playTone(680 * jitter, 1020 * jitter, 0.10, 'sine', 0.14 * atten, pan); break;
      case 'shard': this.playTone(520 * jitter, 1040 * jitter, 0.20, 'triangle', 0.18 * atten, pan); break;
      case 'switch': this.playTone(380 * jitter, 620 * jitter, 0.14, 'square', 0.13 * atten, pan); break;
      case 'gate': this.playTone(280 * jitter, 740 * jitter, 0.25, 'triangle', 0.18 * atten, pan); break;
      case 'burst': this.playTone(220 * jitter, 880 * jitter, 0.24, 'sawtooth', 0.18 * atten, pan); break;
      case 'hurt': this.playTone(170 * jitter, 75 * jitter, 0.16, 'sawtooth', 0.18 * atten, pan); break;
      case 'boss_phase':
        this.playTone(130, 260, 0.24, 'sawtooth', 0.18, 0, 0);
        this.playTone(196, 392, 0.20, 'square', 0.12, 0, 0.07);
        break;
      case 'level_clear':
        this.playTone(392, 523.25, 0.13, 'triangle', 0.16, 0, 0);
        this.playTone(523.25, 659.25, 0.15, 'triangle', 0.16, 0, 0.09);
        this.playTone(659.25, 783.99, 0.20, 'triangle', 0.18, 0, 0.18);
        break;
      case 'victory':
        this.playTone(523.25, 587.33, 0.13, 'triangle', 0.18, 0, 0);
        this.playTone(659.25, 783.99, 0.14, 'triangle', 0.18, 0, 0.10);
        this.playTone(783.99, 1046.5, 0.26, 'triangle', 0.20, 0, 0.20);
        break;
      case 'gameover':
        this.playTone(293.66, 220, 0.16, 'sawtooth', 0.16, 0, 0);
        this.playTone(220, 146.83, 0.20, 'sawtooth', 0.16, 0, 0.13);
        this.playTone(146.83, 88, 0.28, 'triangle', 0.15, 0, 0.26);
        break;
      case 'ui_tab': this.playTone(480, 680, 0.05, 'triangle', 0.09); break;
      case 'ui_toggle': this.playTone(420, 620, 0.045, 'sine', 0.09); break;
      case 'ui_error': this.playTone(210, 140, 0.11, 'square', 0.11); break;
      default: this.playTone(620, 440, 0.04, 'sine', 0.09); break;
    }
  }

  speakText(text: string, langCode = 'id', pitch = 1, rate = 1): void {
    if (this.muted || this.suspended || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang =
        langCode === 'id'
          ? 'id-ID'
          : langCode === 'ja'
          ? 'ja-JP'
          : langCode === 'ko'
          ? 'ko-KR'
          : langCode === 'es'
          ? 'es-ES'
          : 'en-US';
      utter.pitch = Math.min(1.6, Math.max(0.6, pitch));
      utter.rate = Math.min(1.6, Math.max(0.6, rate));
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis restrictions
    }
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    wave: OscillatorType,
    volume: number,
    pan = 0,
    delaySec = 0
  ): void {
    if (this.activeVoices >= this.maxVoices) {
      this.droppedVoices += 1;
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    try {
      this.activeVoices += 1;
      const startTime = ctx.currentTime + Math.max(0, delaySec);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      let panner: StereoPannerNode | null = null;

      osc.type = wave;
      osc.frequency.setValueAtTime(Math.max(30, startFreq), startTime);
      osc.frequency.linearRampToValueAtTime(Math.max(30, endFreq), startTime + durationSec);

      gain.gain.setValueAtTime(Math.max(0.001, volume), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec);

      if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(pan, startTime);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(this.masterGain);
      } else {
        osc.connect(gain);
        gain.connect(this.masterGain);
      }

      osc.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
        try {
          osc.disconnect();
          gain.disconnect();
          panner?.disconnect();
        } catch {
          // ignore cleanup errors
        }
      };
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.01);
    } catch {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }
  }
}

export const soundEngine = new WebSoundEngine();
