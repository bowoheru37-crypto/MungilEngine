import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HumanoidGeneratorPanel } from './HumanoidGeneratorPanel';
import { backendFetch } from '../engine/backendConfig';
import { Cpu, Download, ImagePlus, Layers, Palette, RefreshCw, Sparkles, Wand2 } from 'lucide-react';
import { diversifyConceptPrompt } from '../engine/conceptDiversifier';
import {
  DEFAULT_GENERATION_CONTEXT,
  allocateVariationSalt,
  buildDescriptivePromptFromContext,
  proceduralSpriteEngine,
} from '../engine/generators';
import {
  createForgedImageFromPrompt,
  editForgedImage,
  nextForgeSalt,
  type ForgedImageAsset,
  type ImageForgeEditOp,
} from '../engine/imageForge';
import { runMultiAgentGamePipeline } from '../engine/multiAgentStudio';
import { analyzeConceptPrompt } from '../engine/conceptIntelligence';
import { applyBuiltInAssetReference, createAdaptiveGamePlan, searchBuiltInAssetsForRequest, validateAdaptiveGamePlan } from '../engine/adaptiveGamePipeline';
import { createSeededAgentKnowledgeBase } from '../engine/knowledgeBase';
import {
  buildPromptDirectorBrief,
  PROMPT_DIRECTOR_JSON_SCHEMA,
  PROMPT_DIRECTOR_SYSTEM_PROMPT,
  type PromptDirectorPackage,
  validatePromptDirectorPackage,
} from '../engine/promptDirector';
import type { LmStudioDownloadedModel, LmStudioSdkClient } from '../engine/lmStudioSdk';
import { applyConceptDraftToGenerationContext, buildConceptGenerationDraft } from '../engine/conceptAdapters';
import type {
  ArtStyle,
  ArtStyleId,
  BehavioralStyle,
  CameraPerspective,
  GameBlueprint,
  GenerationContext,
  MultiAgentRunResult,
  SkillMovement,
} from '../engine/types';

interface GeneratorStudioPanelProps {
  activeStyleId: ArtStyleId;
  onApplyBlueprint: (blueprint: GameBlueprint) => void;
}

const PERSPECTIVES: Array<{ id: CameraPerspective; label: string }> = [
  { id: 'side_scrolling', label: 'Side-Scrolling' },
  { id: 'top_down', label: 'Top-Down' },
  { id: 'isometric', label: 'Isometric 2.5D' },
  { id: 'orthographic_2_5d', label: '2.5D Parallax' },
  { id: 'first_person', label: 'First-Person' },
  { id: 'third_person', label: 'Third-Person' },
  { id: 'portrait_bust', label: 'Portrait 256px' },
];

const ART_STYLES_OPTIONS: Array<{ id: ArtStyle; label: string }> = [
  { id: 'pixel_art', label: 'Pixel Art' },
  { id: 'retro_8bit', label: 'Retro 8-Bit' },
  { id: 'anime_cel', label: 'Anime Cel' },
  { id: 'clay_pastel', label: 'Clay Pastel' },
  { id: 'cyberpunk_neon', label: 'Cyberpunk Neon' },
  { id: 'dark_gothic', label: 'Dark Gothic' },
  { id: 'flat_vector', label: 'Flat Vector' },
  { id: 'watercolor_hand', label: 'Watercolor' },
  { id: 'isometric_tactical', label: 'Isometric Tactical' },
  { id: 'lowpoly_3d', label: 'Low-Poly 3D' },
  { id: 'semi_realistic_pbr', label: 'Mobile PBR-Lite' },
  { id: 'retro_raycast', label: 'Pseudo-3D Raycast' },
];

const SKILLS: Array<{ id: SkillMovement; label: string }> = [
  { id: 'dash_slash', label: 'Dash Slash' },
  { id: 'idle_guard', label: 'Idle Guard' },
  { id: 'aerial_leap', label: 'Aerial Leap' },
  { id: 'arcane_cast', label: 'Arcane Cast' },
  { id: 'stealth_roll', label: 'Stealth Roll' },
  { id: 'heavy_slam', label: 'Heavy Slam' },
  { id: 'ranged_volley', label: 'Ranged Volley' },
];

const BEHAVIORS: Array<{ id: BehavioralStyle; label: string }> = [
  { id: 'heroic_guardian', label: 'Heroic Guardian' },
  { id: 'agile_trickster', label: 'Agile Trickster' },
  { id: 'stoic_tank', label: 'Stoic Tank' },
  { id: 'tactical_support', label: 'Tactical Support' },
  { id: 'feral_hunter', label: 'Feral Hunter' },
  { id: 'mystic_sage', label: 'Mystic Sage' },
];

const DRESS_PRESETS = ['Lantern Traveler Cloak', 'Neon Cyber Jacket', 'Royal Paladin Armor', 'Mystic Shrine Robe'];
const HAIR_PRESETS = ['Windswept Dark Ponytail', 'Golden Spiky Crown', 'Silver Bob Cut', 'Crimson Curly Waves'];

