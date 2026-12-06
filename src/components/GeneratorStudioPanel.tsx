import React, { useEffect, useMemo, useRef, useState } from 'react';
import { backendFetch } from '../engine/backendConfig';
import { HumanoidGeneratorPanel } from './HumanoidGeneratorPanel';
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
  const [context, setContext] = useState<GenerationContext>(DEFAULT_GENERATION_CONTEXT);
  const [forgeResult, setForgeResult] = useState<MultiAgentRunResult | null>(null);
  const [serverStatus, setServerStatus] = useState<string>('');
  const [isCallingServer, setIsCallingServer] = useState(false);
  const [forgedImage, setForgedImage] = useState<ForgedImageAsset>(() =>
    createForgedImageFromPrompt({
      prompt: 'Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail',
      context: DEFAULT_GENERATION_CONTEXT,
      seed: 2026,
      salt: initialSalt,
    })
  );
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const conceptAnalysis = useMemo(() => analyzeConceptPrompt(prompt), [prompt]);
  const conceptDraft = useMemo(() => buildConceptGenerationDraft(conceptAnalysis), [conceptAnalysis]);
  const diversification = useMemo(
    () =>
      diversifyConceptPrompt({
        prompt,
        seed,
        variationSalt,
        context,
        analysis: conceptAnalysis,
      }),
    [prompt, seed, variationSalt, context, conceptAnalysis]
  );

  const spriteAsset = useMemo(() => {
    return proceduralSpriteEngine.generate(prompt, seed + (variationSalt % 97), context, {
      lowFpsMode: false,
      framePhase: 0,
      diversification,
    });
  }, [prompt, seed, variationSalt, context, diversification]);

  const descriptivePrompt = useMemo(() => {
    return buildDescriptivePromptFromContext(prompt, context, diversification);
  }, [prompt, context, diversification]);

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
      size: 64,
    });
    setForgedImage(created);
    setServerStatus(
      `Remixed ${created.variantSignature || 'variant'}: ${created.silhouetteLabel || 'fresh silhouette'}`
    );
  };

  const handleGenerateImage = async () => {
    const salt = nextForgeSalt();
    setVariationSalt(salt);
    const created = createForgedImageFromPrompt({
      prompt,
      context,
      seed,
      salt,
      size: 64,
    });
    setForgedImage(created);
    try {
      const resp = await backendFetch('/api/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, seed, salt, generationContext: context }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { mpak7Key?: string };
        setServerStatus(`Fast Image Forge created (${data.mpak7Key || created.mpak7Key})`);
      }
    } catch {
      setServerStatus(`Local Fast Image Forge created (${created.mpak7Key})`);
    }
  };

  const handleEditImage = async (op: ImageForgeEditOp, tintHex?: string) => {
    const edited = editForgedImage(forgedImage, op, { tintHex });
    setForgedImage(edited);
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
      size: 64,
    });
    setForgedImage(created);
    const res = runMultiAgentGamePipeline({
      seed,
      prompt: prompt.trim() || descriptivePrompt,
      buttonSize: 48,
      context,
      variationSalt: nextSalt,
    });
    const patchedBlueprint: GameBlueprint = {
      ...res.blueprint,
      styleId: spriteAsset.styleId,
      cameraPreset: context.CameraPerspective,
      generationContext: context,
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

  const handleMetaPoeticForge = async (kind: 'haiku' | 'creative' = 'creative') => {
    setIsCallingServer(true);
    setServerStatus('Requesting optional Meta Muse text; local multi-agent validation will run next...');
    try {
      const resp = await fetch('/v1/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          provider: 'meta',
          prompt,
          seed,
          variationSalt,
          generationContext: context,
        }),
      });
      const json = (await resp.json()) as {
        provider?: string;
        model?: string;
        result?: { aiNotes?: string };
        error?: string;
      };
      if (!resp.ok) {
        setServerStatus(`Meta Muse request failed: ${json.error || resp.statusText}`);
        return;
      }

      const localResult = runMultiAgentGamePipeline({
        seed,
        prompt: prompt.trim() || descriptivePrompt,
        buttonSize: 48,
        context,
        variationSalt,
      });
      const metaNotes = (json.result?.aiNotes || '').trim();
      const combinedResult: MultiAgentRunResult = {
        ...localResult,
        gdd: {
          ...localResult.gdd,
          premise: metaNotes
            ? `${localResult.gdd.premise}\\n\\nCreative proposal (${json.provider || 'local fallback'}): ${metaNotes}`
            : localResult.gdd.premise,
        },
      };
      const patchedBlueprint: GameBlueprint = {
        ...combinedResult.blueprint,
        styleId: spriteAsset.styleId,
        cameraPreset: context.CameraPerspective,
        generationContext: context,
      };
      setForgeResult({ ...combinedResult, blueprint: patchedBlueprint });
      onApplyBlueprint(patchedBlueprint);
      setServerStatus(`[${json.provider || 'local-deterministic-forge'} · ${json.model || 'local'}] Meta Muse text combined with local multi-agent pipeline and QA.`);
    } catch (err) {
      setServerStatus(err instanceof Error ? err.message : 'Network error calling Meta Muse');
    } finally {
      setIsCallingServer(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-amber-400 shrink-0" />
            <span>AI Forge &amp; Diversified GenerationContext</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            5-Stage Loomis Character Pipeline (Gesture, Volume, Siluet, Loomis Wajah, Detail) + 12-Layer Multi-Agent Forge
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRemixVariation}
            data-testid="remix-concept-btn"
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span>Remix Variation</span>
          </button>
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
            <input
              id="forge-prompt"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-sm text-white focus:outline-none focus:border-amber-400"
              placeholder="Describe hero, genre, mood, outfit..."
            />
          </div>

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
                          size: 64,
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
                  src={forgedImage.dataUrl}
                  alt={forgedImage.prompt}
                  className="w-28 h-28 object-contain [image-rendering:pixelated]"
                />
                <span className="text-[10px] font-mono text-cyan-300 mt-1">
                  Image Forge {forgedImage.editsApplied.length > 0 ? `(${forgedImage.editsApplied.length} edits)` : ''}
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
                href={forgedImage.dataUrl}
                download={`${forgedImage.id}.png`}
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
                ] as const
              ).map((btn) => (
                <button
                  key={btn.op}
                  type="button"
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
              disabled={isCallingServer || !prompt.trim()}
              onClick={() => handleMetaPoeticForge('creative')}
              className="w-full min-h-[44px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
              data-testid="meta-poetic-forge"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isCallingServer ? 'Forging...' : 'Meta Poetic Forge · Creative'}</span>
            </button>
            <button
              type="button"
              disabled={isCallingServer || !prompt.trim()}
              onClick={() => handleMetaPoeticForge('haiku')}
              className="w-full min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
              data-testid="meta-haiku-forge"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate Haiku with Meta Muse</span>
            </button>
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
