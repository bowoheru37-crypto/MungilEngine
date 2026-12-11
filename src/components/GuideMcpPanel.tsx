import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Check,
  Compass,
  Copy,
  Cpu,
  KeyRound,
  LogIn,
  LogOut,
  Paperclip,
  Play,
  RefreshCw,
  Scale,
  Send,
  Server,
  ShieldCheck,
  Terminal,
  Unplug,
  X,
} from 'lucide-react';
import { backendFetch } from '../engine/backendConfig';
import {
  DECISION_JUDGE_PRESETS,
  type DecisionInputContent,
  type DecisionQuestionSpec,
  type NormalizedDecisionResult,
} from '../engine/decisionJudge';
import { ENGINE_FUSION_MATRIX } from '../engine/engineFusion';
import {
  createLmStudioClient,
  disposeLmStudioClient,
  generateLmStudioChat,
  probeLmStudioClient,
  type LmStudioSdkClient,
} from '../engine/lmStudioSdk';
import {
  dispatchMcpToolCall,
  handleMcpJsonRpc,
  MCP_ENGINE_PROMPTS,
  MCP_ENGINE_RESOURCES,
  MCP_TOOL_CATALOG,
} from '../engine/mcpRouter';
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

const SAMPLE_PHYSICS = {
  preset: 'Default',
  shape: 'aabb',
  width: 32,
  height: 32,
  radius: 16,
  mass: 1,
  restitution: 0.1,
  friction: 0.55,
  gravityScale: 1,
  isTrigger: false,
  linearDamping: 0.12,
};

const SAMPLE_MCP_ARGS: Record<string, string> = {
  'mungil.explain_engine': JSON.stringify({ topic: 'physics' }, null, 2),
  'mungil.physics_preset': JSON.stringify(
    {
      entity: {
        id: 'hero_1',
        name: 'Hero',
        kind: 'player',
        x: 0,
        y: 0,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: SAMPLE_PHYSICS,
      },
      preset: 'Bouncy',
    },
    null,
    2
  ),
  'mungil.group_entities': JSON.stringify(
    {
      entities: [
        { id: 'crate_a', name: 'Crate A', kind: 'prop', x: 0, y: 0, scale: 1, rotationDeg: 0, visible: true, physics: SAMPLE_PHYSICS },
        { id: 'crate_b', name: 'Crate B', kind: 'prop', x: 40, y: 0, scale: 1, rotationDeg: 0, visible: true, physics: SAMPLE_PHYSICS },
      ],
      selectedIds: ['crate_a', 'crate_b'],
      containerName: 'Ruins Props',
    },
    null,
    2
  ),
  'mungil.check_collision_overlap': JSON.stringify(
    {
      a: { id: 'player_a', name: 'Player', kind: 'player', x: 0, y: 0, scale: 1, rotationDeg: 0, visible: true, physics: SAMPLE_PHYSICS },
      b: { id: 'trigger_b', name: 'Lantern', kind: 'trigger', x: 12, y: 8, scale: 1, rotationDeg: 0, visible: true, physics: SAMPLE_PHYSICS },
    },
    null,
    2
  ),
  'mungil.optimize_asset': JSON.stringify({ sourceClass: 'pixel_sprite', width: 64, height: 64 }, null, 2),
  'mungil.forge_game_blueprint': JSON.stringify({ prompt: 'Compact lantern platformer in bamboo ruins', seed: 7 }, null, 2),
  'mungil.world_rebase': JSON.stringify({ x: 12, y: 0, z: -8 }, null, 2),
  'mungil.gameplay_ai_action': JSON.stringify(
    {
      board: [
        ['P', null, null, null, null, null, null],
        [null, null, null, null, null, null, null],
        [null, null, null, 'E', null, null, null],
        [null, null, null, null, null, null, null],
        [null, null, null, null, null, null, null],
        [null, null, null, null, null, null, null],
        [null, null, null, null, null, null, 'G'],
      ],
      player: 'P',
    },
    null,
    2
  ),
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
  'mungil.profile_mungil_targets': JSON.stringify(
    {
      source: 'module demo.profile\ncapability emit\nfn main() -> void {\n  let x: i32 = 9\n  emit(x << 2)\n}',
      optimize: true,
      maxSteps: 128,
      allowedCapabilities: ['emit'],
    },
    null,
    2
  ),
};

