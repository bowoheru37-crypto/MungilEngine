import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HumanoidGeneratorPanel } from './HumanoidGeneratorPanel';
import { backendFetch } from '../engine/backendConfig';
import { Cpu, Download, ImagePlus, Palette, RefreshCw, Sparkles } from 'lucide-react';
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

type ForgeSubTab = 'concept' | 'director' | 'image' | 'humanoid';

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
  const [subTab, setSubTab] = useState<ForgeSubTab>('concept');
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
  const [generatedImageLabel, setGeneratedImageLabel] = useState('Variant');
  const [imageConfiguredProviders, setImageConfiguredProviders] = useState<string[]>(['local-fast-raster']);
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
  const [lmStudioStatus, setLmStudioStatus] = useState('');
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
      } catch { /* Ignore storage error. */ }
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
    ...(lockAdaptiveSettings ? {
      preferredDimension: context.DimensionMode,
      preferredCamera: context.CameraPerspective,
      preferredArtStyle: context.ArtStyle,
    } : {}),
    scope: 'vertical_slice',
  }), [prompt, context.DimensionMode, context.CameraPerspective, context.ArtStyle, lockAdaptiveSettings]);
  const adaptivePlanErrors = useMemo(() => validateAdaptiveGamePlan(adaptiveGamePlan), [adaptiveGamePlan]);
  const builtInAssetMatches = useMemo(
    () => adaptiveGamePlan.assets.flatMap((request) => searchBuiltInAssetsForRequest(request).slice(0, 1).map((item) => ({ request, item }))),
    [adaptiveGamePlan],
  );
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
      CameraPerspective: adaptiveGamePlan.decisions.camera.preset,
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
        if (!response.ok || !Array.isArray(payload.configuredForTask)) return;
        if (!active) return;
        const configured = payload.configuredForTask;
        setImageConfiguredProviders(configured);
        if (!configured.some((id) => id !== 'local-fast-raster')) setImageProvider('local-fast-raster');
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    lmAbortRef.current?.abort();
    lmAbortRef.current = null;
  }, []);

  useEffect(() => () => {
    promptDirectorAbortRef.current?.abort();
    disposeLmStudioConnection();
  }, []);

  useEffect(() => {
    if (subTab !== 'concept') return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const { width, height, rgba } = spriteAsset.sprite;
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
    ctx.putImageData(imgData, 0, 0);
  }, [spriteAsset, subTab]);

  const handleRemixVariation = () => {
    const nextSalt = allocateVariationSalt();
    setVariationSalt(nextSalt);
    const created = createForgedImageFromPrompt({
      prompt,
      context: effectiveContext,
      seed,
      salt: nextSalt,
      size: imageSize,
    });
    setForgedImage(created);
    setGeneratedImageDataUrl(created.dataUrl);
    setGeneratedImageMimeType(created.dataUrl.slice(5, created.dataUrl.indexOf(';')) || 'image/png');
    setGeneratedImageIsExternal(false);
    setGeneratedImageLabel('Loomis V7');
    setServerStatus(`${created.variantSignature || 'Remixed'} · ${created.silhouetteLabel || 'variant'}`);
  };

  const handleGenerateImage = async () => {
    const salt = allocateVariationSalt();
    setVariationSalt(salt);
    const [ratioW, ratioH] = imageAspectRatio.split(':').map(Number);
    const width = ratioW >= ratioH ? imageResolution : Math.round(imageResolution * ratioW / ratioH);
    const height = ratioH >= ratioW ? imageResolution : Math.round(imageResolution * ratioH / ratioW);
    setServerStatus(`Generating (${imageProvider})…`);
    if (imageProvider === 'local-fast-raster') {
      const created = createForgedImageFromPrompt({ prompt, context: effectiveContext, seed, salt, size: imageSize });
      setForgedImage(created);
      setGeneratedImageDataUrl(created.dataUrl);
      setGeneratedImageMimeType(created.dataUrl.slice(5, created.dataUrl.indexOf(';')) || 'image/png');
      setGeneratedImageIsExternal(false);
      setGeneratedImageLabel('Loomis V7');
      setServerStatus(`Created ${created.mpak7Key}`);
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
          generationContext: effectiveContext,
        }),
      });
      const data = await resp.json() as {
        dataUrl?: string; provider?: string; model?: string; seed?: number;
        variationSalt?: number; mpak7Key?: string | null; mimeType?: string;
        error?: string; code?: string;
      };
      if (!resp.ok || !data.dataUrl) {
        throw new Error(data.error || data.code || `Image generation failed (${resp.status}).`);
      }
      setGeneratedImageDataUrl(data.dataUrl);
      setGeneratedImageMimeType(data.mimeType || 'image/png');
      setGeneratedImageIsExternal(true);
      setGeneratedImageLabel(`${data.provider || imageProvider} · ${data.seed ?? ''}`);
      setServerStatus(`Generated via ${data.provider}${data.model ? ` / ${data.model}` : ''}`);
    } catch (err) {
      setServerStatus(err instanceof Error ? err.message : 'Image generation failed.');
    }
  };

  const handleEditImage = async (op: ImageForgeEditOp, tintHex?: string) => {
    if (generatedImageIsExternal) {
      setServerStatus('Pixel edits apply only to local sprites.');
      return;
    }
    const edited = editForgedImage(forgedImage, op, { tintHex });
    setForgedImage(edited);
    setGeneratedImageDataUrl(edited.dataUrl);
    setGeneratedImageMimeType(edited.dataUrl.slice(5, edited.dataUrl.indexOf(';')) || 'image/png');
    setGeneratedImageIsExternal(false);
    setGeneratedImageLabel('Edited');
  };

  const handleRunForge = () => {
    const nextSalt = allocateVariationSalt();
    setVariationSalt(nextSalt);
    const created = createForgedImageFromPrompt({
      prompt,
      context: effectiveContext,
      seed,
      salt: nextSalt,
      size: imageSize,
    });
    setForgedImage(created);
    setGeneratedImageDataUrl(created.dataUrl);
    setGeneratedImageMimeType(created.dataUrl.slice(5, created.dataUrl.indexOf(';')) || 'image/png');
    setGeneratedImageIsExternal(false);
    setGeneratedImageLabel('Loomis V7');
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
    setServerStatus('Requesting /v1/generations…');
    try {
      const resp = await backendFetch('/v1/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'sprite', prompt, seed, variationSalt, generationContext: effectiveContext }),
      });
      const json = (await resp.json()) as {
        provider?: string; model?: string; result?: { aiNotes?: string }; error?: string;
      };
      if (!resp.ok) setServerStatus(json.error || resp.statusText);
      else setServerStatus(`${json.provider} · ${json.result?.aiNotes || 'Done'}`);
    } catch (err) {
      setServerStatus(err instanceof Error ? err.message : 'Network error');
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
    setLmProbeStatus('Probing LM Studio…');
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
        reachable?: boolean; transport?: string; lmStudioVersion?: string;
        loadedModels?: Array<{ modelKey: string; identifier: string; displayName: string; type: string; loaded: boolean }>;
        downloadedModels?: Array<{ modelKey: string; identifier: string; displayName: string; type: string; loaded: boolean }>;
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || 'Probe failed (' + response.status + ')');
      const loadedModels = Array.isArray(payload.loadedModels) ? payload.loadedModels : [];
      const downloadedModels = Array.isArray(payload.downloadedModels) ? payload.downloadedModels : [];
      const reachable = Boolean(payload.reachable);
      setLmProbeData({ reachable, transport: payload.transport || 'offline', lmStudioVersion: payload.lmStudioVersion, loadedModels, downloadedModels });
      if (!reachable) {
        setLmProbeStatus(payload.error || 'Unreachable');
        return;
      }
      const firstModel = loadedModels[0]?.identifier || downloadedModels[0]?.modelKey || '';
      if (!textAiModel.trim() && firstModel) setTextAiModel(firstModel);
      setLmProbeStatus(`Connected · ${loadedModels.length} loaded · ${downloadedModels.length} available`);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setLmProbeData(null);
      setLmProbeStatus(error instanceof Error ? error.message : 'Probe failed');
    } finally {
      setIsProbingLm(false);
    }
  };

  const handleLoadLmStudioModel = async () => {
    const modelKey = textAiModel.trim();
    if (!modelKey) return;
    setIsManagingLmModel(true);
    setLmProbeStatus(`Loading ${modelKey}…`);
    try {
      const response = await backendFetch('/api/ai/lm-studio/models/load', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        body: JSON.stringify({ modelKey, endpointUrl: lmEndpointUrl.trim() || undefined, allowPrivateNetwork: lmAllowPrivateNetwork }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Load failed.');
      await handleProbeLmStudio();
    } catch (error) {
      setLmProbeStatus(error instanceof Error ? error.message : 'Load failed');
    } finally {
      setIsManagingLmModel(false);
    }
  };

  const handleUnloadLmStudioModel = async () => {
    const identifier = textAiModel.trim();
    if (!identifier) return;
    setIsManagingLmModel(true);
    setLmProbeStatus(`Unloading ${identifier}…`);
    try {
      const response = await backendFetch('/api/ai/lm-studio/models/unload', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        body: JSON.stringify({ identifier, endpointUrl: lmEndpointUrl.trim() || undefined, allowPrivateNetwork: lmAllowPrivateNetwork }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unload failed.');
      await handleProbeLmStudio();
    } catch (error) {
      setLmProbeStatus(error instanceof Error ? error.message : 'Unload failed');
    } finally {
      setIsManagingLmModel(false);
    }
  };

  const handleTokenizeLmCheck = async () => {
    if (!prompt.trim()) return;
    setLmTokenCheckResult('Counting…');
    try {
      const response = await backendFetch('/api/ai/lm-studio/tokenize', {
        method: 'POST',
        headers: buildLmStudioHeaders(),
        body: JSON.stringify({ text: prompt.trim(), model: textAiModel.trim() || undefined, endpointUrl: lmEndpointUrl.trim() || undefined, allowPrivateNetwork: lmAllowPrivateNetwork }),
      });
      const payload = await response.json() as { tokenCount?: number; error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unavailable');
      setLmTokenCheckResult(`${payload.tokenCount ?? 0} tokens`);
    } catch (error) {
      setLmTokenCheckResult(error instanceof Error ? error.message : 'Failed');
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
          prompt: 'Summarize 3 gameplay pillars for: ' + prompt.trim(),
          model: textAiModel.trim() || undefined,
          endpointUrl: lmEndpointUrl.trim() || undefined,
          allowPrivateNetwork: lmAllowPrivateNetwork,
          maxTokens: 512,
          stream: true,
        }),
      });
      if (!response.ok || !response.body) {
        const errPayload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(errPayload.error || `Stream failed (${response.status})`);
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
          if (json.type === 'delta' && json.content) setLmStreamPreview((prev) => prev + json.content);
          else if (json.type === 'done' && json.result?.text) setLmStreamPreview(json.result.text);
          else if (json.type === 'error') throw new Error(json.error || 'Streaming failed.');
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setLmStreamPreview(error instanceof Error ? error.message : 'Stream failed');
    } finally {
      setIsStreamingLm(false);
    }
  };

  const handleConnectLmStudioSdk = async () => {
    setLmStudioConnecting(true);
    setLmStudioStatus('Connecting…');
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
      setLmStudioStatus(`Connected · ${languageModels.length} LLMs · ${probe.loadedLlmModels.length} loaded`);
    } catch (error) {
      disposeLmStudioConnection();
      setLmStudioConnected(false);
      setLmStudioModels([]);
      setLmStudioLoadedModels([]);
      setLmStudioStatus(error instanceof Error ? error.message : 'Connection failed');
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
    setLmStudioStatus('Disconnected');
  };

  const handleUnloadLmStudioSdkModel = async () => {
    const client = lmStudioClientRef.current;
    if (!client || !lmStudioModelId) return;
    try {
      const sdk = await import('../engine/lmStudioSdk');
      await sdk.unloadLmStudioModel(client, lmStudioModelId);
      const probe = await sdk.probeLmStudioClient(client);
      setLmStudioLoadedModels(probe.loadedLlmModels);
      setLmStudioStatus('Unloaded');
    } catch (error) {
      setLmStudioStatus(error instanceof Error ? error.message : 'Unload failed');
    }
  };

  const handleCancelDirectorGeneration = () => {
    promptDirectorAbortRef.current?.abort();
    setDirectorStatus('Cancelled');
  };

  const handleGenerateDirectorPlan = async () => {
    if (!prompt.trim()) return;
    const requestVariationSalt = allocateVariationSalt();
    setVariationSalt(requestVariationSalt);
    const abortController = new AbortController();
    promptDirectorAbortRef.current = abortController;
    setLmStudioStreamPreview('');
    setIsCallingDirector(true);
    setDirectorStatus('Generating prompt pack…');
    try {
      const relevantKnowledge = localKnowledgeBase.search(prompt, ['mobile', 'budget', 'audio', '3d', 'sprites'], 6);
      if (textAiProvider === 'lm-studio-sdk') {
        const client = lmStudioClientRef.current;
        if (!client || !lmStudioConnected) throw new Error('Connect LM Studio SDK first.');
        if (!lmStudioModelId.trim()) throw new Error('Select a model first.');
        const sdk = await import('../engine/lmStudioSdk');
        const creativeVariation = diversifyConceptPrompt({
          prompt, seed, variationSalt: requestVariationSalt, context: effectiveContext, analysis: conceptAnalysis, avoidRecentRepeat: true,
        });
        const inputContext = {
          project: 'Mungil Engine',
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
          generationContext: effectiveContext,
          adaptiveProductionPlan: {
            decisions: adaptiveGamePlan.decisions,
            gameplay: adaptiveGamePlan.gameplay,
            assets: adaptiveGamePlan.assets,
            optimization: adaptiveGamePlan.optimization,
            assumptions: adaptiveGamePlan.assumptions,
            unresolvedConflicts: adaptiveGamePlan.unresolvedConflicts,
          },
          localAnalysis: {
            intent: conceptAnalysis.intent,
            qualityScore: conceptAnalysis.qualityScore,
            missingInformation: conceptAnalysis.missingInformation,
            ambiguities: conceptAnalysis.ambiguities,
            conflicts: conceptAnalysis.conflicts,
          },
          relevantLocalKnowledge: relevantKnowledge.map((entry) => ({ title: entry.title, content: entry.content, tags: entry.tags })),
          targetProfile: {
            platform: 'Android-first mobile, web preview and export',
            frameRate: 30, drawCallsMax: 35, trianglesPerFrameMax: 44_000, assetCacheMbMax: 300, textureAtlasEdgeMaxPx: 1024, touchTargetMinPx: 44,
          },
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
        if (abortController.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        const parsed = JSON.parse(generated.content) as unknown;
        if (!validatePromptDirectorPackage(parsed)) throw new Error('Validation failed.');
        setDirectorResult(parsed);
        setLmStudioLoadedModels((current) => current.includes(lmStudioModelId) ? current : [...current, lmStudioModelId]);
        setDirectorStatus(`Ready · ${generated.model}`);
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
          generationContext: effectiveContext,
          adaptiveProductionPlan: {
            decisions: adaptiveGamePlan.decisions,
            gameplay: adaptiveGamePlan.gameplay,
            assets: adaptiveGamePlan.assets,
            optimization: adaptiveGamePlan.optimization,
            assumptions: adaptiveGamePlan.assumptions,
            unresolvedConflicts: adaptiveGamePlan.unresolvedConflicts,
          },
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
          localKnowledge: relevantKnowledge.map((entry) => ({ title: entry.title, content: entry.content, tags: entry.tags })),
        }),
      });
      const payload = await response.json() as { provider?: string; model?: string; result?: unknown; error?: string };
      if (!response.ok) throw new Error(payload.error || `Failed (${response.status})`);
      if (!validatePromptDirectorPackage(payload.result)) throw new Error('Validation failed.');
      setDirectorResult(payload.result);
      setDirectorStatus(`Verified · ${payload.provider || textAiProvider}`);
    } catch (error) {
      setDirectorStatus(error instanceof Error ? error.message : 'Request failed');
    } finally {
      setIsCallingDirector(false);
    }
  };

  const handleApplyDirectorPlan = () => {
    if (!directorResult) return;
    setPrompt(buildPromptDirectorBrief(directorResult));
    setLockAdaptiveSettings(true);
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
    setDirectorStatus('Applied to project');
    setSubTab('concept');
  };

  const loadPromptIntoGenerator = (nextPrompt: string, label: string, negativePrompt?: string) => {
    const bounded = Array.from(nextPrompt.trim()).slice(0, 4_000).join('');
    setPrompt(bounded);
    if (negativePrompt !== undefined) setImageNegativePrompt(Array.from(negativePrompt.trim()).slice(0, 8_192).join(''));
    setDirectorStatus(`Loaded ${label}`);
    setSubTab('concept');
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
      ].join('\n'),
      tags: ['meta-ai', 'prompt-director', directorResult.recommendedSettings.artStyle],
      confidence: 0.82,
      createdAt: now,
      updatedAt: now,
    });
    if (!learning.ok) {
      setLearningStatus(learning.error);
      return;
    }
    localKnowledgeBase.recordSkillOutcome('prompt-director', true, now);
    try {
      window.localStorage.setItem('mungil.agent-knowledge.v1', localKnowledgeBase.exportSnapshot());
      setLearningStatus(`Saved (${localKnowledgeBase.size})`);
    } catch {
      setLearningStatus('Saved in memory');
    }
  };

  const surfaceCls = 'rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]';
  const fieldCls = 'w-full min-h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-white';

  return (
    <section className="h-full min-h-0 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Forge</h1>
            <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#101725]" role="tablist" aria-label="Forge section">
              {([
                { id: 'concept', label: 'Concept' },
                { id: 'director', label: 'Director' },
                { id: 'image', label: 'Image' },
                { id: 'humanoid', label: 'Humanoid' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={subTab === tab.id}
                  onClick={() => setSubTab(tab.id)}
                  className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition cursor-pointer ${
                    subTab === tab.id
                      ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#101725] dark:text-slate-400">
              <span>Seed</span>
              <input
                aria-label="Generation seed"
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number.isFinite(e.target.valueAsNumber) ? (e.target.valueAsNumber >>> 0) : 0)}
                className="w-16 bg-transparent font-mono text-slate-900 outline-none tabular-nums dark:text-white"
              />
            </label>
            <button
              type="button"
              onClick={handleRemixVariation}
              data-testid="remix-concept-btn"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#101725] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Remix</span>
            </button>
            <button
              type="button"
              onClick={handleRunForge}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Forge &amp; Play</span>
            </button>
          </div>
        </div>

        {subTab === 'concept' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className={`${surfaceCls} space-y-4 lg:col-span-7`}>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="forge-prompt" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Concept Prompt
                  </label>
                  {Object.keys(conceptDraft.generationContext).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setContext((current) => applyConceptDraftToGenerationContext(current, conceptDraft))}
                      className="text-xs font-medium text-amber-600 hover:underline dark:text-amber-400 cursor-pointer"
                    >
                      Auto-fit settings
                    </button>
                  )}
                </div>
                <textarea
                  id="forge-prompt"
                  rows={3}
                  maxLength={4_000}
                  value={prompt}
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    setDirectorResult(null);
                    setDirectorStatus('');
                  }}
                  className="w-full min-h-[88px] resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-white"
                  placeholder="Describe character, genre, world, or visual mood…"
                />
              </div>

              <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/20 p-3 space-y-2" data-testid="adaptive-game-plan">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Adaptive Game Plan</div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-500">{adaptiveGamePlan.decisions.gameplayMode} · {adaptiveGamePlan.decisions.dimension} · {adaptiveGamePlan.decisions.camera.preset}</span>
                    <button type="button" onClick={() => setLockAdaptiveSettings((value) => !value)} className="min-h-8 rounded-lg border border-emerald-800 px-2 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">
                      {lockAdaptiveSettings ? 'Use prompt adaptation' : 'Lock Studio settings'}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{adaptiveGamePlan.decisions.gameplayReason} · {adaptiveGamePlan.decisions.dimensionReason}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                  <div><span className="text-slate-500">Asset roles</span><div className="font-semibold">{adaptiveGamePlan.assets.length}</div></div>
                  <div><span className="text-slate-500">Target FPS</span><div className="font-semibold">{adaptiveGamePlan.decisions.targetFps}</div></div>
                  <div><span className="text-slate-500">Parallax</span><div className="font-semibold">{adaptiveGamePlan.optimization.parallaxLayers} layers</div></div>
                  <div><span className="text-slate-500">Plan QA</span><div className={adaptivePlanErrors.length ? 'font-semibold text-rose-600' : 'font-semibold text-emerald-700 dark:text-emerald-300'}>{adaptivePlanErrors.length ? 'Needs review' : 'Valid'}</div></div>
                </div>
                <div className="text-[11px] text-slate-500">Asset pipeline: {adaptiveGamePlan.decisions.art.rendering}. Preferred formats: {adaptiveGamePlan.assets.slice(0, 5).map((asset) => asset.preferredFormat.toUpperCase()).join(' · ')}.</div>
                <div className="space-y-1">
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">Built-in compatible assets: {builtInAssetMatches.length}</div>
                  {builtInAssetMatches.slice(0, 3).map(({ request, item }) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-slate-500">{item.title} · {request.targetSlot}</span>
                      <button type="button" onClick={async () => {
                        setBuiltInAssetStatus('Applying ' + item.title + '…');
                        try {
                          const result = await applyBuiltInAssetReference(request, item.id);
                          setBuiltInAssetStatus(result.ok ? 'Applied ' + item.title + ' to ' + result.slotApplied : 'Could not apply ' + item.title + ': ' + result.error);
                        } catch (error) {
                          setBuiltInAssetStatus('Could not apply ' + item.title + ': ' + (error instanceof Error ? error.message : 'Unknown error'));
                        }
                      }} className="shrink-0 rounded-md border border-cyan-800 px-2 py-1 text-cyan-800 dark:text-cyan-200">Apply</button>
                    </div>
                  ))}
                  {builtInAssetStatus && <div role="status" className="text-[10px] text-emerald-700 dark:text-emerald-300">{builtInAssetStatus}</div>}
                </div>
                {adaptiveGamePlan.assumptions.length > 0 && <ul className="list-disc pl-4 text-[11px] text-amber-700 dark:text-amber-300">{adaptiveGamePlan.assumptions.map((item) => <li key={item}>{item}</li>)}</ul>}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['2D', '2.5D', '3D'] as const).map((dim) => (
                  <button
                    key={dim}
                    type="button"
                    onClick={() => setContext((c) => ({ ...c, DimensionMode: dim }))}
                    className={`min-h-10 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      context.DimensionMode === dim
                        ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-400'
                    }`}
                  >
                    {dim}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Camera
                  <select value={context.CameraPerspective} onChange={(e) => setContext((c) => ({ ...c, CameraPerspective: e.target.value as CameraPerspective }))} className={`mt-1 ${fieldCls}`}>
                    {PERSPECTIVES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Art Style
                  <select value={context.ArtStyle} onChange={(e) => setContext((c) => ({ ...c, ArtStyle: e.target.value as ArtStyle }))} className={`mt-1 ${fieldCls}`}>
                    {ART_STYLES_OPTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Skill
                  <select value={context.SkillMovement} onChange={(e) => setContext((c) => ({ ...c, SkillMovement: e.target.value as SkillMovement }))} className={`mt-1 ${fieldCls}`}>
                    {SKILLS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Behavior
                  <select value={context.BehavioralStyle} onChange={(e) => setContext((c) => ({ ...c, BehavioralStyle: e.target.value as BehavioralStyle }))} className={`mt-1 ${fieldCls}`}>
                    {BEHAVIORS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                  </select>
                </label>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#090d16]">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{diversification.creativeLens.lensName}</span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">{diversification.variantSignature}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300" data-testid="creative-angle-summary">
                  {diversification.creativeAngle} · {diversification.environmentTwist.biomeName}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {diversification.suggestedPromptTwists.slice(0, 3).map((twist) => (
                    <button
                      key={twist}
                      type="button"
                      onClick={() => {
                        setPrompt(twist);
                        const nextSalt = allocateVariationSalt();
                        setVariationSalt(nextSalt);
                        setForgedImage(createForgedImageFromPrompt({ prompt: twist, context: effectiveContext, seed, salt: nextSalt, size: imageSize }));
                      }}
                      className="max-w-full truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[11px] text-slate-700 hover:border-amber-500 dark:border-slate-800 dark:bg-[#101725] dark:text-slate-300 cursor-pointer"
                    >
                      {twist}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={`${surfaceCls} flex flex-col justify-between gap-4 lg:col-span-5`}>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex aspect-square flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-[#090d16]">
                    <canvas ref={previewCanvasRef} className="h-28 w-28 object-contain [image-rendering:pixelated]" />
                    <span className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums">{spriteAsset.sprite.width}×{spriteAsset.sprite.height}</span>
                  </div>
                  <div className="flex aspect-square flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-[#090d16]">
                    <img src={generatedImageDataUrl || forgedImage.dataUrl} alt={forgedImage.prompt} className="h-28 w-28 object-contain [image-rendering:pixelated]" />
                    <span className="mt-1 truncate max-w-full font-mono text-[10px] text-slate-500">{generatedImageLabel}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateImage}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>Generate Image</span>
                  </button>
                  <a
                    href={generatedImageDataUrl || forgedImage.dataUrl}
                    download={`${forgedImage.id}-generated.${generatedImageMimeType === 'image/jpeg' ? 'jpg' : generatedImageMimeType === 'image/webp' ? 'webp' : generatedImageMimeType === 'image/svg+xml' ? 'svg' : 'png'}`}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4" />
                    <span>Export</span>
                  </a>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {([
                    { op: 'palette_swap', label: 'Palette' },
                    { op: 'outline_boost', label: 'Outline' },
                    { op: 'recolor_tint', label: 'Tint', tint: '#22d3ee' },
                    { op: 'brightness_contrast', label: 'Brighten' },
                    { op: 'pixelate_crisp', label: 'Crisp' },
                    { op: 'flip_x', label: 'Flip X' },
                    { op: 'invert', label: 'Invert' },
                  ] as const).map((btn) => (
                    <button
                      key={btn.op}
                      type="button"
                      disabled={generatedImageIsExternal}
                      onClick={() => handleEditImage(btn.op, 'tint' in btn ? btn.tint : undefined)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Palette className="h-3 w-3 text-amber-500" />
                      <span>{btn.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isCallingServer}
                  onClick={handleServerGeneration}
                  className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Cpu className="h-4 w-4" />
                  <span>{isCallingServer ? 'Synthesizing…' : 'Sync Backend Spec'}</span>
                </button>
                {serverStatus && (
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{serverStatus}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === 'director' && (
          <div className={`${surfaceCls} space-y-4`} data-testid="meta-prompt-director">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Text AI Provider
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
                  className={`mt-1 ${fieldCls}`}
                >
                  <option value="auto">Auto</option>
                  <option value="meta-model-api">Meta Model API</option>
                  <option value="lm-studio">LM Studio (HTTP)</option>
                  <option value="lm-studio-sdk">LM Studio (Direct SDK)</option>
                  <option value="google-gemini">Google Gemini</option>
                  <option value="groq">Groq</option>
                  <option value="cloudflare-workers-ai">Cloudflare Workers AI</option>
                  <option value="openrouter">OpenRouter</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Model ID
                <input
                  id="prompt-text-model"
                  disabled={textAiProvider === 'auto' || textAiProvider === 'lm-studio-sdk'}
                  value={textAiModel}
                  onChange={(e) => setTextAiModel(e.target.value)}
                  maxLength={160}
                  placeholder="Optional"
                  className={`mt-1 ${fieldCls} disabled:opacity-50`}
                />
              </label>
            </div>

            {textAiProvider !== 'auto' && textAiProvider !== 'lm-studio-sdk' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="prompt-text-api-key" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">API Key (session only)</label>
                  <div className="flex gap-2">
                    <input
                      id="prompt-text-api-key"
                      type={showTextAiApiKey ? 'text' : 'password'}
                      autoComplete="off"
                      spellCheck={false}
                      value={textAiApiKey}
                      onChange={(e) => setTextAiApiKey(e.target.value)}
                      maxLength={512}
                      placeholder="Optional if configured on server"
                      className={fieldCls}
                    />
                    <button type="button" onClick={() => setShowTextAiApiKey((v) => !v)} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">
                      {showTextAiApiKey ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
                {textAiProvider === 'cloudflare-workers-ai' && (
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">
                    Cloudflare Account ID
                    <input id="prompt-text-account" value={textAiAccountId} onChange={(e) => setTextAiAccountId(e.target.value)} maxLength={128} className={`mt-1 ${fieldCls}`} />
                  </label>
                )}
              </div>
            )}

            {textAiProvider === 'lm-studio' && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#090d16]" data-testid="lm-studio-panel">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-[200px] flex-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                    Endpoint URL
                    <input id="prompt-lm-endpoint" type="url" value={lmEndpointUrl} onChange={(e) => setLmEndpointUrl(e.target.value)} maxLength={512} className={`mt-1 ${fieldCls}`} />
                  </label>
                  <button type="button" onClick={handleProbeLmStudio} disabled={isProbingLm} className="min-h-10 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-slate-100 dark:text-slate-950 cursor-pointer">
                    {isProbingLm ? 'Probing…' : 'Probe'}
                  </button>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={lmAllowPrivateNetwork} onChange={(e) => setLmAllowPrivateNetwork(e.target.checked)} />
                  Allow private LAN HTTP/WS
                </label>
                {lmProbeData && (lmProbeData.loadedModels.length > 0 || lmProbeData.downloadedModels.length > 0) && (
                  <div className="flex flex-wrap gap-2">
                    <select id="prompt-lm-model-select" value={textAiModel} onChange={(e) => setTextAiModel(e.target.value)} className={`flex-1 ${fieldCls}`}>
                      <option value="">Loaded default</option>
                      {lmProbeData.loadedModels.map((m) => <option key={'loaded-' + m.identifier} value={m.identifier}>[Loaded] {m.displayName}</option>)}
                      {lmProbeData.downloadedModels.filter((d) => !lmProbeData.loadedModels.some((l) => l.modelKey === d.modelKey)).map((d) => <option key={'dl-' + d.modelKey} value={d.modelKey}>{d.displayName}</option>)}
                    </select>
                    <button type="button" onClick={handleLoadLmStudioModel} disabled={isManagingLmModel || !textAiModel.trim()} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">Load</button>
                    <button type="button" onClick={handleUnloadLmStudioModel} disabled={isManagingLmModel || !textAiModel.trim()} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">Unload</button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={handleStreamLmQuickPreview} disabled={isStreamingLm || !prompt.trim()} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">Stream Brainstorm</button>
                  <button type="button" onClick={handleTokenizeLmCheck} disabled={!prompt.trim()} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">Count Tokens</button>
                </div>
                {lmProbeStatus && <p className="text-xs text-slate-500">{lmProbeStatus}</p>}
                {lmTokenCheckResult && <p className="font-mono text-xs text-slate-500">{lmTokenCheckResult}</p>}
                {lmStreamPreview && <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-[#101725]">{lmStreamPreview}</pre>}
              </div>
            )}

            {textAiProvider === 'lm-studio-sdk' && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#090d16]" data-testid="lm-studio-sdk-panel">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    WebSocket URL
                    <input value={lmStudioBaseUrl} onChange={(e) => { disposeLmStudioConnection(); setLmStudioBaseUrl(e.target.value); setLmStudioConnected(false); }} maxLength={512} className={`mt-1 ${fieldCls}`} />
                  </label>
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    API Token
                    <input type={showLmStudioApiToken ? 'text' : 'password'} value={lmStudioApiToken} onChange={(e) => { disposeLmStudioConnection(); setLmStudioApiToken(e.target.value); setLmStudioConnected(false); }} maxLength={4096} className={`mt-1 ${fieldCls}`} />
                  </label>
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={showLmStudioApiToken} onChange={(e) => setShowLmStudioApiToken(e.target.checked)} /> Show token</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={lmStudioAllowPrivateNetwork} onChange={(e) => setLmStudioAllowPrivateNetwork(e.target.checked)} /> Allow LAN ws://</label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={handleConnectLmStudioSdk} disabled={lmStudioConnecting} className="min-h-9 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-950 cursor-pointer">
                    {lmStudioConnecting ? 'Connecting…' : lmStudioConnected ? 'Refresh' : 'Connect'}
                  </button>
                  <button type="button" onClick={handleDisconnectLmStudioSdk} disabled={!lmStudioConnected && !lmStudioApiToken} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">Disconnect</button>
                  <button type="button" onClick={handleUnloadLmStudioSdkModel} disabled={!lmStudioConnected || !lmStudioLoadedModels.includes(lmStudioModelId)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">Unload</button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <select value={lmStudioModelId} onChange={(e) => setLmStudioModelId(e.target.value)} disabled={!lmStudioConnected} className={fieldCls}>
                    <option value="">Select model</option>
                    {lmStudioModels.filter((m) => m.type === 'llm').map((m) => <option key={m.modelKey} value={m.modelKey}>{m.displayName}</option>)}
                  </select>
                  <select value={lmStudioContextLength} onChange={(e) => setLmStudioContextLength(e.target.value)} className={fieldCls}>
                    {[2048, 4096, 8192, 16384].map((v) => <option key={v} value={String(v)}>{v.toLocaleString()} ctx</option>)}
                  </select>
                  <select value={lmStudioGpuRatio} onChange={(e) => setLmStudioGpuRatio(e.target.value)} className={fieldCls}>
                    <option value="">GPU Default</option><option value="0">CPU</option><option value="0.5">50%</option><option value="1">100%</option>
                  </select>
                </div>
                {lmStudioStatus && <p className="text-xs text-slate-500">{lmStudioStatus}</p>}
                {lmStudioStreamPreview && <pre className="max-h-28 overflow-auto rounded-lg border border-slate-200 bg-white p-2 text-[11px] dark:border-slate-800 dark:bg-[#101725]">{lmStudioStreamPreview}</pre>}
                {isCallingDirector && <button type="button" onClick={handleCancelDirectorGeneration} className="min-h-9 rounded-lg border border-rose-500/40 px-3 text-xs text-rose-500 cursor-pointer">Cancel</button>}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleGenerateDirectorPlan}
                disabled={isCallingDirector || !prompt.trim() || (textAiProvider === 'lm-studio-sdk' && (!lmStudioConnected || !lmStudioModelId))}
                className="min-h-10 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {isCallingDirector ? 'Generating…' : 'Generate Prompt Pack'}
              </button>
              <button type="button" onClick={handleApplyDirectorPlan} disabled={!directorResult} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold disabled:opacity-40 dark:border-slate-700 cursor-pointer">
                Apply to Concept
              </button>
              <button type="button" onClick={handleSaveDirectorLearning} disabled={!directorResult} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold disabled:opacity-40 dark:border-slate-700 cursor-pointer">
                Save Pattern
              </button>
            </div>

            {(directorStatus || learningStatus) && (
              <p role="status" className="text-xs text-slate-500 dark:text-slate-400">{directorStatus || learningStatus}</p>
            )}

            {directorResult && (
              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="text-sm font-bold text-slate-900 dark:text-white">{directorResult.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{directorResult.conceptSummary}</p>
                <details className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <summary className="cursor-pointer text-xs font-semibold">Visual Prompts ({directorResult.visual.assetPrompts.length})</summary>
                  <div className="mt-2 space-y-2">
                    {directorResult.visual.assetPrompts.map((asset) => (
                      <div key={asset.name} className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                        <span className="truncate">{asset.name}: {asset.positivePrompt}</span>
                        <button type="button" onClick={() => loadPromptIntoGenerator(asset.positivePrompt, asset.name, asset.negativePrompt)} className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700 cursor-pointer">Use</button>
                      </div>
                    ))}
                  </div>
                </details>
                <details className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <summary className="cursor-pointer text-xs font-semibold">Audio &amp; Scenes ({directorResult.scenes.length})</summary>
                  <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <p>Music: {directorResult.audio.musicPrompt}</p>
                    {directorResult.scenes.map((scene) => <p key={scene.name}>• {scene.name}: {scene.narrativePurpose}</p>)}
                  </div>
                </details>
              </div>
            )}
          </div>
        )}

        {subTab === 'image' && (
          <div className={`${surfaceCls} space-y-4`}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Provider
                <select id="image-provider" value={imageProvider} onChange={(e) => { setImageProvider(e.target.value as typeof imageProvider); setImageApiKey(''); setImageAccountId(''); }} className={`mt-1 ${fieldCls}`}>
                  <option value="auto" disabled={!imageConfiguredProviders.some((id) => id !== 'local-fast-raster')}>Auto</option>
                  <option value="local-fast-raster">Local Fast Forge</option>
                  <option value="stable-diffusion-webui" disabled={!imageConfiguredProviders.includes('stable-diffusion-webui')}>Stable Diffusion</option>
                  <option value="comfyui" disabled={!imageConfiguredProviders.includes('comfyui')}>ComfyUI</option>
                  <option value="cloudflare-workers-ai">Cloudflare Workers AI</option>
                  <option value="stability-ai">Stability AI</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Resolution
                <select id="image-resolution" value={imageResolution} onChange={(e) => setImageResolution(Number(e.target.value))} className={`mt-1 ${fieldCls}`}>
                  {[512, 768, 1024, 1536].map((size) => <option key={size} value={size}>{size} × {size}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Sprite Size
                <select id="forge-image-size" value={imageSize} onChange={(e) => setImageSize(e.target.value === '128' ? 128 : 64)} className={`mt-1 ${fieldCls}`}>
                  <option value={64}>64 × 64</option>
                  <option value={128}>128 × 128</option>
                </select>
              </label>
            </div>

            {(imageProvider === 'stability-ai' || imageProvider === 'cloudflare-workers-ai') && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-[#090d16]">
                <div className="flex gap-2">
                  <input id="image-api-key" type={showImageApiKey ? 'text' : 'password'} value={imageApiKey} onChange={(e) => setImageApiKey(e.target.value)} placeholder="API Key (session)" className={fieldCls} />
                  <button type="button" onClick={() => setShowImageApiKey((v) => !v)} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs dark:border-slate-700 cursor-pointer">{showImageApiKey ? 'Hide' : 'Show'}</button>
                </div>
                {imageProvider === 'cloudflare-workers-ai' && (
                  <input id="image-account-id" value={imageAccountId} onChange={(e) => setImageAccountId(e.target.value)} placeholder="Cloudflare Account ID" className={fieldCls} />
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Aspect
                <select id="image-aspect" value={imageAspectRatio} onChange={(e) => setImageAspectRatio(e.target.value)} className={`mt-1 ${fieldCls}`}>
                  {['1:1', '16:9', '9:16', '3:2', '2:3', '4:5', '5:4'].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Style Preset
                <select id="image-style-preset" value={imageStylePreset} onChange={(e) => setImageStylePreset(e.target.value)} className={`mt-1 ${fieldCls}`}>
                  <option value="">Default</option>
                  {['3d-model', 'anime', 'cinematic', 'digital-art', 'fantasy-art', 'isometric', 'low-poly', 'pixel-art'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Steps
                <input id="image-steps" type="number" min={1} max={100} value={imageSteps} onChange={(e) => setImageSteps(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className={`mt-1 ${fieldCls}`} />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                CFG Scale
                <input id="image-cfg" type="number" min={0} max={30} step={0.5} value={imageCfgScale} onChange={(e) => setImageCfgScale(Math.max(0, Math.min(30, Number(e.target.value) || 0)))} className={`mt-1 ${fieldCls}`} />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Guidance
                <input id="image-guidance" type="number" min={0} max={30} step={0.5} value={imageGuidanceScale} onChange={(e) => setImageGuidanceScale(Math.max(0, Math.min(30, Number(e.target.value) || 0)))} className={`mt-1 ${fieldCls}`} />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Denoise
                <input id="image-denoise" type="number" min={0} max={1} step={0.05} value={imageDenoise} onChange={(e) => setImageDenoise(Math.max(0, Math.min(1, Number(e.target.value) || 0)))} className={`mt-1 ${fieldCls}`} />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Sampler
                <input id="image-sampler" value={imageSampler} onChange={(e) => setImageSampler(e.target.value.slice(0, 80))} className={`mt-1 ${fieldCls}`} />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Scheduler
                <input id="image-scheduler" value={imageScheduler} onChange={(e) => setImageScheduler(e.target.value.slice(0, 80))} className={`mt-1 ${fieldCls}`} />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Dress
                <select value={context.DressStyle} onChange={(e) => setContext((c) => ({ ...c, DressStyle: e.target.value }))} className={`mt-1 ${fieldCls}`}>
                  {DRESS_PRESETS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Hair
                <select value={context.HairStyle} onChange={(e) => setContext((c) => ({ ...c, HairStyle: e.target.value }))} className={`mt-1 ${fieldCls}`}>
                  {HAIR_PRESETS.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Color Mood
                <input id="forge-color-mood" value={context.ColorMood ?? ''} onChange={(e) => setContext((c) => ({ ...c, ColorMood: e.target.value.slice(0, 128) }))} className={`mt-1 ${fieldCls}`} />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Model / Checkpoint
                <input id="image-model" value={imageModel} onChange={(e) => setImageModel(e.target.value.slice(0, 160))} placeholder="Provider default" className={`mt-1 ${fieldCls}`} />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Negative Prompt
                <input id="image-negative-prompt" value={imageNegativePrompt} onChange={(e) => setImageNegativePrompt(e.target.value.slice(0, 8192))} className={`mt-1 ${fieldCls}`} />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="truncate font-mono text-[11px] text-slate-500" data-testid="synthesized-context-prompt">{descriptivePrompt}</span>
              <button type="button" onClick={() => { void handleGenerateImage(); setSubTab('concept'); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer">
                <ImagePlus className="h-4 w-4" />
                <span>Generate</span>
              </button>
            </div>
          </div>
        )}

        {subTab === 'humanoid' && <HumanoidGeneratorPanel conceptDraft={conceptDraft} />}

        {forgeResult && subTab === 'concept' && (
          <details className={surfaceCls}>
            <summary className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
              Blueprint · {forgeResult.gdd.title} ({forgeResult.validation.passedCount}/{forgeResult.validation.totalCount} gates)
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              {forgeResult.agentLogs.map((log) => (
                <div key={log.role} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-[#090d16]">
                  <div className="font-semibold text-slate-900 dark:text-white">{log.role}</div>
                  <div className="mt-0.5 text-slate-500 dark:text-slate-400">{log.summary}</div>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </section>
  );
};
