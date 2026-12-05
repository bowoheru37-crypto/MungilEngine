import React, { useState } from 'react';
import { Copy, Download, Play, Save, Trash2, Upload } from 'lucide-react';
import { packRleBytes, runMungilApiSummary, unpackRleBytes } from '../../engine/bytecodeVm';
import {
  API_REFERENCE_EXAMPLES,
  ENGINE_DOCS_SECTIONS,
  SANDBOX_SKUS,
  THIRD_PARTY_NOTICES_TEXT,
} from '../../engine/catalogs';
import { generatePlatformTargetSpec } from '../../engine/generators';
import { LANGUAGE_CODES } from '../../engine/models';
import { copyToClipboard, triggerFileDownload, useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStandaloneSnapshotHtml(params: {
  gameName: string;
  activeLevel: number;
  activeGenreId: string;
  capabilityTier: number | string;
  rendererBackend: string;
  entityCount: number;
  projectJson: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><title>${escapeHtml(params.gameName)}</title>
<style>body{background:#0b1221;color:#f8fafc;font-family:sans-serif;padding:24px;max-width:860px;margin:auto}pre{background:#020617;padding:16px;border-radius:12px;overflow:auto;font-size:12px}</style></head>
<body><h1>${escapeHtml(params.gameName)} — Mungil Unified Project Snapshot</h1>
<p>Level ${escapeHtml(params.activeLevel)} · Genre ${escapeHtml(params.activeGenreId)} · Capability Tier ${escapeHtml(params.capabilityTier)} · Backend ${escapeHtml(params.rendererBackend)} · Entities ${escapeHtml(params.entityCount)}</p>
<pre>${escapeHtml(params.projectJson)}</pre></body></html>`;
}

export const StudioServicesTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState('');

  return (
    <div className="space-y-4">
      {/* Offline Save Slots */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">Offline Save Slots (FNV-1a Checksum + v6.1 Migration)</h3>
        <div className="space-y-2">
          {state.saveSummaries.map((slot) => (
            <div key={slot.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold">
                  Slot {slot.id.toUpperCase()} · {slot.exists ? `${slot.gameTitle} (Lv.${slot.level})` : 'Empty'}
                </div>
                {slot.exists && (
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    HP {slot.hp} · Score {slot.score} · Coins {slot.coins} · {slot.updatedAt}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {slot.id !== 'auto' && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = store.saveProgress(slot.id);
                      store.showBanner(`Saved Slot ${slot.id} (${res.bytes} bytes)`);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] font-bold flex items-center gap-1"
                  >
                    <Save className="w-3 h-3" /> Save
                  </button>
                )}
                {slot.exists && (
                  <>
                    <button
                      type="button"
                      onClick={() => store.loadProgress(slot.id, true)}
                      className="px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--on-secondary)] font-bold flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" /> Load
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const raw = store.exportSave(slot.id);
                        if (raw) triggerFileDownload(`mungil_save_${slot.id}.json`, raw, 'application/json');
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-semibold"
                    >
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => store.deleteSave(slot.id)}
                      className="px-2 py-1 rounded-lg text-[var(--danger)] border border-[var(--danger)]/40"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 border-t border-[var(--border)] space-y-2">
          <p className="text-xs font-semibold">Import Save JSON (v6.1 or v7.0)</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='Paste JSON or {"version":"6.1.0","chapter":2,"hp":90,"coins":12}'
              className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => setImportStatus(store.importSaveJson(importText))}
              className="px-3 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1"
            >
              <Upload className="w-3.5 h-3.5" /> Import
            </button>
          </div>
          {importStatus && <p className="text-xs text-[var(--secondary)]">{importStatus}</p>}
        </div>
      </div>

      {/* Profile, Language & Telemetry */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">Local Profile, Telemetry &amp; Sandbox Store</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <label className="space-y-1">
            <span>Display Name</span>
            <input
              type="text"
              value={state.auth.displayName}
              onChange={(e) =>
                store.updateSettings((s) => ({ ...s, auth: { ...s.auth, displayName: e.target.value } }))
              }
              className="w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
            />
          </label>
          <label className="space-y-1">
            <span>Language</span>
            <select
              value={state.lang}
              onChange={(e) =>
                store.updateSettings((s) => ({ ...s, lang: e.target.value as typeof state.lang }))
              }
              className="w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
            >
              {LANGUAGE_CODES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="text-xs font-mono text-[var(--text-muted)] bg-[var(--surface-variant)]/50 rounded-xl p-2.5">
          Sessions: {state.analytics.sessions} · Deaths: {state.analytics.deaths} · Coins: {state.hud.coins} · Potions: {state.hud.potions}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {SANDBOX_SKUS.map((sku) => (
            <button
              key={sku.id}
              type="button"
              onClick={() => {
                store.addBonusCoinsPotions(sku.coins, sku.potions);
                store.showBanner(`Claimed ${sku.title} (Sandbox)`);
              }}
              className="text-left rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 p-2.5 text-xs hover:border-[var(--primary)]"
            >
              <div className="font-bold">{sku.title}</div>
              <div className="text-[11px] text-[var(--primary)]">{sku.price}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const StudioExportTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const [apiCmd, setApiCmd] = useState(API_REFERENCE_EXAMPLES[0][1]);
  const [apiResult, setApiResult] = useState(() => runMungilApiSummary(API_REFERENCE_EXAMPLES[0][1]));
  const [rleStatus, setRleStatus] = useState('');

  const projectJson = JSON.stringify(
    {
      engine: 'Mungil Engine V7 — Adaptive Hybrid Architecture',
      qolbuVersion: '13.0.0-final',
      gameName: state.gameName,
      level: state.activeLevel,
      genreId: state.activeGenreId,
      capabilityTier: state.capabilityReport.tier,
      rendererBackend: state.rendererBackend,
      styleId: state.styleId,
      renderMode: state.renderMode,
      physicsMode: state.physicsMode,
      weather: state.weather,
      sceneEntities: state.sceneEntities,
      eventRules: state.eventRules,
      provenanceRegistry: state.provenanceRegistry,
    },
    null,
    2
  );

  const apkPack = generatePlatformTargetSpec(707, 'apk', state.gameName);

  const buildStandaloneHtml = () =>
    buildStandaloneSnapshotHtml({
      gameName: state.gameName,
      activeLevel: state.activeLevel,
      activeGenreId: state.activeGenreId,
      capabilityTier: state.capabilityReport.tier,
      rendererBackend: state.rendererBackend,
      entityCount: state.sceneEntities.length,
      projectJson,
    });

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">Offline Export &amp; Build Packs</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => triggerFileDownload('mungil_project.json', projectJson, 'application/json')}
            className="min-h-11 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center justify-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Project JSON
          </button>
          <button
            type="button"
            onClick={() => {
              const packed = packRleBytes(projectJson);
              const roundtrip = unpackRleBytes(packed.bytes);
              setRleStatus(
                `MPAK7 Packed: ${packed.originalBytes} B → ${packed.packedBytes} B (${packed.ratioPct}%) · Roundtrip OK=${roundtrip === projectJson}`
              );
              triggerFileDownload('mungil_project.pak', packed.bytes, 'application/octet-stream');
            }}
            className="min-h-11 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] text-xs font-bold flex items-center justify-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> MPAK7 .pak
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload('mungil_summary.html', buildStandaloneHtml(), 'text/html')}
            className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-bold flex items-center justify-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Standalone HTML
          </button>
          <button
            type="button"
            onClick={async () => {
              await copyToClipboard(apkPack.configJson);
              store.showBanner('Copied Android APK Build Pack config!');
            }}
            className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-bold flex items-center justify-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" /> Copy APK Pack
          </button>
        </div>
        {rleStatus && <p className="text-xs font-mono text-[var(--secondary)]">{rleStatus}</p>}
        <pre className="text-[11px] font-mono bg-slate-950 text-sky-200 p-3 rounded-xl overflow-x-auto">
          {apkPack.configJson}
        </pre>
      </div>

      {/* MungilE API Reference Tester */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">MungilE API Reference &amp; Interactive Tester</h3>
        <div className="flex flex-wrap gap-1.5">
          {API_REFERENCE_EXAMPLES.map(([label, cmd]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setApiCmd(cmd);
                setApiResult(runMungilApiSummary(cmd));
              }}
              className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={apiCmd}
            onChange={(e) => setApiCmd(e.target.value)}
            className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-mono"
          />
          <button
            type="button"
            onClick={() => setApiResult(runMungilApiSummary(apiCmd))}
            className="px-3 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
          >
            Test API
          </button>
        </div>
        <p className="text-xs font-mono text-[var(--secondary)]">{apiResult}</p>
      </div>

      {/* Docs & Cleanroom Notices */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
        <h3 className="font-display font-bold text-base">Engine Docs &amp; Cleanroom Notices</h3>
        {ENGINE_DOCS_SECTIONS.map(([docTitle, docBody]) => (
          <div key={docTitle} className="rounded-xl bg-[var(--surface-variant)]/40 p-2.5 text-xs">
            <div className="font-bold text-[var(--primary)]">{docTitle}</div>
            <p className="text-[var(--text-muted)] mt-0.5">{docBody}</p>
          </div>
        ))}
        <pre className="text-[11px] text-[var(--text-muted)] whitespace-pre-wrap pt-1">{THIRD_PARTY_NOTICES_TEXT}</pre>
      </div>
    </div>
  );
};