const SAMPLE_PROMPT_ARGS: Record<string, string> = {
  game_production_brief: JSON.stringify(
    {
      brief: 'Low-poly dawn island survival platformer optimized for 30 FPS on Itel A70.',
      targetPlatform: 'android',
    },
    null,
    2
  ),
  mungil_script_authoring: JSON.stringify(
    {
      goal: 'Emit stepped patrol waypoints 1..4 using Q8.8 fixed point arithmetic.',
      profile: 'pure',
    },
    null,
    2
  ),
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
  const [mcpRunnerTab, setMcpRunnerTab] = useState<'tools' | 'resources' | 'prompts'>('tools');
  const [selectedMcpTool, setSelectedMcpTool] = useState<string>(MCP_TOOL_CATALOG[0]?.name ?? 'mungil.explain_engine');
  const [mcpArgsText, setMcpArgsText] = useState<string>(SAMPLE_MCP_ARGS['mungil.explain_engine']!);
  const [selectedMcpResource, setSelectedMcpResource] = useState<string>(MCP_ENGINE_RESOURCES[0].uri);
  const [selectedMcpPrompt, setSelectedMcpPrompt] = useState<string>(MCP_ENGINE_PROMPTS[0].name);
  const [mcpPromptArgsText, setMcpPromptArgsText] = useState<string>(SAMPLE_PROMPT_ARGS[MCP_ENGINE_PROMPTS[0].name]!);
  const [mcpOutput, setMcpOutput] = useState<string>('');
  const [mcpError, setMcpError] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');

  // MCP OAuth 2.1 + Google OpenID Connect
  const [authStatus, setAuthStatus] = useState<{
    authenticated: boolean;
    googleOidcConfigured: boolean;
    redirectUri: string;
    issuer: string;
    jwksUri: string;
    activeKid: string;
    user: { sub: string; email: string; name: string; picture: string | null; provider: string } | null;
  } | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [oauthDiscoverySummary, setOauthDiscoverySummary] = useState('');
  const oauthPopupRef = useRef<Window | null>(null);

  // Sort, Score & Decide (gemini-decision-1)
  const [decisionPresetId, setDecisionPresetId] = useState<string>(DECISION_JUDGE_PRESETS[0]!.id);
  const [decisionInputText, setDecisionInputText] = useState<string>(DECISION_JUDGE_PRESETS[0]!.sampleInput);
  const [decisionAttachment, setDecisionAttachment] = useState<{
    name: string;
    block: Exclude<DecisionInputContent, { type: 'text' }>;
  } | null>(null);
  const [decisionRulePrompt, setDecisionRulePrompt] = useState<string>(
    DECISION_JUDGE_PRESETS[0]!.questions.mobile_budget_ok?.type === 'noul'
      ? DECISION_JUDGE_PRESETS[0]!.questions.mobile_budget_ok.instructions
      : ''
  );
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState('');
  const [decisionResult, setDecisionResult] = useState<NormalizedDecisionResult | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const resp = await backendFetch('/api/auth/status', { credentials: 'include' });
      if (resp.ok) {
        const data = (await resp.json()) as typeof authStatus;
        setAuthStatus(data);
      }
    } catch {
      // Leave previous authStatus untouched on transient error
    }
  }, []);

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
    void refreshAuthStatus();
    return () => {
      const client = lmClientRef.current;
      lmClientRef.current = null;
      if (client) {
        void disposeLmStudioClient(client).catch(() => undefined);
      }
    };
  }, [refreshAiStudioStatus, refreshAuthStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (oauthPopupRef.current && event.source !== oauthPopupRef.current) return;
      const msg = event.data as { type?: string; error?: string } | null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'OAUTH_AUTH_SUCCESS') {
        setAuthLoading(false);
        setAuthMessage('Signed in with Google OpenID Connect.');
        oauthPopupRef.current = null;
        void refreshAuthStatus();
      } else if (msg.type === 'OAUTH_AUTH_ERROR') {
        setAuthLoading(false);
        setAuthMessage(msg.error || 'Google sign-in failed.');
        oauthPopupRef.current = null;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [refreshAuthStatus]);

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
    setMcpArgsText(SAMPLE_MCP_ARGS[toolName] ?? '{}');
  };

  const handleSelectMcpPrompt = (promptName: string) => {
    setSelectedMcpPrompt(promptName);
    setMcpError('');
    setMcpOutput('');
    setMcpPromptArgsText(SAMPLE_PROMPT_ARGS[promptName] ?? '{}');
  };

  const handleSwitchMcpTab = (tab: 'tools' | 'resources' | 'prompts') => {
    setMcpRunnerTab(tab);
    setMcpError('');
    setMcpOutput('');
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

  const handleReadMcpResource = () => {
    setMcpError('');
    setMcpOutput('');
    const response = handleMcpJsonRpc({
      jsonrpc: '2.0',
      id: 'ui_resource',
      method: 'resources/read',
      params: { uri: selectedMcpResource },
    }) as { result?: { contents?: Array<{ text?: string }> }; error?: { message?: string } } | null;
    if (response?.error) {
      setMcpError(response.error.message || 'Resource read failed.');
      return;
    }
    const text = response?.result?.contents?.[0]?.text ?? JSON.stringify(response?.result ?? {}, null, 2);
    setMcpOutput(text);
  };

  const handleGetMcpPrompt = () => {
    setMcpError('');
    setMcpOutput('');
    try {
      const parsed = JSON.parse(mcpPromptArgsText || '{}') as Record<string, unknown>;
      const response = handleMcpJsonRpc({
        jsonrpc: '2.0',
        id: 'ui_prompt',
        method: 'prompts/get',
        params: { name: selectedMcpPrompt, arguments: parsed },
      }) as { result?: unknown; error?: { message?: string } } | null;
      if (response?.error) {
        setMcpError(response.error.message || 'Prompt lookup failed.');
        return;
      }
      setMcpOutput(JSON.stringify(response?.result ?? {}, null, 2));
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Invalid prompt JSON arguments.');
    }
  };

  const activeMcpToolSpec = MCP_TOOL_CATALOG.find((t) => t.name === selectedMcpTool);
  const activeMcpResourceSpec = MCP_ENGINE_RESOURCES.find((r) => r.uri === selectedMcpResource);
  const activeMcpPromptSpec = MCP_ENGINE_PROMPTS.find((p) => p.name === selectedMcpPrompt);

  const copyConfigText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 1800);
    }).catch(() => undefined);
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthMessage('');
    try {
      const resp = await backendFetch('/api/auth/google/url', { credentials: 'include' });
      const data = (await resp.json()) as { ok?: boolean; url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setAuthMessage(data.error || `Google OIDC unavailable (${resp.status}).`);
        setAuthLoading(false);
        return;
      }
      const popup = window.open(data.url, 'mungil_google_oidc', 'width=600,height=700');
      if (!popup) {
        setAuthMessage('Popup was blocked by the browser. Allow popups for this site and try again.');
        setAuthLoading(false);
        return;
      }
      oauthPopupRef.current = popup;
      const timer = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(timer);
          if (oauthPopupRef.current === popup) {
            oauthPopupRef.current = null;
            setAuthLoading(false);
          }
        }
      }, 500);
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setAuthLoading(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthLoading(true);
    setAuthMessage('');
    try {
      const resp = await backendFetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (resp.ok) {
        setAuthMessage('Signed out.');
        await refreshAuthStatus();
      } else {
        setAuthMessage(`Sign-out returned HTTP ${resp.status}.`);
      }
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Unable to sign out.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOAuthMetadata = async () => {
    setOauthDiscoverySummary('');
    try {
      const [prmRes, asmRes, jwksRes] = await Promise.all([
        backendFetch('/.well-known/oauth-protected-resource'),
        backendFetch('/.well-known/oauth-authorization-server'),
        backendFetch('/oauth/jwks'),
      ]);
      const prm = (await prmRes.json()) as { resource?: string; scopes_supported?: string[] };
      const asm = (await asmRes.json()) as { issuer?: string; code_challenge_methods_supported?: string[] };
      const jwks = (await jwksRes.json()) as { keys?: Array<{ kid?: string }> };
      setOauthDiscoverySummary(
        `Resource: ${prm.resource ?? 'n/a'} | PKCE: ${(asm.code_challenge_methods_supported ?? []).join(',')} | JWKS kids: ${(jwks.keys ?? []).map((k) => k.kid).join(', ')}`
      );
    } catch (err) {
      setOauthDiscoverySummary(err instanceof Error ? err.message : 'Failed to fetch OAuth metadata.');
    }
  };

  const handleSelectDecisionPreset = (presetId: string) => {
    const preset = DECISION_JUDGE_PRESETS.find((p) => p.id === presetId) ?? DECISION_JUDGE_PRESETS[0]!;
    setDecisionPresetId(preset.id);
    setDecisionInputText(preset.sampleInput);
    const firstNoul = Object.values(preset.questions).find((q) => q.type === 'noul');
    setDecisionRulePrompt(firstNoul?.instructions ?? '');
    setDecisionError('');
    setDecisionResult(null);
  };

  const handleDecisionFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mime = (file.type || '').toLowerCase();
    const kind: 'image' | 'audio' | 'video' | 'document' | null = mime === 'application/pdf'
      ? 'document'
      : mime.startsWith('image/')
        ? 'image'
        : mime.startsWith('audio/')
          ? 'audio'
          : mime.startsWith('video/')
            ? 'video'
            : null;
    if (!kind) {
      setDecisionError('Unsupported attachment type. Choose image, audio, video, or PDF.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setDecisionError('Attachment must be 6 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] ?? '' : '';
      if (!base64) {
        setDecisionError('Failed to read attachment bytes.');
        return;
      }
      setDecisionError('');
      if (kind === 'document') {
        setDecisionAttachment({
          name: file.name,
          block: { type: 'document', data: base64, mime_type: 'application/pdf', resolution: 'medium' },
        });
      } else if (kind === 'audio') {
        setDecisionAttachment({
          name: file.name,
          block: { type: 'audio', data: base64, mime_type: mime },
        });
      } else {
        setDecisionAttachment({
          name: file.name,
          block: { type: kind, data: base64, mime_type: mime, resolution: 'medium' },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunDecisionJudge = async () => {
    const preset = DECISION_JUDGE_PRESETS.find((p) => p.id === decisionPresetId) ?? DECISION_JUDGE_PRESETS[0]!;
    const cleanText = decisionInputText.trim();
    if (!cleanText && !decisionAttachment) {
      setDecisionError('Enter text or attach a file before running Sort, Score & Decide.');
      return;
    }
    setDecisionLoading(true);
    setDecisionError('');
    setDecisionResult(null);

    const questionsCopy: Record<string, DecisionQuestionSpec> = {};
    for (const [k, spec] of Object.entries(preset.questions)) {
      if (spec.type === 'noul' && decisionRulePrompt.trim()) {
        questionsCopy[k] = { ...spec, instructions: decisionRulePrompt.trim() };
      } else {
        questionsCopy[k] = spec;
      }
    }

    const inputPayload: string | DecisionInputContent[] = decisionAttachment
      ? [
          ...(cleanText ? [{ type: 'text' as const, text: cleanText }] : []),
          decisionAttachment.block,
        ]
      : cleanText;

    try {
      const resp = await backendFetch('/api/ai/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: inputPayload,
          questions: questionsCopy,
        }),
      });
      const data = (await resp.json()) as NormalizedDecisionResult & { ok?: boolean; error?: string; code?: string };
      if (!resp.ok) {
        setDecisionError(
          data.error ? `${data.code ? `[${data.code}] ` : ''}${data.error}` : `Decisions API returned HTTP ${resp.status}.`
        );
        return;
      }
      setDecisionResult(data);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Unable to reach Decisions API.');
    } finally {
      setDecisionLoading(false);
    }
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

      {/* 3b. Sort, Score & Decide (gemini-decision-1) */}
      <div
        data-testid="decisions-judge-card"
        className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Scale className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Sort, Score &amp; Decide</span>
          </div>
          <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-300">
            gemini-decision-1
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            aria-label="Decision rubric preset"
            value={decisionPresetId}
            onChange={(e) => handleSelectDecisionPreset(e.target.value)}
            className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs font-semibold text-slate-900 dark:text-white"
          >
            {DECISION_JUDGE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
          <label className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
            <Paperclip className="w-3.5 h-3.5 text-cyan-500" />
            <span>Attach Media/PDF</span>
            <input
              type="file"
              aria-label="Attach image, audio, video, or PDF for decision evaluation"
              accept="image/png,image/jpeg,image/webp,image/gif,audio/wav,audio/mp3,audio/mpeg,audio/ogg,video/mp4,video/webm,application/pdf"
              onChange={handleDecisionFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {decisionAttachment && (
          <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/30 px-3 py-2 text-xs text-cyan-800 dark:text-cyan-200 flex items-center justify-between gap-2">
            <span className="truncate font-mono">
              {decisionAttachment.block.type.toUpperCase()}: {decisionAttachment.name}
            </span>
            <button
              type="button"
              onClick={() => setDecisionAttachment(null)}
              aria-label="Remove decision attachment"
              className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center hover:bg-cyan-500/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <textarea
          aria-label="Submission text to sort, check, or score"
          rows={3}
          value={decisionInputText}
          onChange={(e) => setDecisionInputText(e.target.value)}
          placeholder="Paste design doc, sprite description, build telemetry, or gameplay notes..."
          className="w-full rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 p-2.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-400"
        />

        <input
          type="text"
          aria-label="Binary rule check prompt"
          value={decisionRulePrompt}
          onChange={(e) => setDecisionRulePrompt(e.target.value)}
          placeholder="Rule check (noul) question..."
          className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-400"
        />

        <button
          type="button"
          onClick={() => void handleRunDecisionJudge()}
          disabled={decisionLoading}
          className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <Scale className="w-4 h-4" />
          <span>{decisionLoading ? 'Evaluating with gemini-decision-1...' : 'Run Calibrated Judge'}</span>
        </button>

        {decisionError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {decisionError}
          </div>
        )}

        {decisionResult && decisionResult.answers.length > 0 && (
          <div className="space-y-2 pt-1">
            {decisionResult.answers.map((ans) => (
              <div
                key={ans.id}
                className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {ans.id} · {ans.type.toUpperCase()}
                  </span>
                  <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-300">
                    Conf {(ans.confidence * 100).toFixed(1)}%
                  </span>
                </div>
                {ans.type === 'noul' && typeof ans.noul === 'number' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {ans.verdict ? 'PASS (True)' : 'FAIL (False)'}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        p={(ans.noul * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500"
                        style={{ width: `${Math.max(2, Math.min(100, Math.round(ans.noul * 100)))}%` }}
                      />
                    </div>
                  </div>
                )}
                {ans.type === 'choice' && (
                  <div className="text-[11px] text-slate-700 dark:text-slate-200">
                    Category: <strong className="font-mono text-cyan-600 dark:text-cyan-300">{ans.choice || 'none'}</strong>
                  </div>
                )}
                {ans.type === 'score' && (
                  <div className="text-[11px] text-slate-700 dark:text-slate-200">
                    Score: <strong className="font-mono text-amber-600 dark:text-amber-300">{typeof ans.score === 'number' ? ans.score.toFixed(2) : '-'}</strong>
                    {ans.legend ? ` — ${ans.legend}` : ''}
                  </div>
                )}
                {ans.probabilities && (
                  <div className="grid grid-cols-1 gap-1 pt-1">
                    {Object.entries(ans.probabilities)
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 4)
                      .map(([label, prob]) => (
                        <div key={label} className="flex items-center gap-2 text-[10px] font-mono">
                          <span className="w-24 truncate text-slate-600 dark:text-slate-400">{label}</span>
                          <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-cyan-500"
                              style={{ width: `${Math.max(2, Math.min(100, Math.round(prob * 100)))}%` }}
                            />
                          </div>
                          <span className="w-10 text-right text-slate-600 dark:text-slate-300">
                            {(prob * 100).toFixed(0)}%
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. MCP OAuth 2.1 + Google OpenID Connect & Hub */}
      <details
        data-testid="mcp-oauth-hub"
        className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4"
        open
      >
        <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <Terminal className="w-4 h-4 text-cyan-500" />
          <span>MCP Hub, OAuth 2.1 &amp; Runner ({MCP_TOOL_CATALOG.length} tools)</span>
        </summary>

        <div className="mt-3 space-y-3">
          {/* OAuth 2.1 & Google OIDC Box */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                <KeyRound className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span>OAuth 2.1 + Google OIDC</span>
              </div>
              <span
                className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${
                  authStatus?.authenticated
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : authStatus?.googleOidcConfigured
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {authStatus?.authenticated
                  ? 'Signed In'
                  : authStatus?.googleOidcConfigured
                    ? 'OIDC Ready'
                    : 'Config Needed'}
              </span>
            </div>

            {authStatus?.user ? (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                <span className="truncate">
                  {authStatus.user.name} ({authStatus.user.email})
                </span>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  disabled={authLoading}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={authLoading}
                  className="min-h-[40px] px-3.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{authLoading ? 'Opening Google...' : 'Sign in with Google'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleVerifyOAuthMetadata()}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Verify Discovery &amp; JWKS
                </button>
              </div>
            )}

            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-all">
              Callback: {authStatus?.redirectUri || `${originStr}/auth/callback`}
              {authStatus?.activeKid ? ` | ES256 kid: ${authStatus.activeKid}` : ''}
            </div>

            {oauthDiscoverySummary && (
              <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 break-all">
                {oauthDiscoverySummary}
              </div>
            )}

            {authMessage && (
              <div className="text-[11px] text-amber-700 dark:text-amber-300">{authMessage}</div>
            )}
          </div>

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
                <span className="font-semibold text-slate-900 dark:text-white">HTTP MCP (2026-07-28 + OAuth 2.1)</span>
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
                POST /api/mcp (Bearer OAuth 2.1 JWT)
              </div>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="MCP Runner Mode"
            className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-[#090d16] p-1 border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mcpRunnerTab === 'tools'}
              onClick={() => handleSwitchMcpTab('tools')}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                mcpRunnerTab === 'tools'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
              }`}
            >
              Tools ({MCP_TOOL_CATALOG.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mcpRunnerTab === 'resources'}
              onClick={() => handleSwitchMcpTab('resources')}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                mcpRunnerTab === 'resources'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
              }`}
            >
              Resources ({MCP_ENGINE_RESOURCES.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mcpRunnerTab === 'prompts'}
              onClick={() => handleSwitchMcpTab('prompts')}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                mcpRunnerTab === 'prompts'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
              }`}
            >
              Prompts ({MCP_ENGINE_PROMPTS.length})
            </button>
          </div>

          {mcpRunnerTab === 'tools' && (
            <>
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
                  className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Run Tool</span>
                </button>
              </div>

              {activeMcpToolSpec && (
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeMcpToolSpec.description}
                  {activeMcpToolSpec.annotations?.readOnlyHint ? ' · Read-only & deterministic' : ''}
                </p>
              )}

              <textarea
                aria-label="MCP tool JSON arguments"
                rows={4}
                value={mcpArgsText}
                onChange={(e) => setMcpArgsText(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 p-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </>
          )}

          {mcpRunnerTab === 'resources' && (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Select MCP resource"
                  value={selectedMcpResource}
                  onChange={(e) => {
                    setSelectedMcpResource(e.target.value);
                    setMcpError('');
                    setMcpOutput('');
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs font-mono text-slate-900 dark:text-white"
                >
                  {MCP_ENGINE_RESOURCES.map((res) => (
                    <option key={res.uri} value={res.uri}>
                      {res.uri}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleReadMcpResource}
                  className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Read Resource</span>
                </button>
              </div>
              {activeMcpResourceSpec && (
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeMcpResourceSpec.description}
                </p>
              )}
            </>
          )}

          {mcpRunnerTab === 'prompts' && (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Select MCP prompt"
                  value={selectedMcpPrompt}
                  onChange={(e) => handleSelectMcpPrompt(e.target.value)}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs font-mono text-slate-900 dark:text-white"
                >
                  {MCP_ENGINE_PROMPTS.map((prompt) => (
                    <option key={prompt.name} value={prompt.name}>
                      {prompt.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleGetMcpPrompt}
                  className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Build Prompt</span>
                </button>
              </div>
              {activeMcpPromptSpec && (
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeMcpPromptSpec.description}
                </p>
              )}
              <textarea
                aria-label="MCP prompt JSON arguments"
                rows={4}
                value={mcpPromptArgsText}
                onChange={(e) => setMcpPromptArgsText(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 p-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </>
          )}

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
