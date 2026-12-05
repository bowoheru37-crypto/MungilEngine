import React, { useEffect, useRef, useState } from 'react';
import { Bot, Play, RefreshCw, Search, ShieldCheck, Terminal, Wand2 } from 'lucide-react';
import { drawArenaCanvas } from '../../canvas/gameRenderer';
import {
  AgentChatMessage,
  IMPLEMENTED_MCP_TOOL_IDS,
  LOCAL_MCP_TOOLS,
  QOLBU_ENGINE_TOPICS,
  TUTORIAL_STEPS,
  buildWizardGameSpec,
  filterCuratedGitHubPlugins,
  routePromptWithTrace,
} from '../../engine/aiMcpAgent';
import { runPromptToPlayablePipeline } from '../../engine/generators';
import {
  ArenaCoachDirective,
  ArenaCompanionOrder,
  ArenaMode,
  Camera3DPresetId,
  GitHubRepoCategory,
  GitHubRepoPlugin,
  HybridRender5Mode,
  MultiAgentPipelineRun,
} from '../../engine/models';
import {
  ENGINE_CONNECTORS,
  HARDENED_RULES_9,
  LAYER_ARCHITECTURE_12,
  runQolbu8StageAudit,
} from '../../engine/qolbuCore';
import {
  ArenaWorld,
  createArenaWorld,
  stepArenaWorld,
  triggerArenaAction,
} from '../../engine/sceneHierarchy';
import { soundEngine } from '../../engine/soundEngine';
import { useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

export const StudioAgentTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<AgentChatMessage[]>([
    {
      from: 'agent',
      text: 'Halo! Saya Qolbu AI. Tanyakan tentang FD Lite v2, 6 Physics Preset, 15Hz Arena AI, MCP Hub, atau ketik "buatkan game isometric"!',
      recommendedTab: 'scene',
      toolUsed: 'mcp.ready',
    },
  ]);

  // 5-Step Wizard state
  const [wizName, setWizName] = useState('Bowo Lentera Mini');
  const [wizGenre, setWizGenre] = useState('Platformer');
  const [wizCharName, setWizCharName] = useState('Bowo');
  const [wizPreset, setWizPreset] = useState('NORMAL');
  const [wizAiMode, setWizAiMode] = useState('Bareng');
  const [wizDifficulty, setWizDifficulty] = useState('Normal');

  // GitHub Plugin Hub state
  const [ghQuery, setGhQuery] = useState('');
  const [ghCat, setGhCat] = useState<GitHubRepoCategory>('all');
  const [ghPlugins, setGhPlugins] = useState<GitHubRepoPlugin[]>(() => filterCuratedGitHubPlugins('', 'all'));
  const [ghNote, setGhNote] = useState('Loaded curated offline patterns.');

  const [auditReport, setAuditReport] = useState(() => runQolbu8StageAudit(state.hud.drawCalls, state.hud.heapMb));

  // 8-Stage Multi-Agent Prompt-to-Playable Pipeline
  const [pipelinePrompt, setPipelinePrompt] = useState('Cyber Guardian Isometric Quest');
  const [pipelineSeed, setPipelineSeed] = useState(707);
  const [pipelineRun, setPipelineRun] = useState<MultiAgentPipelineRun | null>(() => state.lastPipelineRun);

  const handleAsk = (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    const routed = routePromptWithTrace(q, state.activeLevel, {
      onSwitchConnector: (c) => store.updateSettings((s) => ({ ...s, perspectiveConnector: c })),
      onSwitchAiMode: (m) => store.updateSettings((s) => ({ ...s, aiMode: m })),
      onSetGameName: (title) => store.updateSettings((s) => ({ ...s, gameName: title })),
    });
    setMessages((prev) => [
      ...prev,
      { from: 'user', text: q, recommendedTab: null },
      { from: 'agent', text: routed.reply, recommendedTab: routed.tab, toolUsed: routed.tool },
    ]);
    setQuestion('');
  };

  return (
    <div className="space-y-4">
      {/* 8-Stage Multi-Agent Prompt-to-Playable Pipeline */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base">Prompt-to-Playable Multi-Agent Pipeline</h3>
            <p className="text-xs text-[var(--text-muted)]">
              8-stage handoff: GDD · Mesh Check · Provenance Hash · Scene Graph · Rules · VM Verifier · Headless QA
            </p>
          </div>
          {pipelineRun && (
            <span className="text-xs font-mono tabular-nums text-[var(--secondary)]">
              QA {pipelineRun.qaPassed ? 'PASS' : 'WARN'} · {pipelineRun.generatedEntities.length} entities · {pipelineRun.provenance.length} hashes
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={pipelinePrompt}
            onChange={(e) => setPipelinePrompt(e.target.value)}
            placeholder="Describe genre, style, and hero quest..."
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
          />
          <input
            type="number"
            value={pipelineSeed}
            onChange={(e) => setPipelineSeed(Number(e.target.value) || 1)}
            className="w-24 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-mono tabular-nums"
          />
          <button
            type="button"
            onClick={() => {
              const run = runPromptToPlayablePipeline(
                pipelinePrompt,
                pipelineSeed,
                state.activeGitHubRepoId,
                state.provenanceRegistry
              );
              setPipelineRun(run);
              store.showBanner(`Pipeline built "${run.blueprint.title}" (${run.stages.length}/8 stages)`);
            }}
            className="px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" /> Run 8-Stage Pipeline
          </button>
        </div>

        {pipelineRun && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              {pipelineRun.stages.map((st) => (
                <div
                  key={st.id}
                  className="flex items-start justify-between gap-2 rounded-xl bg-[var(--surface-variant)]/50 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      {st.stage}. {st.label}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{st.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-bold shrink-0 tabular-nums ${
                      st.status === 'failed'
                        ? 'text-[var(--danger)]'
                        : st.status === 'repaired'
                        ? 'text-[var(--tertiary)]'
                        : 'text-[var(--secondary)]'
                    }`}
                  >
                    {st.status.toUpperCase()} · {st.durationMs}ms
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 px-3 py-2 text-xs">
              <span className="truncate">
                <strong>{pipelineRun.blueprint.title}</strong> · {pipelineRun.blueprint.genreId} · {pipelineRun.blueprint.styleId} · {pipelineRun.blueprint.perspective}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => store.applyPipelineRun(pipelineRun, false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-bold whitespace-nowrap shrink-0"
                >
                  Open Editable Scene
                </button>
                <button
                  type="button"
                  onClick={() => store.applyPipelineRun(pipelineRun, true)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--secondary)] text-[var(--on-secondary)] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" /> Play Generated Game
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Qolbu AI Chat & Prompt Router */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <Bot className="w-4 h-4 text-[var(--primary)]" /> Qolbu AI Assistant &amp; Prompt Router
          </h3>
          <span className="text-[11px] font-mono text-[var(--secondary)]">Offline MCP Bridge</span>
        </div>

        <div className="space-y-2 max-h-52 overflow-y-auto rounded-xl bg-[var(--surface-variant)]/40 p-3">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-xl px-3 py-2 text-xs ${
                m.from === 'user'
                  ? 'bg-[var(--primary)]/20 border border-[var(--primary)]/40 ml-8'
                  : 'bg-[var(--surface)] border border-[var(--border)] mr-6'
              }`}
            >
              <p className="font-semibold mb-0.5">{m.from === 'user' ? 'Kamu' : `Qolbu AI · ${m.toolUsed ?? 'assistant'}`}</p>
              <p>{m.text}</p>
              {m.recommendedTab && (
                <button
                  type="button"
                  onClick={() => store.openStudioTab(m.recommendedTab!)}
                  className="mt-1.5 text-[11px] font-bold text-[var(--primary)] underline"
                >
                  Open {m.recommendedTab.toUpperCase()} Tab →
                </button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder='Tanya atau ketik "buatkan game isometric"...'
            className="flex-1 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
          >
            Ask
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {QOLBU_ENGINE_TOPICS.slice(0, 5).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setMessages((prev) => [
                  ...prev,
                  { from: 'agent', text: `${t.title}: ${t.detail}`, recommendedTab: t.tab, toolUsed: 'explain_engine' },
                ])
              }
              className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-[11px]"
            >
              {t.title}
            </button>
          ))}
        </div>
      </div>

      {/* 5-Step Game Creation Wizard */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base flex items-center gap-2">
          <Wand2 className="w-4 h-4 text-[var(--tertiary)]" /> Pembantu Buat Game (5-Step Wizard)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <input
            type="text"
            value={wizName}
            onChange={(e) => setWizName(e.target.value)}
            placeholder="Nama Game"
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          />
          <select
            value={wizGenre}
            onChange={(e) => setWizGenre(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            <option value="Platformer">Platformer</option>
            <option value="Arena">Arena</option>
            <option value="RPG">RPG</option>
            <option value="Runner">Runner</option>
          </select>
          <input
            type="text"
            value={wizCharName}
            onChange={(e) => setWizCharName(e.target.value)}
            placeholder="Nama Hero"
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          />
          <select
            value={wizPreset}
            onChange={(e) => setWizPreset(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            <option value="NORMAL">NORMAL</option>
            <option value="BOUNCY">BOUNCY</option>
            <option value="SLIPPERY">SLIPPERY</option>
          </select>
          <select
            value={wizAiMode}
            onChange={(e) => setWizAiMode(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            <option value="Bareng">Co-Play Bareng AI</option>
            <option value="Sendiri">Solo Coach AI</option>
            <option value="Lawan">VS Boss Kala</option>
          </select>
          <select
            value={wizDifficulty}
            onChange={(e) => setWizDifficulty(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]"
          >
            <option value="Easy">Easy</option>
            <option value="Normal">Normal</option>
            <option value="Hard">Hard</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => {
            const spec = buildWizardGameSpec({
              name: wizName,
              genre: wizGenre,
              sprite: 'Bowo Guardian',
              characterName: wizCharName,
              preset: wizPreset,
              map: 'Desa Fajar',
              enemies: 3,
              items: 4,
              aiMode: wizAiMode,
              difficulty: wizDifficulty,
              durationSec: 90,
              existingIds: state.myWizardGames.map((g) => g.id),
            });
            store.updateSettings((s) => ({ ...s, myWizardGames: [spec, ...s.myWizardGames] }));
            store.showBanner(`Created Wizard Game: ${spec.name}`);
          }}
          className="px-4 py-2 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] text-xs font-bold"
        >
          Save Wizard Game to Collection
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          {state.myWizardGames.map((wg) => (
            <div key={wg.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/50 p-2.5 text-xs space-y-1.5">
              <div className="font-bold truncate">{wg.name}</div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {wg.genre} · {wg.aiMode} · {wg.difficulty}
              </p>
              <button
                type="button"
                onClick={() => store.playWizardGame(wg)}
                className="w-full py-1 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] font-bold flex items-center justify-center gap-1"
              >
                <Play className="w-3 h-3" /> Play in Arena
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 16-Tool Local MCP Hub */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[var(--primary)]" /> Local MCP Hub (7 Active / 16 Tools)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {LOCAL_MCP_TOOLS.map((tool) => {
            const active = IMPLEMENTED_MCP_TOOL_IDS.has(tool.id);
            return (
              <button
                key={tool.id}
                type="button"
                disabled={!active}
                onClick={() => store.executeLocalMcpTool(tool.id)}
                title={tool.desc}
                className={`text-left px-2.5 py-2 rounded-xl border text-xs ${
                  active
                    ? 'border-[var(--primary)]/50 bg-[var(--primary)]/10 hover:bg-[var(--primary)]/20'
                    : 'border-[var(--border)] bg-[var(--surface-variant)]/30 opacity-50 cursor-not-allowed'
                }`}
              >
                <div className="font-mono font-bold truncate">{tool.name}</div>
                <div className="text-[10px] text-[var(--text-muted)]">{active ? 'Active' : 'Planned'}</div>
              </button>
            );
          })}
        </div>
        <div className="rounded-xl bg-slate-950 p-2.5 font-mono text-[11px] text-emerald-300 max-h-28 overflow-y-auto space-y-0.5">
          {state.mcpLogs.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      </div>

      {/* QolbuSpace3D Perspective Connectors & GitHub Hub */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">QolbuSpace3D: 10 Perspective Connectors &amp; GitHub Hub</h3>
        <div className="flex flex-wrap gap-1.5">
          {(['iso_fixed', 'follow_3_4', 'fps_raycast'] as Camera3DPresetId[]).map((cam) => (
            <button
              key={cam}
              type="button"
              onClick={() => store.updateSettings((s) => ({ ...s, cameraPreset: cam }))}
              className={`px-2.5 py-1 rounded-lg text-xs border ${
                state.cameraPreset === cam ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              Cam: {cam}
            </button>
          ))}
          {(
            [
              'hybrid_2_5d_billboard',
              'isometric_painter',
              'raycast_pseudo3d',
              'mode7_voxel',
              'real_3d_lowpoly',
            ] as HybridRender5Mode[]
          ).map((hm) => (
            <button
              key={hm}
              type="button"
              onClick={() => store.updateSettings((s) => ({ ...s, hybridMode: hm }))}
              className={`px-2.5 py-1 rounded-lg text-xs border ${
                state.hybridMode === hm ? 'bg-[var(--secondary)] text-[var(--on-secondary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              {hm}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {ENGINE_CONNECTORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => store.updateSettings((s) => ({ ...s, perspectiveConnector: c.id }))}
              className={`text-left p-2 rounded-xl border text-[11px] ${
                state.perspectiveConnector === c.id
                  ? 'border-[var(--primary)] bg-[var(--primary)]/15'
                  : 'border-[var(--border)] bg-[var(--surface-variant)]/40'
              }`}
            >
              <div className="font-bold truncate">{c.title}</div>
              <div className="text-[10px] text-[var(--text-muted)]">{c.drawCallBudget} dc</div>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <input
            type="text"
            value={ghQuery}
            onChange={(e) => {
              const q = e.target.value;
              setGhQuery(q);
              setGhPlugins(filterCuratedGitHubPlugins(q, ghCat));
            }}
            placeholder="Filter GitHub patterns (raycast, iso, mesh, mcp)..."
            className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs"
          />
          <select
            value={ghCat}
            onChange={(e) => {
              const cat = e.target.value as GitHubRepoCategory;
              setGhCat(cat);
              setGhPlugins(filterCuratedGitHubPlugins(ghQuery, cat));
            }}
            className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs"
          >
            <option value="all">All Categories</option>
            <option value="fake_3d_raycast">Fake 3D / Raycast</option>
            <option value="mode7_voxel">Mode-7 / Voxel</option>
            <option value="isometric_2_5d">Isometric / 2.5D</option>
            <option value="web_mobile_lightweight">Web/Mobile Engines</option>
            <option value="3d_mesh_generators">3D Mesh / Rive</option>
            <option value="ai_game_generators">AI / MCP Forge</option>
          </select>
          <button
            type="button"
            onClick={async () => {
              const res = await store.searchGitHubReposLive(ghQuery, ghCat, filterCuratedGitHubPlugins(ghQuery, ghCat));
              setGhPlugins(res.results);
              setGhNote(res.note);
            }}
            className="px-3 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1"
          >
            <Search className="w-3.5 h-3.5" /> Sync GitHub
          </button>
        </div>
        <p className="text-[11px] text-[var(--text-muted)]">{ghNote}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
          {ghPlugins.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                store.updateSettings((s) => ({
                  ...s,
                  activeGitHubRepoId: p.id,
                  hybridMode: p.recommendedHybridMode,
                  cameraPreset: p.recommendedCamera,
                }))
              }
              className={`text-left rounded-xl border p-2.5 text-xs ${
                state.activeGitHubRepoId === p.id ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)]'
              }`}
            >
              <div className="flex justify-between font-bold">
                <span>{p.repo}</span>
                <span className="text-[var(--tertiary)]">{p.starsLabel}</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{p.dnaPattern}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Qolbu v13 8-Stage Audit & 10k Fuzz */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--secondary)]" /> Qolbu v13.0 8-Stage Audit &amp; 10k Fuzz
          </h3>
          <button
            type="button"
            onClick={() => setAuditReport(runQolbu8StageAudit(state.hud.drawCalls, state.hud.heapMb))}
            className="px-3 py-1 rounded-lg bg-[var(--secondary)] text-[var(--on-secondary)] text-xs font-bold"
          >
            Re-Run Audit
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
          {auditReport.stages.map((st) => (
            <div key={st.stage} className="flex justify-between rounded-lg bg-[var(--surface-variant)]/60 px-2.5 py-1.5">
              <span className={st.passed ? 'text-[var(--secondary)]' : 'text-[var(--danger)]'}>
                {st.passed ? '✓' : '✗'} {st.stage}. {st.name}
              </span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">{st.detail}</span>
            </div>
          ))}
        </div>
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-[var(--primary)]">
            12-Layer Universal Stack &amp; 9 Hardened Rules
          </summary>
          <div className="mt-2 space-y-1 text-[11px] text-[var(--text-muted)]">
            {LAYER_ARCHITECTURE_12.map(([n, desc]) => (
              <div key={n}>• {desc}</div>
            ))}
            <div className="pt-1 font-semibold text-[var(--text)]">9 Larangan Mutlak:</div>
            {HARDENED_RULES_9.map(([n, desc]) => (
              <div key={n}>• {desc}</div>
            ))}
          </div>
        </details>
      </div>

      {/* 10-Step Guide */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
        <h3 className="font-display font-bold text-base">10-Step Interactive Tutorial</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {TUTORIAL_STEPS.map((st) => (
            <button
              key={st.step}
              type="button"
              onClick={() => store.openStudioTab(st.targetTab)}
              className="text-left rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 p-2.5 text-xs hover:border-[var(--primary)]"
            >
              <div className="font-bold text-[var(--primary)]">
                {st.step}. {st.title}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{st.desc}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const StudioArenaAiTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const initialMode: ArenaMode = state.forcedArenaMode ?? 'coplay';
  const [mode, setMode] = useState<ArenaMode>(initialMode);
  const [coachDirective, setCoachDirective] = useState<ArenaCoachDirective>('Seimbang');
  const [companionOrder, setCompanionOrder] = useState<ArenaCompanionOrder>('Serang');
  const [speedMul, setSpeedMul] = useState<1 | 2>(1);
  const [showPath, setShowPath] = useState(true);

  const arenaRef = useRef<ArenaWorld>(createArenaWorld(initialMode, state.activeArenaSpec));
  const [, setUiTick] = useState(0);
  const moveRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const resetArena = (nextMode: ArenaMode) => {
    setMode(nextMode);
    arenaRef.current = createArenaWorld(nextMode, state.activeArenaSpec);
    setUiTick((t) => t + 1);
  };

  useEffect(() => {
    if (state.forcedArenaMode && state.forcedArenaMode !== mode) {
      resetArena(state.forcedArenaMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.forcedArenaMode]);

  useEffect(() => {
    const keys = new Set<string>();
    const updateVec = () => {
      let x = 0;
      let y = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) y -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) y += 1;
      moveRef.current = { x, y };
    };
    const kd = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      keys.add(e.code);
      if (e.code === 'KeyJ') triggerArenaAction(arenaRef.current, 'attack');
      if (e.code === 'KeyK') triggerArenaAction(arenaRef.current, 'dash');
      updateVec();
    };
    const ku = (e: KeyboardEvent) => {
      keys.delete(e.code);
      updateVec();
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let syncAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - last) / 1000));
      last = now;
      stepArenaWorld(arenaRef.current, dt, moveRef.current.x, moveRef.current.y, coachDirective, companionOrder, speedMul);
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) drawArenaCanvas(ctx, c.width, c.height, arenaRef.current, showPath);
      }
      syncAccum += dt;
      if (syncAccum >= 0.12) {
        syncAccum = 0;
        setUiTick((t) => t + 1);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [coachDirective, companionOrder, speedMul, showPath]);

  const arena = arenaRef.current;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base">Qolbu 15Hz Sandbox Arena AI</h3>
            <p className="text-xs text-[var(--text-muted)]">{arena.aiThinkText} · {arena.logText}</p>
          </div>
          <div className="flex gap-1.5">
            {(['solo', 'coplay', 'vs'] as ArenaMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_toggle');
                  resetArena(m);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  mode === m ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {m === 'solo' ? 'Solo AI' : m === 'coplay' ? 'Co-Play' : 'VS Boss Kala'}
              </button>
            ))}
          </div>
        </div>

        <canvas ref={canvasRef} width={540} height={360} className="w-full h-60 rounded-xl border border-[var(--border)]" />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
          <span>
            Hero HP: <strong className="text-rose-400">{arena.player.hp}/{arena.player.maxHp}</strong> · Score: <strong className="text-amber-300">{arena.score}</strong>
          </span>
          <span className="text-[var(--text-muted)]">
            {arena.btActiveNode} · A* Waypoints: {arena.aiPath.length}
          </span>
          <span className="text-[var(--secondary)]">{arena.adaptiveRule}</span>
        </div>

        {/* Action & Control Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => triggerArenaAction(arenaRef.current, 'attack')}
              className="px-3 py-2 rounded-xl bg-[var(--danger)] text-white text-xs font-bold"
            >
              Attack (J)
            </button>
            <button
              type="button"
              onClick={() => triggerArenaAction(arenaRef.current, 'dash')}
              className="px-3 py-2 rounded-xl bg-indigo-500 text-white text-xs font-bold"
            >
              Dash (K)
            </button>
            <button
              type="button"
              onClick={() => triggerArenaAction(arenaRef.current, 'heal')}
              className="px-3 py-2 rounded-xl bg-[var(--secondary)] text-slate-950 text-xs font-bold"
            >
              Heal +25
            </button>
          </div>

          <div className="flex gap-1.5 items-center">
            <button
              type="button"
              onClick={() => setSpeedMul((s) => (s === 1 ? 2 : 1))}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-bold"
            >
              Speed {speedMul}x
            </button>
            <button
              type="button"
              onClick={() => setShowPath((p) => !p)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-bold"
            >
              Path: {showPath ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => resetArena(mode)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-bold flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>

        {mode === 'solo' && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(['Agresif', 'Seimbang', 'Bertahan', 'Farming'] as ArenaCoachDirective[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setCoachDirective(d)}
                className={`px-2.5 py-1 rounded-lg text-xs border ${
                  coachDirective === d ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                Coach: {d}
              </button>
            ))}
          </div>
        )}

        {mode === 'coplay' && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(['Ikut', 'Serang', 'Bertahan', 'Ambil Item', 'Heal'] as ArenaCompanionOrder[]).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setCompanionOrder(o)}
                className={`px-2.5 py-1 rounded-lg text-xs border ${
                  companionOrder === o ? 'bg-[var(--secondary)] text-[var(--on-secondary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                Qolbu: {o}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
