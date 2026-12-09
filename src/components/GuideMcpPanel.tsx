import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Check,
  Compass,
  Copy,
  Cpu,
  Play,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Terminal,
  Unplug,
} from 'lucide-react';
import { backendFetch } from '../engine/backendConfig';
import { ENGINE_FUSION_MATRIX } from '../engine/engineFusion';
import {
  createLmStudioClient,
  disposeLmStudioClient,
  generateLmStudioChat,
  probeLmStudioClient,
  type LmStudioSdkClient,
} from '../engine/lmStudioSdk';
import { dispatchMcpToolCall, MCP_TOOL_CATALOG } from '../engine/mcpRouter';
import { routeWithLocalKnowledgeAi } from '../engine/mungilPluginBridge';
import { LAYER_ARCHITECTURE_12, QOLBU_LEARNING_LEVELS } from '../engine/qolbuCore';

type GuideEvidence = {
  id: string;
  kind: string;
  title: string;
  content: string;
  sourceUrl?: string;
  confidence: number;
};

interface ProviderRegistryRow {
  id: string;
  label?: string;
  name?: string;
  configured: boolean;
  capabilities?: string[];
  implementedTasks?: string[];
  freeTier?: string;
  defaultModel?: string;
}

interface AiStudioStatusPayload {
  ok: boolean;
  providers: ProviderRegistryRow[];
  aiStudio?: {
    geminiConfigured: boolean;
    userAgent: string;
    models: {
      text: string;
      imageDefault: string;
      imagePro: string;
      musicClip: string;
      musicPro: string;
      video: string;
    };
    mcp: {
      endpoint: string;
      stdioCommand: string;
      latestProtocol: string;
      legacyProtocols: string[];
      toolCount: number;
      tokenProtected: boolean;
    };
  };
}

interface HealthReadyPayload {
  ready?: boolean;
  checks?: {
    upstashQuotaConfigured?: boolean;
    distBuilt?: boolean;
  };
}

const SAMPLE_MCP_ARGS: Record<string, string> = {
  'mungil.explain_engine': JSON.stringify({ topic: 'physics' }, null, 2),
  'mungil.verify_canonical_contract': JSON.stringify(
    {
      fixedStepHz: 30,
      drawCalls: 22,
      triangles: 28000,
      audioVoices: 8,
      audioSampleRateHz: 44100,
      sceneNodes: 24,
      mbin2Words: 64,
      ramWordsUsed: 8,
    },
    null,
    2
  ),
  'mungil.compile_and_run_mungil': JSON.stringify(
    {
      source: 'module demo.mcp\ncapability emit\nfn main() -> void {\n  emit(42)\n}',
      optimize: true,
      maxSteps: 128,
      allowedCapabilities: ['emit'],
    },
    null,
    2
  ),
  'mungil.optimize_asset': JSON.stringify({ sourceClass: 'pixel_sprite', width: 64, height: 64 }, null, 2),
  'mungil.world_rebase': JSON.stringify({ x: 12, y: 0, z: -8 }, null, 2),
  'mungil.forge_game_blueprint': JSON.stringify({ prompt: 'Compact lantern platformer in bamboo ruins', seed: 7 }, null, 2),
};

