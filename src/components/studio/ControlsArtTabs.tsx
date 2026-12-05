import React, { useEffect, useRef } from 'react';
import { drawBowoCharacter, drawGroundTile, drawMode7Horizon } from '../../canvas/gameRenderer';
import { ART_STYLE_SPECS, getStyleSpec } from '../../engine/artStyles';
import {
  DEFAULT_STYLE_OVERRIDES,
  DEFAULT_TOUCH_CONFIG,
  LANGUAGE_CODES,
  LUT_PRESETS,
} from '../../engine/models';
import { soundEngine } from '../../engine/soundEngine';
import { useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

export const StudioControlsTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const tc = state.touchConfig;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base">Touch Controls &amp; Virtual Joystick</h3>
          <button
            type="button"
            onClick={() => store.updateSettings((s) => ({ ...s, touchConfig: { ...DEFAULT_TOUCH_CONFIG } }))}
            className="px-3 py-1 rounded-lg text-xs border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            Reset Default
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['left', 'right'] as const).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() =>
                store.updateSettings((s) => ({ ...s, touchConfig: { ...s.touchConfig, joystickSide: side } }))
              }
              className={`min-h-10 rounded-xl text-xs font-bold border ${
                tc.joystickSide === side
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                  : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              Joystick: {side.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span>Joystick Diameter ({tc.joystickDiameter}px)</span>
            <input
              type="range"
              min={88}
              max={156}
              value={tc.joystickDiameter}
              onChange={(e) =>
                store.updateSettings((s) => ({
                  ...s,
                  touchConfig: { ...s.touchConfig, joystickDiameter: Number(e.target.value) },
                }))
              }
              className="w-full accent-[var(--primary)]"
            />
          </label>
          <label className="space-y-1">
            <span>Action Button Size ({tc.buttonSize}px ≥ 48px)</span>
            <input
              type="range"
              min={48}
              max={76}
              value={tc.buttonSize}
              onChange={(e) =>
                store.updateSettings((s) => ({
                  ...s,
                  touchConfig: { ...s.touchConfig, buttonSize: Number(e.target.value) },
                }))
              }
              className="w-full accent-[var(--primary)]"
            />
          </label>
          <label className="space-y-1">
            <span>Overlay Opacity ({Math.round(tc.opacity * 100)}%)</span>
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.05}
              value={tc.opacity}
              onChange={(e) =>
                store.updateSettings((s) => ({
                  ...s,
                  touchConfig: { ...s.touchConfig, opacity: Number(e.target.value) },
                }))
              }
              className="w-full accent-[var(--primary)]"
            />
          </label>
          <label className="space-y-1">
            <span>Stick Deadzone ({tc.deadzone.toFixed(2)})</span>
            <input
              type="range"
              min={0.05}
              max={0.35}
              step={0.01}
              value={tc.deadzone}
              onChange={(e) =>
                store.updateSettings((s) => ({
                  ...s,
                  touchConfig: { ...s.touchConfig, deadzone: Number(e.target.value) },
                }))
              }
              className="w-full accent-[var(--primary)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-3 py-2 text-xs">
            <span>Show Button Labels</span>
            <input
              type="checkbox"
              checked={tc.showLabels}
              onChange={(e) =>
                store.updateSettings((s) => ({ ...s, touchConfig: { ...s.touchConfig, showLabels: e.target.checked } }))
              }
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-3 py-2 text-xs">
            <span>Haptic Feedback</span>
            <input
              type="checkbox"
              checked={tc.haptics}
              onChange={(e) =>
                store.updateSettings((s) => ({ ...s, touchConfig: { ...s.touchConfig, haptics: e.target.checked } }))
              }
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
        </div>
      </div>

      {/* Accessibility & Theme */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">Accessibility &amp; Display</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-3 py-2 text-xs">
            <span>Dark Theme</span>
            <input
              type="checkbox"
              checked={state.darkTheme}
              onChange={(e) => store.updateSettings((s) => ({ ...s, darkTheme: e.target.checked }))}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-3 py-2 text-xs">
            <span>High Contrast</span>
            <input
              type="checkbox"
              checked={state.highContrast}
              onChange={(e) => store.updateSettings((s) => ({ ...s, highContrast: e.target.checked }))}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-3 py-2 text-xs">
            <span>Reduce Shake</span>
            <input
              type="checkbox"
              checked={state.reduceShake}
              onChange={(e) => store.updateSettings((s) => ({ ...s, reduceShake: e.target.checked }))}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {LANGUAGE_CODES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => store.updateSettings((s) => ({ ...s, lang: l.code }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                state.lang === l.code
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                  : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const StudioArtTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const style = getStyleSpec(state.styleId, state.customPalettes);
  const ov = state.styleOverrides;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let t = 0;
    const draw = () => {
      t += 0.04;
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = style.palette[0];
          ctx.fillRect(0, 0, c.width, c.height);
          drawMode7Horizon(ctx, c.width, c.height * 0.45, c.height * 0.78, t * 35, style, state.activeLevel, ov);
          drawGroundTile(ctx, 0, c.height * 0.78, c.width, c.height * 0.22, style, state.activeLevel, ov);
          drawBowoCharacter(ctx, c.width * 0.5, c.height * 0.62, 32, style, 'walk', 1, t, true, Math.sin(t) * 0.4, -0.2, ov, state.customCharacter);
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [style, ov, state.activeLevel, state.customCharacter]);

  return (
    <div className="space-y-4">
      {/* Live Preview */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-base">{style.name}</h3>
            <p className="text-xs text-[var(--text-muted)]">{style.shaderHint}</p>
          </div>
          <button
            type="button"
            onClick={() => store.updateSettings((s) => ({ ...s, styleOverrides: { ...DEFAULT_STYLE_OVERRIDES } }))}
            className="px-2.5 py-1 rounded-lg text-xs border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            Reset Overrides
          </button>
        </div>
        <canvas ref={canvasRef} width={540} height={180} className="w-full h-44 rounded-xl border border-[var(--border)]" />

        {/* 10-Color Editable Palette */}
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-1">
          {style.palette.map((hex, idx) => (
            <label key={idx} className="flex flex-col items-center gap-1 cursor-pointer">
              <input
                type="color"
                value={hex.length === 7 ? hex : '#38bdf8'}
                onChange={(e) => {
                  const nextPal = [...style.palette];
                  nextPal[idx] = e.target.value;
                  store.updateSettings((s) => ({
                    ...s,
                    customPalettes: { ...s.customPalettes, [state.styleId]: nextPal },
                  }));
                }}
                className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
              />
              <span className="text-[9px] font-mono text-[var(--text-muted)]">{hex}</span>
            </label>
          ))}
        </div>

        {/* LUT Presets */}
        <div className="space-y-1.5">
          <p className="text-xs text-[var(--text-muted)]">256x16 LUT Color Grading</p>
          <div className="flex flex-wrap gap-1.5">
            {LUT_PRESETS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() =>
                  store.updateSettings((s) => ({ ...s, styleOverrides: { ...s.styleOverrides, lutPreset: l.id } }))
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  ov.lutPreset === l.id
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                    : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {/* Shader Toggles & Sliders */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          {(
            [
              ['outline', 'Outline'],
              ['sdfOutline', 'SDF Contour'],
              ['shadow', 'Blob Shadow'],
              ['glow', 'Bloom Glow'],
              ['scanline', 'CRT Scanline'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-2.5 py-2">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={ov[key]}
                onChange={(e) =>
                  store.updateSettings((s) => ({ ...s, styleOverrides: { ...s.styleOverrides, [key]: e.target.checked } }))
                }
                className="w-4 h-4 accent-[var(--primary)]"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span>Stroke ({ov.strokeWidth.toFixed(1)}px)</span>
            <input
              type="range"
              min={1}
              max={4}
              step={0.2}
              value={ov.strokeWidth}
              onChange={(e) =>
                store.updateSettings((s) => ({
                  ...s,
                  styleOverrides: { ...s.styleOverrides, strokeWidth: Number(e.target.value) },
                }))
              }
              className="w-full accent-[var(--primary)]"
            />
          </label>
          <label className="space-y-1">
            <span>Brightness ({ov.brightness.toFixed(2)})</span>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={ov.brightness}
              onChange={(e) =>
                store.updateSettings((s) => ({
                  ...s,
                  styleOverrides: { ...s.styleOverrides, brightness: Number(e.target.value) },
                }))
              }
              className="w-full accent-[var(--primary)]"
            />
          </label>
          <label className="space-y-1">
            <span>Contrast ({ov.contrast.toFixed(2)})</span>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={ov.contrast}
              onChange={(e) =>
                store.updateSettings((s) => ({
                  ...s,
                  styleOverrides: { ...s.styleOverrides, contrast: Number(e.target.value) },
                }))
              }
              className="w-full accent-[var(--primary)]"
            />
          </label>
        </div>
      </div>

      {/* 12 Art Style Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {ART_STYLE_SPECS.map((sItem) => {
          const active = state.styleId === sItem.id;
          return (
            <button
              key={sItem.id}
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_toggle');
                store.updateSettings((s) => ({ ...s, styleId: sItem.id }));
              }}
              className={`text-left rounded-xl border p-3 space-y-1.5 transition ${
                active ? 'border-[var(--primary)] bg-[var(--primary)]/15' : 'border-[var(--border)] bg-[var(--surface)]'
              }`}
            >
              <div className="font-display font-bold text-sm">{sItem.name}</div>
              <p className="text-[11px] text-[var(--text-muted)]">{sItem.subtitle}</p>
              <div className="flex gap-1 pt-1">
                {sItem.palette.slice(0, 6).map((c, idx) => (
                  <span key={idx} style={{ backgroundColor: c }} className="w-4 h-4 rounded-sm border border-black/30" />
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
