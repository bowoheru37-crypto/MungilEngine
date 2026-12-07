import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Download, Pause, Play, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { autoRigHumanoidMesh, exportHumanoidGlb, generateHumanoidAsset, generateHumanoidLodSet, resetHumanoidRestPose, retargetHumanoidClip, validateHumanoidAsset, type HumanoidAsset, type HumanoidArtStyle, type HumanoidBodyType, type HumanoidQualityTier } from '../engine/humanoidGenerator';
import { liveAssetBridge, type LiveGameplaySlotId } from '../engine/liveAssetBridge';
import { triggerBlobDownload } from '../engine/runtime/domUtils';
import { preflightGltf } from '../engine/gltfPreflight';
import { disposeThreeTree } from '../engine/glbRuntime';
import { toHumanoidGenerationOptions, type ConceptGenerationDraft } from '../engine/conceptAdapters';

const QUALITY_OPTIONS: Array<{ value: HumanoidQualityTier; label: string }> = [
  { value: 'mobile', label: 'Mobile · efficient topology' },
  { value: 'hero', label: 'Hero · balanced detail' },
  { value: 'cinematic', label: 'Cinematic · high geometry' },
];
const STYLE_OPTIONS: Array<{ value: HumanoidArtStyle; label: string }> = [
  { value: 'stylized', label: 'Stylized sculptural' },
  { value: 'anime', label: 'Anime-inspired' },
  { value: 'cyberpunk', label: 'Cyberpunk' },
  { value: 'lowpoly', label: 'Low-poly' },
  { value: 'semi_realistic', label: 'Semi-realistic' },
  { value: 'realistic', label: 'Realistic material response' },
];
const BODY_OPTIONS: Array<{ value: HumanoidBodyType; label: string }> = [
  { value: 'athletic', label: 'Athletic' },
  { value: 'slender', label: 'Slender' },
  { value: 'broad', label: 'Broad / armored' },
  { value: 'heavy', label: 'Heavy / brute' },
  { value: 'chibi', label: 'Chibi proportions' },
];

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function assertSafeEmbeddedGlb(bytes: Uint8Array, code: string): void {
  const report = preflightGltf(bytes, { requireEmbeddedResources: true });
  if (!report.ok) {
    throw new Error(code + ':' + (report.issues.find((issue) => issue.severity === 'error')?.code ?? 'INVALID'));
  }
  if (report.format !== 'glb') throw new Error('HUMANOID_SOURCE_GLB_REQUIRED');
}

function safeFilename(prompt: string): string {
  return (prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'humanoid-character');
}

interface HumanoidGeneratorPanelProps {
  conceptDraft?: ConceptGenerationDraft;
}

