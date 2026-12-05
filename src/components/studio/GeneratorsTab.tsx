import React, { useEffect, useRef, useState } from 'react';
import { Download, Play, Sparkles, Volume2 } from 'lucide-react';
import { drawBowoCharacter } from '../../canvas/gameRenderer';
import {
  drawCutsceneCanvas,
  drawSfxWaveformCanvas,
  drawTerrainCanvas,
} from '../../canvas/generatorRenderer';
import { WebGL2MeshRenderStatus, WebGL2PbrMeshRenderer } from '../../canvas/webgl2Backend';
import { createProvenanceEntry, validateMesh3D } from '../../engine/architectureCore';
import { getStyleSpec } from '../../engine/artStyles';
import { DEFAULT_MATERIAL_PBR } from '../../engine/models';
import {
  composeMovieFromPrompt,
  generateCharacter,
  generateCompleteGameBlueprint,
  generateCutsceneSpec,
  generateDubbingSubtitleSpec,
  generateImageSpriteFromPrompt,
  generateMesh3DFromPrompt,
  generateMusicTrack,
  generatePropAsset,
  generateRig3DFromPrompt,
  generateSfxSpec,
  generateStateMachineSpec,
  generateTerrainSpec,
  parseAtelierSetupJson,
  pruneSkeletonKeyframes,
} from '../../engine/generators';
import { soundEngine } from '../../engine/soundEngine';
import { triggerFileDownload, useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

const GEN_SUBTABS = [
  'character',
  'mesh3d',
  'sprite',
  'music',
  'sfx',
  'cutscene',
  'terrain',
  'blueprint',
] as const;
type GenSubtab = (typeof GEN_SUBTABS)[number];

export const StudioGeneratorsTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state, assetManager } = store;
  const style = getStyleSpec(state.styleId, state.customPalettes);
  const [subtab, setSubtab] = useState<GenSubtab>('character');
  const [seed, setSeed] = useState(707);

  // Character / Rig
  const [charPrompt, setCharPrompt] = useState('Ksatria Cahaya Bowo');
  const [rigPreset, setRigPreset] = useState('guardian_mint');
  const [rigSpec, setRigSpec] = useState(() => generateRig3DFromPrompt(707, 'Ksatria Cahaya Bowo', 'guardian_mint'));
  const [atelierJsonInput, setAtelierJsonInput] = useState(rigSpec.atelier.rawJson);
  const charCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Mesh3D & WebGL2 PBR Viewport
  const [meshPrompt, setMeshPrompt] = useState('Guardian Bowo Statue');
  const [meshCategory, setMeshCategory] = useState('character');
  const [meshSpec, setMeshSpec] = useState(() => generateMesh3DFromPrompt(707, 'Guardian Bowo Statue', 'character'));
  const [meshAlbedo, setMeshAlbedo] = useState(DEFAULT_MATERIAL_PBR.albedoHex);
  const [meshMetallic, setMeshMetallic] = useState(DEFAULT_MATERIAL_PBR.metallic);
  const [meshRoughness, setMeshRoughness] = useState(DEFAULT_MATERIAL_PBR.roughness);
  const [meshEmissive, setMeshEmissive] = useState(DEFAULT_MATERIAL_PBR.emissive);
  const [meshShaderTier, setMeshShaderTier] = useState<0 | 1 | 2>(() =>
    state.capabilityReport.tier >= 3 ? 2 : state.capabilityReport.tier >= 1 ? 1 : 0
  );
  const [meshInstanceCount, setMeshInstanceCount] = useState<number>(1);
  const [forceFallback, setForceFallback] = useState(false);
  const [meshStatus, setMeshStatus] = useState<WebGL2MeshRenderStatus>({
    activeBackend: state.rendererBackend,
    contextLost: false,
    drawCalls: 1,
    trisRendered: meshSpec.triangles.length,
    instancedCount: 1,
    shaderTier: 1,
    shaderCompiled: false,
  });
  const meshCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRendererRef = useRef<WebGL2PbrMeshRenderer | null>(null);
  const orbitRef = useRef({ yaw: 0, pitch: 0.25, dragging: false, lastX: 0, lastY: 0, autoSpin: true });
  const meshValidation = validateMesh3D(meshSpec, 800);
  const meshProvenance = createProvenanceEntry(
    'mesh3d',
    meshSpec.prompt,
    meshSpec.gltfJson,
    meshSpec.seed,
    'procedural-seed',
    state.provenanceRegistry
  ).entry;
  const useSoftwareFallback = forceFallback || state.rendererBackend === 'compatibility_canvas2d';

  // Sprite & Prop
  const [spritePrompt, setSpritePrompt] = useState('Lantern Relic Shield');
  const [spriteSpec, setSpriteSpec] = useState(() => generateImageSpriteFromPrompt(707, 'Lantern Relic Shield', 'pixel'));
  const [propKind, setPropKind] = useState('potion');
  const [propSpec, setPropSpec] = useState(() => generatePropAsset(707, 'potion'));

  // Music
  const [scale, setScale] = useState('pentatonic');
  const [bpm, setBpm] = useState(124);
  const [trackSpec, setTrackSpec] = useState(() => generateMusicTrack(707, 'pentatonic', 124));

  // SFX & Dubbing
  const [sfxPreset, setSfxPreset] = useState('slash');
  const [sfxSpec, setSfxSpec] = useState(() => generateSfxSpec(707, 'slash'));
  const sfxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dubLine, setDubLine] = useState('Nyalakan Lentera Cahaya sekarang!');
  const [dubSpec, setDubSpec] = useState(() => generateDubbingSubtitleSpec(707, 'Bowo', 'Nyalakan Lentera Cahaya sekarang!', 'id'));

  // Cutscene
  const [moviePrompt, setMoviePrompt] = useState('jalan lompat dash serang');
  const [cutscene, setCutscene] = useState(() => generateCutsceneSpec(707, state.weather));
  const [playhead, setPlayhead] = useState(0);
  const [cutPlaying, setCutPlaying] = useState(true);
  const cutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadRef = useRef(0);

  // Terrain
  const [terrainMode, setTerrainMode] = useState('3D-Heightmap');
  const [biome, setBiome] = useState('dawn');
  const [terrainSpec, setTerrainSpec] = useState(() => generateTerrainSpec(707, '3D-Heightmap', 'dawn'));
  const terrainCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Blueprint & FSM
  const [bpPrompt, setBpPrompt] = useState('Cyber Guardian 2.5D Action Quest');
  const [blueprint, setBlueprint] = useState(() => generateCompleteGameBlueprint(707, 'Cyber Guardian 2.5D Action Quest', state.activeGitHubRepoId));
  const [fsmSpec, setFsmSpec] = useState(() => generateStateMachineSpec(707, 'movement', 'Bowo'));
  const [pruneResult, setPruneResult] = useState(() => pruneSkeletonKeyframes('attack', 24, 1.25));

  // Animated previews
  useEffect(() => {
    if (subtab !== 'character') return;
    let rafId = 0;
    let t = 0;
    const draw = () => {
      t += 0.04;
      const c = charCanvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#091122';
          ctx.fillRect(0, 0, c.width, c.height);
          drawBowoCharacter(ctx, c.width * 0.5, c.height * 0.62, 34, style, 'attack', 1, t, true, t * 0.9, -0.25, state.styleOverrides, rigSpec.character);
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [subtab, rigSpec, style, state.styleOverrides]);

  useEffect(() => {
    return () => {
      glRendererRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (subtab !== 'mesh3d') return;
    glRendererRef.current ??= new WebGL2PbrMeshRenderer();
    let rafId = 0;
    const draw = () => {
      if (orbitRef.current.autoSpin && !orbitRef.current.dragging) {
        orbitRef.current.yaw += 0.016;
      }
      const c = meshCanvasRef.current;
      if (c && glRendererRef.current) {
        const status = glRendererRef.current.renderMesh(
          c,
          meshSpec,
          orbitRef.current.yaw,
          {
            ...DEFAULT_MATERIAL_PBR,
            albedoHex: meshAlbedo,
            metallic: meshMetallic,
            roughness: meshRoughness,
            emissive: meshEmissive,
            lodTier: meshShaderTier === 0 ? 1 : 0,
          },
          useSoftwareFallback,
          {
            pitchRad: orbitRef.current.pitch,
            instanceCount: meshInstanceCount,
            shaderTier: meshShaderTier,
          }
        );
        setMeshStatus((prev) =>
          prev.activeBackend === status.activeBackend &&
          prev.contextLost === status.contextLost &&
          prev.shaderCompiled === status.shaderCompiled &&
          prev.trisRendered === status.trisRendered &&
          prev.instancedCount === status.instancedCount &&
          prev.shaderTier === status.shaderTier
            ? prev
            : status
        );
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    subtab,
    meshSpec,
    meshAlbedo,
    meshMetallic,
    meshRoughness,
    meshEmissive,
    meshShaderTier,
    meshInstanceCount,
    useSoftwareFallback,
  ]);

  useEffect(() => {
    if (subtab !== 'sfx') return;
    const c = sfxCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) drawSfxWaveformCanvas(ctx, c.width, c.height, sfxSpec);
  }, [subtab, sfxSpec]);

  useEffect(() => {
    if (subtab !== 'terrain') return;
    const c = terrainCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) drawTerrainCanvas(ctx, c.width, c.height, terrainSpec, style);
  }, [subtab, terrainSpec, style]);

  useEffect(() => {
    if (subtab !== 'cutscene') return;
    let rafId = 0;
    let last = performance.now();
    let uiTimer = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (cutPlaying) {
        playheadRef.current = playheadRef.current + dt > cutscene.durationSec ? 0 : playheadRef.current + dt;
        uiTimer += dt;
        if (uiTimer >= 0.1) {
          uiTimer = 0;
          setPlayhead(playheadRef.current);
        }
      }
      const c = cutCanvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) drawCutsceneCanvas(ctx, c.width, c.height, cutscene, playheadRef.current, style, state.styleOverrides);
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [subtab, cutPlaying, cutscene, style, state.styleOverrides]);

  return (
    <div className="space-y-4">
      {/* Subtab selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex flex-wrap gap-1.5">
          {GEN_SUBTABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubtab(t)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                subtab === t
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                  : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              {t.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-[var(--text-muted)]">Seed:</span>
          <input
            type="number"
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value) || 1)}
            className="w-20 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] font-mono"
          />
        </div>
      </div>

      {/* CHARACTER & 3D RIG */}
      {subtab === 'character' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <h3 className="font-display font-bold text-base">15-Bone Character &amp; Atelier Rig Generator</h3>
          <canvas ref={charCanvasRef} width={520} height={170} className="w-full h-40 rounded-xl border border-[var(--border)]" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={charPrompt}
              onChange={(e) => setCharPrompt(e.target.value)}
              placeholder="Prompt karakter..."
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
            />
            <select
              value={rigPreset}
              onChange={(e) => setRigPreset(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
            >
              <option value="guardian_mint">Guardian Mint</option>
              <option value="cobalt_knight">Cobalt Knight</option>
              <option value="amber_rogue">Amber Rogue</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const next = generateRig3DFromPrompt(seed, charPrompt, rigPreset);
                setRigSpec(next);
                setAtelierJsonInput(next.atelier.rawJson);
                assetManager.registerGeneratedAsset(next.character.id, next.character.name);
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" /> Generate 15-Bone Rig
            </button>
            <button
              type="button"
              onClick={() => {
                const quick = generateCharacter(seed + 11, '3D-Stack', 'Guardian');
                store.updateSettings((s) => ({ ...s, customCharacter: quick }));
                store.showBanner(`Applied Hero: ${quick.name}`);
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] text-xs font-bold"
            >
              Equip as Active Hero
            </button>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[var(--text-muted)]">Atelier Setup JSON</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={atelierJsonInput}
                onChange={(e) => setAtelierJsonInput(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  const parsed = parseAtelierSetupJson(atelierJsonInput);
                  if (parsed.ok && parsed.character) {
                    setRigSpec((prev) => ({ ...prev, character: parsed.character! }));
                    store.updateSettings((s) => ({ ...s, customCharacter: parsed.character }));
                    store.showBanner('Applied Atelier JSON');
                  } else {
                    store.showBanner('Invalid Atelier JSON');
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold"
              >
                Parse JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MESH 3D */}
      {subtab === 'mesh3d' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base">Low-Poly 3D Mesh Loft &amp; WebGL2 GGX PBR Viewport</h3>
            <span className="text-xs font-mono tabular-nums text-[var(--secondary)]">
              Tris: {meshStatus.trisRendered} ({meshStatus.instancedCount}x inst, {meshStatus.drawCalls} DC) · {meshStatus.activeBackend}
            </span>
          </div>
          <canvas
            key={useSoftwareFallback ? 'c2d' : 'gl2'}
            ref={meshCanvasRef}
            width={520}
            height={210}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              orbitRef.current.dragging = true;
              orbitRef.current.autoSpin = false;
              orbitRef.current.lastX = e.clientX;
              orbitRef.current.lastY = e.clientY;
            }}
            onPointerMove={(e) => {
              if (!orbitRef.current.dragging) return;
              const dx = e.clientX - orbitRef.current.lastX;
              const dy = e.clientY - orbitRef.current.lastY;
              orbitRef.current.lastX = e.clientX;
              orbitRef.current.lastY = e.clientY;
              orbitRef.current.yaw += dx * 0.014;
              orbitRef.current.pitch = Math.max(-1.1, Math.min(1.1, orbitRef.current.pitch + dy * 0.01));
            }}
            onPointerUp={() => {
              orbitRef.current.dragging = false;
            }}
            className="w-full h-48 rounded-xl border border-[var(--border)] touch-none cursor-grab active:cursor-grabbing"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[var(--text-muted)]">
            <span>
              Drag canvas to orbit 3D · Validator: {meshValidation.valid ? 'OK' : 'ERR'} · NaN: {meshValidation.nanVertices} · Budget {meshValidation.withinLowEndBudget ? 'PASS' : 'OVER'}
            </span>
            <span>Hash: {meshProvenance.contentHash}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] px-3 py-1.5">
              <span>Albedo Tint</span>
              <input
                type="color"
                value={meshAlbedo}
                onChange={(e) => setMeshAlbedo(e.target.value)}
                className="w-8 h-6 rounded border border-[var(--border)] bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] px-3 py-1.5 tabular-nums">
              <span>Metallic {meshMetallic.toFixed(2)}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={meshMetallic}
                onChange={(e) => setMeshMetallic(Number(e.target.value))}
                className="w-24"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] px-3 py-1.5 tabular-nums">
              <span>Roughness {meshRoughness.toFixed(2)}</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={meshRoughness}
                onChange={(e) => setMeshRoughness(Number(e.target.value))}
                className="w-24"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] px-3 py-1.5 tabular-nums">
              <span>Emissive {meshEmissive.toFixed(2)}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={meshEmissive}
                onChange={(e) => setMeshEmissive(Number(e.target.value))}
                className="w-24"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] px-3 py-1.5">
              <span>Shader</span>
              <select
                value={meshShaderTier}
                onChange={(e) => setMeshShaderTier(Number(e.target.value) as 0 | 1 | 2)}
                className="bg-transparent font-semibold text-xs"
              >
                <option value={0}>Eco Lambert (T0-1)</option>
                <option value={1}>Mobile GGX PBR (T2)</option>
                <option value={2}>High-End ACES (T3-4)</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] px-3 py-1.5">
              <span>GPU Instancing</span>
              <select
                value={meshInstanceCount}
                onChange={(e) => setMeshInstanceCount(Number(e.target.value))}
                className="bg-transparent font-semibold text-xs"
              >
                <option value={1}>1x Single Mesh</option>
                <option value={5}>5x Ring (1 Draw)</option>
                <option value={9}>9x Crowd (1 Draw)</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={meshPrompt}
              onChange={(e) => setMeshPrompt(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
            />
            <select
              value={meshCategory}
              onChange={(e) => setMeshCategory(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
            >
              <option value="character">Character Loft</option>
              <option value="prop">Prop / Pillar</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const nextMesh = generateMesh3DFromPrompt(seed, meshPrompt, meshCategory, state.activeGitHubRepoId);
                setMeshSpec(nextMesh);
                store.updateSettings((s) => ({
                  ...s,
                  provenanceRegistry: createProvenanceEntry(
                    'mesh3d',
                    nextMesh.prompt,
                    nextMesh.gltfJson,
                    nextMesh.seed,
                    'procedural-seed',
                    s.provenanceRegistry
                  ).updatedList,
                }));
              }}
              className="px-3 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold whitespace-nowrap shrink-0"
            >
              Generate Loft Mesh
            </button>
            <button
              type="button"
              onClick={() => {
                glRendererRef.current?.simulateLoss();
                setForceFallback(true);
                store.showBanner('Simulated WebGL2 context loss — Canvas2D fallback active');
              }}
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Simulate Context Loss
            </button>
            <button
              type="button"
              onClick={() => {
                glRendererRef.current?.restoreLoss();
                setForceFallback(false);
                store.showBanner('Restored GPU resources');
              }}
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Restore GPU
            </button>
            <button
              type="button"
              onClick={() => triggerFileDownload('mungil_mesh.obj', meshSpec.objText, 'text/plain')}
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> .OBJ
            </button>
            <button
              type="button"
              onClick={() => triggerFileDownload('mungil_mesh.gltf', meshSpec.gltfJson, 'application/json')}
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> .glTF
            </button>
          </div>
        </div>
      )}

      {/* SPRITE & PROP */}
      {subtab === 'sprite' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <h3 className="font-display font-bold text-base">16x16 Procedural Sprite &amp; Prop Generator</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={spritePrompt}
              onChange={(e) => setSpritePrompt(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
            />
            <button
              type="button"
              onClick={() => setSpriteSpec(generateImageSpriteFromPrompt(seed, spritePrompt, state.styleId))}
              className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
            >
              Generate
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="grid grid-cols-16 gap-0.5 max-w-[200px] mx-auto bg-slate-950 p-2 rounded-xl border border-[var(--border)]">
              {spriteSpec.grid.flatMap((row, r) =>
                row.split('').map((ch, c) => {
                  const bg =
                    ch === '1'
                      ? spriteSpec.palette[0]
                      : ch === '2'
                      ? spriteSpec.palette[1]
                      : ch === '3'
                      ? spriteSpec.palette[2]
                      : '#090d16';
                  return <div key={`${r}-${c}`} style={{ backgroundColor: bg }} className="w-2.5 h-2.5 rounded-[1px]" />;
                })
              )}
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold">Prop Generator: {propSpec.name}</p>
              <div className="flex gap-1.5">
                {['potion', 'chest', 'crystal', 'torch'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setPropKind(k);
                      setPropSpec(generatePropAsset(seed, k));
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      propKind === k ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MUSIC */}
      {subtab === 'music' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <h3 className="font-display font-bold text-base">3-Channel Tracker Music Synthesizer</h3>
          <div className="flex flex-wrap gap-2 items-center">
            {['pentatonic', 'dorian', 'phrygian'].map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => {
                  setScale(sc);
                  setTrackSpec(generateMusicTrack(seed, sc, bpm));
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  scale === sc ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {sc.toUpperCase()}
              </button>
            ))}
            <label className="text-xs flex items-center gap-2 ml-auto">
              <span>BPM: {bpm}</span>
              <input type="range" min={85} max={180} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const next = generateMusicTrack(seed + 3, scale, bpm);
                setTrackSpec(next);
                soundEngine.playCustomTrack(next);
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1"
            >
              <Play className="w-3.5 h-3.5" /> Generate &amp; Play Loop
            </button>
            <button
              type="button"
              onClick={() => soundEngine.stopTracker()}
              className="px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold"
            >
              Stop Audio
            </button>
          </div>
          <p className="text-xs font-mono text-[var(--text-muted)]">
            {trackSpec.title} · Lead: {trackSpec.leadNotes.slice(0, 6).map((n) => Math.round(n)).join(', ')} Hz...
          </p>
        </div>
      )}

      {/* SFX & DUBBING */}
      {subtab === 'sfx' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <h3 className="font-display font-bold text-base">Zero-KB SFX Synth &amp; SRT/VTT Dubbing</h3>
          <canvas ref={sfxCanvasRef} width={520} height={110} className="w-full h-28 rounded-xl border border-[var(--border)]" />
          <div className="flex flex-wrap gap-1.5">
            {['slash', 'coin', 'laser', 'impact', 'ui_chime', 'jump'].map((pr) => (
              <button
                key={pr}
                type="button"
                onClick={() => {
                  setSfxPreset(pr);
                  const next = generateSfxSpec(seed, pr);
                  setSfxSpec(next);
                  soundEngine.playCustomSfx(next);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  sfxPreset === pr ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {pr.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="pt-2 border-t border-[var(--border)] space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={dubLine}
                onChange={(e) => setDubLine(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const next = generateDubbingSubtitleSpec(seed, 'Bowo', dubLine, state.lang);
                  setDubSpec(next);
                  soundEngine.speakText(next.line, state.lang, next.pitch, next.rate);
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] text-xs font-bold flex items-center gap-1"
              >
                <Volume2 className="w-3.5 h-3.5" /> Speak &amp; SRT
              </button>
            </div>
            <pre className="text-[11px] font-mono bg-[var(--surface-variant)]/70 p-2 rounded-lg overflow-x-auto">
              {dubSpec.srtText}
            </pre>
          </div>
        </div>
      )}

      {/* CUTSCENE */}
      {subtab === 'cutscene' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Cutscene Storyboard + OmniLottie (RIFE 32fps)</h3>
            <span className="text-xs font-mono text-[var(--primary)]">{playhead.toFixed(1)}s / {cutscene.durationSec.toFixed(1)}s</span>
          </div>
          <canvas ref={cutCanvasRef} width={540} height={200} className="w-full h-48 rounded-xl border border-[var(--border)]" />
          <div className="flex gap-2">
            <input
              type="text"
              value={moviePrompt}
              onChange={(e) => setMoviePrompt(e.target.value)}
              placeholder="Verb prompt (jalan lompat dash serang)..."
              className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setCutscene(composeMovieFromPrompt(moviePrompt, seed, state.weather));
                playheadRef.current = 0;
                setPlayhead(0);
              }}
              className="px-3 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
            >
              Compose
            </button>
            <button
              type="button"
              onClick={() => setCutPlaying((p) => !p)}
              className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold"
            >
              {cutPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => triggerFileDownload('cutscene_omnilottie.json', cutscene.omniLottieJson, 'application/json')}
              className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold"
            >
              .JSON
            </button>
          </div>
        </div>
      )}

      {/* TERRAIN */}
      {subtab === 'terrain' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <h3 className="font-display font-bold text-base">2D / 3D-Heightmap Terrain Generator</h3>
          <canvas ref={terrainCanvasRef} width={540} height={180} className="w-full h-44 rounded-xl border border-[var(--border)]" />
          <div className="flex flex-wrap gap-2">
            {['2D', '3D-Heightmap'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setTerrainMode(m);
                  setTerrainSpec(generateTerrainSpec(seed, m, biome));
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  terrainMode === m ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {m}
              </button>
            ))}
            {['dawn', 'storm', 'obsidian'].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => {
                  setBiome(b);
                  setTerrainSpec(generateTerrainSpec(seed, terrainMode, b));
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  biome === b ? 'bg-[var(--secondary)] text-[var(--on-secondary)]' : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* COMPLETE BLUEPRINT + FSM + PRUNER */}
      {subtab === 'blueprint' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <h3 className="font-display font-bold text-base">1-Prompt Complete Game Blueprint + Rive/GMR FSM</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={bpPrompt}
              onChange={(e) => setBpPrompt(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
            />
            <button
              type="button"
              onClick={() => {
                const bp = generateCompleteGameBlueprint(seed, bpPrompt, state.activeGitHubRepoId);
                setBlueprint(bp);
                setFsmSpec(generateStateMachineSpec(seed, 'movement', bpPrompt));
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
            >
              Forge
            </button>
            <button
              type="button"
              onClick={() => store.launchBlueprint(blueprint)}
              className="px-3.5 py-2 rounded-xl bg-[var(--secondary)] text-[var(--on-secondary)] text-xs font-bold flex items-center gap-1"
            >
              <Play className="w-3.5 h-3.5" /> Play
            </button>
          </div>
          <div className="rounded-xl bg-[var(--surface-variant)]/60 p-3 text-xs space-y-1">
            <p className="font-bold">{blueprint.title} · {blueprint.genreId} · {blueprint.perspective}</p>
            <p className="text-[var(--text-muted)]">
              Style: {blueprint.styleId} · Render: {blueprint.renderMode} · Weather: {blueprint.weather} · DrawCalls Est: {blueprint.budgetReport.drawCallsEst}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs bg-[var(--surface-variant)]/40 rounded-xl p-2.5">
            <span>FD Lite Keyframe Pruner: {pruneResult.originalKeys} → {pruneResult.keptKeys} keys ({pruneResult.prunedPercent}% saved)</span>
            <button
              type="button"
              onClick={() => setPruneResult(pruneSkeletonKeyframes('jump', 24, 1.5))}
              className="px-2.5 py-1 rounded-lg border border-[var(--border)]"
            >
              Prune Jump
            </button>
          </div>
          <pre className="text-[11px] font-mono bg-slate-950 text-sky-200 p-3 rounded-xl overflow-x-auto">
            {fsmSpec.gmrDsl}
          </pre>
        </div>
      )}
    </div>
  );
};