export const GeneratorStudioPanel: React.FC<GeneratorStudioPanelProps> = ({
  onApplyBlueprint,
}) => {
  const [prompt, setPrompt] = useState('Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail');
  const [seed, setSeed] = useState(2026);
  const [initialSalt] = useState(() => nextForgeSalt());
  const [variationSalt, setVariationSalt] = useState(initialSalt);
  const [imageSize, setImageSize] = useState<64 | 128>(64);
  const [imageProvider, setImageProvider] = useState<'auto' | 'local-fast-raster' | 'stable-diffusion-webui' | 'comfyui' | 'cloudflare-workers-ai' | 'stability-ai'>('auto');
  const [imageResolution, setImageResolution] = useState(1024);
  const [imageSteps, setImageSteps] = useState(28);
  const [imageCfgScale, setImageCfgScale] = useState(7);
  const [imageGuidanceScale, setImageGuidanceScale] = useState(7);
  const [imageDenoise, setImageDenoise] = useState(1);
  const [imageSampler, setImageSampler] = useState('DPM++ 2M');
  const [imageScheduler, setImageScheduler] = useState('karras');
  const [imageAspectRatio, setImageAspectRatio] = useState('1:1');
  const [imageStylePreset, setImageStylePreset] = useState('');
  const [imageModel, setImageModel] = useState('');
  const [imageApiKey, setImageApiKey] = useState('');
  const [imageAccountId, setImageAccountId] = useState('');
  const [showImageApiKey, setShowImageApiKey] = useState(false);
  const [imageNegativePrompt, setImageNegativePrompt] = useState('blurry, low quality, malformed anatomy, duplicate subject, unwanted text, watermark');
  const [generatedImageDataUrl, setGeneratedImageDataUrl] = useState<string | null>(null);
  const [generatedImageMimeType, setGeneratedImageMimeType] = useState('image/png');
  const [generatedImageIsExternal, setGeneratedImageIsExternal] = useState(false);
  const [generatedImageLabel, setGeneratedImageLabel] = useState('No image generated yet');
  const [imageConfiguredProviders, setImageConfiguredProviders] = useState<string[]>(['local-fast-raster']);
  const [imageProviderStatus, setImageProviderStatus] = useState('Checking configured image providers...');
  const [context, setContext] = useState<GenerationContext>(DEFAULT_GENERATION_CONTEXT);
  const [forgeResult, setForgeResult] = useState<MultiAgentRunResult | null>(null);
  const [serverStatus, setServerStatus] = useState<string>('');
  const [isCallingServer, setIsCallingServer] = useState(false);
  const [directorResult, setDirectorResult] = useState<PromptDirectorPackage | null>(null);
  const [isCallingDirector, setIsCallingDirector] = useState(false);
  const [builtInAssetStatus, setBuiltInAssetStatus] = useState('');
  const [directorStatus, setDirectorStatus] = useState('');
  const [textAiProvider, setTextAiProvider] = useState('auto');
  const [textAiApiKey, setTextAiApiKey] = useState('');
  const [textAiAccountId, setTextAiAccountId] = useState('');
  const [textAiModel, setTextAiModel] = useState('');
  const [showTextAiApiKey, setShowTextAiApiKey] = useState(false);
  const [textProviderRegistryStatus, setTextProviderRegistryStatus] = useState('Checking text AI providers...');
  const [lmEndpointUrl, setLmEndpointUrl] = useState('http://127.0.0.1:1234');
  const [lmAllowPrivateNetwork, setLmAllowPrivateNetwork] = useState(false);
  const [lmProbeStatus, setLmProbeStatus] = useState('');
  const [lmProbeData, setLmProbeData] = useState<{
    reachable: boolean;
    transport: string;
    lmStudioVersion?: string;
    loadedModels: Array<{ modelKey: string; identifier: string; displayName: string; type: string; loaded: boolean }>;
    downloadedModels: Array<{ modelKey: string; identifier: string; displayName: string; type: string; loaded: boolean }>;
  } | null>(null);
  const [isProbingLm, setIsProbingLm] = useState(false);
  const [isManagingLmModel, setIsManagingLmModel] = useState(false);
  const [isStreamingLm, setIsStreamingLm] = useState(false);
  const [lmStreamPreview, setLmStreamPreview] = useState('');
  const [lmTokenCheckResult, setLmTokenCheckResult] = useState('');
  const lmAbortRef = useRef<AbortController | null>(null);
  const [lmStudioBaseUrl, setLmStudioBaseUrl] = useState('ws://127.0.0.1:1234');
  const [lmStudioApiToken, setLmStudioApiToken] = useState('');
  const [showLmStudioApiToken, setShowLmStudioApiToken] = useState(false);
  const [lmStudioAllowPrivateNetwork, setLmStudioAllowPrivateNetwork] = useState(false);
  const [lmStudioConnected, setLmStudioConnected] = useState(false);
  const [lmStudioConnecting, setLmStudioConnecting] = useState(false);
  const [lmStudioModels, setLmStudioModels] = useState<LmStudioDownloadedModel[]>([]);
  const [lmStudioLoadedModels, setLmStudioLoadedModels] = useState<string[]>([]);
  const [lmStudioModelId, setLmStudioModelId] = useState('');
  const [lmStudioContextLength, setLmStudioContextLength] = useState('4096');
  const [lmStudioGpuRatio, setLmStudioGpuRatio] = useState('');
  const [lmStudioStatus, setLmStudioStatus] = useState('Not connected. LM Studio runs on the device hosting this browser.');
  const [lmStudioStreamPreview, setLmStudioStreamPreview] = useState('');
  const lmStudioClientRef = useRef<LmStudioSdkClient | null>(null);
  const promptDirectorAbortRef = useRef<AbortController | null>(null);
  const disposeLmStudioConnection = () => {
    const client = lmStudioClientRef.current;
    lmStudioClientRef.current = null;
    if (client) {
      void import('../engine/lmStudioSdk')
        .then((sdk) => sdk.disposeLmStudioClient(client))
        .catch(() => undefined);
    }
  };
  const [learningStatus, setLearningStatus] = useState('');
  const localKnowledgeBase = useMemo(() => {
    const knowledge = createSeededAgentKnowledgeBase();
    if (typeof window !== 'undefined') {
      try {
        const snapshot = window.localStorage.getItem('mungil.agent-knowledge.v1');
        if (snapshot) knowledge.importSnapshot(snapshot);
      } catch {
        // Keep the bundled local knowledge when browser storage is unavailable or invalid.
      }
    }
    return knowledge;
  }, []);
  const [forgedImage, setForgedImage] = useState<ForgedImageAsset>(() =>
    createForgedImageFromPrompt({
      prompt: 'Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail',
      context: DEFAULT_GENERATION_CONTEXT,
      seed: 2026,
      salt: initialSalt,
    })
  );
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [lockAdaptiveSettings, setLockAdaptiveSettings] = useState(false);
  const conceptAnalysis = useMemo(() => analyzeConceptPrompt(prompt), [prompt]);
  const conceptDraft = useMemo(() => buildConceptGenerationDraft(conceptAnalysis), [conceptAnalysis]);
  const adaptiveGamePlan = useMemo(() => createAdaptiveGamePlan(prompt, {
    ...(lockAdaptiveSettings ? { preferredDimension: context.DimensionMode, preferredCamera: context.CameraPerspective, preferredArtStyle: context.ArtStyle } : {}),
    scope: 'vertical_slice',
  }), [prompt, context.DimensionMode, context.CameraPerspective, context.ArtStyle, lockAdaptiveSettings]);
  const adaptivePlanErrors = useMemo(() => validateAdaptiveGamePlan(adaptiveGamePlan), [adaptiveGamePlan]);
  const builtInAssetMatches = useMemo(() => {
    const seenIds = new Set<string>();
    return adaptiveGamePlan.assets.flatMap((request) => {
      const next = searchBuiltInAssetsForRequest(request).find((item) => !seenIds.has(item.id));
      if (!next) return [];
      seenIds.add(next.id);
      return [{ request, item: next }];
    });
  }, [adaptiveGamePlan]);
  const effectiveContext = useMemo<GenerationContext>(() => {
    if (lockAdaptiveSettings) return context;
    const artStyleMap: Record<string, ArtStyle> = {
      pixel_art: 'pixel_art',
      anime: 'anime_cel',
      low_poly: 'lowpoly_3d',
      realistic: 'semi_realistic_pbr',
      watercolor: 'watercolor_hand',
      cyberpunk: 'cyberpunk_neon',
      stylized: 'flat_vector',
    };
    return {
      ...context,
      DimensionMode: adaptiveGamePlan.decisions.dimension,
      CameraPerspective: adaptiveGamePlan.decisions.camera.preset as CameraPerspective,
      ArtStyle: artStyleMap[adaptiveGamePlan.decisions.art.style] ?? context.ArtStyle,
    };
  }, [context, adaptiveGamePlan, lockAdaptiveSettings]);
  const diversification = useMemo(
    () =>
      diversifyConceptPrompt({
        prompt,
        seed,
        variationSalt,
        context: effectiveContext,
        analysis: conceptAnalysis,
        avoidRecentRepeat: true,
      }),
    [prompt, seed, variationSalt, effectiveContext, conceptAnalysis]
  );

  const spriteAsset = useMemo(() => {
    return proceduralSpriteEngine.generate(prompt, diversification.effectiveSeed, effectiveContext, {
      lowFpsMode: false,
      framePhase: 0,
      diversification,
    });
  }, [prompt, seed, variationSalt, effectiveContext, diversification]);

  const descriptivePrompt = useMemo(() => {
    return buildDescriptivePromptFromContext(prompt, effectiveContext, diversification);
  }, [prompt, effectiveContext, diversification]);

  useEffect(() => {
    let active = true;
    backendFetch('/api/ai/providers?task=image-generation')
      .then(async (response) => {
        const payload = await response.json() as { configuredForTask?: string[] };
        if (!response.ok || !Array.isArray(payload.configuredForTask)) throw new Error('Provider registry unavailable.');
        if (!active) return;
        const configured = payload.configuredForTask;
        setImageConfiguredProviders(configured);
        const remote = configured.filter((id) => id !== 'local-fast-raster');
        setImageProviderStatus(remote.length ? 'Configured: ' + remote.join(' · ') : 'Only local procedural Fast Forge is configured.');
        if (!remote.length) setImageProvider('local-fast-raster');
      })
      .catch((error: unknown) => {
        if (active) setImageProviderStatus(error instanceof Error ? error.message : 'Provider registry unavailable.');
      });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    backendFetch('/api/ai/providers?task=text')
      .then(async (response) => {
        const payload = await response.json() as { configuredForTask?: string[] };
        if (!response.ok || !Array.isArray(payload.configuredForTask)) throw new Error('Text AI provider registry unavailable.');
        if (!active) return;
        setTextProviderRegistryStatus(payload.configuredForTask.length
          ? 'Server-configured: ' + payload.configuredForTask.join(' · ')
          : 'No server-side text provider configured. Enter a provider API key below to test it for this session.');
      })
      .catch((error: unknown) => {
        if (active) setTextProviderRegistryStatus(error instanceof Error ? error.message : 'Text AI provider registry unavailable.');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    return () => {
      lmAbortRef.current?.abort();
      lmAbortRef.current = null;
    };
  }, []);

  useEffect(() => () => {
    promptDirectorAbortRef.current?.abort();
    disposeLmStudioConnection();
  }, []);

  // Draw crisp pixel-art RGBA buffer onto preview canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const { width, height, rgba } = spriteAsset.sprite;
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
    ctx.putImageData(imgData, 0, 0);
  }, [spriteAsset]);

  const handleRemixVariation = () => {
    const nextSalt = allocateVariationSalt();
    setVariationSalt(nextSalt);
    const created = createForgedImageFromPrompt({
      prompt,
      context,
      seed,
      salt: nextSalt,
      size: imageSize,
    });
    setForgedImage(created);
    setGeneratedImageDataUrl(created.dataUrl);
    setGeneratedImageMimeType(created.dataUrl.slice(5, created.dataUrl.indexOf(';')) || 'image/png');
    setGeneratedImageIsExternal(false);
    setGeneratedImageLabel('Local Fast Forge · Loomis V7');
    setServerStatus(
      `Remixed ${created.variantSignature || 'variant'}: ${created.silhouetteLabel || 'fresh silhouette'}`
    );
  };

  const handleGenerateImage = async () => {
    const salt = allocateVariationSalt();
    setVariationSalt(salt);
    const [ratioW, ratioH] = imageAspectRatio.split(':').map(Number);
    const width = ratioW >= ratioH ? imageResolution : Math.round(imageResolution * ratioW / ratioH);
    const height = ratioH >= ratioW ? imageResolution : Math.round(imageResolution * ratioH / ratioW);
    setServerStatus(`Generating ${imageProvider} image variant...`);
    if (imageProvider === 'local-fast-raster') {
      const created = createForgedImageFromPrompt({ prompt, context, seed, salt, size: imageSize });
      setForgedImage(created);
      setGeneratedImageDataUrl(created.dataUrl);
      setGeneratedImageMimeType(created.dataUrl.slice(5, created.dataUrl.indexOf(';')) || 'image/png');
      setGeneratedImageIsExternal(false);
      setGeneratedImageLabel('Local Fast Forge · Loomis V7');
      setServerStatus(`Local Fast Image Forge created (${created.mpak7Key})`);
      return;
    }
    try {
      const imageRequestHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if ((imageProvider === 'stability-ai' || imageProvider === 'cloudflare-workers-ai') && imageApiKey.trim()) {
        imageRequestHeaders['X-Mungil-Image-Provider'] = imageProvider;
        imageRequestHeaders['X-Mungil-Image-Key'] = imageApiKey.trim();
        if (imageProvider === 'cloudflare-workers-ai' && imageAccountId.trim()) imageRequestHeaders['X-Mungil-Image-Account'] = imageAccountId.trim();
      }
      const resp = await backendFetch('/api/images/generate', {
        method: 'POST',
        headers: imageRequestHeaders,
        body: JSON.stringify({
          prompt: descriptivePrompt, seed, variationSalt: salt, provider: imageProvider,
          width, height,
          steps: imageSteps, cfgScale: imageCfgScale,
          guidanceScale: imageGuidanceScale, denoise: imageDenoise,
          sampler: imageSampler, scheduler: imageScheduler,
          aspectRatio: imageAspectRatio, stylePreset: imageStylePreset,
          model: imageModel || undefined,
          negativePrompt: imageNegativePrompt,
          generationContext: context,
        }),
      });
      const data = await resp.json() as {
        dataUrl?: string; provider?: string; model?: string; seed?: number;
        variationSalt?: number; variantSignature?: string; appliedParameters?: Record<string, string | number | boolean>; ignoredParameters?: string[]; finishReason?: string; mpak7Key?: string | null; cacheWarning?: string; mimeType?: string;
        error?: string; code?: string;
      };
      if (!resp.ok || !data.dataUrl) {
        throw new Error(data.error || data.code || `Image generation failed (${resp.status}).`);
      }
      setGeneratedImageDataUrl(data.dataUrl);
      setGeneratedImageMimeType(data.mimeType || 'image/png');
      setGeneratedImageIsExternal(true);
      setGeneratedImageLabel(`${data.provider || imageProvider} · ${data.model || 'model'} · seed ${data.seed ?? 'n/a'}`);
      const ignored = data.ignoredParameters?.length ? ` · Unsupported by provider: ${data.ignoredParameters.join(', ')}` : '';
      setServerStatus(`Generated by ${data.provider} / ${data.model}; variation ${data.variationSalt ?? salt}; cached ${data.mpak7Key || 'not cached'}.${ignored}`);
    } catch (err) {
      setServerStatus(err instanceof Error ? err.message : 'Image generation request failed.');
    }
  };

  const handleEditImage = async (op: ImageForgeEditOp, tintHex?: string) => {
    if (generatedImageIsExternal) {
      setServerStatus('These pixel-edit operations currently apply to local Fast Forge assets only; the external AI image remains unchanged.');
      return;
    }
    const edited = editForgedImage(forgedImage, op, { tintHex });
    setForgedImage(edited);
    setGeneratedImageDataUrl(edited.dataUrl);
    setGeneratedImageMimeType(edited.dataUrl.slice(5, edited.dataUrl.indexOf(';')) || 'image/png');
    setGeneratedImageIsExternal(false);
    setGeneratedImageLabel('Local Fast Forge · edited');
    setServerStatus(`Image edited (${op}) · Cached in MPAK7 (${edited.mpak7Key})`);
  };

  const handleRunForge = () => {
    const nextSalt = allocateVariationSalt();
    setVariationSalt(nextSalt);
    const created = createForgedImageFromPrompt({
      prompt,
      context,
      seed,
      salt: nextSalt,
      size: imageSize,
    });
    setForgedImage(created);
    setGeneratedImageDataUrl(created.dataUrl);
    setGeneratedImageMimeType(created.dataUrl.slice(5, created.dataUrl.indexOf(';')) || 'image/png');
    setGeneratedImageIsExternal(false);
    setGeneratedImageLabel('Local Fast Forge · Loomis V7');
    const res = runMultiAgentGamePipeline({
      seed,
      prompt: prompt.trim() || descriptivePrompt,
      buttonSize: 48,
      context: effectiveContext,
      adaptiveGamePlan,
      variationSalt: nextSalt,
    });
    const patchedBlueprint: GameBlueprint = {
      ...res.blueprint,
      styleId: spriteAsset.styleId,
      cameraPreset: effectiveContext.CameraPerspective,
      generationContext: effectiveContext,
      adaptiveGamePlan,
    };
    setForgeResult({ ...res, blueprint: patchedBlueprint });
    onApplyBlueprint(patchedBlueprint);
  };

  const handleServerGeneration = async () => {
    setIsCallingServer(true);
    setServerStatus('Contacting /v1/generations...');
    try {
      const resp = await backendFetch('/v1/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'sprite',
          prompt,
          seed,
          variationSalt,
          generationContext: context,
        }),
      });
      const json = (await resp.json()) as {
        id?: string;
        provider?: string;
        model?: string;
        result?: { aiNotes?: string };
        error?: string;
      };
      if (!resp.ok) {
        setServerStatus(`Server notice: ${json.error || resp.statusText}`);
      } else {
        setServerStatus(`[${json.provider} · ${json.model}] ${json.result?.aiNotes || 'Generated'}`);
      }
    } catch (err) {
      setServerStatus(err instanceof Error ? err.message : 'Network error calling /v1/generations');
    } finally {
      setIsCallingServer(false);
    }
  };

  const buildLmStudioHeaders = () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (lmEndpointUrl.trim()) headers['X-Mungil-AI-Endpoint'] = lmEndpointUrl.trim();
    if (textAiApiKey.trim()) headers['X-Mungil-AI-Key'] = textAiApiKey.trim();
    if (textAiModel.trim()) headers['X-Mungil-AI-Model'] = textAiModel.trim();
    return headers;
  };

  const handleProbeLmStudio = async () => {
    lmAbortRef.current?.abort();
    const controller = new AbortController();
    lmAbortRef.current = controller;
    setIsProbingLm(true);
    setLmProbeStatus('Probing LM Studio server via @lmstudio/sdk / OpenAI endpoint...');
    try {
      const response = await backendFetch('/api/ai/lm-studio/probe', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          endpointUrl: lmEndpointUrl.trim() || undefined,
          allowPrivateNetwork: lmAllowPrivateNetwork,
        }),
      });
      const payload = await response.json() as {
        ok?: boolean;
        reachable?: boolean;
        transport?: string;
        lmStudioVersion?: string;
        loadedModels?: Array<{ modelKey: string; identifier: string; displayName: string; type: string; loaded: boolean }>;
        downloadedModels?: Array<{ modelKey: string; identifier: string; displayName: string; type: string; loaded: boolean }>;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || 'LM Studio probe failed (' + response.status + ').');
      }
      const loadedModels = Array.isArray(payload.loadedModels) ? payload.loadedModels : [];
      const downloadedModels = Array.isArray(payload.downloadedModels) ? payload.downloadedModels : [];
      const reachable = Boolean(payload.reachable);
      const transport = payload.transport || 'offline';
      setLmProbeData({
        reachable,
        transport,
        lmStudioVersion: payload.lmStudioVersion,
        loadedModels,
        downloadedModels,
      });
      if (!reachable) {
        setLmProbeStatus('Offline: ' + (payload.error || 'LM Studio server unreachable.') + ' Local deterministic studio remains active.');
        return;
      }
      const firstModel = loadedModels[0]?.identifier || downloadedModels[0]?.modelKey || '';
      if (!textAiModel.trim() && firstModel) setTextAiModel(firstModel);
      const versionLabel = payload.lmStudioVersion ? ' · v' + payload.lmStudioVersion : '';
      setLmProbeStatus(
        'Connected (' + (transport === 'sdk-ws' ? 'SDK WebSocket' : 'HTTP OpenAI-Compatible') + versionLabel + ') · ' +
        loadedModels.length + ' loaded · ' + downloadedModels.length + ' available.'
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setLmProbeData(null);
      setLmProbeStatus((error instanceof Error ? error.message : 'LM Studio probe failed.') + ' Local offline studio remains active.');
    } finally {
      setIsProbingLm(false);
    }
  };

  const handleLoadLmStudioModel = async () => {
    const modelKey = textAiModel.trim();
    if (!modelKey) {
      setLmProbeStatus('Select or enter a model ID to load.');
      return;
    }
    setIsManagingLmModel(true);
    setLmProbeStatus('Loading ' + modelKey + ' in LM Studio...');
    try {
      const response = await backendFetch('/api/ai/lm-studio/models/load', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        body: JSON.stringify({
          modelKey,
          endpointUrl: lmEndpointUrl.trim() || undefined,
          allowPrivateNetwork: lmAllowPrivateNetwork,
        }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Failed to load model.');
      setLmProbeStatus('Loaded model: ' + modelKey);
      await handleProbeLmStudio();
    } catch (error) {
      setLmProbeStatus(error instanceof Error ? error.message : 'Model load failed.');
    } finally {
      setIsManagingLmModel(false);
    }
  };

  const handleUnloadLmStudioModel = async () => {
    const identifier = textAiModel.trim();
    if (!identifier) {
      setLmProbeStatus('Select a loaded model identifier to unload.');
      return;
    }
    setIsManagingLmModel(true);
    setLmProbeStatus('Unloading ' + identifier + ' from LM Studio...');
    try {
      const response = await backendFetch('/api/ai/lm-studio/models/unload', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        body: JSON.stringify({
          identifier,
          endpointUrl: lmEndpointUrl.trim() || undefined,
          allowPrivateNetwork: lmAllowPrivateNetwork,
        }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Failed to unload model.');
      setLmProbeStatus('Unloaded model: ' + identifier);
      await handleProbeLmStudio();
    } catch (error) {
      setLmProbeStatus(error instanceof Error ? error.message : 'Model unload failed.');
    } finally {
      setIsManagingLmModel(false);
    }
  };

  const handleTokenizeLmCheck = async () => {
    if (!prompt.trim()) return;
    setLmTokenCheckResult('Counting tokens...');
    try {
      const response = await backendFetch('/api/ai/lm-studio/tokenize', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        body: JSON.stringify({
          text: prompt.trim(),
          model: textAiModel.trim() || undefined,
          endpointUrl: lmEndpointUrl.trim() || undefined,
          allowPrivateNetwork: lmAllowPrivateNetwork,
        }),
      });
      const payload = await response.json() as { tokenCount?: number; model?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || 'Tokenization unavailable.');
      setLmTokenCheckResult((payload.tokenCount ?? 0) + ' tokens on ' + (payload.model || 'active LM Studio model'));
    } catch (error) {
      setLmTokenCheckResult(error instanceof Error ? error.message : 'Tokenization check failed.');
    }
  };

  const handleStreamLmQuickPreview = async () => {
    if (!prompt.trim()) return;
    lmAbortRef.current?.abort();
    const controller = new AbortController();
    lmAbortRef.current = controller;
    setIsStreamingLm(true);
    setLmStreamPreview('');
    try {
      const response = await backendFetch('/api/ai/lm-studio/complete', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          prompt: 'Briefly summarize 3 key gameplay pillars and mobile optimization notes for this concept: ' + prompt.trim(),
          model: textAiModel.trim() || undefined,
          endpointUrl: lmEndpointUrl.trim() || undefined,
          allowPrivateNetwork: lmAllowPrivateNetwork,
          maxTokens: 512,
          stream: true,
        }),
      });
      if (!response.ok || !response.body) {
        const errPayload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(errPayload.error || 'LM Studio streaming request failed (' + response.status + ').');
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const json = JSON.parse(line.slice(6)) as { type?: string; content?: string; error?: string; result?: { text?: string } };
          if (json.type === 'delta' && json.content) {
            setLmStreamPreview((prev) => prev + json.content);
          } else if (json.type === 'done' && json.result?.text) {
            setLmStreamPreview(json.result.text);
          } else if (json.type === 'error') {
            throw new Error(json.error || 'Streaming failed.');
          }
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setLmStreamPreview('Stream error: ' + (error instanceof Error ? error.message : 'Unable to stream from LM Studio.'));
    } finally {
      setIsStreamingLm(false);
    }
  };

  const handleConnectLmStudioSdk = async () => {
    setLmStudioConnecting(true);
    setLmStudioStatus('Connecting to LM Studio and discovering downloaded models...');
    try {
      const sdk = await import('../engine/lmStudioSdk');
      const client = lmStudioClientRef.current ?? await sdk.createLmStudioClient({
        baseUrl: lmStudioBaseUrl,
        apiToken: lmStudioApiToken,
        allowInsecurePrivateNetwork: lmStudioAllowPrivateNetwork,
      });
      lmStudioClientRef.current = client;
      const probe = await sdk.probeLmStudioClient(client);
      const languageModels = probe.downloadedModels.filter((model) => model.type === 'llm');
      setLmStudioModels(probe.downloadedModels);
      setLmStudioLoadedModels(probe.loadedLlmModels);
      setLmStudioModelId((current) => languageModels.some((model) => model.modelKey === current)
        ? current
        : languageModels[0]?.modelKey ?? '');
      setLmStudioConnected(true);
      setLmStudioStatus(
        'Connected · ' + languageModels.length + ' language model(s), ' +
        probe.downloadedModels.filter((model) => model.type === 'embedding').length + ' embedding model(s), ' +
        probe.loadedLlmModels.length + ' LLM currently loaded.'
      );
    } catch (error) {
      disposeLmStudioConnection();
      setLmStudioConnected(false);
      setLmStudioModels([]);
      setLmStudioLoadedModels([]);
      setLmStudioStatus(error instanceof Error ? error.message : 'Could not connect to LM Studio.');
    } finally {
      setLmStudioConnecting(false);
    }
  };

  const handleDisconnectLmStudioSdk = () => {
    promptDirectorAbortRef.current?.abort();
    disposeLmStudioConnection();
    setLmStudioConnected(false);
    setLmStudioModels([]);
    setLmStudioLoadedModels([]);
    setLmStudioModelId('');
    setLmStudioStreamPreview('');
    setLmStudioStatus('Disconnected from LM Studio. The API token remains only in this panel memory until cleared.');
  };

  const handleUnloadLmStudioSdkModel = async () => {
    const client = lmStudioClientRef.current;
    if (!client || !lmStudioModelId) return;
    setLmStudioStatus('Unloading ' + lmStudioModelId + ' from LM Studio memory...');
    try {
      const sdk = await import('../engine/lmStudioSdk');
      await sdk.unloadLmStudioModel(client, lmStudioModelId);
      const probe = await sdk.probeLmStudioClient(client);
      setLmStudioLoadedModels(probe.loadedLlmModels);
      setLmStudioStatus('Model unloaded. LM Studio remains connected.');
    } catch (error) {
      setLmStudioStatus(error instanceof Error ? error.message : 'Unable to unload the selected model.');
    }
  };

  const handleCancelDirectorGeneration = () => {
    promptDirectorAbortRef.current?.abort();
    setDirectorStatus('Cancellation requested.');
  };

  const handleGenerateDirectorPlan = async () => {
    if (!prompt.trim()) {
      setDirectorStatus('Enter a game concept before generating the production prompt pack.');
      return;
    }
    const requestVariationSalt = allocateVariationSalt();
    setVariationSalt(requestVariationSalt);
    const abortController = new AbortController();
    promptDirectorAbortRef.current = abortController;
    setLmStudioStreamPreview('');
    setIsCallingDirector(true);
    setDirectorStatus('Testing the selected text AI provider and generating a playable game-design prompt package...');
    try {
      const relevantKnowledge = localKnowledgeBase.search(prompt, ['mobile', 'budget', 'audio', '3d', 'sprites'], 6);
      if (textAiProvider === 'lm-studio-sdk') {
        const client = lmStudioClientRef.current;
        if (!client || !lmStudioConnected) throw new Error('Connect to LM Studio SDK before generating.');
        if (!lmStudioModelId.trim()) throw new Error('Download and select a local language model first.');
        const sdk = await import('../engine/lmStudioSdk');
        const creativeVariation = diversifyConceptPrompt({
          prompt,
          seed,
          variationSalt: requestVariationSalt,
          context,
          analysis: conceptAnalysis,
          avoidRecentRepeat: true,
        });
        const inputContext = {
          project: 'Mungil Engine game project',
          userPrompt: prompt.trim(),
          variation: {
            salt: creativeVariation.variationSalt,
            signature: creativeVariation.variantSignature,
            creativeAngle: creativeVariation.creativeAngle,
            creativeLens: creativeVariation.creativeLens.lensName,
            silhouetteDirection: creativeVariation.silhouette.label,
            environmentDirection: creativeVariation.environmentTwist.biomeName,
            moodDirection: creativeVariation.harmonicTriad.label,
          },
          generationContext: context,
          localAnalysis: {
            intent: conceptAnalysis.intent,
            qualityScore: conceptAnalysis.qualityScore,
            missingInformation: conceptAnalysis.missingInformation,
            ambiguities: conceptAnalysis.ambiguities,
            conflicts: conceptAnalysis.conflicts,
          },
          adaptiveProductionPlan: {
            decisions: adaptiveGamePlan.decisions,
            gameplay: adaptiveGamePlan.gameplay,
            assets: adaptiveGamePlan.assets,
            optimization: adaptiveGamePlan.optimization,
            assumptions: adaptiveGamePlan.assumptions,
            unresolvedConflicts: adaptiveGamePlan.unresolvedConflicts,
          },
          relevantLocalKnowledge: relevantKnowledge.map((entry) => ({
            title: entry.title,
            content: entry.content,
            tags: entry.tags,
          })),
          targetProfile: {
            platform: 'Android-first mobile, web preview and export',
            targetDevice: 'entry-level Android device',
            frameRate: 30,
            drawCallsMax: 35,
            trianglesPerFrameMax: 44_000,
            assetCacheMbMax: 300,
            textureAtlasEdgeMaxPx: 1024,
            touchTargetMinPx: 44,
          },
          outputIntent: 'Build a coherent production prompt package for gameplay, scenes, images, 3D assets, animation, VFX, music, ambience, voice direction and event-based sound effects. Keep prompts copy-ready and internally consistent. Do not claim assets or audio have been rendered.',
        };
        const generated = await sdk.generateLmStudioStructuredOutput({
          client,
          modelId: lmStudioModelId,
          systemPrompt: PROMPT_DIRECTOR_SYSTEM_PROMPT,
          input: inputContext,
          jsonSchema: PROMPT_DIRECTOR_JSON_SCHEMA,
          maxTokens: 6500,
          temperature: 0.6,
          loadOptions: {
            contextLength: Number(lmStudioContextLength),
            ...(lmStudioGpuRatio !== '' ? { gpuRatio: Number(lmStudioGpuRatio) } : {}),
          },
          signal: abortController.signal,
          onFragment: (fragment) => setLmStudioStreamPreview((current) => (current + fragment).slice(-1_600)),
        });
        if (abortController.signal.aborted) throw new DOMException('Generation cancelled.', 'AbortError');
        let parsed: unknown;
        try { parsed = JSON.parse(generated.content) as unknown; }
        catch { throw new Error('LM Studio returned malformed JSON. Choose a model with JSON-schema support.'); }
        if (!validatePromptDirectorPackage(parsed)) {
          throw new Error('LM Studio output failed local PromptDirector validation. No project changes were applied.');
        }
        setDirectorResult(parsed);
        setLmStudioLoadedModels((current) => current.includes(lmStudioModelId) ? current : [...current, lmStudioModelId]);
        setDirectorStatus(
          'LOCAL LM STUDIO SDK VERIFIED · ' + generated.model +
          ' · structured JSON passed local validation' +
          (generated.predictedTokens !== null ? ' · ' + generated.predictedTokens + ' tokens' : '') +
          (generated.timeToFirstTokenSec !== null ? ' · first token ' + generated.timeToFirstTokenSec.toFixed(2) + 's' : '')
        );
        return;
      }

      const promptDirectorHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (textAiProvider !== 'auto') {
        promptDirectorHeaders['X-Mungil-AI-Provider'] = textAiProvider;
        if (textAiApiKey.trim()) promptDirectorHeaders['X-Mungil-AI-Key'] = textAiApiKey.trim();
        if (textAiProvider === 'cloudflare-workers-ai' && textAiAccountId.trim()) promptDirectorHeaders['X-Mungil-AI-Account'] = textAiAccountId.trim();
        if (textAiProvider === 'lm-studio' && lmEndpointUrl.trim()) promptDirectorHeaders['X-Mungil-AI-Endpoint'] = lmEndpointUrl.trim();
        if (textAiModel.trim()) promptDirectorHeaders['X-Mungil-AI-Model'] = textAiModel.trim();
      }
      const response = await backendFetch('/api/ai/prompt-director', {
        method: 'POST',
        headers: promptDirectorHeaders,
        signal: abortController.signal,
        body: JSON.stringify({
          prompt: prompt.trim(),
          variationSalt: requestVariationSalt,
          ...(textAiProvider === 'lm-studio' ? { allowPrivateNetwork: lmAllowPrivateNetwork } : {}),
          generationContext: context,
          localAnalysis: {
            intent: conceptAnalysis.intent,
            qualityScore: conceptAnalysis.qualityScore,
            missingInformation: conceptAnalysis.missingInformation,
            ambiguities: conceptAnalysis.ambiguities,
            conflicts: conceptAnalysis.conflicts,
          },
          localKnowledge: relevantKnowledge.map((entry) => ({
            title: entry.title,
            content: entry.content,
            tags: entry.tags,
          })),
        }),
      });
      const payload = await response.json() as {
        provider?: string;
        model?: string;
        result?: unknown;
        error?: string;
        code?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || 'Prompt director request failed (' + response.status + ').');
      }
      if (!validatePromptDirectorPackage(payload.result)) {
        throw new Error('The returned prompt package did not pass local validation.');
      }
      setDirectorResult(payload.result);
      setDirectorStatus('LIVE VERIFIED · ' + (payload.provider || textAiProvider) + ' · ' + (payload.model || 'provider model') + ' · upstream responded and the complete game prompt package passed local schema validation.');
    } catch (error) {
      setDirectorStatus(error instanceof Error ? error.message : 'Unable to generate the prompt package.');
    } finally {
      setIsCallingDirector(false);
    }
  };

  const handleApplyDirectorPlan = () => {
    if (!directorResult) return;
    setPrompt(buildPromptDirectorBrief(directorResult));
    setContext((current) => ({
      ...current,
      DimensionMode: directorResult.recommendedSettings.dimensionMode,
      CameraPerspective: directorResult.recommendedSettings.cameraPerspective,
      ArtStyle: directorResult.recommendedSettings.artStyle,
      SkillMovement: directorResult.recommendedSettings.skillMovement,
      BehavioralStyle: directorResult.recommendedSettings.behavioralStyle,
      DressStyle: directorResult.recommendedSettings.dressStyle,
      HairStyle: directorResult.recommendedSettings.hairStyle,
      ColorMood: directorResult.recommendedSettings.colorMood,
    }));
    setDirectorStatus('Production brief and recommended GenerationContext applied. Review the settings, then use Forge & Apply to build the local game blueprint.');
  };

  const loadPromptIntoGenerator = (nextPrompt: string, label: string, negativePrompt?: string) => {
    const bounded = Array.from(nextPrompt.trim()).slice(0, 4_000).join('');
    setPrompt(bounded);
    if (negativePrompt !== undefined) setImageNegativePrompt(Array.from(negativePrompt.trim()).slice(0, 8_192).join(''));
    setDirectorStatus(label + ' prompt loaded into the Generator Studio prompt editor.');
  };

  const handleSaveDirectorLearning = () => {
    if (!directorResult) return;
    const now = Date.now();
    const learning = localKnowledgeBase.add({
      id: 'meta-prompt-' + now.toString(36),
      kind: 'pattern',
      title: 'Accepted prompt pattern: ' + directorResult.title.slice(0, 120),
      content: [
        'Concept: ' + directorResult.conceptSummary,
        'Visual direction: ' + directorResult.visual.artDirection,
        'Audio direction: ' + directorResult.audio.musicPrompt.slice(0, 700),
        'Production constraints: ' + directorResult.technicalOptimization.slice(0, 4).join('; '),
      ].join('\n'),
      tags: ['meta-ai', 'prompt-director', 'visual', 'audio', directorResult.recommendedSettings.artStyle],
      confidence: 0.82,
      createdAt: now,
      updatedAt: now,
    });
    if (!learning.ok) {
      setLearningStatus('Local memory could not save this pattern: ' + learning.error);
      return;
    }
    localKnowledgeBase.recordSkillOutcome('prompt-director', true, now);
    try {
      window.localStorage.setItem('mungil.agent-knowledge.v1', localKnowledgeBase.exportSnapshot());
      setLearningStatus('Saved to local AI retrieval memory (' + localKnowledgeBase.size + ' patterns). Future prompt plans can retrieve this approved pattern.');
    } catch {
      setLearningStatus('Pattern learned for this session, but browser storage is unavailable for persistence.');
    }
  };

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>AI Forge &amp; Diversified GenerationContext</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            5-Stage Loomis Character Pipeline (Gesture, Volume, Siluet, Loomis Wajah, Detail) + 12-Layer Multi-Agent Forge
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRemixVariation}
            data-testid="remix-concept-btn"
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-cyan-600/10 hover:bg-cyan-600/20 border border-cyan-600/40 text-xs font-semibold text-cyan-800 dark:bg-cyan-500/15 dark:hover:bg-cyan-500/25 dark:border-cyan-500/40 dark:text-cyan-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span>Remix Variation</span>
          </button>
          <label className="min-h-[44px] px-2 rounded-xl bg-slate-900 border border-slate-700 text-[11px] text-slate-300 flex items-center gap-2">
            Seed
            <input aria-label="Generation seed" type="number" value={seed} onChange={(e) => setSeed(Number.isFinite(e.target.valueAsNumber) ? (e.target.valueAsNumber >>> 0) : 0)} className="w-24 bg-transparent text-white outline-none tabular-nums" />
          </label>
          <button
            type="button"
            onClick={() => setSeed((s) => s + 17)}
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
          >
            Randomize Seed ({seed})
          </button>
          <button
            type="button"
            onClick={handleRunForge}
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Forge &amp; Apply to Game</span>
          </button>
        </div>
      </div>

      {/* Prompt + Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
        {/* Left: GenerationContext Controls */}
        <div className="lg:col-span-7 min-w-0 bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-4">
          <div>
            <label htmlFor="forge-prompt" className="block text-xs font-semibold text-slate-300 mb-1.5">
              Game / Character Concept Prompt
            </label>
            <textarea
              id="forge-prompt"
              rows={5}
              maxLength={4_000}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                setDirectorResult(null);
                setDirectorStatus('');
              }}
              className="w-full min-h-[112px] resize-y rounded-xl bg-[#080c14] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
              placeholder="Describe the game, genre, player fantasy, gameplay, visual direction and audio mood..."
            />
          </div>

          <section className="rounded-xl bg-[#080c14] border border-violet-500/30 p-3 space-y-3" data-testid="meta-prompt-director">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-violet-200">Multi-Provider AI · Production Prompt Director</div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Game design, scene direction, image/3D assets, animation, VFX, music, ambience, voice and SFX prompts.
                </p>
              </div>
              <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap">
                Local memory · {localKnowledgeBase.size}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label htmlFor="prompt-text-provider" className="block text-[11px] font-semibold text-slate-300 mb-1">Text AI provider</label>
                <select
                  id="prompt-text-provider"
                  value={textAiProvider}
                  onChange={(e) => {
                    setTextAiProvider(e.target.value);
                    setTextAiApiKey('');
                    setTextAiAccountId('');
                    setTextAiModel('');
                    setLmProbeStatus('');
                    setLmProbeData(null);
                    setLmStreamPreview('');
                    setLmTokenCheckResult('');
                  }}
                  className="w-full min-h-[42px] rounded-lg bg-slate-900 border border-slate-700 px-2 text-xs text-white"
                >
                  <option value="auto">Auto · server-configured fallback chain</option>
                  <option value="meta-model-api">Meta Model API · Muse Wonder</option>
                  <option value="lm-studio">LM Studio · Local / SDK</option>
                  <option value="lm-studio-sdk">LM Studio · Direct browser SDK</option>
                  <option value="google-gemini">Google Gemini</option>
                  <option value="groq">Groq</option>
                  <option value="cloudflare-workers-ai">Cloudflare Workers AI</option>
                  <option value="openrouter">OpenRouter</option>
                </select>
              </div>
              <div>
                <label htmlFor="prompt-text-model" className="block text-[11px] font-semibold text-slate-300 mb-1">Model ID (optional)</label>
                <input id="prompt-text-model" disabled={textAiProvider === 'auto' || textAiProvider === 'lm-studio-sdk'} value={textAiModel} onChange={(e) => setTextAiModel(e.target.value)} maxLength={160} placeholder={textAiProvider === 'lm-studio' ? 'Active loaded model or key' : 'Provider default'} className="w-full min-h-[42px] rounded-lg bg-slate-900 border border-slate-700 px-2 text-xs text-white" />
              </div>
              {textAiProvider === 'lm-studio' && (
                <div className="sm:col-span-2 rounded-lg bg-slate-900/70 border border-cyan-500/30 p-2.5 space-y-2" data-testid="lm-studio-panel">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-8">
                      <label htmlFor="prompt-lm-endpoint" className="block text-[11px] font-semibold text-cyan-200 mb-1">LM Studio server origin (session only)</label>
                      <input
                        id="prompt-lm-endpoint"
                        type="url"
                        value={lmEndpointUrl}
                        onChange={(e) => setLmEndpointUrl(e.target.value)}
                        maxLength={512}
                        placeholder="http://127.0.0.1:1234 or wss://lm.example.com"
                        className="w-full min-h-[42px] rounded-lg bg-slate-950 border border-slate-700 px-2 text-xs text-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <button
                        type="button"
                        onClick={handleProbeLmStudio}
                        disabled={isProbingLm}
                        className="w-full min-h-[42px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isProbingLm ? 'Probing...' : 'Probe & List Models'}
                      </button>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lmAllowPrivateNetwork}
                      onChange={(e) => setLmAllowPrivateNetwork(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-950"
                    />
                    <span>Allow private LAN HTTP/WS endpoint in local development mode</span>
                  </label>
                  {lmProbeData && (lmProbeData.loadedModels.length > 0 || lmProbeData.downloadedModels.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                      <div className="sm:col-span-6">
                        <label htmlFor="prompt-lm-model-select" className="block text-[11px] font-semibold text-slate-300 mb-1">Discovered LM Studio models</label>
                        <select
                          id="prompt-lm-model-select"
                          value={textAiModel}
                          onChange={(e) => setTextAiModel(e.target.value)}
                          className="w-full min-h-[40px] rounded-lg bg-slate-950 border border-slate-700 px-2 text-xs text-white"
                        >
                          <option value="">Use currently loaded default</option>
                          {lmProbeData.loadedModels.map((m) => (
                            <option key={'loaded-' + m.identifier} value={m.identifier}>
                              [Loaded] {m.displayName} ({m.type})
                            </option>
                          ))}
                          {lmProbeData.downloadedModels
                            .filter((d) => !lmProbeData.loadedModels.some((l) => l.modelKey === d.modelKey))
                            .map((d) => (
                              <option key={'dl-' + d.modelKey} value={d.modelKey}>
                                [Downloaded] {d.displayName} ({d.type})
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          onClick={handleLoadLmStudioModel}
                          disabled={isManagingLmModel || !textAiModel.trim()}
                          className="w-full min-h-[40px] rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          Load Model
                        </button>
                      </div>
                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          onClick={handleUnloadLmStudioModel}
                          disabled={isManagingLmModel || !textAiModel.trim()}
                          className="w-full min-h-[40px] rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-100 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          Unload
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleStreamLmQuickPreview}
                      disabled={isStreamingLm || !prompt.trim()}
                      className="min-h-[38px] px-3 rounded-lg border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-100 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      {isStreamingLm ? 'Streaming response...' : 'Stream Live Brainstorm (SSE)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleTokenizeLmCheck}
                      disabled={!prompt.trim()}
                      className="min-h-[38px] px-3 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Count Tokens (SDK)
                    </button>
                  </div>
                  {lmProbeStatus && <p role="status" className="text-[11px] text-cyan-200 break-words">{lmProbeStatus}</p>}
                  {lmTokenCheckResult && <p role="status" className="text-[11px] text-slate-300 break-words">{lmTokenCheckResult}</p>}
                  {lmStreamPreview && (
                    <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-950 border border-slate-800 p-2 text-[11px] text-slate-200 font-sans">
                      {lmStreamPreview}
                    </pre>
                  )}
                </div>
              )}
              <div className="sm:col-span-2">
                <label htmlFor="prompt-text-api-key" className="block text-[11px] font-semibold text-slate-300 mb-1">Provider API key · session only</label>
                <div className="flex gap-2">
                  <input id="prompt-text-api-key" disabled={textAiProvider === 'auto' || textAiProvider === 'lm-studio-sdk'} type={showTextAiApiKey ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={textAiApiKey} onChange={(e) => setTextAiApiKey(e.target.value)} maxLength={512} placeholder={textAiProvider === 'lm-studio' ? 'Optional LM Studio bearer token (leave blank if local auth is disabled)' : 'Paste API key for the selected provider (optional if server key is configured)'} className="min-w-0 flex-1 min-h-[42px] rounded-lg bg-slate-900 border border-slate-700 px-2 text-xs text-white" />
                  <button type="button" onClick={() => setShowTextAiApiKey((value) => !value)} className="min-h-[42px] px-3 rounded-lg border border-slate-700 text-[11px] text-slate-200">{showTextAiApiKey ? 'Hide' : 'Show'}</button>
                  <button type="button" onClick={() => setTextAiApiKey('')} disabled={!textAiApiKey} className="min-h-[42px] px-3 rounded-lg border border-slate-700 text-[11px] text-slate-300 disabled:opacity-40">Clear</button>
                </div>
              </div>
              {textAiProvider === 'lm-studio-sdk' && (
                <div className="sm:col-span-2 rounded-lg bg-slate-900/70 border border-violet-500/30 p-3 space-y-2.5" data-testid="lm-studio-sdk-panel">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-violet-200">LM Studio · direct browser SDK</span>
                    <span className={lmStudioConnected ? 'text-[10px] text-emerald-300' : 'text-[10px] text-slate-400'}>{lmStudioConnected ? 'CONNECTED' : 'NOT CONNECTED'}</span>
                  </div>
                  <label className="block text-[11px] text-slate-300">WebSocket endpoint
                    <input value={lmStudioBaseUrl} onChange={(e) => { disposeLmStudioConnection(); setLmStudioBaseUrl(e.target.value); setLmStudioConnected(false); }} maxLength={512} spellCheck={false} className="mt-1 w-full min-h-[40px] rounded-lg bg-slate-950 border border-slate-700 px-2 text-xs text-white" placeholder="ws://127.0.0.1:1234"/>
                  </label>
                  <label className="block text-[11px] text-slate-300">API token · optional · session only
                    <input type={showLmStudioApiToken ? 'text' : 'password'} autoComplete="off" value={lmStudioApiToken} onChange={(e) => { disposeLmStudioConnection(); setLmStudioApiToken(e.target.value); setLmStudioConnected(false); }} maxLength={4096} className="mt-1 w-full min-h-[40px] rounded-lg bg-slate-950 border border-slate-700 px-2 text-xs text-white"/>
                  </label>
                  <label className="flex items-start gap-2 text-[10px] text-slate-300">
                    <input type="checkbox" checked={showLmStudioApiToken} onChange={(e) => setShowLmStudioApiToken(e.target.checked)}/> Show API token
                  </label>
                  <label className="flex items-start gap-2 text-[10px] text-slate-300">
                    <input type="checkbox" checked={lmStudioAllowPrivateNetwork} onChange={(e) => setLmStudioAllowPrivateNetwork(e.target.checked)}/> Allow plain ws:// to private LAN only (explicit opt-in).
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={handleConnectLmStudioSdk} disabled={lmStudioConnecting} className="min-h-[38px] px-3 rounded-lg bg-violet-500/20 border border-violet-400/40 text-violet-100 text-xs">{lmStudioConnecting ? 'Connecting…' : lmStudioConnected ? 'Refresh models' : 'Connect & list models'}</button>
                    <button type="button" onClick={handleDisconnectLmStudioSdk} disabled={!lmStudioConnected && !lmStudioApiToken} className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-slate-300 text-xs">Disconnect</button>
                    <button type="button" onClick={handleUnloadLmStudioSdkModel} disabled={!lmStudioConnected || !lmStudioLoadedModels.includes(lmStudioModelId)} className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-slate-300 text-xs">Unload model</button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="text-[10px] text-slate-300">Model
                      <select value={lmStudioModelId} onChange={(e) => setLmStudioModelId(e.target.value)} disabled={!lmStudioConnected} className="mt-1 w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-2 text-xs text-white">
                        <option value="">Select downloaded LLM</option>
                        {lmStudioModels.filter((m) => m.type === 'llm').map((m) => <option key={m.modelKey} value={m.modelKey}>{m.displayName}</option>)}
                      </select>
                    </label>
                    <label className="text-[10px] text-slate-300">Context length
                      <select value={lmStudioContextLength} onChange={(e) => setLmStudioContextLength(e.target.value)} className="mt-1 w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-2 text-xs text-white">
                        {[2048,4096,8192,16384].filter((v) => { const max=lmStudioModels.find((m)=>m.modelKey===lmStudioModelId)?.maxContextLength; return max==null||v<=max; }).map((v)=><option key={v} value={String(v)}>{v.toLocaleString()}</option>)}
                      </select>
                    </label>
                    <label className="text-[10px] text-slate-300">GPU offload
                      <select value={lmStudioGpuRatio} onChange={(e) => setLmStudioGpuRatio(e.target.value)} className="mt-1 w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-2 text-xs text-white">
                        <option value="">Default</option><option value="0">CPU</option><option value="0.5">50%</option><option value="1">100%</option>
                      </select>
                    </label>
                  </div>
                  <p role="status" className="text-[10px] text-slate-300 break-words">{lmStudioStatus}</p>
                  {lmStudioStreamPreview && <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words bg-slate-950 border border-slate-800 rounded-lg p-2 text-[10px] text-slate-300">{lmStudioStreamPreview}</pre>}
                  {isCallingDirector && <button type="button" onClick={handleCancelDirectorGeneration} className="min-h-[36px] px-3 rounded-lg border border-rose-500/40 text-rose-200 text-xs">Cancel local generation</button>}
                </div>
              )}
              {textAiProvider === 'cloudflare-workers-ai' && (
                <div className="sm:col-span-2">
                  <label htmlFor="prompt-text-account" className="block text-[11px] font-semibold text-slate-300 mb-1">Cloudflare account ID</label>
                  <input id="prompt-text-account" value={textAiAccountId} onChange={(e) => setTextAiAccountId(e.target.value)} maxLength={128} placeholder="Required when using a per-session Cloudflare token" className="w-full min-h-[42px] rounded-lg bg-slate-900 border border-slate-700 px-2 text-xs text-white" />
                </div>
              )}
            </div>
            <p className="text-[10px] text-slate-400 break-words">{textProviderRegistryStatus}</p>
            <p className="text-[10px] text-slate-500">Credentials and LM Studio session endpoints stay only in this panel&apos;s in-memory state until cleared or the provider changes. They are sent only in request headers to this Mungil backend and are never written to localStorage, project data, or API responses. A successful result means the selected upstream returned a complete package that passed Mungil&apos;s local schema validator.</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleGenerateDirectorPlan}
                disabled={isCallingDirector || !prompt.trim() || (textAiProvider === 'lm-studio-sdk' && (!lmStudioConnected || !lmStudioModelId))}
                className="min-h-[42px] rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/40 text-violet-100 font-bold text-xs disabled:opacity-50"
              >
                {isCallingDirector ? 'Testing provider + generating...' : 'Test API & generate prompt pack'}
              </button>
              <button
                type="button"
                onClick={handleApplyDirectorPlan}
                disabled={!directorResult}
                className="min-h-[42px] rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-100 font-semibold text-xs disabled:opacity-40"
              >
                Apply to project
              </button>
              <button
                type="button"
                onClick={handleSaveDirectorLearning}
                disabled={!directorResult}
                className="min-h-[42px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs disabled:opacity-40"
              >
                Save learning locally
              </button>
            </div>
            {directorStatus && <p role="status" className="text-[11px] text-slate-300 break-words">{directorStatus}</p>}
            {learningStatus && <p role="status" className="text-[11px] text-emerald-300 break-words">{learningStatus}</p>}
            {directorResult && (
              <div className="space-y-3 border-t border-slate-800 pt-3">
                <div>
                  <h3 className="text-sm font-bold text-white">{directorResult.title}</h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{directorResult.conceptSummary}</p>
                  <p className="text-[11px] text-violet-200 mt-2">
                    {directorResult.gameplay.genre} · {directorResult.recommendedSettings.dimensionMode} · {directorResult.recommendedSettings.artStyle}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-900/80 p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-200">Playable game rules</div>
                  <p className="text-[11px] text-slate-300"><strong>Goal:</strong> {directorResult.gameplay.playerGoal}</p>
                  <p className="text-[11px] text-slate-300"><strong>Win / loss:</strong> {directorResult.gameplay.winLoseConditions}</p>
                  <div className="text-[11px] font-semibold text-slate-200 pt-1">Gameplay core loop</div>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-300">
                    {directorResult.gameplay.coreLoop.map((item, index) => <li key={index}>{item}</li>)}
                  </ol>
                  <p className="text-[11px] text-slate-300"><strong>Controls:</strong> {directorResult.gameplay.controls.join(' · ')}</p>
                  <p className="text-[11px] text-slate-300"><strong>Difficulty:</strong> {directorResult.gameplay.difficultyCurve}</p>
                  <p className="text-[11px] text-slate-300"><strong>Game feel:</strong> {directorResult.gameplay.feedbackAndGameFeel}</p>
                  <p className="text-[11px] text-slate-300"><strong>Progression:</strong> {directorResult.gameplay.progression}</p>
                  <p className="text-[11px] text-slate-300"><strong>Replayability:</strong> {directorResult.gameplay.replayability}</p>
                  <p className="text-[11px] text-slate-300"><strong>Accessibility:</strong> {directorResult.gameplay.accessibility}</p>
                  <div className="pt-1"><div className="text-[11px] font-semibold text-slate-200 mb-1">Gameplay acceptance criteria</div><ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">{directorResult.gameplay.acceptanceCriteria.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                </div>
                <details open className="rounded-lg bg-slate-900/70 p-2.5">
                  <summary className="cursor-pointer text-xs font-semibold text-cyan-200">Visual assets · {directorResult.visual.assetPrompts.length} prompts</summary>
                  <p className="text-[11px] text-slate-300 mt-2">{directorResult.visual.artDirection}</p>
                  <p className="text-[11px] text-slate-400 mt-1">Palette: {directorResult.visual.palette.join(' · ')}</p>
                  <div className="space-y-2 mt-2">
                    {directorResult.visual.assetPrompts.map((asset) => (
                      <article key={asset.name} className="border-t border-slate-800 pt-2">
                        <div className="text-[11px] font-semibold text-white">{asset.name} <span className="font-normal text-slate-500">· {asset.assetType}</span></div>
                        <p className="text-[11px] text-slate-300 mt-1">{asset.positivePrompt}</p>
                        <p className="text-[10px] text-slate-500 mt-1">Avoid: {asset.negativePrompt} · Export: {asset.exportTarget}</p>
                        <button
                          type="button"
                          onClick={() => loadPromptIntoGenerator(asset.positivePrompt, asset.name, asset.negativePrompt)}
                          className="mt-2 min-h-[32px] px-2.5 rounded-lg border border-cyan-800 text-[10px] font-semibold text-cyan-200"
                        >
                          Use prompt in Image Forge
                        </button>
                      </article>
                    ))}
                  </div>
                  <div className="mt-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-200">Animation prompts</div>
                    {directorResult.visual.animationPrompts.map((item, index) => (
                      <div key={index} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                        <span className="min-w-0 flex-1">{item}</span>
                        <button type="button" onClick={() => loadPromptIntoGenerator(item, 'Animation')} className="min-h-[30px] px-2 rounded border border-slate-700 text-[10px] text-cyan-200">Load</button>
                      </div>
                    ))}
                    <div className="text-[11px] font-semibold text-slate-200 pt-1">VFX prompts</div>
                    {directorResult.visual.vfxPrompts.map((item, index) => (
                      <div key={index} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                        <span className="min-w-0 flex-1">{item}</span>
                        <button type="button" onClick={() => loadPromptIntoGenerator(item, 'VFX')} className="min-h-[30px] px-2 rounded border border-slate-700 text-[10px] text-cyan-200">Load</button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500"><span><strong>Negative direction:</strong> {directorResult.visual.negativePrompt}</span><button type="button" onClick={() => setImageNegativePrompt(Array.from(directorResult.visual.negativePrompt.trim()).slice(0, 8_192).join(''))} className="min-h-[28px] px-2 rounded border border-slate-700 text-cyan-200">Use as negative prompt</button></div>
                </details>
                <details className="rounded-lg bg-slate-900/70 p-2.5">
                  <summary className="cursor-pointer text-xs font-semibold text-emerald-200">Audio direction · music, ambience, voice and SFX</summary>
                  <div className="space-y-2 mt-2 text-[11px] text-slate-300">
                    {([
                      { label: 'Music', value: directorResult.audio.musicPrompt },
                      { label: 'Ambience', value: directorResult.audio.ambiencePrompt },
                      { label: 'Voice direction', value: directorResult.audio.voiceDirection },
                      { label: 'Mix direction', value: directorResult.audio.mixDirection },
                    ]).map((item) => (
                      <div key={item.label} className="space-y-1">
                        <p><strong>{item.label}:</strong> {item.value}</p>
                        <button type="button" onClick={() => loadPromptIntoGenerator(item.value, item.label)} className="min-h-[30px] px-2 rounded border border-slate-700 text-[10px] text-emerald-200">Load prompt</button>
                      </div>
                    ))}
                    {directorResult.audio.soundEffects.map((effect) => (
                      <div key={effect.event} className="space-y-1">
                        <p><strong>{effect.event}:</strong> {effect.prompt} <span className="text-slate-500">· {effect.priority}</span></p>
                        <button type="button" onClick={() => loadPromptIntoGenerator(effect.prompt, effect.event + ' SFX')} className="min-h-[30px] px-2 rounded border border-slate-700 text-[10px] text-emerald-200">Load SFX prompt</button>
                      </div>
                    ))}
                  </div>
                </details>
                <details className="rounded-lg bg-slate-900/70 p-2.5">
                  <summary className="cursor-pointer text-xs font-semibold text-amber-200">Scene plan · {directorResult.scenes.length} scenes</summary>
                  <div className="space-y-2 mt-2">
                    {directorResult.scenes.map((scene) => (
                      <article key={scene.name} className="border-t border-slate-800 pt-2">
                        <div className="text-[11px] font-semibold text-white">{scene.name}</div>
                        <p className="text-[11px] text-slate-300 mt-1">{scene.narrativePurpose}</p>
                        <p className="text-[11px] text-slate-400 mt-1">{scene.visualPrompt}</p>
                        <p className="text-[10px] text-slate-500 mt-1">Audio cues: {scene.audioCues.join(' · ')}</p>
                      </article>
                    ))}
                  </div>
                </details>
                <details className="rounded-lg bg-slate-900/70 p-2.5">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-200">Technical optimization and production QA</summary>
                  <ul className="list-disc pl-4 mt-2 space-y-1 text-[11px] text-slate-300">
                    {directorResult.technicalOptimization.map((item, index) => <li key={index}>{item}</li>)}
                    {directorResult.productionChecklist.map((item, index) => <li key={'qa-' + index}>{item}</li>)}
                  </ul>
                </details>
                {(directorResult.assumptions.length > 0 || directorResult.openQuestions.length > 0) && (
                  <div className="text-[11px] text-amber-200">
                    {directorResult.assumptions.length > 0 && <p>Assumptions: {directorResult.assumptions.join(' · ')}</p>}
                    {directorResult.openQuestions.length > 0 && <p className="mt-1">To confirm: {directorResult.openQuestions.join(' · ')}</p>}
                  </div>
                )}
                <p className="text-[10px] text-slate-500">
                  Muse Wonder creates the production brief. Local Mungil analyzers and QA still validate assets and device budgets; no generated media is claimed until a media generator produces it.
                </p>
              </div>
            )}
          </section>

          {/* Dimension Mode */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">Dimension Mode</div>
            <div className="flex gap-2">
              {(['2D', '2.5D', '3D'] as const).map((dim) => (
                <button
                  key={dim}
                  type="button"
                  onClick={() => setContext((c) => ({ ...c, DimensionMode: dim }))}
                  className={`min-h-[40px] flex-1 rounded-xl border text-xs font-bold transition ${
                    context.DimensionMode === dim
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {dim}
                </button>
              ))}
            </div>
          </div>

          {/* Camera Perspective & Art Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">CameraPerspective</label>
              <select
                value={context.CameraPerspective}
                onChange={(e) => setContext((c) => ({ ...c, CameraPerspective: e.target.value as CameraPerspective }))}
                className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white"
              >
                {PERSPECTIVES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">ArtStyle</label>
              <select
                value={context.ArtStyle}
                onChange={(e) => setContext((c) => ({ ...c, ArtStyle: e.target.value as ArtStyle }))}
                className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white"
              >
                {ART_STYLES_OPTIONS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SkillMovement & BehavioralStyle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">SkillMovement</label>
              <select
                value={context.SkillMovement}
                onChange={(e) => setContext((c) => ({ ...c, SkillMovement: e.target.value as SkillMovement }))}
                className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white"
              >
                {SKILLS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">BehavioralStyle</label>
              <select
                value={context.BehavioralStyle}
                onChange={(e) => setContext((c) => ({ ...c, BehavioralStyle: e.target.value as BehavioralStyle }))}
                className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white"
              >
                {BEHAVIORS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* DressStyle & HairStyle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">DressStyle</label>
              <select
                value={context.DressStyle}
                onChange={(e) => setContext((c) => ({ ...c, DressStyle: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white"
              >
                {DRESS_PRESETS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">HairStyle</label>
              <select
                value={context.HairStyle}
                onChange={(e) => setContext((c) => ({ ...c, HairStyle: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white"
              >
                {HAIR_PRESETS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="image-provider" className="block text-xs font-semibold text-slate-300 mb-1">Image Generation Provider</label>
              <select id="image-provider" value={imageProvider} onChange={(e) => { setImageProvider(e.target.value as typeof imageProvider); setImageApiKey(''); setImageAccountId(''); }} className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white">
                <option value="auto" disabled={!imageConfiguredProviders.some((id) => id !== "local-fast-raster")}>Auto · configured AI providers</option>
                <option value="local-fast-raster">Local Fast Forge · offline</option>
                <option value="stable-diffusion-webui" disabled={!imageConfiguredProviders.includes("stable-diffusion-webui")}>Local Stable Diffusion / Forge</option>
                <option value="comfyui" disabled={!imageConfiguredProviders.includes("comfyui")}>Local ComfyUI workflow</option>
                <option value="cloudflare-workers-ai">Cloudflare Workers AI</option>
                <option value="stability-ai">Stability AI</option>
              </select>
              <div className="mt-1 text-[10px] text-slate-400">{imageProviderStatus}</div>
            </div>
            <div>
              <label htmlFor="image-resolution" className="block text-xs font-semibold text-slate-300 mb-1">AI Image Resolution</label>
              <select id="image-resolution" value={imageResolution} onChange={(e) => setImageResolution(Number(e.target.value))} className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white">
                {[512, 768, 1024, 1536].map((size) => <option key={size} value={size}>{size} × {size}</option>)}
              </select>
            </div>
          </div>
          {(imageProvider === 'stability-ai' || imageProvider === 'cloudflare-workers-ai') && (
            <div className="rounded-xl bg-[#080c14] border border-cyan-500/25 p-3 space-y-2">
              <div className="text-[11px] font-semibold text-cyan-200">Hosted image provider credentials · session only</div>
              <label htmlFor="image-api-key" className="block text-[11px] text-slate-300">API key</label>
              <div className="flex gap-2">
                <input id="image-api-key" type={showImageApiKey ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={imageApiKey} onChange={(e) => setImageApiKey(e.target.value)} maxLength={512} placeholder="Optional if server credentials are configured" className="min-w-0 flex-1 min-h-[42px] rounded-lg bg-slate-900 border border-slate-700 px-2 text-xs text-white" />
                <button type="button" onClick={() => setShowImageApiKey((value) => !value)} className="min-h-[42px] px-3 rounded-lg border border-slate-700 text-[11px] text-slate-200">{showImageApiKey ? 'Hide' : 'Show'}</button>
                <button type="button" onClick={() => setImageApiKey('')} disabled={!imageApiKey} className="min-h-[42px] px-3 rounded-lg border border-slate-700 text-[11px] text-slate-300 disabled:opacity-40">Clear</button>
              </div>
              {imageProvider === 'cloudflare-workers-ai' && (
                <div>
                  <label htmlFor="image-account-id" className="block text-[11px] text-slate-300 mb-1">Cloudflare account ID</label>
                  <input id="image-account-id" value={imageAccountId} onChange={(e) => setImageAccountId(e.target.value)} maxLength={128} placeholder="Required when using a per-session token" className="w-full min-h-[42px] rounded-lg bg-slate-900 border border-slate-700 px-2 text-xs text-white" />
                </div>
              )}
              <p className="text-[10px] text-slate-500">The key is sent in a request header for the selected image provider and is not stored in browser storage or project data. Click Generate AI Image to make a real upstream image request and verify the returned image bytes.</p>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="image-steps" className="block text-xs font-semibold text-slate-300 mb-1">Sampling Steps</label>
              <input id="image-steps" type="number" min={1} max={100} value={imageSteps} onChange={(e) => setImageSteps(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" />
            </div>
            <div>
              <label htmlFor="image-cfg" className="block text-xs font-semibold text-slate-300 mb-1">CFG Scale</label>
              <input id="image-cfg" type="number" min={0} max={30} step={0.5} value={imageCfgScale} onChange={(e) => setImageCfgScale(Math.max(0, Math.min(30, Number(e.target.value) || 0)))} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-300 mb-1">Variation salt</label>
              <div className="min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 flex items-center text-xs font-mono text-cyan-200">{variationSalt}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="image-guidance" className="block text-xs font-semibold text-slate-300 mb-1">Guidance</label>
              <input id="image-guidance" type="number" min={0} max={30} step={0.5} value={imageGuidanceScale} onChange={(e) => setImageGuidanceScale(Math.max(0, Math.min(30, Number(e.target.value) || 0)))} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" />
            </div>
            <div>
              <label htmlFor="image-denoise" className="block text-xs font-semibold text-slate-300 mb-1">Denoise</label>
              <input id="image-denoise" type="number" min={0} max={1} step={0.05} value={imageDenoise} onChange={(e) => setImageDenoise(Math.max(0, Math.min(1, Number(e.target.value) || 0)))} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" />
            </div>
            <div>
              <label htmlFor="image-aspect" className="block text-xs font-semibold text-slate-300 mb-1">Aspect Ratio</label>
              <select id="image-aspect" value={imageAspectRatio} onChange={(e) => setImageAspectRatio(e.target.value)} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2 text-xs text-white">
                {['1:1', '16:9', '9:16', '3:2', '2:3', '4:5', '5:4', '21:9'].map((ratio) => <option key={ratio} value={ratio}>{ratio}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="image-style-preset" className="block text-xs font-semibold text-slate-300 mb-1">Style Preset</label>
              <select id="image-style-preset" value={imageStylePreset} onChange={(e) => setImageStylePreset(e.target.value)} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2 text-xs text-white">
                <option value="">Model default</option>
                {['3d-model', 'analog-film', 'anime', 'cinematic', 'comic-book', 'digital-art', 'enhance', 'fantasy-art', 'isometric', 'line-art', 'low-poly', 'modeling-compound', 'neon-punk', 'origami', 'photographic', 'pixel-art', 'tile-texture'].map((style) => <option key={style} value={style}>{style}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="image-sampler" className="block text-xs font-semibold text-slate-300 mb-1">Sampler</label>
              <input id="image-sampler" value={imageSampler} onChange={(e) => setImageSampler(e.target.value.slice(0, 80))} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" />
            </div>
            <div>
              <label htmlFor="image-scheduler" className="block text-xs font-semibold text-slate-300 mb-1">Scheduler</label>
              <input id="image-scheduler" value={imageScheduler} onChange={(e) => setImageScheduler(e.target.value.slice(0, 80))} className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" />
            </div>
            <div>
              <label htmlFor="image-model" className="block text-xs font-semibold text-slate-300 mb-1">Model / Checkpoint (optional)</label>
              <input id="image-model" value={imageModel} onChange={(e) => setImageModel(e.target.value.slice(0, 160))} maxLength={160} placeholder="provider default" className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" />
            </div>
          </div>
          <div>
            <label htmlFor="image-negative-prompt" className="block text-xs font-semibold text-slate-300 mb-1">Negative Prompt</label>
            <textarea id="image-negative-prompt" value={imageNegativePrompt} onChange={(e) => setImageNegativePrompt(e.target.value.slice(0, 8192))} maxLength={8192} rows={2} className="w-full rounded-xl bg-[#080c14] border border-slate-700 px-3 py-2 text-xs text-white" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="forge-color-mood" className="block text-xs font-semibold text-slate-300 mb-1">ColorMood</label>
              <input id="forge-color-mood" value={context.ColorMood ?? ''} onChange={(e) => setContext((current) => ({ ...current, ColorMood: e.target.value.slice(0, 128) }))} maxLength={128} className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white" placeholder="Warm Amber & Indigo" />
            </div>
            <div>
              <label htmlFor="forge-image-size" className="block text-xs font-semibold text-slate-300 mb-1">Image Resolution</label>
              <select id="forge-image-size" value={imageSize} onChange={(e) => setImageSize(e.target.value === '128' ? 128 : 64)} className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-white">
                <option value={64}>64 × 64 · Fast</option>
                <option value={128}>128 × 128 · Detailed</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-[#080c14] border border-cyan-900/60 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] uppercase tracking-wider text-cyan-300">Concept Intelligence · {conceptAnalysis.intent}</div>
              <div className="text-[11px] font-mono text-slate-400">Quality {conceptAnalysis.qualityScore}/100</div>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-cyan-400" style={{ width: `${conceptAnalysis.qualityScore}%` }} />
            </div>
            {conceptAnalysis.conflicts.length > 0 && (
              <ul className="list-disc pl-4 text-xs text-rose-300">{conceptAnalysis.conflicts.map((item) => <li key={item}>{item}</li>)}</ul>
            )}
            {conceptAnalysis.ambiguities.length > 0 && (
              <ul className="list-disc pl-4 text-xs text-amber-300">{conceptAnalysis.ambiguities.map((item) => <li key={item}>{item}</li>)}</ul>
            )}
            {conceptAnalysis.missingInformation.length > 0 && (
              <div className="text-xs text-slate-400">Belum ditentukan: {conceptAnalysis.missingInformation.join(' · ')}</div>
            )}
            <button
              type="button"
              disabled={Object.keys(conceptDraft.generationContext).length === 0}
              onClick={() => setContext((current) => applyConceptDraftToGenerationContext(current, conceptDraft))}
              className="min-h-[36px] rounded-lg border border-cyan-700 px-3 text-xs font-semibold text-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Apply explicit settings to Generator Studio
            </button>
            {conceptDraft.warnings.length > 0 && (
              <ul className="list-disc pl-4 text-[11px] text-amber-300">{conceptDraft.warnings.map((item) => <li key={item}>{item}</li>)}</ul>
            )}
            <div className="text-[10px] font-mono text-slate-500">Deterministic offline analysis · {conceptAnalysis.checksum}</div>
          </div>

          <div className="rounded-xl bg-[#080c14] border border-emerald-900/60 p-3 space-y-2" data-testid="adaptive-game-plan">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] uppercase tracking-wider text-emerald-300">Adaptive Game Plan</div>
              <div className="flex items-center gap-2">
                <div className="text-[10px] font-mono text-slate-400">{adaptiveGamePlan.decisions.gameplayMode} · {adaptiveGamePlan.decisions.dimension} · {adaptiveGamePlan.decisions.camera.preset}</div>
                <button type="button" onClick={() => setLockAdaptiveSettings(value => !value)} className="min-h-[30px] rounded-md border border-emerald-800 px-2 text-[10px] text-emerald-200">
                  {lockAdaptiveSettings ? 'Use prompt adaptation' : 'Lock Studio settings'}
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-300">{adaptiveGamePlan.decisions.gameplayReason} · {adaptiveGamePlan.decisions.dimensionReason}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-300">
              <div><span className="text-slate-500">Asset roles</span><div className="font-semibold">{adaptiveGamePlan.assets.length}</div></div>
              <div><span className="text-slate-500">Target FPS</span><div className="font-semibold">{adaptiveGamePlan.decisions.targetFps}</div></div>
              <div><span className="text-slate-500">Parallax</span><div className="font-semibold">{adaptiveGamePlan.optimization.parallaxLayers} layers</div></div>
              <div><span className="text-slate-500">Plan QA</span><div className={adaptivePlanErrors.length ? "font-semibold text-rose-300" : "font-semibold text-emerald-300"}>{adaptivePlanErrors.length ? "Needs review" : "Valid"}</div></div>
            </div>
            <div className="text-[11px] text-slate-400">
              Asset pipeline: {adaptiveGamePlan.decisions.art.rendering}. Formats: {adaptiveGamePlan.assets.slice(0, 5).map(asset => asset.preferredFormat.toUpperCase()).join(' · ')}.
            </div>
            <div className="space-y-1">
              <div className="text-[11px] text-slate-300">Built-in compatible assets: {builtInAssetMatches.length}</div>
              {builtInAssetMatches.slice(0, 3).map(({ request, item }) => (
                <div key={`${request.id}-${item.id}`} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-slate-400">{item.title} · {request.targetSlot}</span>
                  <button type="button" onClick={async () => {
                    setBuiltInAssetStatus('Applying ' + item.title + '...');
                    const result = await applyBuiltInAssetReference(request, item.id);
                    setBuiltInAssetStatus(result.ok ? 'Applied ' + item.title + ' to ' + result.slotApplied : 'Could not apply ' + item.title + ': ' + result.error);
                  }} className="shrink-0 rounded-md border border-cyan-800 px-2 py-1 text-cyan-200">Apply</button>
                </div>
              ))}
              {builtInAssetStatus && <div className="text-[10px] text-emerald-300">{builtInAssetStatus}</div>}
            </div>
            {adaptiveGamePlan.assumptions.length > 0 && <ul className="list-disc pl-4 text-[11px] text-amber-300">{adaptiveGamePlan.assumptions.map(item => <li key={item}>{item}</li>)}</ul>}
          </div>

          <div className="rounded-xl bg-[#080c14] border border-amber-500/25 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-amber-200">
                Creative Direction · {diversification.creativeLens.lensName}
              </div>
              <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                {diversification.variantSignature}
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed" data-testid="creative-angle-summary">
              {diversification.creativeAngle} · <span className="text-cyan-300">{diversification.mechanicTwist.name}:</span>{' '}
              {diversification.mechanicTwist.riskRewardDynamic}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300">
              <div>
                <div className="text-[11px] text-slate-400">Silhouette &amp; Craft</div>
                <div className="text-slate-200" data-testid="silhouette-craft-summary">{diversification.silhouette.label}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Biome &amp; Harmony</div>
                <div className="flex items-center gap-2 text-slate-200">
                  <span
                    aria-hidden="true"
                    className="inline-block w-3 h-3 rounded-sm border border-white/20 shrink-0"
                    style={{ backgroundColor: diversification.harmonicTriad.accentHex }}
                  />
                  <span
                    aria-hidden="true"
                    className="inline-block w-3 h-3 rounded-sm border border-white/20 shrink-0"
                    style={{ backgroundColor: diversification.harmonicTriad.glowHex }}
                  />
                  <span className="truncate">{diversification.environmentTwist.biomeName}</span>
                </div>
              </div>
            </div>
            {diversification.boundaries.summaryBadges.length > 0 && (
              <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
                Locked Prompt Boundaries:{' '}
                <span className="text-slate-200">
                  {diversification.boundaries.summaryBadges.join(' · ')}
                </span>
              </div>
            )}
            <div className="pt-1 space-y-1">
              <div className="text-[11px] text-slate-400">Explore Prompt Spin-offs</div>
              <div className="flex flex-col gap-1.5">
                {diversification.suggestedPromptTwists.map((twist) => (
                  <button
                    key={twist}
                    type="button"
                    onClick={() => {
                      setPrompt(twist);
                      const nextSalt = allocateVariationSalt();
                      setVariationSalt(nextSalt);
                      setForgedImage(
                        createForgedImageFromPrompt({
                          prompt: twist,
                          context,
                          seed,
                          salt: nextSalt,
                          size: imageSize,
                        })
                      );
                    }}
                    className="min-h-[38px] text-left px-2.5 py-1.5 rounded-lg bg-[#0f1623] hover:bg-slate-800/80 border border-slate-800 text-[11px] text-slate-200 transition cursor-pointer"
                  >
                    {twist}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400 mb-1">
              Synthesized GenerationContext Prompt
            </div>
            <div className="font-mono text-xs text-cyan-300 break-words" data-testid="synthesized-context-prompt">{descriptivePrompt}</div>
          </div>
        </div>

        {/* Right: Fast Create/Edit Image Forge + Diversified Sprite Canvas Preview */}
        <div className="lg:col-span-5 min-w-0 bg-[#0f1623] border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-200">Loomis V6 + Fast Image Create &amp; Edit</span>
              <span className="font-mono text-[11px] text-amber-300">
                {spriteAsset.sprite.width}×{spriteAsset.sprite.height} · {spriteAsset.pose}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="aspect-square rounded-2xl bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:12px_12px] bg-[#080c14] border border-slate-700/70 flex flex-col items-center justify-center p-2">
                <canvas
                  ref={previewCanvasRef}
                  className="w-28 h-28 object-contain [image-rendering:pixelated]"
                />
                <span className="text-[10px] font-mono text-slate-400 mt-1">Live Context Sprite</span>
              </div>
              <div className="aspect-square rounded-2xl bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:12px_12px] bg-[#080c14] border border-cyan-500/30 flex flex-col items-center justify-center p-2">
                <img
                  src={generatedImageDataUrl || forgedImage.dataUrl}
                  alt={forgedImage.prompt}
                  className="w-28 h-28 object-contain [image-rendering:pixelated]"
                />
                <span className="text-[10px] font-mono text-cyan-300 mt-1">
                  {generatedImageLabel} {forgedImage.editsApplied.length > 0 ? `(${forgedImage.editsApplied.length} edits)` : ''}
                </span>
              </div>
            </div>

            {/* Fast Create & Non-Destructive Edit Controls */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleGenerateImage}
                className="min-h-[44px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Create Image Variant</span>
              </button>
              <a
                href={generatedImageDataUrl || forgedImage.dataUrl}
                download={`${forgedImage.id}-generated.${generatedImageMimeType === 'image/jpeg' ? 'jpg' : generatedImageMimeType === 'image/webp' ? 'webp' : generatedImageMimeType === 'image/svg+xml' ? 'svg' : 'png'}`}
                className="min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Export Sprite</span>
              </a>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {(
                [
                  { op: 'palette_swap', label: 'Palette Swap' },
                  { op: 'outline_boost', label: 'Crisp Outline' },
                  { op: 'recolor_tint', label: 'Cyan Tint', tint: '#22d3ee' },
                  { op: 'brightness_contrast', label: 'Brighten' },
                  { op: 'pixelate_crisp', label: 'Pixel Crisp' },
                  { op: 'flip_x', label: 'Flip X' },
                  { op: 'invert', label: 'Invert' },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.op}
                  type="button"
                  disabled={generatedImageIsExternal}
                  onClick={() => handleEditImage(btn.op, 'tint' in btn ? btn.tint : undefined)}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#080c14] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1"
                >
                  <Palette className="w-3 h-3 text-cyan-400" />
                  <span>{btn.label}</span>
                </button>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {spriteAsset.pipelineStages.map((stage, i) => (
                <span
                  key={stage}
                  className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                >
                  {i + 1}. {stage}
                </span>
              ))}
            </div>
            <div className="mt-2 text-xs text-slate-400">
              Validation: {spriteAsset.sprite.validation.passed ? 'PASS' : 'REPAIRED'} · Tones:{' '}
              {spriteAsset.sprite.validation.toneCount} · Checksum:{' '}
              <span className="font-mono text-slate-300">{spriteAsset.checksum}</span>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              disabled={isCallingServer}
              onClick={handleServerGeneration}
              className="w-full min-h-[44px] rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Cpu className="w-4 h-4" />
              <span>{isCallingServer ? 'Synthesizing...' : 'Generate AI Spec via Backend (/v1/generations)'}</span>
            </button>
            {serverStatus && (
              <div className="text-xs text-slate-300 bg-[#080c14] border border-slate-800 rounded-xl p-2.5">
                {serverStatus}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Agent 12-Layer Output */}
      {forgeResult && (
        <div className="bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Multi-Agent Blueprint: {forgeResult.gdd.title}</span>
            </h3>
            <span className="font-mono text-xs text-emerald-400">
              {forgeResult.validation.passedCount}/{forgeResult.validation.totalCount} Itel A70 Gates PASS ·{' '}
              {forgeResult.blueprint.budgetReport.drawCallsEst} DC
            </span>
          </div>
          <p className="text-xs text-slate-300">{forgeResult.gdd.premise}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {forgeResult.agentLogs.map((log) => (
              <div key={log.role} className="rounded-xl bg-[#080c14] border border-slate-800 p-2.5 text-xs">
                <div className="font-bold text-amber-300">{log.role} — {log.topic}</div>
                <div className="text-slate-300 mt-0.5">{log.summary}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      <HumanoidGeneratorPanel conceptDraft={conceptDraft} />
    </div>
  );
};
