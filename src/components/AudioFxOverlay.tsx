import React, { useMemo } from 'react';
import { RotateCcw, SlidersHorizontal, Volume2, X } from 'lucide-react';
import {
  AUDIO_FX_MAX_REVERB_DECAY_SEC,
  AUDIO_FX_MAX_REVERB_WET,
  AUDIO_FX_PRESETS,
  buildEqSvgPath,
  computeAudioEqResponseCurve,
  type AudioFxConfig,
  type AudioFxPresetId,
} from '../engine/audioEqualizer';

export type AudioFxTestSoundKind = 'shard' | 'hit' | 'jump';

interface AudioFxOverlayProps {
  config: AudioFxConfig;
  isMuted: boolean;
  onUpdateConfig: (updater: (prev: AudioFxConfig) => AudioFxConfig) => void;
  onSelectPreset: (presetId: AudioFxPresetId) => void;
  onTestSfx: (kind: AudioFxTestSoundKind) => void;
  onReset: () => void;
  onClose: () => void;
}

const PRESET_ORDER: readonly AudioFxPresetId[] = [
  'balanced',
  'warm_cave',
  'crisp_arcade',
  'deep_dungeon',
  'flat',
];

function formatGainDb(val: number): string {
  return `${val > 0 ? '+' : ''}${val.toFixed(1)} dB`;
}

function formatFreqHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
}

