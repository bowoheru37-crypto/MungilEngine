import React, { useState } from 'react';
import { Copy, Download, Play, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { buildAgentSkillPack, exportFullAgentBundleJson, getInstallCommandSnippet } from '../../engine/aiMcpAgent';
import {
  ARCHITECTURE_AUDIT_MATRIX,
  ROADMAP_PHASES_P0_P5,
  SUBSYSTEM_DEPENDENCY_GRAPH,
  buildRenderGraphPlan,
  engineMessageBus,
  resourceRegistry,
  runMultiGenreAcceptanceBenchmark,
} from '../../engine/architectureCore';
import { getStyleSpec, run25ValidatorChecks } from '../../engine/artStyles';
import {
  ASM_PRESET_PROGRAMS,
  RegisterVmResult,
  compileAssembly,
  compileBytecode,
  decodeBinaryProgramMBIN2,
  generateSeedWorld,
  runBytecodeVm,
  runRegisterVm,
  verifyAssemblyBytecode,
  verifyBytecode,
} from '../../engine/bytecodeVm';
import { REPO_CREDITS } from '../../engine/catalogs';
import { EventRuleSpec, createUniqueId } from '../../engine/models';
import { HARDENED_RULES_9 } from '../../engine/qolbuCore';
import { soundEngine } from '../../engine/soundEngine';
import { copyToClipboard, triggerFileDownload, useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

export const StudioLabTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const style = getStyleSpec(state.styleId, state.customPalettes);

  const [vmMode, setVmMode] = useState<'asm32' | 'legacy16'>('asm32');
  const [asmSource, setAsmSource] = useState(ASM_PRESET_PROGRAMS[0].source);
  const [asmResult, setAsmResult] = useState<RegisterVmResult | null>(() => {
    const c = compileAssembly(ASM_PRESET_PROGRAMS[0].source);
    return c.errors.length === 0 ? runRegisterVm(c.instructions) : null;
  });

  const [source, setSource] = useState('SET 10\nADD 5\nSAY 42\nSPAWN 2\nEND');
  const [vmOutput, setVmOutput] = useState<string>('Ready. Click Compile & Run.');
  const [seedInput, setSeedInput] = useState(2026);
  const [seedWorld, setSeedWorld] = useState(() => generateSeedWorld(2026));

  const [newCond, setNewCond] = useState('shard_collect');
  const [newAct, setNewAct] = useState('score_100');

  const [busStats, setBusStats] = useState(() => engineMessageBus.getStats());
  const [resSnapshot, setResSnapshot] = useState(() => resourceRegistry.getSnapshot());
  const [audioStats, setAudioStats] = useState(() => soundEngine.getAudioStats());
  const [benchmark, setBenchmark] = useState<ReturnType<typeof runMultiGenreAcceptanceBenchmark> | null>(null);

  const compiledAsm = compileAssembly(asmSource);
  const asmVerify = verifyAssemblyBytecode(compiledAsm.instructions);

  const compiled = compileBytecode(source);
  const verification = verifyBytecode(compiled.instructions);
  const renderGraph = buildRenderGraphPlan(
    state.capabilityReport.tier,
    state.rendererBackend,
    state.sceneEntities.length,
    state.capabilityReport.tier >= 1,
    state.visualQuality === 'vivid_glow' || state.visualQuality === 'smooth_hd' || state.capabilityReport.tier >= 3
  );

  const checks = run25ValidatorChecks({
    gameName: state.gameName,
    buttonSize: state.touchConfig.buttonSize,
    entityCount: state.sceneEntities.length,
    drawCalls: state.hud.drawCalls,
    heapMb: state.hud.heapMb,
    style,
    hasEventRule: state.eventRules.some((r) => r.enabled),
    bytecodeValid: compiled.errors.length === 0 && verification.valid && compiledAsm.errors.length === 0 && asmVerify.valid,
    saveSizeBytes: 1200,
    level: state.activeLevel,
  });

  const handleRunAsm = () => {
    const c = compileAssembly(asmSource);
    if (c.errors.length > 0) {
      setAsmResult(null);
      return;
    }
    const decoded = decodeBinaryProgramMBIN2(c.binaryBytes);
    if (!decoded.ok) {
      setAsmResult(null);
      return;
    }
    setAsmResult(runRegisterVm(decoded.instructions, 512));
  };

  const handleRunVm = () => {
    const c = compileBytecode(source);
    const v = verifyBytecode(c.instructions);
    if (c.errors.length > 0) {
      setVmOutput(`Errors:\n${c.errors.join('\n')}`);
      return;
    }
    const res = runBytecodeVm(c.instructions);
    setVmOutput(
      `Verified=${v.valid} (${v.instructionCount} ops, TerminalEnd=${v.hasTerminalEnd}) · Halted=${res.halted} Steps=${res.steps} R0=${res.registers[0]} R1=${res.registers[1]} R2=${res.registers[2]}\n` +
        `Words: [${c.instructions.map((w) => '0x' + w.toString(16).padStart(4, '0')).join(', ')}]\n` +
        res.log.join('\n')
    );
  };

  return (
    <div className="space-y-4">
      {/* Binary Bytecode & Portable Assembly VM */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base">Portable Binary Bytecode &amp; Assembly VM Foundation</h3>
            <p className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
              {vmMode === 'asm32'
                ? `MUNGIL-ASM v2 (32-bit Register + Q8.8 SinQ LUT + MBIN2) · ${compiledAsm.errors.length === 0 && asmVerify.valid ? 'VERIFIED' : [...compiledAsm.errors, ...asmVerify.errors][0] ?? 'CHECK'} · ${compiledAsm.binaryBytes.length} B`
                : `Legacy 16-Bit VM · ${verification.valid ? 'VERIFIED' : verification.errors.join(' · ')} · ${verification.instructionCount}/512 ops`}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setVmMode('asm32')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 ${
                vmMode === 'asm32' ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              32-Bit Register ASM
            </button>
            <button
              type="button"
              onClick={() => setVmMode('legacy16')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 ${
                vmMode === 'legacy16' ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              16-Bit Compat
            </button>
          </div>
        </div>

        {vmMode === 'asm32' ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {ASM_PRESET_PROGRAMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setAsmSource(p.source);
                    const c = compileAssembly(p.source);
                    setAsmResult(c.errors.length === 0 ? runRegisterVm(c.instructions, 512) : null);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {p.title}
                </button>
              ))}
            </div>
            <textarea
              rows={8}
              value={asmSource}
              onChange={(e) => setAsmSource(e.target.value)}
              className="w-full p-3 rounded-xl border border-[var(--border)] bg-slate-950 text-sky-200 font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRunAsm}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" /> Assemble &amp; Execute
              </button>
              <button
                type="button"
                disabled={compiledAsm.errors.length > 0}
                onClick={() => triggerFileDownload('mungil_program.mbin', compiledAsm.binaryBytes, 'application/octet-stream')}
                className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" /> Export MBIN2 ({compiledAsm.binaryBytes.length}B)
              </button>
            </div>

            {compiledAsm.errors.length > 0 ? (
              <pre className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 font-mono text-xs whitespace-pre-wrap">
                {compiledAsm.errors.join('\n')}
              </pre>
            ) : (
              asmResult && (
                <div className="rounded-xl bg-[var(--surface-variant)]/60 p-3 space-y-2 text-xs font-mono tabular-nums">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className={asmResult.trap === 'OK' ? 'text-[var(--secondary)] font-bold' : 'text-[var(--tertiary)] font-bold'}>
                      Trap: {asmResult.trap} · Verified: {String(asmResult.verified)} · Steps: {asmResult.steps} (Gas left: {asmResult.gasRemaining})
                    </span>
                    <span className="text-[var(--text-muted)]">CRC: {asmResult.binaryChecksum} · Yaw: {asmResult.yawDeg}°</span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 text-[11px]">
                    {asmResult.registers.slice(0, 8).map((val, idx) => (
                      <div key={idx} className="rounded bg-[var(--surface)] px-2 py-1 border border-[var(--border)]">
                        R{idx}={val}
                      </div>
                    ))}
                  </div>
                  {(asmResult.memoryNonZero.length > 0 || asmResult.log.length > 0) && (
                    <div className="text-[11px] text-[var(--text-muted)] space-y-0.5">
                      {asmResult.memoryNonZero.length > 0 && (
                        <div>RAM: {asmResult.memoryNonZero.map((m) => `M${m.slot}=${m.value}`).join(' · ')}</div>
                      )}
                      {asmResult.log.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
                  <details>
                    <summary className="cursor-pointer text-[var(--primary)]">Binary Disassembly ({compiledAsm.disassembly.length} words)</summary>
                    <pre className="mt-1 text-[11px] text-slate-300 bg-slate-950 p-2 rounded-lg overflow-x-auto">
                      {compiledAsm.disassembly.join('\n')}
                    </pre>
                  </details>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleRunVm}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" /> Compile &amp; Run 16-Bit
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
        )}
      </div>

      {/* Runtime Profiler, Render Graph, Message Bus, AudioPool16 & Resource Lifecycle */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base">Runtime Profiler, Render Graph &amp; Resource Lifecycle</h3>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {state.capabilityReport.tierLabel} · Backend: {state.rendererBackend} · Provenance: {state.provenanceRegistry.length} · AudioPool16: {audioStats.activeVoices}/{audioStats.maxVoices} voices ({audioStats.sampleRate}Hz, Comp={audioStats.compressorActive ? 'ON' : 'STANDBY'})
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setBusStats(engineMessageBus.getStats());
              setResSnapshot(resourceRegistry.getSnapshot());
              setAudioStats(soundEngine.getAudioStats());
            }}
            className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Telemetry
          </button>
        </div>

        {/* Render Graph Pass Table */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--text-muted)]">Render Graph Passes</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
            {renderGraph.map((pass) => (
              <div
                key={pass.id}
                className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)]/50 px-3 py-2 tabular-nums"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{pass.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {pass.inputs.join(' + ')} → {pass.outputs.join(', ')}
                  </div>
                </div>
                <span className={`font-mono text-[11px] shrink-0 ${pass.active ? 'text-[var(--secondary)]' : 'text-[var(--text-muted)]'}`}>
                  {pass.active ? `${pass.estDrawCalls} DC · ${pass.estGpuMs.toFixed(1)}ms` : 'SKIPPED'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Bounded Message Bus & Resource Registry */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 p-3 space-y-2">
            <div className="flex items-center justify-between font-bold">
              <span>Bounded Message Bus ({busStats.queued}/{busStats.capacity})</span>
              <span className="font-mono tabular-nums text-[var(--primary)]">
                Processed: {busStats.processedTotal} · Dropped: {busStats.droppedBackpressure}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  for (let i = 0; i < 140; i += 1) engineMessageBus.publish('scene', `stress_evt_${i}`, 16);
                  setBusStats(engineMessageBus.getStats());
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] font-semibold whitespace-nowrap shrink-0"
              >
                Test Backpressure (+140)
              </button>
              <button
                type="button"
                onClick={() => {
                  engineMessageBus.drain(32);
                  setBusStats(engineMessageBus.getStats());
                }}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-semibold whitespace-nowrap shrink-0"
              >
                Drain 32
              </button>
            </div>
            <div className="font-mono text-[11px] text-[var(--text-muted)] max-h-20 overflow-y-auto space-y-0.5">
              {busStats.recent.length === 0 ? (
                <div>Queue idle — no recent events</div>
              ) : (
                busStats.recent.slice(0, 5).map((m) => (
                  <div key={m.seq}>
                    #{m.seq} [{m.channel}] {m.topic}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 p-3 space-y-2">
            <div className="flex items-center justify-between font-bold tabular-nums">
              <span>Resource Registry ({resSnapshot.activeCount} active · {resSnapshot.lostCount} lost)</span>
              <span className="font-mono text-[var(--secondary)]">
                {(resSnapshot.totalBytes / 1024).toFixed(0)} KB · Gen Recoveries: {resSnapshot.recoveredCount}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  resourceRegistry.simulateContextLoss();
                  setResSnapshot(resourceRegistry.getSnapshot());
                  setBusStats(engineMessageBus.getStats());
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--danger)] text-white font-semibold whitespace-nowrap shrink-0"
              >
                Simulate Context Loss
              </button>
              <button
                type="button"
                onClick={() => {
                  resourceRegistry.recoverLostResources();
                  setResSnapshot(resourceRegistry.getSnapshot());
                  setBusStats(engineMessageBus.getStats());
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--on-secondary)] font-semibold whitespace-nowrap shrink-0"
              >
                Recover GPU Resources
              </button>
            </div>
            <div className="font-mono text-[11px] text-[var(--text-muted)] max-h-20 overflow-y-auto space-y-0.5">
              {resSnapshot.items.slice(0, 5).map((item) => (
                <div key={item.handle} className="flex justify-between">
                  <span className="truncate">{item.handle} (g{item.generation})</span>
                  <span className={item.state === 'lost' ? 'text-[var(--danger)]' : 'text-[var(--secondary)]'}>
                    {item.state.toUpperCase()} · {Math.round(item.bytes / 1024)}KB
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Master Roadmap P0-P5, Architecture Audit Matrix & Acceptance Benchmark */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--secondary)]" /> Master Roadmap (P0–P5), Audit Matrix &amp; Acceptance Benchmark
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Adaptive Hybrid Core · Dependency Contracts · Real Multi-Genre &amp; Binary VM Verification
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const res = runMultiGenreAcceptanceBenchmark(state.capabilityReport.tier, state.sceneEntities);
              setBenchmark(res);
              setResSnapshot(resourceRegistry.getSnapshot());
              store.showBanner(
                res.allPassed
                  ? `Acceptance Benchmark Passed (${res.results.length} genres on Tier ${state.capabilityReport.tier})`
                  : 'Acceptance Benchmark completed with warnings'
              );
            }}
            className="px-3.5 py-2 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" /> Run Multi-Genre Benchmark
          </button>
        </div>

        {benchmark && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/50 p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold tabular-nums">
              <span className={benchmark.allPassed ? 'text-[var(--secondary)]' : 'text-[var(--danger)]'}>
                {benchmark.allPassed ? 'ALL ACCEPTANCE INVARIANTS PASSED' : 'BENCHMARK WARNING'} · Tier {state.capabilityReport.tier}
              </span>
              <span className="font-mono text-[11px]">
                Context Loss: {benchmark.contextLossRecovered ? 'PASS' : 'FAIL'} · Bus: {benchmark.busBackpressureSafe ? 'PASS' : 'FAIL'} · ASM32/MBIN2/RLE: {benchmark.vmSandboxSafe ? 'PASS' : 'FAIL'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 font-mono tabular-nums">
              {benchmark.results.map((r) => (
                <div key={r.genreId} className="rounded-lg bg-[var(--surface)] px-2.5 py-1.5 border border-[var(--border)]">
                  <div className="flex justify-between font-bold">
                    <span>{r.genreId}</span>
                    <span className={r.passedBudget ? 'text-[var(--secondary)]' : 'text-[var(--danger)]'}>
                      {r.passedBudget ? 'PASS' : 'OVER'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">{r.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Roadmap Phases P0-P5 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          {ROADMAP_PHASES_P0_P5.map((p) => (
            <div key={p.phase} className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 p-3 space-y-1.5">
              <div className="flex items-center justify-between font-bold tabular-nums">
                <span>{p.phase}: {p.title}</span>
                <span className="font-mono text-[var(--primary)]">{p.progressPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--surface)] overflow-hidden">
                <div className="h-full bg-[var(--primary)]" style={{ width: `${p.progressPct}%` }} />
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {p.targetRuns} · {p.deliverables.join(' · ')}
              </div>
            </div>
          ))}
        </div>

        {/* Architecture Audit Matrix */}
        <details className="text-xs" open>
          <summary className="cursor-pointer font-semibold text-[var(--primary)]">
            Architecture Audit Matrix ({ARCHITECTURE_AUDIT_MATRIX.length} Subsystems) &amp; Dependency Graph
          </summary>
          <div className="mt-2 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {ARCHITECTURE_AUDIT_MATRIX.map((item) => (
                <div key={item.id} className="rounded-lg bg-[var(--surface-variant)]/50 px-2.5 py-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{item.phase} · {item.layer}: {item.feature}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{item.notes}</div>
                  </div>
                  <span
                    className={`font-mono text-[10px] font-bold uppercase shrink-0 ${
                      item.status === 'implemented' ? 'text-[var(--secondary)]' : 'text-[var(--tertiary)]'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
            <div className="rounded-xl bg-[var(--surface-variant)]/30 p-2.5 space-y-1">
              <div className="font-semibold text-[var(--text-muted)]">Subsystem Dependency Contracts</div>
              {SUBSYSTEM_DEPENDENCY_GRAPH.map((edge, idx) => (
                <div key={idx} className="font-mono text-[11px]">
                  {edge.from} → {edge.to} <span className="text-[var(--text-muted)]">({edge.contract})</span>
                </div>
              ))}
            </div>
          </div>
        </details>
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
            className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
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
              className="px-3 py-1 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold whitespace-nowrap shrink-0"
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
