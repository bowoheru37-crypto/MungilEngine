import React, { useState } from 'react';
import { Copy, Download, Play, Plus, Trash2 } from 'lucide-react';
import { buildAgentSkillPack, exportFullAgentBundleJson, getInstallCommandSnippet } from '../../engine/aiMcpAgent';
import { getStyleSpec, run25ValidatorChecks } from '../../engine/artStyles';
import { compileBytecode, generateSeedWorld, runBytecodeVm } from '../../engine/bytecodeVm';
import { REPO_CREDITS } from '../../engine/catalogs';
import { EventRuleSpec, createUniqueId } from '../../engine/models';
import { HARDENED_RULES_9 } from '../../engine/qolbuCore';
import { copyToClipboard, triggerFileDownload, useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

export const StudioLabTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const style = getStyleSpec(state.styleId, state.customPalettes);

  const [source, setSource] = useState('SET 10\nADD 5\nSAY 42\nSPAWN 2\nEND');
  const [vmOutput, setVmOutput] = useState<string>('Ready. Click Compile & Run.');
  const [seedInput, setSeedInput] = useState(2026);
  const [seedWorld, setSeedWorld] = useState(() => generateSeedWorld(2026));

  const [newCond, setNewCond] = useState('shard_collect');
  const [newAct, setNewAct] = useState('score_100');

  const compiled = compileBytecode(source);
  const checks = run25ValidatorChecks({
    gameName: state.gameName,
    buttonSize: state.touchConfig.buttonSize,
    entityCount: state.sceneEntities.length,
    drawCalls: state.hud.drawCalls,
    heapMb: state.hud.heapMb,
    style,
    hasEventRule: state.eventRules.some((r) => r.enabled),
    bytecodeValid: compiled.errors.length === 0,
    saveSizeBytes: 1200,
    level: state.activeLevel,
  });

  const handleRunVm = () => {
    const c = compileBytecode(source);
    if (c.errors.length > 0) {
      setVmOutput(`Errors:\n${c.errors.join('\n')}`);
      return;
    }
    const res = runBytecodeVm(c.instructions);
    setVmOutput(
      `Halted=${res.halted} Steps=${res.steps} R0=${res.registers[0]} R1=${res.registers[1]} R2=${res.registers[2]}\n` +
        `Words: [${c.instructions.map((w) => '0x' + w.toString(16).padStart(4, '0')).join(', ')}]\n` +
        res.log.join('\n')
    );
  };

  return (
    <div className="space-y-4">
      {/* 16-bit Bytecode VM */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base">16-Bit Bytecode VM Sandbox</h3>
          <button
            type="button"
            onClick={handleRunVm}
            className="px-3.5 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1"
          >
            <Play className="w-3.5 h-3.5" /> Compile &amp; Run
          </button>
        </div>
        <textarea
          rows={5}
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="w-full p-3 rounded-xl border border-[var(--border)] bg-slate-950 text-sky-200 font-mono text-xs"
        />
        <pre className="p-3 rounded-xl bg-[var(--surface-variant)]/70 font-mono text-xs whitespace-pre-wrap">{vmOutput}</pre>
      </div>

      {/* No-Code WHEN -> THEN Event Sheet */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">No-Code WHEN → THEN Event Sheet</h3>
        <div className="flex flex-wrap gap-2 text-xs">
          <select
            value={newCond}
            onChange={(e) => setNewCond(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            <option value="shard_collect">WHEN shard_collect</option>
            <option value="enemy_defeated">WHEN enemy_defeated</option>
            <option value="switch_activated">WHEN switch_activated</option>
            <option value="parry_success">WHEN parry_success</option>
          </select>
          <select
            value={newAct}
            onChange={(e) => setNewAct(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            <option value="score_100">THEN +100 Score</option>
            <option value="heal_10">THEN +10 HP</option>
            <option value="bonus_coin">THEN +1 Coin</option>
            <option value="play_gate">THEN Gate Chime</option>
          </select>
          <button
            type="button"
            onClick={() => {
              const rule: EventRuleSpec = {
                id: createUniqueId('rule', state.eventRules.map((r) => r.id)),
                condition: newCond,
                action: newAct,
                enabled: true,
              };
              store.updateSettings((s) => ({ ...s, eventRules: [...s.eventRules, rule] }));
            }}
            className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Rule
          </button>
        </div>
        <div className="space-y-1.5">
          {state.eventRules.map((r) => (
            <div key={r.id} className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)]/50 px-3 py-2 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={r.enabled}
                  onChange={() =>
                    store.updateSettings((s) => ({
                      ...s,
                      eventRules: s.eventRules.map((item) =>
                        item.id === r.id ? { ...item, enabled: !item.enabled } : item
                      ),
                    }))
                  }
                  className="w-4 h-4 accent-[var(--primary)]"
                />
                <span className="font-mono">
                  WHEN <strong>{r.condition}</strong> → THEN <strong>{r.action}</strong>
                </span>
              </label>
              <button
                type="button"
                onClick={() =>
                  store.updateSettings((s) => ({
                    ...s,
                    eventRules: s.eventRules.filter((item) => item.id !== r.id),
                  }))
                }
                className="text-[var(--danger)] p-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Deterministic Seed World */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base">Deterministic Seed World Generator</h3>
          <div className="flex gap-2">
            <input
              type="number"
              value={seedInput}
              onChange={(e) => setSeedInput(Number(e.target.value) || 1)}
              className="w-24 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => setSeedWorld(generateSeedWorld(seedInput))}
              className="px-3 py-1 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
            >
              Generate
            </button>
          </div>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Biome: <strong>{seedWorld.biome}</strong> · Difficulty: <strong>{seedWorld.difficulty}/5</strong> · Tiles: {seedWorld.tiles.length}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {seedWorld.tiles.map((t, i) => (
            <span key={i} className="px-2 py-1 rounded bg-[var(--surface-variant)] text-[11px] font-mono">
              {t.kind}@{t.x}
            </span>
          ))}
        </div>
      </div>

      {/* 25 Production Validator Checks */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
        <h3 className="font-display font-bold text-base">
          25 Production Validator Checks ({checks.filter((c) => c.passed).length}/25 Passed)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
          {checks.map((c) => (
            <div key={c.id} className="flex justify-between rounded-lg bg-[var(--surface-variant)]/50 px-2.5 py-1.5">
              <span className={c.passed ? 'text-[var(--secondary)]' : 'text-[var(--danger)]'}>
                {c.passed ? '✓' : '✗'} {c.id}. {c.label}
              </span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">{c.detail}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 9 Hardened Rules & Credits */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">9 Larangan Mutlak &amp; Cleanroom Credits</h3>
        <div className="space-y-1 text-xs">
          {HARDENED_RULES_9.map(([id, text]) => (
            <div key={id} className="text-[var(--text-muted)]">
              <strong className="text-[var(--primary)]">#{id}</strong> {text}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
          {REPO_CREDITS.map((rc) => (
            <div key={rc.name} className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 p-2.5 text-xs">
              <div className="font-bold">
                {rc.name} <span className="font-mono text-[10px] text-[var(--primary)]">({rc.license})</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{rc.adoption}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const StudioSkillsTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const skills = buildAgentSkillPack();
  const [selectedPlatform, setSelectedPlatform] = useState(skills[0].platform);
  const active = skills.find((s) => s.platform === selectedPlatform) ?? skills[0];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base">5-Platform AI Agent Skill Packs</h3>
            <p className="text-xs text-[var(--text-muted)]">Claude Code · Gemini CLI · Grok · Qwen · Universal AGENTS.md</p>
          </div>
          <button
            type="button"
            onClick={() => triggerFileDownload('mungil_agent_skills_bundle.json', exportFullAgentBundleJson(), 'application/json')}
            className="px-3 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Bundle .JSON
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {skills.map((s) => (
            <button
              key={s.platform}
              type="button"
              onClick={() => setSelectedPlatform(s.platform)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                selectedPlatform === s.platform
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                  : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              {s.filename}
            </button>
          ))}
        </div>

        <div className="rounded-xl bg-[var(--surface-variant)]/50 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-sm">{active.title}</h4>
              <p className="text-xs text-[var(--text-muted)]">{active.summary}</p>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  await copyToClipboard(active.content);
                  store.showBanner(`Copied ${active.filename}`);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
              <button
                type="button"
                onClick={() => triggerFileDownload(active.filename, active.content, 'text/markdown')}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> .MD
              </button>
            </div>
          </div>
          <div className="text-[11px] font-mono bg-slate-950 text-emerald-300 px-3 py-2 rounded-lg overflow-x-auto">
            $ {getInstallCommandSnippet(active.platform)}
          </div>
          <pre className="text-xs font-mono bg-slate-950 text-slate-200 p-3 rounded-xl overflow-x-auto whitespace-pre-wrap">
            {active.content}
          </pre>
        </div>
      </div>
    </div>
  );
};