export const HumanoidGeneratorPanel: React.FC<HumanoidGeneratorPanelProps> = ({ conceptDraft }) => {
  const [prompt, setPrompt] = useState('Fantasy guardian with layered armor, practical boots and a flowing cloak');
  const [seed, setSeed] = useState(2026);
  const [qualityTier, setQualityTier] = useState<HumanoidQualityTier>('hero');
  const [artStyle, setArtStyle] = useState<HumanoidArtStyle>('stylized');
  const [bodyType, setBodyType] = useState<HumanoidBodyType>('athletic');
  const [rootMotion, setRootMotion] = useState(false);
  const [selectedAnimation, setSelectedAnimation] = useState('Idle');
  const [animationLoop, setAnimationLoop] = useState(true);
  const [animationPlaying, setAnimationPlaying] = useState(true);
  const [slot, setSlot] = useState<LiveGameplaySlotId>('3d_hero');
  const [asset, setAsset] = useState<HumanoidAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Generate a rigged humanoid, validate it, then export or bind the GLB to gameplay.');
  const [previewError, setPreviewError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const generate = () => {
    try {
      const next = generateHumanoidAsset({ prompt, seed, qualityTier, artStyle, bodyType, rootMotion });
      setAsset(next);
      setStatus(`Validated ${next.report.vertexCount.toLocaleString()} vertices · ${next.report.triangleCount.toLocaleString()} triangles · ${next.report.boneCount} bones · ${next.report.animationNames.length} clips`);
      setPreviewError('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'HUMANOID_GENERATION_FAILED');
    }
  };

  useEffect(() => {
    if (!asset || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setPreviewError('WebGL preview is unavailable on this device. GLB generation and export remain available.');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101827);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(2.55, 1.55, 3.6);
    camera.lookAt(0, 0.95, 0);
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x30303c, 2.1));
    const key = new THREE.DirectionalLight(0xffe2bd, 2.5);
    key.position.set(3, 5, 4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8cbaff, 1.1);
    fill.position.set(-4, 2, -3);
    scene.add(fill);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), new THREE.MeshStandardMaterial({ color: 0x263347, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.015;
    scene.add(floor);
    const previewRoot = new THREE.Group();
    previewRoot.name = 'HumanoidPreviewTurntable';
    previewRoot.add(asset.root);
    scene.add(previewRoot);
    const mixer = new THREE.AnimationMixer(asset.root);
    mixerRef.current = mixer;
    const clock = new THREE.Clock();
    let active = true;
    let rafId = 0;
    let contextLost = false;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      if (mountedRef.current) {
        setPreviewError('WebGL context lost — waiting for GPU recovery.');
      }
    };
    const onContextRestored = () => {
      contextLost = false;
      if (mountedRef.current) {
        setPreviewError('');
      }
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(canvas);
    resize();
    const frame = () => {
      if (!active) return;
      if (!contextLost) {
        const delta = Math.min(clock.getDelta(), 0.05);
        mixer.update(delta);
        previewRoot.rotation.y += delta * 0.12;
        renderer.render(scene, camera);
      }
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      mixer.stopAllAction();
      if (mixerRef.current === mixer) mixerRef.current = null;
      scene.remove(previewRoot);
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
    };
  }, [asset]);

  useEffect(() => {
    if (!asset || !mixerRef.current) return;
    const clip = asset.animations.find((item) => item.name === selectedAnimation) ?? asset.animations[0];
    if (!clip) return;
    const mixer = mixerRef.current;
    mixer.stopAllAction();
    const action = mixer.clipAction(clip);
    action.reset();
    action.setLoop(animationLoop ? THREE.LoopRepeat : THREE.LoopOnce, animationLoop ? Infinity : 1);
    action.clampWhenFinished = !animationLoop;
    if (animationPlaying) action.play();
    return () => { action.stop(); };
  }, [asset, selectedAnimation, animationLoop, animationPlaying]);

  useEffect(() => {
    const clip = asset?.animations.find((item) => item.name === selectedAnimation);
    if (asset && !clip) {
      const fallback = asset.animations.find((item) => item.name === 'Idle') ?? asset.animations[0];
      if (fallback) setSelectedAnimation(fallback.name);
      return;
    }
    const previewLoop = clip?.userData.previewLoop ?? clip?.userData.loop;
    if (typeof previewLoop === 'boolean') setAnimationLoop(previewLoop);
  }, [asset, selectedAnimation]);

  useEffect(() => () => asset?.dispose(), [asset]);

  const handleAutoRigUpload = async (file?: File) => {
    if (!file || busy) return;
    setBusy(true);
    setStatus('Inspecting source GLB and preparing automatic humanoid rig...');
    let importedScene: THREE.Group | null = null;
    try {
      if (file.size < 20 || file.size > 32 * 1024 * 1024) throw new Error('HUMANOID_SOURCE_SIZE_OUT_OF_RANGE');
      const bytes = new Uint8Array(await file.arrayBuffer());
      assertSafeEmbeddedGlb(bytes, 'HUMANOID_SOURCE_GLTF_INVALID');
      const loader = new GLTFLoader();
      const parsed = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
      importedScene = parsed.scene;
      let sourceMesh: THREE.Mesh | null = null;
      importedScene.traverse((object) => {
        if (!sourceMesh && (object as THREE.Mesh).isMesh && !(object as THREE.SkinnedMesh).isSkinnedMesh) {
          sourceMesh = object as THREE.Mesh;
        }
      });
      if (!sourceMesh) throw new Error('HUMANOID_SOURCE_STATIC_MESH_NOT_FOUND');
      const rigged = autoRigHumanoidMesh(sourceMesh, file.name);
      if (!mountedRef.current) {
        rigged.dispose();
        return;
      }
      setAsset(rigged);
      setStatus(`Auto-rig complete · ${rigged.report.vertexCount.toLocaleString()} vertices · ${rigged.report.boneCount} bones · 4-weight skinning · ${rigged.report.animationNames.length} clips. Review deformation before production use.`);
      setPreviewError('');
    } catch (error) {
      if (mountedRef.current) {
        setStatus(error instanceof Error ? error.message : 'HUMANOID_AUTO_RIG_FAILED');
      }
    } finally {
      if (importedScene) disposeThreeTree(importedScene);
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleRetargetUpload = async (file?: File) => {
    if (!file || !asset || busy) return;
    setBusy(true);
    setStatus('Inspecting animated GLB and mapping its humanoid skeleton...');
    let importedScene: THREE.Group | null = null;
    const previousAnimations = [...asset.animations];
    const previousReport = asset.report;
    try {
      if (file.size < 20 || file.size > 32 * 1024 * 1024) throw new Error('HUMANOID_RETARGET_SOURCE_SIZE_OUT_OF_RANGE');
      const bytes = new Uint8Array(await file.arrayBuffer());
      assertSafeEmbeddedGlb(bytes, 'HUMANOID_RETARGET_GLTF_INVALID');
      const loader = new GLTFLoader();
      const parsed = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
      importedScene = parsed.scene;
      let sourceMesh: THREE.SkinnedMesh | null = null;
      importedScene.traverse((object) => {
        if (!sourceMesh && (object as THREE.SkinnedMesh).isSkinnedMesh) sourceMesh = object as THREE.SkinnedMesh;
      });
      if (!sourceMesh) throw new Error('HUMANOID_RETARGET_SOURCE_SKIN_NOT_FOUND');
      if (!parsed.animations.length) throw new Error('HUMANOID_RETARGET_SOURCE_CLIPS_NOT_FOUND');
      const clips = parsed.animations.map((clip) =>
        retargetHumanoidClip(asset, importedScene!, sourceMesh!.skeleton, clip)
      );
      if (mountedRef.current) {
        setStatus(`Retargeted ${clips.length} clip(s) · ${asset.report.boneCount} target bones · ${asset.animations.length} total actions`);
      }
    } catch (error) {
      asset.animations.splice(0, asset.animations.length, ...previousAnimations);
      asset.report = previousReport;
      asset.root.userData.qualityReport = previousReport;
      asset.mesh.userData.qualityReport = previousReport;
      const previousRetargetedNames = previousAnimations.filter((clip) => clip.name.startsWith('Retargeted_')).map((clip) => clip.name);
      asset.root.userData.retargetedClipNames = previousRetargetedNames;
      asset.mesh.userData.retargetedClipNames = previousRetargetedNames;
      if (mountedRef.current) {
        setStatus(error instanceof Error ? error.message : 'HUMANOID_RETARGET_FAILED');
      }
    } finally {
      if (importedScene) disposeThreeTree(importedScene);
      if (mountedRef.current) setBusy(false);
    }
  };

  const exportLodSet = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('Generating compatible LOD0 / LOD1 / LOD2 variants...');
    let variants: ReturnType<typeof generateHumanoidLodSet> | null = null;
    try {
      variants = generateHumanoidLodSet({ prompt, seed, artStyle, bodyType, rootMotion });
      const entries = [
        { level: 0, key: 'lod0' as const, asset: variants.lod0 },
        { level: 1, key: 'lod1' as const, asset: variants.lod1 },
        { level: 2, key: 'lod2' as const, asset: variants.lod2 },
      ];
      const exported = await Promise.all(entries.map(async (entry) => ({
        ...entry,
        bytes: await exportHumanoidGlb(entry.asset),
      })));
      const preferredLevel = qualityTier === 'cinematic' ? 0 : qualityTier === 'hero' ? 1 : 2;
      for (const entry of exported) {
        const filename = `${safeFilename(prompt)}_LOD${entry.level}.glb`;
        const bytesBuffer = toArrayBuffer(entry.bytes);
        const file = new File([bytesBuffer], filename, { type: 'model/gltf-binary' });
        const result = await liveAssetBridge.importAndBindFile(file, entry.level === preferredLevel ? slot : 'none');
        if (!result.ok) throw new Error(result.error);
        triggerBlobDownload(filename, bytesBuffer, 'model/gltf-binary', 1500);
      }
      if (mountedRef.current) {
        setStatus(`LOD set exported and validated · ${exported.map((entry) => `LOD${entry.level}: ${entry.asset.report.triangleCount.toLocaleString()} tris`).join(' · ')} · LOD${preferredLevel} bound to ${slot}`);
      }
    } catch (error) {
      if (mountedRef.current) {
        setStatus(error instanceof Error ? error.message : 'HUMANOID_LOD_EXPORT_FAILED');
      }
    } finally {
      variants?.lod0.dispose();
      variants?.lod1.dispose();
      variants?.lod2.dispose();
      if (mountedRef.current) setBusy(false);
    }
  };

  const exportAndBind = async () => {
    if (!asset || busy) return;
    setBusy(true);
    setStatus('Exporting and validating GLB 2.0...');
    mixerRef.current?.stopAllAction();
    try {
      const bytes = await exportHumanoidGlb(asset);
      const filename = `${safeFilename(prompt)}.glb`;
      const bytesBuffer = toArrayBuffer(bytes);
      const file = new File([bytesBuffer], filename, { type: 'model/gltf-binary' });
      const bound = await liveAssetBridge.importAndBindFile(file, slot);
      if (!bound.ok) throw new Error(bound.error);
      triggerBlobDownload(filename, bytesBuffer, 'model/gltf-binary', 1000);
      if (mountedRef.current) {
        setStatus(`GLB validated · ${bound.triangleCount?.toLocaleString() ?? asset.report.triangleCount.toLocaleString()} triangles · saved to vault and bound to ${slot}`);
      }
    } catch (error) {
      if (mountedRef.current) {
        setStatus(error instanceof Error ? error.message : 'HUMANOID_EXPORT_FAILED');
      }
    } finally {
      if (mountedRef.current && asset) {
        resetHumanoidRestPose(asset);
        const selectedClip = asset.animations.find((clip) => clip.name === selectedAnimation) ?? asset.animations[0];
        if (selectedClip) {
          const action = mixerRef.current?.clipAction(selectedClip);
          action?.reset();
          action?.setLoop(animationLoop ? THREE.LoopRepeat : THREE.LoopOnce, animationLoop ? Infinity : 1);
          if (animationPlaying) action?.play();
        }
      }
      if (mountedRef.current) setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-cyan-800/60 bg-[#0b1421] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-cyan-100 flex items-center gap-2"><Sparkles className="h-4 w-4" /> Professional Humanoid Generator</h3>
          <p className="text-xs text-slate-400 mt-1">Deterministic procedural humanoid · 29-bone rig · 61 animation clips · optional root motion · GLB 2.0</p>
        </div>
        <button type="button" onClick={generate} className="min-h-[42px] rounded-xl bg-cyan-500 px-4 text-xs font-bold text-slate-950 flex items-center gap-2">
          <RefreshCw className="h-4 w-4" /> Generate humanoid
        </button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-3">
          <label className="block text-xs text-slate-300">Character design prompt
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} maxLength={4000} className="mt-1 w-full rounded-xl border border-slate-700 bg-[#080d16] p-3 text-sm text-white outline-none focus:border-cyan-400" />
          </label>
          {conceptDraft && (conceptDraft.intent === 'character' || conceptDraft.intent === 'hybrid') && (
            <div className="rounded-lg border border-cyan-900/70 bg-cyan-950/20 p-3 space-y-2">
              <div className="text-[11px] text-cyan-200">Studio concept · {conceptDraft.sourceChecksum.slice(0, 12)}</div>
              <button
                type="button"
                onClick={() => {
                  const options = toHumanoidGenerationOptions(conceptDraft, seed);
                  setPrompt(options.prompt);
                  if (options.artStyle) setArtStyle(options.artStyle);
                  if (options.bodyType) setBodyType(options.bodyType);
                  if (options.qualityTier) setQualityTier(options.qualityTier);
                  setStatus('Applied the Studio prompt and explicit humanoid hints. Unspecified settings were left unchanged.');
                }}
                className="min-h-[36px] rounded-lg bg-cyan-500 px-3 text-xs font-bold text-slate-950"
              >
                Apply Studio concept
              </button>
              {conceptDraft.sourceTruncated && <div className="text-[11px] text-amber-300">The analyzed prompt was truncated; verify the source before generation.</div>}
              {conceptDraft.warnings.length > 0 && <ul className="list-disc pl-4 text-[11px] text-amber-300">{conceptDraft.warnings.map((item) => <li key={item}>{item}</li>)}</ul>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-300">Quality tier
              <select value={qualityTier} onChange={(event) => setQualityTier(event.target.value as HumanoidQualityTier)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d16] p-2 text-xs text-white">
                {QUALITY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-300">Art style
              <select value={artStyle} onChange={(event) => setArtStyle(event.target.value as HumanoidArtStyle)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d16] p-2 text-xs text-white">
                {STYLE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-300">Body proportions
              <select value={bodyType} onChange={(event) => setBodyType(event.target.value as HumanoidBodyType)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d16] p-2 text-xs text-white">
                {BODY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-300">Gameplay slot
              <select value={slot} onChange={(event) => setSlot(event.target.value as LiveGameplaySlotId)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#080d16] p-2 text-xs text-white">
                <option value="3d_hero">3D Hero</option>
                <option value="3d_npc">3D NPC / Boss</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={rootMotion} onChange={(event) => setRootMotion(event.target.checked)} className="accent-cyan-400" />
            Export locomotion with root motion
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setSeed((value) => value + 1)} className="min-h-[38px] rounded-lg border border-slate-700 px-3 text-xs text-slate-200">Variation seed: {seed}</button>
            <label className="min-h-[38px] cursor-pointer rounded-lg border border-cyan-700 px-3 text-xs text-cyan-200 flex items-center">
              Auto-rig static GLB
              <input type="file" accept=".glb,model/gltf-binary" className="hidden" disabled={busy} onChange={(event) => { void handleAutoRigUpload(event.target.files?.[0]); event.currentTarget.value = ''; }} />
            </label>
            <label className="min-h-[38px] cursor-pointer rounded-lg border border-violet-700 px-3 text-xs text-violet-200 flex items-center">
              Retarget animated GLB
              <input type="file" accept=".glb,model/gltf-binary" className="hidden" disabled={!asset || busy} onChange={(event) => { void handleRetargetUpload(event.target.files?.[0]); event.currentTarget.value = ''; }} />
            </label>
            <button type="button" onClick={exportAndBind} disabled={!asset || busy} className="min-h-[38px] rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 disabled:opacity-40 flex items-center gap-2">
              <Download className="h-4 w-4" /> Export GLB &amp; bind
            </button>
            <button type="button" onClick={exportLodSet} disabled={busy} className="min-h-[38px] rounded-lg border border-emerald-700 px-3 text-xs font-semibold text-emerald-200 disabled:opacity-40">
              Export LOD0–LOD2
            </button>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#080d16] p-3 text-xs text-slate-300 flex items-start gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />{status}</div>
        </div>
        <div className="min-w-0 space-y-2">
          <canvas ref={canvasRef} className="h-[340px] w-full rounded-xl border border-slate-800 bg-[#101827]" aria-label="Generated humanoid 3D preview" />
          {asset && <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-800 bg-[#080d16] p-2">
            <label className="min-w-[180px] flex-1 text-[11px] text-slate-300">Animation preview
              <select value={selectedAnimation} onChange={(event) => setSelectedAnimation(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#101827] p-2 text-xs text-white">
                {asset.animations.map((clip) => <option key={clip.name} value={clip.name}>{clip.name} · {String(clip.userData.profile ?? 'gameplay')}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => setAnimationPlaying((value) => !value)} className="min-h-[36px] rounded-lg border border-cyan-700 px-3 text-xs text-cyan-200 flex items-center gap-1">
              {animationPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {animationPlaying ? 'Pause' : 'Play'}
            </button>
            <label className="flex min-h-[36px] items-center gap-1 text-[11px] text-slate-300">
              <input type="checkbox" checked={animationLoop} onChange={(event) => setAnimationLoop(event.target.checked)} className="accent-cyan-400" />
              Loop
            </label>
          </div>}
          {previewError && <p className="text-xs text-amber-300">{previewError}</p>}
          {asset && <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-900 p-2"><div className="text-sm font-bold text-white">{asset.report.triangleCount.toLocaleString()}</div><div className="text-[10px] text-slate-400">Triangles</div></div>
            <div className="rounded-lg bg-slate-900 p-2"><div className="text-sm font-bold text-white">{asset.report.boneCount}</div><div className="text-[10px] text-slate-400">Bones</div></div>
            <div className="rounded-lg bg-slate-900 p-2"><div className="text-sm font-bold text-white">{asset.report.animationNames.length}</div><div className="text-[10px] text-slate-400">Clips</div></div>
          </div>}
          <p className="text-[11px] leading-relaxed text-slate-500">Procedural output is a rigged stylized base mesh. Cinematic skin detail, facial blendshapes, cloth simulation, manual deformation-aware retopology and scanned anatomy require a dedicated sculpting or external generative-3D stage; the generator does not claim those features are synthesized here.</p>
        </div>
      </div>
    </section>
  );
};