export function AudioFxOverlay({
  config,
  isMuted,
  onUpdateConfig,
  onSelectPreset,
  onTestSfx,
  onReset,
  onClose,
}: AudioFxOverlayProps) {
  const curve = useMemo(() => computeAudioEqResponseCurve(config, 48000), [config]);
  const svgPaths = useMemo(() => buildEqSvgPath(curve, 280, 84), [curve]);

  return (
    <div
      id="sandbox-audio-fx-overlay"
      data-testid="sandbox-audio-fx-overlay"
      onPointerDown={(e) => e.stopPropagation()}
      className="w-[312px] sm:w-[364px] max-w-[calc(100vw-20px)] max-h-[calc(100dvh-12rem)] overflow-y-auto rounded-2xl bg-[#0b1520]/94 border border-slate-700/85 p-3 shadow-2xl text-slate-100"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-cyan-400 shrink-0" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-white whitespace-nowrap">
            Audio EQ &amp; Reverb
          </h2>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums truncate">
            {config.reverbDecaySec.toFixed(2)}s
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-pressed={config.enabled}
            onClick={() => onUpdateConfig((prev) => ({ ...prev, enabled: !prev.enabled, preset: 'custom' }))}
            className={`min-h-8 rounded-lg px-2.5 text-[11px] font-bold cursor-pointer whitespace-nowrap ${
              config.enabled
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-800 text-slate-300 border border-slate-700'
            }`}
          >
            {config.enabled ? 'On' : 'Bypassed'}
          </button>
          <button
            type="button"
            aria-label="Close Audio Equalizer"
            onClick={onClose}
            className="min-h-8 min-w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Presets */}
      <div className="mt-2.5 flex flex-wrap gap-1" role="group" aria-label="Equalizer acoustic preset">
        {PRESET_ORDER.map((presetId) => {
          const meta = AUDIO_FX_PRESETS[presetId];
          const active = config.preset === presetId;
          return (
            <button
              key={presetId}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectPreset(presetId)}
              className={`min-h-8 rounded-lg px-2 text-[11px] font-semibold border transition whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                  : 'bg-[#081018] text-slate-300 border-slate-700 hover:border-slate-500'
              }`}
            >
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* Live Frequency Response Curve */}
      <div className="mt-2.5 rounded-xl bg-[#070e17] border border-slate-800/90 p-2">
        <svg
          data-testid="audio-eq-curve"
          viewBox="0 0 280 84"
          className="w-full h-[84px] overflow-visible"
          role="img"
          aria-label="Equalizer frequency response curve"
        >
          <defs>
            <linearGradient id="eqCurveFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {/* Grid reference lines: +8dB, 0dB, -8dB */}
          <line x1="0" y1="21" x2="280" y2="21" stroke="rgba(148,163,184,0.14)" strokeWidth="1" strokeDasharray="3 3" />
          <line x1="0" y1={svgPaths.zeroY} x2="280" y2={svgPaths.zeroY} stroke="rgba(148,163,184,0.28)" strokeWidth="1" />
          <line x1="0" y1="63" x2="280" y2="63" stroke="rgba(148,163,184,0.14)" strokeWidth="1" strokeDasharray="3 3" />
          <path d={svgPaths.areaPath} fill="url(#eqCurveFill)" />
          <path
            d={svgPaths.linePath}
            fill="none"
            stroke={config.enabled ? '#22d3ee' : '#64748b'}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
          <span>60 Hz</span>
          <span>1 kHz</span>
          <span>LP {formatFreqHz(config.lowpassHz)}</span>
        </div>
      </div>

      {/* 3-Band EQ + Lowpass Sliders */}
      <div className="mt-2.5 space-y-2 text-[11px]">
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>Low Shelf</span>
              <span className="font-mono tabular-nums text-cyan-300">
                {formatGainDb(config.lowGainDb)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Low Shelf Gain dB"
              min={-12}
              max={12}
              step={0.5}
              value={config.lowGainDb}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  lowGainDb: Number(e.target.value),
                }))
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>Low Cutoff</span>
              <span className="font-mono tabular-nums text-slate-300">
                {config.lowFreqHz} Hz
              </span>
            </div>
            <input
              type="range"
              aria-label="Low Shelf Frequency Hz"
              min={60}
              max={400}
              step={10}
              value={config.lowFreqHz}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  lowFreqHz: Number(e.target.value),
                }))
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>Mid Peak</span>
              <span className="font-mono tabular-nums text-cyan-300">
                {formatGainDb(config.midGainDb)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Mid Band Gain dB"
              min={-12}
              max={12}
              step={0.5}
              value={config.midGainDb}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  midGainDb: Number(e.target.value),
                }))
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>Mid Freq / Q</span>
              <span className="font-mono tabular-nums text-slate-300">
                {formatFreqHz(config.midFreqHz)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Mid Band Center Frequency Hz"
              min={350}
              max={4500}
              step={50}
              value={config.midFreqHz}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  midFreqHz: Number(e.target.value),
                }))
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>High Shelf</span>
              <span className="font-mono tabular-nums text-cyan-300">
                {formatGainDb(config.highGainDb)}
              </span>
            </div>
            <input
              type="range"
              aria-label="High Shelf Gain dB"
              min={-12}
              max={12}
              step={0.5}
              value={config.highGainDb}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  highGainDb: Number(e.target.value),
                }))
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>Low-Pass Filter</span>
              <span className="font-mono tabular-nums text-amber-300">
                {formatFreqHz(config.lowpassHz)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Low-Pass Filter Cutoff Hz"
              min={1200}
              max={16000}
              step={200}
              value={config.lowpassHz}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  lowpassHz: Number(e.target.value),
                }))
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>Reverb Decay</span>
              <span className="font-mono tabular-nums text-amber-300">
                {config.reverbDecaySec.toFixed(2)}s
              </span>
            </div>
            <input
              type="range"
              aria-label="Reverb Decay Seconds"
              min={0.05}
              max={AUDIO_FX_MAX_REVERB_DECAY_SEC}
              step={0.05}
              value={config.reverbDecaySec}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  reverbDecaySec: Number(e.target.value),
                }))
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-slate-300 mb-0.5">
              <span>Reverb Mix</span>
              <span className="font-mono tabular-nums text-amber-300">
                {Math.round(config.reverbWetMix * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Reverb Wet Mix Percent"
              min={0}
              max={AUDIO_FX_MAX_REVERB_WET}
              step={0.02}
              value={config.reverbWetMix}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  preset: 'custom',
                  reverbWetMix: Number(e.target.value),
                }))
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
          </label>
        </div>

        <label className="block">
          <div className="flex justify-between text-slate-300 mb-0.5">
            <span>Mid Filter Resonance (Q)</span>
            <span className="font-mono tabular-nums text-slate-300">
              {config.midQ.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            aria-label="Mid Filter Resonance Q"
            min={0.4}
            max={4.5}
            step={0.1}
            value={config.midQ}
            onChange={(e) =>
              onUpdateConfig((prev) => ({
                ...prev,
                preset: 'custom',
                midQ: Number(e.target.value),
              }))
            }
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </label>
      </div>

      {/* Preview Triggers + Reset */}
      <div className="mt-3 flex items-center gap-1.5 pt-2 border-t border-slate-800">
        <button
          type="button"
          onClick={() => onTestSfx('shard')}
          className="min-h-9 flex-1 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5 shrink-0" />
          <span>Shard</span>
        </button>
        <button
          type="button"
          onClick={() => onTestSfx('hit')}
          className="min-h-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
        >
          Hit
        </button>
        <button
          type="button"
          onClick={() => onTestSfx('jump')}
          className="min-h-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
        >
          Jump
        </button>
        <button
          type="button"
          onClick={onReset}
          aria-label="Reset equalizer to Balanced"
          className="min-h-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 text-xs font-semibold text-slate-200 flex items-center gap-1 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>Reset</span>
        </button>
      </div>
      {isMuted && (
        <p className="mt-2 text-[11px] text-amber-300">
          Audio is currently muted. Preview buttons unmute and audition EQ filters.
        </p>
      )}
    </div>
  );
}

export default AudioFxOverlay;