export const GuideMcpPanel: React.FC = () => {
  const [question, setQuestion] = useState('How does Mungil Engine keep 30 FPS on Itel A70?');
  const [answer, setAnswer] = useState<string>('');
  const [mcpRoute, setMcpRoute] = useState(() => routeWithLocalKnowledgeAi('side scrolling pixel rpg'));
  const [loading, setLoading] = useState(false);
  const [evidence, setEvidence] = useState<GuideEvidence[]>([]);

  // AI Studio & Provider Readiness
  const [studioStatus, setStudioStatus] = useState<AiStudioStatusPayload | null>(null);
  const [healthReady, setHealthReady] = useState<HealthReadyPayload | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string>('');

  // Local AI (LM Studio) Bridge
  const [lmEndpoint, setLmEndpoint] = useState('ws://127.0.0.1:1234');
  const [allowLan, setAllowLan] = useState(false);
  const [lmConnecting, setLmConnecting] = useState(false);
  const [lmConnected, setLmConnected] = useState(false);
  const [lmModels, setLmModels] = useState<string[]>([]);
  const [selectedLmModel, setSelectedLmModel] = useState<string>('');
  const [useLmForGuide, setUseLmForGuide] = useState(false);
  const [lmFeedback, setLmFeedback] = useState<string>('');
  const lmClientRef = useRef<LmStudioSdkClient | null>(null);

  // Interactive MCP Runner
  const [selectedMcpTool, setSelectedMcpTool] = useState<string>(MCP_TOOL_CATALOG[0]?.name ?? 'mungil.explain_engine');
  const [mcpArgsText, setMcpArgsText] = useState<string>(SAMPLE_MCP_ARGS['mungil.explain_engine']!);
  const [mcpOutput, setMcpOutput] = useState<string>('');
  const [mcpError, setMcpError] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');

  const refreshAiStudioStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError('');
    try {
      const [provResp, readyResp] = await Promise.all([
        backendFetch('/api/ai/providers'),
        backendFetch('/api/health/ready'),
      ]);
      if (provResp.ok) {
        const provData = (await provResp.json()) as AiStudioStatusPayload;
        setStudioStatus(provData);
      } else {
        setStatusError(`Provider status returned ${provResp.status}`);
      }
      if (readyResp.ok) {
        setHealthReady((await readyResp.json()) as HealthReadyPayload);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to reach readiness endpoints.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAiStudioStatus();
    return () => {
      const client = lmClientRef.current;
      lmClientRef.current = null;
      if (client) {
        void disposeLmStudioClient(client).catch(() => undefined);
      }
    };
  }, [refreshAiStudioStatus]);

  const handleDisconnectLmStudio = async () => {
    const client = lmClientRef.current;
    lmClientRef.current = null;
    if (client) {
      await disposeLmStudioClient(client).catch(() => undefined);
    }
    setLmConnected(false);
    setLmModels([]);
    setSelectedLmModel('');
    setUseLmForGuide(false);
    setLmFeedback('Disconnected from LM Studio.');
  };

  const handleProbeLmStudio = async () => {
    const endpoint = lmEndpoint.trim();
    if (!endpoint) {
      setLmFeedback('Enter an LM Studio WebSocket (ws://127.0.0.1:1234) or HTTP URL.');
      return;
    }
    setLmConnecting(true);
    setLmFeedback('');

    try {
      if (/^wss?:/i.test(endpoint)) {
        if (lmClientRef.current) {
          await disposeLmStudioClient(lmClientRef.current).catch(() => undefined);
          lmClientRef.current = null;
        }
        const client = await createLmStudioClient({
          baseUrl: endpoint,
          allowInsecurePrivateNetwork: allowLan,
        });
        const probe = await probeLmStudioClient(client);
        lmClientRef.current = client;
        const models = Array.from(
          new Set([
            ...probe.loadedLlmModels,
            ...probe.downloadedModels.filter((m) => m.type === 'llm').map((m) => m.modelKey),
          ])
        );
        setLmConnected(true);
        setLmModels(models);
        setSelectedLmModel(models[0] ?? '');
        setLmFeedback(
          models.length > 0
            ? `Connected via WebSocket (${probe.loadedLlmModels.length} loaded, ${models.length} LLM models).`
            : 'Connected to LM Studio, but no LLM models are loaded yet.'
        );
      } else {
        const resp = await backendFetch('/api/ai/lm-studio/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpointUrl: endpoint, allowPrivateNetwork: allowLan }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          reachable?: boolean;
          loadedModels?: Array<{ modelKey: string }>;
          downloadedModels?: Array<{ modelKey: string }>;
          error?: string;
        };
        if (!resp.ok || !data.reachable) {
          setLmConnected(false);
          setLmFeedback(data.error || 'LM Studio server probe was unreachable from backend.');
        } else {
          const models = Array.from(
            new Set([
              ...(data.loadedModels ?? []).map((m) => m.modelKey),
              ...(data.downloadedModels ?? []).map((m) => m.modelKey),
            ])
          );
          setLmConnected(true);
          setLmModels(models);
          setSelectedLmModel(models[0] ?? '');
          setLmFeedback(`Backend HTTP connected (${models.length} models discovered).`);
        }
      }
    } catch (err) {
      setLmConnected(false);
      setLmFeedback(err instanceof Error ? err.message : 'Unable to connect to LM Studio.');
    } finally {
      setLmConnecting(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = question.trim();
    if (!clean) return;
    setMcpRoute(routeWithLocalKnowledgeAi(clean));
    setEvidence([]);
    setLoading(true);
    try {
      const localKnowledge = dispatchMcpToolCall('mungil.explain_engine', {
        topic: clean.slice(0, 256),
      }) as { entries?: GuideEvidence[] };
      const localEntries = Array.isArray(localKnowledge.entries) ? localKnowledge.entries.slice(0, 6) : [];

      if (useLmForGuide && lmConnected && selectedLmModel) {
        if (lmClientRef.current) {
          const text = await generateLmStudioChat(
            lmClientRef.current,
            selectedLmModel,
            [
              {
                role: 'system',
                content:
                  'You are Qolbu AI Guide for MungilEngine. Use the supplied evidence accurately and distinguish tested behavior from design targets.',
              },
              {
                role: 'user',
                content: `Evidence:\n${localEntries.map((x) => `${x.title}: ${x.content}`).join('\n') || 'None'}\n\nQuestion: ${clean}`,
              },
            ],
            { maxTokens: 512, temperature: 0.3 }
          );
          setAnswer(`[lm-studio · ${selectedLmModel}] ${text}`);
          setEvidence(localEntries);
          return;
        }
        const lmHttp = await backendFetch('/api/ai/lm-studio/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpointUrl: lmEndpoint.trim(),
            allowPrivateNetwork: allowLan,
            model: selectedLmModel,
            messages: [
              {
                role: 'system',
                content: 'You are Qolbu AI Guide for MungilEngine. Keep answers concise and factual.',
              },
              { role: 'user', content: clean },
            ],
            maxTokens: 512,
          }),
        });
        if (lmHttp.ok) {
          const payload = (await lmHttp.json()) as { text?: string; model?: string };
          if (payload.text) {
            setAnswer(`[lm-studio · ${payload.model || selectedLmModel}] ${payload.text}`);
            setEvidence(localEntries);
            return;
          }
        }
      }

      const resp = await backendFetch('/api/ai/guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean }),
      });
      const data = (await resp.json()) as {
        answer?: string;
        provider?: string;
        model?: string;
        error?: string;
        evidence?: GuideEvidence[];
      };
      if (!resp.ok) {
        setAnswer(data.error || 'Guide endpoint unavailable.');
        setEvidence([]);
      } else {
        setAnswer(`[${data.provider}${data.model ? ` · ${data.model}` : ''}] ${data.answer || ''}`);
        setEvidence(Array.isArray(data.evidence) ? data.evidence.slice(0, 6) : []);
      }
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Unable to reach AI Guide.');
      setEvidence([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectMcpTool = (toolName: string) => {
    setSelectedMcpTool(toolName);
    setMcpError('');
    setMcpOutput('');
    if (SAMPLE_MCP_ARGS[toolName]) {
      setMcpArgsText(SAMPLE_MCP_ARGS[toolName]!);
    } else {
      const def = MCP_TOOL_CATALOG.find((t) => t.name === toolName);
      setMcpArgsText(JSON.stringify(def?.inputSchema.required ? {} : {}, null, 2));
    }
  };

  const handleRunMcpTool = () => {
    setMcpError('');
    setMcpOutput('');
    try {
      const parsed = JSON.parse(mcpArgsText || '{}') as Record<string, unknown>;
      const result = dispatchMcpToolCall(selectedMcpTool, parsed);
      setMcpOutput(JSON.stringify(result, null, 2));
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'MCP execution failed.');
    }
  };

  const copyConfigText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 1800);
    }).catch(() => undefined);
  };

  const stdioConfigJson = JSON.stringify(
    {
      mcpServers: {
        mungilEngine: {
          command: 'node',
          args: ['tools/mcp-server.mjs'],
        },
      },
    },
    null,
    2
  );

  const originStr = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const httpConfigJson = JSON.stringify(
    {
      endpoint: `${originStr}/api/mcp`,
      protocolVersion: studioStatus?.aiStudio?.mcp.latestProtocol ?? '2026-07-28',
      headers: {
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        Authorization: 'Bearer <MUNGIL_API_TOKEN>',
      },
    },
    null,
    2
  );

  return (
    <div className="space-y-4">
      {/* 1. Qolbu AI Guide */}
      <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Bot className="w-4 h-4 text-cyan-500 shrink-0" />
            <span>Qolbu AI Guide</span>
          </div>
          {useLmForGuide && lmConnected && selectedLmModel && (
            <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate max-w-[165px]">
              Local: {selectedLmModel}
            </span>
          )}
        </div>

        <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about runtime, physics, or engine architecture..."
            className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{loading ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>

        {answer && (
          <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {answer}
          </div>
        )}

        {evidence.length > 0 && (
          <section aria-label="Repository evidence" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] p-3 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-cyan-600 dark:text-cyan-300">Evidence</h3>
            {evidence.map((item) => (
              <article key={item.id} className="border-t border-slate-200 dark:border-slate-800 pt-2 first:border-0 first:pt-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{item.content}</p>
              </article>
            ))}
          </section>
        )}

        <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
          <Compass className="w-4 h-4 text-amber-500 shrink-0" />
          <span className="truncate">
            Route: <strong className="text-amber-700 dark:text-amber-300">{mcpRoute.recommendedAdapter.freeReplacement}</strong> ·{' '}
            <strong className="text-cyan-700 dark:text-cyan-300">{mcpRoute.recommendedProvider.name}</strong>
          </span>
        </div>
      </div>

      {/* 2. Google AI Studio & Provider Readiness (Server-Managed, Zero Key UI) */}
      <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>AI Studio &amp; Provider Readiness</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshAiStudioStatus()}
            disabled={statusLoading}
            aria-label="Refresh AI Studio status"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {statusError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {statusError}
          </div>
        )}

        {studioStatus?.aiStudio && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-white">
                <span>Google AI Studio</span>
                <span className={`font-mono text-[11px] ${studioStatus.aiStudio.geminiConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {studioStatus.aiStudio.geminiConfigured ? 'Server Connected' : 'Local Fallback Active'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Text: <span className="font-mono text-slate-700 dark:text-slate-300">{studioStatus.aiStudio.models.text}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Image: <span className="font-mono text-slate-700 dark:text-slate-300">{studioStatus.aiStudio.models.imagePro}</span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-white">
                <span>Media &amp; Runtime</span>
                <span className="font-mono text-[11px] text-cyan-600 dark:text-cyan-300">
                  {healthReady?.ready ? 'Ready' : 'Active'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Audio: <span className="font-mono text-slate-700 dark:text-slate-300">{studioStatus.aiStudio.models.musicClip}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Video: <span className="font-mono text-slate-700 dark:text-slate-300">{studioStatus.aiStudio.models.video}</span>
              </div>
            </div>
          </div>
        )}

        {studioStatus?.providers && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
            {studioStatus.providers.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">{p.label || p.name || p.id}</div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {p.implementedTasks?.length ? p.implementedTasks.join(' · ') : p.defaultModel || p.id}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    p.configured
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p.configured ? 'Ready' : 'Offline'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Local AI (LM Studio) Bridge */}
      <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Cpu className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Local AI (LM Studio)</span>
          </div>
          <span
            className={`text-[11px] font-mono font-semibold ${
              lmConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {lmConnected ? 'Connected' : 'Standby'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            aria-label="LM Studio endpoint URL"
            value={lmEndpoint}
            onChange={(e) => setLmEndpoint(e.target.value)}
            placeholder="ws://127.0.0.1:1234"
            className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={lmConnecting}
              onClick={() => void handleProbeLmStudio()}
              className="flex-1 sm:flex-initial min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              <span>{lmConnecting ? 'Probing...' : 'Connect'}</span>
            </button>
            {lmConnected && (
              <button
                type="button"
                onClick={() => void handleDisconnectLmStudio()}
                aria-label="Disconnect LM Studio"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] text-slate-700 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <Unplug className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="inline-flex min-h-[36px] items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={allowLan}
              onChange={(e) => setAllowLan(e.target.checked)}
              className="h-4 w-4 accent-amber-500"
            />
            <span>Allow private LAN host</span>
          </label>
          {lmModels.length > 0 && (
            <label className="inline-flex min-h-[36px] items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useLmForGuide}
                onChange={(e) => setUseLmForGuide(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              <span>Use Local AI in Qolbu Guide</span>
            </label>
          )}
        </div>

        {lmModels.length > 0 && (
          <select
            aria-label="LM Studio model"
            value={selectedLmModel}
            onChange={(e) => setSelectedLmModel(e.target.value)}
            className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs font-mono text-slate-900 dark:text-white"
          >
            {lmModels.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}

        {lmFeedback && (
          <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
            {lmFeedback}
          </div>
        )}
      </div>

      {/* 4. MCP Hub & Interactive Tool Runner */}
      <details className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4" open>
        <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <Terminal className="w-4 h-4 text-cyan-500" />
          <span>MCP Hub &amp; Interactive Tool Runner ({MCP_TOOL_CATALOG.length} tools)</span>
        </summary>

        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">Stdio MCP (Local Host)</span>
                <button
                  type="button"
                  onClick={() => copyConfigText('stdio', stdioConfigJson)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  {copiedId === 'stdio' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'stdio' ? 'Copied' : 'Copy JSON'}</span>
                </button>
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                node tools/mcp-server.mjs
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">HTTP MCP (2026-07-28)</span>
                <button
                  type="button"
                  onClick={() => copyConfigText('http', httpConfigJson)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  {copiedId === 'http' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'http' ? 'Copied' : 'Copy JSON'}</span>
                </button>
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                POST /api/mcp (Bearer token)
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Select MCP tool"
              value={selectedMcpTool}
              onChange={(e) => handleSelectMcpTool(e.target.value)}
              className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs font-mono text-slate-900 dark:text-white"
            >
              {MCP_TOOL_CATALOG.map((tool) => (
                <option key={tool.name} value={tool.name}>
                  {tool.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleRunMcpTool}
              className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Tool</span>
            </button>
          </div>

          <textarea
            aria-label="MCP tool JSON arguments"
            rows={4}
            value={mcpArgsText}
            onChange={(e) => setMcpArgsText(e.target.value)}
            className="w-full rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 p-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-400"
          />

          {mcpError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {mcpError}
            </div>
          )}

          {mcpOutput && (
            <pre className="max-h-56 overflow-auto rounded-xl bg-slate-950 text-emerald-300 p-3 text-[11px] font-mono leading-relaxed">
              {mcpOutput}
            </pre>
          )}
        </div>
      </details>

      {/* 5. 12-Layer Architecture & Learning Path */}
      <details className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-amber-500" />
          <span>12-Layer Architecture ({LAYER_ARCHITECTURE_12.length})</span>
        </summary>
        <div className="mt-3 space-y-1.5">
          {LAYER_ARCHITECTURE_12.map((l) => (
            <div
              key={l.layer}
              className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <span className="font-mono text-amber-600 dark:text-amber-300 font-bold">L{l.layer}</span>
              <span className="font-semibold text-slate-900 dark:text-white flex-1">{l.name}</span>
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">{l.purpose}</span>
            </div>
          ))}
        </div>
      </details>

      <details className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-cyan-500" />
          <span>Modules &amp; Learning Path ({ENGINE_FUSION_MATRIX.length + QOLBU_LEARNING_LEVELS.length})</span>
        </summary>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ENGINE_FUSION_MATRIX.map((eng) => (
            <div key={eng.id} className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
              <div className="font-bold text-cyan-700 dark:text-cyan-300">{eng.name}</div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">{eng.adoptedPattern}</div>
            </div>
          ))}
          {QOLBU_LEARNING_LEVELS.map((level) => (
            <div key={level.level} className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
              <div className="font-mono font-bold text-amber-600 dark:text-amber-300">L{level.level} · {level.title}</div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">{level.objective}</div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
};
