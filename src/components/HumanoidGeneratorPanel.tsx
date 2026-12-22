import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ChevronDown, Download, Pause, Play, RefreshCw, Sparkles } from 'lucide-react';
import { autoRigHumanoidMesh, exportHumanoidGlb, generateHumanoidAsset, generateHumanoidLodSet, renderHumanoidDirectionalViews, renderHumanoidCameraCoverageViews, renderHumanoidAnimationDirectionalViews, resetHumanoidRestPose, retargetHumanoidClip, type HumanoidAsset, type HumanoidArtStyle, type HumanoidBodyType, type HumanoidQualityTier } from '../engine/humanoidGenerator';
import {
  LIVE_DIRECTIONAL_SPRITE_ORDER,
  liveAssetBridge,
  type LiveDirectionalSpriteSheet,
  type LiveGameplaySlotId,
} from '../engine/liveAssetBridge';
import { composeDirectionalAnimationAtlasRgba, decodeImageBytesToRgba, encodeRgbaToPngBytes } from '../engine/browserMediaDecoder';
import { triggerBlobDownload } from '../engine/runtime/domUtils';
import { preflightGltf } from '../engine/gltfPreflight';
import { disposeThreeTree } from '../engine/glbRuntime';
import { createZipArchive } from '../engine/zipArchive';
import { computeBytesSha256Hex } from '../engine/generationContracts';
import { UNIFIED_ASSET_BYTE_CEILINGS } from '../engine/canonicalContracts';
import {
  BOWO_PLAYER_ATTACK_ANIMATION_SECONDS,
  BOWO_PLAYER_JUMP_FLIGHT_SECONDS,
} from '../game/bowoSim';
import { toHumanoidGenerationOptions, type ConceptGenerationDraft } from '../engine/conceptAdapters';
import { parseMediaPipeFaceReferenceInput, type MediaPipeFaceReferenceInput } from '../engine/humanoidAnatomy';

const DIRECTIONAL_ATLAS_TARGETS = [
  { value: '2d_hero', label: '2D Hero' },
  { value: '2d_enemy', label: '2D Enemy' },
  { value: '2d_companion', label: '2D Companion' },
] as const;
type DirectionalAtlasTargetSlot = typeof DIRECTIONAL_ATLAS_TARGETS[number]['value'];

const QUALITY_OPTIONS: Array<{ value: HumanoidQualityTier; label: string }> = [
  { value: 'mobile', label: 'Mobile' },
  { value: 'hero', label: 'Hero' },
  { value: 'cinematic', label: 'Cinematic' },
];
const STYLE_OPTIONS: Array<{ value: HumanoidArtStyle; label: string }> = [
  { value: 'stylized', label: 'Stylized' },
  { value: 'anime', label: 'Anime' },
  { value: 'cyberpunk', label: 'Cyberpunk' },
  { value: 'lowpoly', label: 'Low-poly' },
  { value: 'semi_realistic', label: 'Semi-realistic' },
  { value: 'realistic', label: 'Realistic' },
];
const BODY_OPTIONS: Array<{ value: HumanoidBodyType; label: string }> = [
  { value: 'athletic', label: 'Athletic' },
  { value: 'slender', label: 'Slender' },
  { value: 'broad', label: 'Broad' },
  { value: 'heavy', label: 'Heavy' },
  { value: 'chibi', label: 'Chibi' },
];

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function encodeDirectionalAtlasRgba(
  width: number,
  height: number,
  rgba: Uint8ClampedArray,
): Promise<{ bytes: Uint8Array; mime: 'image/webp' | 'image/png'; quality: number | null }> {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext('2d', { alpha: true });
      if (context && typeof canvas.toBlob === 'function') {
        const imageData = context.createImageData(width, height);
        imageData.data.set(rgba);
        context.putImageData(imageData, 0, 0);
        let bestWebp: Blob | null = null;
        let bestQuality = 0;
        for (const quality of [0.82, 0.76, 0.70, 0.64]) {
          let blob: Blob | null = null;
          try {
            blob = await new Promise<Blob | null>((resolve) => {
              canvas.toBlob(resolve, 'image/webp', quality);
            });
          } catch {
            // Older browsers may expose toBlob but reject WebP encoding; use the PNG fallback below.
            break;
          }
          if (blob?.type === 'image/webp' && (!bestWebp || blob.size < bestWebp.size)) {
            bestWebp = blob;
            bestQuality = quality;
            if (blob.size <= 512 * 1024) break;
          }
        }
        if (bestWebp) {
          return {
            bytes: new Uint8Array(await bestWebp.arrayBuffer()),
            mime: 'image/webp',
            quality: bestQuality,
          };
        }
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  return {
    bytes: encodeRgbaToPngBytes(width, height, rgba),
    mime: 'image/png',
    quality: null,
  };
}

type PreparedDirectionalAtlas = {
  bytes: Uint8Array;
  mime: 'image/webp' | 'image/png';
  fileName: string;
  checksum: string;
  mobileBudgetPassed: boolean;
  sourceAnimationNames: readonly string[];
  spriteSheet: LiveDirectionalSpriteSheet;
};

const GAMEPLAY_DIRECTIONAL_ANIMATION_STATES = [
  { key: 'idle', clipName: 'Idle', loop: true },
  { key: 'walk', clipName: 'Walk', loop: true },
  { key: 'jump', clipName: 'Jump', loop: false },
  { key: 'attack', clipName: 'Attack', loop: false },
] as const;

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
  const [faceLandmarkConsent, setFaceLandmarkConsent] = useState(false);
  const [faceLandmarkReference, setFaceLandmarkReference] = useState<MediaPipeFaceReferenceInput | null>(null);
  const faceLandmarkInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedAnimation, setSelectedAnimation] = useState('Idle');
  const [animationLoop, setAnimationLoop] = useState(true);
  const [animationPlaying, setAnimationPlaying] = useState(true);
  const [slot, setSlot] = useState<LiveGameplaySlotId>('3d_hero');
  const [directionalTargetSlot, setDirectionalTargetSlot] = useState<DirectionalAtlasTargetSlot>('2d_hero');
  const [asset, setAsset] = useState<HumanoidAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparedDirectionalAtlas, setPreparedDirectionalAtlas] = useState<PreparedDirectionalAtlas | null>(null);
  const [status, setStatus] = useState('');
  const [previewError, setPreviewError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const previewRootRef = useRef<THREE.Group | null>(null);
  const exportingDirectionsRef = useRef(false);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const handleFaceLandmarkReferenceUpload = async (file?: File) => {
    if (!file || busy) return;
    if (!faceLandmarkConsent) {
      setStatus('FACE_LANDMARK_CONSENT_REQUIRED');
      return;
    }
    if (file.size < 8 || file.size > 128 * 1024) {
      setStatus('FACE_LANDMARK_JSON_SIZE_OUT_OF_RANGE');
      return;
    }
    try {
      const parsed = parseMediaPipeFaceReferenceInput(JSON.parse(await file.text()) as unknown);
      setFaceLandmarkReference(parsed);
      setStatus(`Loaded ${parsed.landmarks.length} facial geometry landmarks · reference retained in memory only`);
    } catch (error) {
      setFaceLandmarkReference(null);
      setStatus(error instanceof Error ? error.message : 'FACE_LANDMARK_JSON_INVALID');
    }
  };

  const generate = () => {
    setPreparedDirectionalAtlas(null);
    try {
      const next = generateHumanoidAsset({
        prompt, seed, qualityTier, artStyle, bodyType, rootMotion,
        ...(faceLandmarkReference ? { faceLandmarkReference } : {}),
      });
      const fittedReference = Boolean(next.root.userData.craniofacialConstruction &&
        (next.root.userData.craniofacialConstruction as { referenceFit?: unknown }).referenceFit);
      setAsset(next);
      setStatus(`${next.report.triangleCount.toLocaleString()} tris · ${next.report.boneCount} bones · ${next.report.animationNames.length} clips${fittedReference ? ' · facial geometry reference fitted' : ''}`);
      setPreviewError('');
      setFaceLandmarkReference(null);
      setFaceLandmarkConsent(false);
      if (faceLandmarkInputRef.current) faceLandmarkInputRef.current.value = '';
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'HUMANOID_GENERATION_FAILED');
    }
  };

  useEffect(() => {
    if (!asset || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    } catch {
      setPreviewError('WebGL preview unavailable. GLB export remains active.');
      return;
    }
    rendererRef.current = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    sceneRef.current = scene;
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
    floor.name = 'HumanoidPreviewFloor';
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.015;
    scene.add(floor);
    const previewRoot = new THREE.Group();
    previewRootRef.current = previewRoot;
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
      if (mountedRef.current) setPreviewError('WebGL context lost.');
    };
    const onContextRestored = () => {
      contextLost = false;
      if (mountedRef.current) setPreviewError('');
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
      if (!contextLost && !exportingDirectionsRef.current) {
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
      if (sceneRef.current === scene) sceneRef.current = null;
      if (rendererRef.current === renderer) rendererRef.current = null;
      if (previewRootRef.current === previewRoot) previewRootRef.current = null;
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
    setStatus('Auto-rigging GLB…');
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
      setStatus(`Auto-rigged · ${rigged.report.boneCount} bones · ${rigged.report.animationNames.length} clips`);
      setPreviewError('');
    } catch (error) {
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'HUMANOID_AUTO_RIG_FAILED');
    } finally {
      if (importedScene) disposeThreeTree(importedScene);
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleRetargetUpload = async (file?: File) => {
    if (!file || !asset || busy) return;
    setBusy(true);
    setStatus('Retargeting animation…');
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
      if (mountedRef.current) setStatus(`Retargeted ${clips.length} clip(s)`);
    } catch (error) {
      asset.animations.splice(0, asset.animations.length, ...previousAnimations);
      asset.report = previousReport;
      asset.root.userData.qualityReport = previousReport;
      asset.mesh.userData.qualityReport = previousReport;
      const previousRetargetedNames = previousAnimations.filter((clip) => clip.name.startsWith('Retargeted_')).map((clip) => clip.name);
      asset.root.userData.retargetedClipNames = previousRetargetedNames;
      asset.mesh.userData.retargetedClipNames = previousRetargetedNames;
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'HUMANOID_RETARGET_FAILED');
    } finally {
      if (importedScene) disposeThreeTree(importedScene);
      if (mountedRef.current) setBusy(false);
    }
  };

  const exportLodSet = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('Exporting LOD0–LOD2…');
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
      if (mountedRef.current) setStatus(`Exported LOD0–LOD2 · bound LOD${preferredLevel} to ${slot}`);
    } catch (error) {
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'HUMANOID_LOD_EXPORT_FAILED');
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
    setStatus('Exporting GLB…');
    mixerRef.current?.stopAllAction();
    try {
      const bytes = await exportHumanoidGlb(asset);
      const filename = `${safeFilename(prompt)}.glb`;
      const bytesBuffer = toArrayBuffer(bytes);
      const file = new File([bytesBuffer], filename, { type: 'model/gltf-binary' });
      const bound = await liveAssetBridge.importAndBindFile(file, slot);
      if (!bound.ok) throw new Error(bound.error);
      triggerBlobDownload(filename, bytesBuffer, 'model/gltf-binary', 1000);
      if (mountedRef.current) setStatus(`Exported ${filename} · bound to ${slot}`);
    } catch (error) {
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'HUMANOID_EXPORT_FAILED');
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

  const exportDirectionalViews = async () => {
    if (!asset || busy) return;
    const scene = sceneRef.current;
    const previewRoot = previewRootRef.current;
    const renderer = rendererRef.current;
    if (!scene || !previewRoot || !renderer) {
      setStatus('HUMANOID_DIRECTIONAL_PREVIEW_SCENE_UNAVAILABLE');
      return;
    }
    setBusy(true);
    exportingDirectionsRef.current = true;
    setStatus('Rendering 8 gameplay directions and 96 camera-coverage review views…');
    mixerRef.current?.stopAllAction();
    const previousPreviewRotation = previewRoot.rotation.clone();
    const previousSceneBackground = scene.background;
    const previousClearColor = renderer.getClearColor(new THREE.Color()).clone();
    const previousClearAlpha = renderer.getClearAlpha();
    const previewFloor = scene.getObjectByName('HumanoidPreviewFloor');
    const previousFloorVisibility = previewFloor?.visible;
    try {
      resetHumanoidRestPose(asset);
      previewRoot.rotation.set(0, 0, 0);
      scene.background = null;
      if (previewFloor) previewFloor.visible = false;
      previewRoot.updateMatrixWorld(true);
      renderer.setClearColor(0x000000, 0);
      const artifacts = await renderHumanoidDirectionalViews(asset, renderer, scene, {
        width: 512,
        height: 512,
        projection: 'orthographic',
        cameraOrbitMode: 'fixed',
        elevationDeg: 10,
        framingPadding: 1.28,
        mimeType: 'image/png',
        maxBytesPerView: 4 * 1024 * 1024,
        maxTotalBytes: 24 * 1024 * 1024,
      });
      const baseName = safeFilename(prompt);
      const cameraCoverage = {
        elevationsDeg: [10, 25, 45],
        projections: ['orthographic', 'perspective'],
        cameraOrbitModes: ['fixed', 'per-direction'],
        aspectRatio: 1,
        focalLengthMm: 50,
        sensorHeightMm: 24,
        framingPadding: 1.28,
      } as const;
      const cameraCoverageViewCount = 8 *
        cameraCoverage.elevationsDeg.length *
        cameraCoverage.projections.length *
        cameraCoverage.cameraOrbitModes.length;
      const cameraCoverageArtifacts = await renderHumanoidCameraCoverageViews(asset, renderer, scene, {
        elevationsDeg: cameraCoverage.elevationsDeg,
        projections: cameraCoverage.projections,
        cameraOrbitModes: cameraCoverage.cameraOrbitModes,
        aspectRatio: 1,
        focalLengthMm: cameraCoverage.focalLengthMm,
        sensorHeightMm: cameraCoverage.sensorHeightMm,
        framingPadding: cameraCoverage.framingPadding,
        width: 256,
        height: 256,
        mimeType: 'image/png',
        maxBytesPerView: 512 * 1024,
        maxTotalBytes: 16 * 1024 * 1024,
      });
      if (cameraCoverageArtifacts.length !== cameraCoverageViewCount) {
        throw new Error('HUMANOID_CAMERA_COVERAGE_RENDER_SET_INCOMPLETE');
      }
      const cameraCoverageImageBytes = cameraCoverageArtifacts.reduce((sum, item) => sum + item.byteLength, 0);
      const cameraCoverageImageFiles = cameraCoverageArtifacts.map((item) => ({
        artifactId: item.artifactId,
        coverageId: item.coverageId,
        direction: item.direction,
        subjectFacingYawDeg: item.subjectFacingYawDeg,
        cameraOrbitAzimuthDeg: item.cameraOrbitAzimuthDeg,
        cameraOrbitMode: item.cameraOrbitMode,
        elevationDeg: item.elevationDeg,
        projection: item.projection,
        width: item.width,
        height: item.height,
        mimeType: item.mimeType,
        byteLength: item.byteLength,
        sha256: item.sha256,
        path: `camera-coverage/e${item.elevationDeg}/${item.projection}/${item.cameraOrbitMode}/${item.direction}.png`,
      }));
      const cameraRigBytes = await exportHumanoidGlb(asset, {
        includeDirectionalCameras: true,
        cameraCoverage,
      });
      const cameraRigSha256 = await computeBytesSha256Hex(cameraRigBytes);
      if (!cameraRigSha256) throw new Error('HUMANOID_DIRECTIONAL_GLB_HASH_FAILED');
      const manifest = {
        schemaVersion: 1,
        generator: 'MUNGIL_HUMANOID_DIRECTIONAL_RENDER_V1',
        promptFingerprintSeed: asset.seed,
        qualityTier: asset.qualityTier,
        artStyle: asset.artStyle,
        dimensions: { width: 512, height: 512 },
        background: 'transparent',
        poseState: 'neutral-bind-pose',
        spriteProjection: 'orthographic',
        spriteCameraOrbitMode: 'fixed',
        spriteElevationDeg: 10,
        perspectiveRig: {
          projection: 'perspective',
          cameraOrbitMode: 'per-direction',
          elevationDeg: 25,
          focalLengthMm: 50,
          sensorHeightMm: 24,
          coverageId: 'front:e25:perspective:per-direction:o0.0000',
          byteLength: cameraRigBytes.byteLength,
          sha256: cameraRigSha256,
          path: 'character-directional-camera-rig.glb',
        },
        directionStepDeg: 45,
        cameraCoverage: {
          elevationsDeg: cameraCoverage.elevationsDeg,
          projections: cameraCoverage.projections,
          cameraOrbitModes: cameraCoverage.cameraOrbitModes,
          cameraCount: cameraCoverageViewCount,
          renderedImageCount: cameraCoverageArtifacts.length,
          renderDimensions: { width: 256, height: 256 },
          renderMimeType: 'image/png',
          renderByteBudget: { maxBytesPerView: 512 * 1024, maxTotalBytes: 16 * 1024 * 1024 },
          renderedImageByteLength: cameraCoverageImageBytes,
          coverageKeyFormat: 'direction:elevation:projection:cameraOrbitMode:cameraOrbitAzimuthDeg',
        },
        cameraCoverageViews: cameraCoverageImageFiles,
        views: artifacts.map((item) => ({
          artifactId: item.artifactId,
          direction: item.direction,
          subjectFacingYawDeg: item.subjectFacingYawDeg,
          projection: item.projection,
          width: item.width,
          height: item.height,
          mimeType: item.mimeType,
          byteLength: item.byteLength,
          sha256: item.sha256,
          path: `views/${item.direction}.png`,
        })),
      };
      const files = artifacts.map((item) => ({ path: `views/${item.direction}.png`, bytes: item.bytes }));
      cameraCoverageArtifacts.forEach((item) => {
        files.push({
          path: `camera-coverage/e${item.elevationDeg}/${item.projection}/${item.cameraOrbitMode}/${item.direction}.png`,
          bytes: item.bytes,
        });
      });
      files.push({ path: 'character-directional-camera-rig.glb', bytes: cameraRigBytes });
      files.push({ path: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
      const archive = createZipArchive(files, 48 * 1024 * 1024);
      triggerBlobDownload(`${baseName}_8-direction-assets.zip`, toArrayBuffer(archive), 'application/zip', 1500);
      if (mountedRef.current) {
        setStatus(`Exported 8 gameplay PNGs + ${cameraCoverageArtifacts.length} verified camera-review PNGs + camera-rig GLB · ${(archive.byteLength / 1024).toFixed(0)} KB ZIP`);
      }
    } catch (error) {
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'HUMANOID_DIRECTIONAL_RENDER_FAILED');
    } finally {
      renderer.setClearColor(previousClearColor, previousClearAlpha);
      previewRoot.rotation.copy(previousPreviewRotation);
      scene.background = previousSceneBackground;
      if (previewFloor && previousFloorVisibility !== undefined) previewFloor.visible = previousFloorVisibility;
      previewRoot.updateMatrixWorld(true);
      exportingDirectionsRef.current = false;
      if (mountedRef.current && asset) {
        resetHumanoidRestPose(asset);
        const selectedClip = asset.animations.find((clip) => clip.name === selectedAnimation) ?? asset.animations[0];
        if (selectedClip && animationPlaying) {
          const action = mixerRef.current?.clipAction(selectedClip);
          action?.reset();
          action?.setLoop(animationLoop ? THREE.LoopRepeat : THREE.LoopOnce, animationLoop ? Infinity : 1);
          action?.play();
        }
      }
      if (mountedRef.current) setBusy(false);
    }
  };


  const exportAnimationDirectionalFrames = async () => {
    if (!asset || busy) return;
    const scene = sceneRef.current;
    const previewRoot = previewRootRef.current;
    const renderer = rendererRef.current;
    if (!scene || !previewRoot || !renderer) {
      setStatus('HUMANOID_ANIMATION_DIRECTIONAL_PREVIEW_SCENE_UNAVAILABLE');
      return;
    }
    setBusy(true);
    setPreparedDirectionalAtlas(null);
    exportingDirectionsRef.current = true;
    setStatus(`Rendering and verifying 8 directions × 8 ${selectedAnimation} frames…`);
    mixerRef.current?.stopAllAction();
    const previousPreviewRotation = previewRoot.rotation.clone();
    const previousSceneBackground = scene.background;
    const previousClearColor = renderer.getClearColor(new THREE.Color()).clone();
    const previousClearAlpha = renderer.getClearAlpha();
    const previewFloor = scene.getObjectByName('HumanoidPreviewFloor');
    const previousFloorVisibility = previewFloor?.visible;
    try {
      resetHumanoidRestPose(asset);
      previewRoot.rotation.set(0, 0, 0);
      scene.background = null;
      if (previewFloor) previewFloor.visible = false;
      previewRoot.updateMatrixWorld(true);
      renderer.setClearColor(0x000000, 0);
      const artifacts = await renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
        clipNames: [selectedAnimation],
        frameCount: 8,
        loop: animationLoop,
        width: 256,
        height: 256,
        projection: 'orthographic',
        cameraOrbitMode: 'fixed',
        elevationDeg: 10,
        framingPadding: 1.28,
        mimeType: 'image/png',
        maxBytesPerView: 2 * 1024 * 1024,
        maxTotalBytes: 32 * 1024 * 1024,
      });
      const clip = asset.animations.find((item) => item.name === selectedAnimation);
      if (!clip) throw new Error('HUMANOID_ANIMATION_CLIP_NOT_FOUND:' + selectedAnimation);
      const clipSlug = safeFilename(selectedAnimation);
      const baseName = safeFilename(prompt);
      const packedAtlas = await composeDirectionalAnimationAtlasRgba(
        artifacts,
        LIVE_DIRECTIONAL_SPRITE_ORDER,
        { outputFrameSize: 128, maxSourceBytes: 32 * 1024 * 1024, maxOutputPixelBytes: 8 * 1024 * 1024 },
      );
      const encodedAtlas = await encodeDirectionalAtlasRgba(packedAtlas.width, packedAtlas.height, packedAtlas.rgba);
      const atlasPath = `animations/${clipSlug}/directional_atlas.${encodedAtlas.mime === 'image/webp' ? 'webp' : 'png'}`;
      const atlasReadback = await decodeImageBytesToRgba(encodedAtlas.bytes, {
        fileName: atlasPath,
        maxDimension: 1024,
      });
      if (atlasReadback.mime !== encodedAtlas.mime ||
          atlasReadback.width !== packedAtlas.width ||
          atlasReadback.height !== packedAtlas.height ||
          atlasReadback.rgba.byteLength !== packedAtlas.width * packedAtlas.height * 4) {
        throw new Error('DIRECTIONAL_ATLAS_ENCODED_BYTES_READBACK_MISMATCH');
      }
      const atlasChecksum = await computeBytesSha256Hex(encodedAtlas.bytes);
      if (!atlasChecksum) throw new Error('DIRECTIONAL_ATLAS_SHA256_FAILED');
      const mobileBudgetPassed = encodedAtlas.bytes.byteLength <= UNIFIED_ASSET_BYTE_CEILINGS.sprite;
      const safeAnimationName = clip.name.replace(/[^A-Za-z0-9 _-]/g, '_').slice(0, 48) || 'Animation';
      const spriteSheet: LiveDirectionalSpriteSheet = {
        schemaVersion: 1,
        layout: 'frame-columns-direction-rows',
        frameWidth: 128,
        frameHeight: 128,
        columns: 8,
        rows: 8,
        frameCount: 8,
        frameDurationMs: Math.max(16, Math.min(1000, clip.duration * 1000 / (animationLoop ? 8 : 7))),
        loop: animationLoop,
        animationName: safeAnimationName,
        directionOrder: LIVE_DIRECTIONAL_SPRITE_ORDER,
      };
      const files = artifacts.map((item) => ({
        path: `animations/${clipSlug}/f${String(item.frameIndex).padStart(2, '0')}_${item.direction}.png`,
        bytes: item.bytes,
      }));
      files.push({ path: atlasPath, bytes: encodedAtlas.bytes });
      const manifest = {
        schemaVersion: 1,
        generator: 'MUNGIL_HUMANOID_ANIMATION_DIRECTIONAL_V1',
        promptFingerprintSeed: asset.seed,
        qualityTier: asset.qualityTier,
        artStyle: asset.artStyle,
        animation: {
          name: clip.name,
          durationSec: clip.duration,
          loop: animationLoop,
          frameCount: 8,
          samplePolicy: animationLoop ? 'uniform-loop-excluding-duplicate-seam' : 'uniform-one-shot-including-endpoints',
        },
        directions: artifacts.slice(0, 8).map((item) => ({
          direction: item.direction,
          subjectFacingYawDeg: item.subjectFacingYawDeg,
        })),
        dimensions: { width: 256, height: 256 },
        projection: 'orthographic',
        cameraOrbitMode: 'fixed',
        elevationDeg: 10,
        mimeType: 'image/png',
        frameOrder: 'animation frame ascending, then direction order',
        spriteAtlas: {
          path: atlasPath,
          layout: packedAtlas.layout,
          columns: packedAtlas.columns,
          rows: packedAtlas.rows,
          frameCount: packedAtlas.frameCount,
          directionOrder: packedAtlas.directionOrder,
          frameWidth: packedAtlas.frameWidth,
          frameHeight: packedAtlas.frameHeight,
          width: packedAtlas.width,
          height: packedAtlas.height,
          mimeType: encodedAtlas.mime,
          byteLength: encodedAtlas.bytes.byteLength,
          sha256: atlasChecksum,
          quality: encodedAtlas.quality,
          mobileSpriteByteCeiling: UNIFIED_ASSET_BYTE_CEILINGS.sprite,
          passesMobileSpriteByteCeiling: mobileBudgetPassed,
          liveSlotContract: mobileBudgetPassed ? spriteSheet : null,
        },
        artifacts: artifacts.map((item, index) => ({
          artifactId: item.artifactId,
          animationName: item.animationName,
          frameIndex: item.frameIndex,
          frameCount: item.frameCount,
          sampleTimeSec: item.sampleTimeSec,
          direction: item.direction,
          subjectFacingYawDeg: item.subjectFacingYawDeg,
          width: item.width,
          height: item.height,
          mimeType: item.mimeType,
          byteLength: item.byteLength,
          sha256: item.sha256,
          path: files[index]!.path,
        })),
        artifactCount: artifacts.length,
        spriteAtlasArtifactCount: 1,
        totalByteLength: artifacts.reduce((total, item) => total + item.byteLength, encodedAtlas.bytes.byteLength),
      };
      files.push({ path: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
      const archive = createZipArchive(files, 40 * 1024 * 1024);
      const preparedAtlas: PreparedDirectionalAtlas = {
        bytes: encodedAtlas.bytes,
        mime: encodedAtlas.mime,
        fileName: `${baseName}_${clipSlug}_directional_atlas.${encodedAtlas.mime === 'image/webp' ? 'webp' : 'png'}`,
        checksum: atlasChecksum,
        mobileBudgetPassed,
        sourceAnimationNames: [selectedAnimation],
        spriteSheet,
      };
      if (mountedRef.current) {
        setPreparedDirectionalAtlas(preparedAtlas);
        setStatus(`Exported ${artifacts.length} verified animation PNGs + ${packedAtlas.columns}×${packedAtlas.rows} atlas · ${(archive.byteLength / 1024).toFixed(0)} KB ZIP · ${(encodedAtlas.bytes.byteLength / 1024).toFixed(0)} KB atlas ${mobileBudgetPassed ? '(mobile-ready)' : '(above 512 KiB sprite budget)'}`);
      }
      triggerBlobDownload(`${baseName}_${clipSlug}_8-direction-animation.zip`, toArrayBuffer(archive), 'application/zip', 1500);
    } catch (error) {
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'HUMANOID_ANIMATION_DIRECTIONAL_RENDER_FAILED');
    } finally {
      renderer.setClearColor(previousClearColor, previousClearAlpha);
      previewRoot.rotation.copy(previousPreviewRotation);
      scene.background = previousSceneBackground;
      if (previewFloor && previousFloorVisibility !== undefined) previewFloor.visible = previousFloorVisibility;
      previewRoot.updateMatrixWorld(true);
      exportingDirectionsRef.current = false;
      if (mountedRef.current && asset) {
        resetHumanoidRestPose(asset);
        const selectedClip = asset.animations.find((item) => item.name === selectedAnimation) ?? asset.animations[0];
        if (selectedClip && animationPlaying) {
          const action = mixerRef.current?.clipAction(selectedClip);
          action?.reset();
          action?.setLoop(animationLoop ? THREE.LoopRepeat : THREE.LoopOnce, animationLoop ? Infinity : 1);
          action?.play();
        }
      }
      if (mountedRef.current) setBusy(false);
    }
  };

  const exportGameplayStateDirectionalAtlas = async () => {
    if (!asset || busy) return;
    const scene = sceneRef.current;
    const previewRoot = previewRootRef.current;
    const renderer = rendererRef.current;
    if (!scene || !previewRoot || !renderer) {
      setStatus('HUMANOID_GAMEPLAY_STATE_PREVIEW_SCENE_UNAVAILABLE');
      return;
    }
    const clips = GAMEPLAY_DIRECTIONAL_ANIMATION_STATES.map((state) => ({
      state,
      clip: asset.animations.find((item) => item.name === state.clipName),
    }));
    const missing = clips.find((entry) => !entry.clip);
    if (missing) {
      setStatus('HUMANOID_GAMEPLAY_STATE_CLIP_MISSING:' + missing.state.clipName);
      return;
    }
    const clipNames = clips.map((entry) => entry.clip!.name);
    const clipLoopPolicies = Object.fromEntries(clips.map((entry) => [entry.clip!.name, entry.state.loop]));
    setBusy(true);
    setPreparedDirectionalAtlas(null);
    exportingDirectionsRef.current = true;
    setStatus('Rendering Idle, Walk, Jump and Attack across eight directions…');
    mixerRef.current?.stopAllAction();
    const previousPreviewRotation = previewRoot.rotation.clone();
    const previousSceneBackground = scene.background;
    const previousClearColor = renderer.getClearColor(new THREE.Color()).clone();
    const previousClearAlpha = renderer.getClearAlpha();
    const previewFloor = scene.getObjectByName('HumanoidPreviewFloor');
    const previousFloorVisibility = previewFloor?.visible;
    try {
      resetHumanoidRestPose(asset);
      previewRoot.rotation.set(0, 0, 0);
      scene.background = null;
      if (previewFloor) previewFloor.visible = false;
      previewRoot.updateMatrixWorld(true);
      renderer.setClearColor(0x000000, 0);
      const artifacts = await renderHumanoidAnimationDirectionalViews(asset, renderer, scene, {
        clipNames,
        frameCount: 8,
        loopByClip: clipLoopPolicies,
        width: 256,
        height: 256,
        projection: 'orthographic',
        cameraOrbitMode: 'fixed',
        elevationDeg: 10,
        framingPadding: 1.28,
        mimeType: 'image/png',
        maxBytesPerView: 2 * 1024 * 1024,
        maxTotalBytes: 32 * 1024 * 1024,
      });
      const safeAnimationNames = clips.map((entry) =>
        entry.clip!.name.replace(/[^A-Za-z0-9 _-]/g, '_').slice(0, 48) || 'Animation');
      const baseName = safeFilename(prompt);
      const stateSlug = 'idle-walk-jump-attack';
      const packedAtlas = await composeDirectionalAnimationAtlasRgba(
        artifacts,
        LIVE_DIRECTIONAL_SPRITE_ORDER,
        {
          outputFrameSize: 64,
          maxSourceBytes: 32 * 1024 * 1024,
          maxOutputPixelBytes: 8 * 1024 * 1024,
          animationNames: clipNames,
        },
      );
      const encodedAtlas = await encodeDirectionalAtlasRgba(packedAtlas.width, packedAtlas.height, packedAtlas.rgba);
      const atlasPath = `animations/${stateSlug}/directional_state_atlas.${encodedAtlas.mime === 'image/webp' ? 'webp' : 'png'}`;
      const atlasReadback = await decodeImageBytesToRgba(encodedAtlas.bytes, {
        fileName: atlasPath,
        maxDimension: 2048,
      });
      if (atlasReadback.mime !== encodedAtlas.mime ||
          atlasReadback.width !== packedAtlas.width ||
          atlasReadback.height !== packedAtlas.height ||
          atlasReadback.rgba.byteLength !== packedAtlas.width * packedAtlas.height * 4) {
        throw new Error('DIRECTIONAL_STATE_ATLAS_ENCODED_BYTES_READBACK_MISMATCH');
      }
      const atlasChecksum = await computeBytesSha256Hex(encodedAtlas.bytes);
      if (!atlasChecksum) throw new Error('DIRECTIONAL_STATE_ATLAS_SHA256_FAILED');
      const mobileBudgetPassed = encodedAtlas.bytes.byteLength <= UNIFIED_ASSET_BYTE_CEILINGS.sprite;
      const animationStates = clips.map((entry, index) => ({
        key: entry.state.key,
        animationName: safeAnimationNames[index]!,
        rowOffset: index * LIVE_DIRECTIONAL_SPRITE_ORDER.length,
        frameDurationMs: Math.max(16, Math.min(1000,
          entry.state.key === 'attack'
            ? BOWO_PLAYER_ATTACK_ANIMATION_SECONDS * 1000 / 8
            : entry.state.key === 'jump'
              ? BOWO_PLAYER_JUMP_FLIGHT_SECONDS * 1000 / 8
              : entry.clip!.duration * 1000 / 8)),
        loop: entry.state.loop,
      }));
      const idleState = animationStates[0]!;
      const spriteSheet: LiveDirectionalSpriteSheet = {
        schemaVersion: 2,
        layout: 'animation-frame-columns-direction-rows',
        frameWidth: 64,
        frameHeight: 64,
        columns: 8,
        rows: 32,
        frameCount: 8,
        frameDurationMs: idleState.frameDurationMs,
        loop: idleState.loop,
        animationName: idleState.animationName,
        directionOrder: LIVE_DIRECTIONAL_SPRITE_ORDER,
        animationStates,
      };
      const files = artifacts.map((item) => ({
        path: `animations/${item.animationName.toLowerCase()}/f${String(item.frameIndex).padStart(2, '0')}_${item.direction}.png`,
        bytes: item.bytes,
      }));
      files.push({ path: atlasPath, bytes: encodedAtlas.bytes });
      const manifest = {
        schemaVersion: 2,
        generator: 'MUNGIL_HUMANOID_FOUR_STATE_DIRECTIONAL_V1',
        promptFingerprintSeed: asset.seed,
        qualityTier: asset.qualityTier,
        artStyle: asset.artStyle,
        animationStates,
        directions: artifacts.slice(0, 8).map((item) => ({
          direction: item.direction,
          subjectFacingYawDeg: item.subjectFacingYawDeg,
        })),
        sourceDimensions: { width: 256, height: 256 },
        projection: 'orthographic',
        cameraOrbitMode: 'fixed',
        elevationDeg: 10,
        mimeType: 'image/png',
        frameOrder: 'animation state ascending, frame ascending, then direction order',
        spriteAtlas: {
          path: atlasPath,
          layout: packedAtlas.layout,
          columns: packedAtlas.columns,
          rows: packedAtlas.rows,
          frameCount: packedAtlas.frameCount,
          animationNames: packedAtlas.animationNames,
          directionOrder: packedAtlas.directionOrder,
          frameWidth: packedAtlas.frameWidth,
          frameHeight: packedAtlas.frameHeight,
          width: packedAtlas.width,
          height: packedAtlas.height,
          mimeType: encodedAtlas.mime,
          byteLength: encodedAtlas.bytes.byteLength,
          sha256: atlasChecksum,
          quality: encodedAtlas.quality,
          mobileSpriteByteCeiling: UNIFIED_ASSET_BYTE_CEILINGS.sprite,
          passesMobileSpriteByteCeiling: mobileBudgetPassed,
          liveSlotContract: mobileBudgetPassed ? spriteSheet : null,
        },
        artifacts: artifacts.map((item, index) => ({
          artifactId: item.artifactId,
          animationName: item.animationName,
          frameIndex: item.frameIndex,
          frameCount: item.frameCount,
          sampleTimeSec: item.sampleTimeSec,
          looped: item.looped,
          direction: item.direction,
          subjectFacingYawDeg: item.subjectFacingYawDeg,
          width: item.width,
          height: item.height,
          mimeType: item.mimeType,
          byteLength: item.byteLength,
          sha256: item.sha256,
          path: files[index]!.path,
        })),
        artifactCount: artifacts.length,
        spriteAtlasArtifactCount: 1,
        totalByteLength: artifacts.reduce((total, item) => total + item.byteLength, encodedAtlas.bytes.byteLength),
      };
      files.push({ path: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
      const archive = createZipArchive(files, 40 * 1024 * 1024);
      const preparedAtlas: PreparedDirectionalAtlas = {
        bytes: encodedAtlas.bytes,
        mime: encodedAtlas.mime,
        fileName: `${baseName}_${stateSlug}_directional_atlas.${encodedAtlas.mime === 'image/webp' ? 'webp' : 'png'}`,
        checksum: atlasChecksum,
        mobileBudgetPassed,
        sourceAnimationNames: clipNames,
        spriteSheet,
      };
      if (mountedRef.current) {
        setPreparedDirectionalAtlas(preparedAtlas);
        setStatus(`Exported ${artifacts.length} verified PNG frames · 4 actions × 8 directions × 8 frames · ${(archive.byteLength / 1024).toFixed(0)} KB ZIP · ${(encodedAtlas.bytes.byteLength / 1024).toFixed(0)} KB atlas ${mobileBudgetPassed ? '(mobile-ready)' : '(above canonical sprite budget)'}`);
      }
      triggerBlobDownload(`${baseName}_${stateSlug}_8-direction-animation.zip`, toArrayBuffer(archive), 'application/zip', 1500);
    } catch (error) {
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'HUMANOID_GAMEPLAY_STATE_ATLAS_EXPORT_FAILED');
    } finally {
      renderer.setClearColor(previousClearColor, previousClearAlpha);
      previewRoot.rotation.copy(previousPreviewRotation);
      scene.background = previousSceneBackground;
      if (previewFloor && previousFloorVisibility !== undefined) previewFloor.visible = previousFloorVisibility;
      previewRoot.updateMatrixWorld(true);
      exportingDirectionsRef.current = false;
      if (mountedRef.current && asset) {
        resetHumanoidRestPose(asset);
        const selectedClip = asset.animations.find((item) => item.name === selectedAnimation) ?? asset.animations[0];
        if (selectedClip && animationPlaying) {
          const action = mixerRef.current?.clipAction(selectedClip);
          action?.reset();
          action?.setLoop(animationLoop ? THREE.LoopRepeat : THREE.LoopOnce, animationLoop ? Infinity : 1);
          action?.play();
        }
      }
      if (mountedRef.current) setBusy(false);
    }
  };

  const bindDirectionalAtlasToSlot = async () => {
    const prepared = preparedDirectionalAtlas;
    if (!prepared || busy) return;
    if (!prepared.mobileBudgetPassed) {
      setStatus('DIRECTIONAL_ATLAS_EXCEEDS_512_KIB_MOBILE_SPRITE_BUDGET');
      return;
    }
    if (directionalTargetSlot !== '2d_hero' && prepared.spriteSheet.schemaVersion !== 2) {
      setStatus('DIRECTIONAL_NPC_BIND_REQUIRES_FOUR_STATE_ATLAS');
      return;
    }
    const targetLabel = DIRECTIONAL_ATLAS_TARGETS.find((item) => item.value === directionalTargetSlot)?.label ?? '2D slot';
    const sourceClipsStillExist = prepared.sourceAnimationNames.every((name) =>
      asset?.animations.some((clip) => clip.name === name));
    const singleClipSettingsMatch = prepared.spriteSheet.schemaVersion === 1
      ? prepared.sourceAnimationNames[0] === selectedAnimation && prepared.spriteSheet.loop === animationLoop
      : true;
    if (!sourceClipsStillExist || !singleClipSettingsMatch) {
      setStatus('DIRECTIONAL_ATLAS_STALE_REEXPORT_REQUIRED');
      return;
    }
    const existing = liveAssetBridge.getBinding(directionalTargetSlot);
    if (existing && typeof window !== 'undefined' && typeof window.confirm === 'function' &&
        !window.confirm(`Replace the currently bound ${targetLabel} asset with this directional animation atlas?`)) {
      return;
    }
    setBusy(true);
    try {
      const result = await liveAssetBridge.importBytesAndBind({
        bytes: prepared.bytes,
        fileName: prepared.fileName,
        targetSlot: directionalTargetSlot,
        directionalSpriteSheet: prepared.spriteSheet,
      });
      if (!result.ok) throw new Error(result.error || 'DIRECTIONAL_ATLAS_BIND_FAILED');
      if (mountedRef.current) {
        setStatus(`Bound ${prepared.spriteSheet.animationName} atlas to ${targetLabel} · 8 directions × ${prepared.spriteSheet.frameCount} frames · ${(prepared.bytes.byteLength / 1024).toFixed(0)} KB · SHA-256 ${prepared.checksum.slice(0, 12)}…`);
      }
    } catch (error) {
      if (mountedRef.current) setStatus(error instanceof Error ? error.message : 'DIRECTIONAL_ATLAS_BIND_FAILED');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const inputCls = 'mt-1 w-full min-h-10 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090d16] dark:text-white';

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-6 dark:border-slate-800 dark:bg-[#101725]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">3D Humanoid</h2>
          <div className="flex items-center gap-2">
            {conceptDraft && (conceptDraft.intent === 'character' || conceptDraft.intent === 'hybrid') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const options = toHumanoidGenerationOptions(conceptDraft, seed);
                  setPrompt(options.prompt);
                  if (options.artStyle) setArtStyle(options.artStyle);
                  if (options.bodyType) setBodyType(options.bodyType);
                  if (options.qualityTier) setQualityTier(options.qualityTier);
                }}
                className="min-h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                Sync Concept
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={generate}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Generate</span>
            </button>
          </div>
        </div>

        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Character prompt
          <textarea
            value={prompt}
            disabled={busy}
            onChange={(event) => setPrompt(event.target.value)}
            rows={3}
            maxLength={4000}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-white"
          />
        </label>

        <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#090d16]">
          <summary className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
            Optional facial geometry reference
            <span className="ml-2 font-normal text-slate-500">MediaPipe · 468/478 landmarks</span>
          </summary>
          <div className="mt-3 space-y-2.5">
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Import a single-face MediaPipe Face Landmarker JSON result. This fits geometric proportions only; it does not identify a person, compare identities or retain a source image. Raw landmark coordinates are used in memory for this generation and are not saved to the asset.
            </p>
            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={faceLandmarkConsent}
                disabled={busy}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setFaceLandmarkConsent(checked);
                  if (!checked) {
                    setFaceLandmarkReference(null);
                    if (faceLandmarkInputRef.current) faceLandmarkInputRef.current.value = '';
                  }
                }}
                className="mt-0.5 accent-amber-500"
              />
              <span>I have permission to use this face-geometry reference for character generation.</span>
            </label>
            <input
              ref={faceLandmarkInputRef}
              type="file"
              accept="application/json,.json"
              disabled={busy || !faceLandmarkConsent}
              onChange={(event) => void handleFaceLandmarkReferenceUpload(event.target.files?.[0])}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || !faceLandmarkConsent}
                onClick={() => faceLandmarkInputRef.current?.click()}
                className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                Import landmark JSON
              </button>
              {faceLandmarkReference && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  {faceLandmarkReference.landmarks.length} landmarks ready
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              JSON fields: <code>landmarks</code> or single-item <code>faceLandmarks</code>, <code>imageWidth</code>, <code>imageHeight</code>, optional <code>mirrored</code>. Maximum file size: 128 KiB.
            </p>
          </div>
        </details>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Quality
            <select value={qualityTier} disabled={busy} onChange={(event) => setQualityTier(event.target.value as HumanoidQualityTier)} className={inputCls}>
              {QUALITY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Style
            <select value={artStyle} disabled={busy} onChange={(event) => setArtStyle(event.target.value as HumanoidArtStyle)} className={inputCls}>
              {STYLE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Proportions
            <select value={bodyType} disabled={busy} onChange={(event) => setBodyType(event.target.value as HumanoidBodyType)} className={inputCls}>
              {BODY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Slot
            <select value={slot} disabled={busy} onChange={(event) => setSlot(event.target.value as LiveGameplaySlotId)} className={inputCls}>
              <option value="3d_hero">3D Hero</option>
              <option value="3d_npc">3D NPC / Boss</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={rootMotion} disabled={busy} onChange={(event) => setRootMotion(event.target.checked)} className="accent-amber-500" />
            Root motion
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => setSeed((value) => value + 1)}
            className="min-h-9 rounded-lg border border-slate-200 px-2.5 font-mono text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
          >
            Seed {seed}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" onClick={exportAndBind} disabled={!asset || busy}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-950 cursor-pointer">
            <Download className="h-3.5 w-3.5" />
            <span>Export GLB</span>
          </button>
          <button type="button" onClick={exportGameplayStateDirectionalAtlas}
            disabled={!asset || busy || !GAMEPLAY_DIRECTIONAL_ANIMATION_STATES.every((state) => asset.animations.some((clip) => clip.name === state.clipName))}
            className="min-h-10 rounded-lg border border-amber-400 bg-amber-50 px-3 text-xs font-semibold text-amber-900 disabled:opacity-40 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200 cursor-pointer"
            title="Export Idle, Walk, Jump and Attack in one eight-direction atlas">
            4-state gameplay atlas
          </button>
          <details className="group basis-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
            <summary className="min-h-8 cursor-pointer list-none text-xs font-semibold text-slate-700 marker:hidden dark:text-slate-200">
              Advanced tools
              <span className="ml-2 text-[11px] font-normal text-slate-500 dark:text-slate-400">Import, LOD and camera exports</span>
              <ChevronDown aria-hidden="true" className="ml-2 inline h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
              <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                Auto-rig GLB
                <input type="file" accept=".glb,model/gltf-binary" className="hidden" disabled={busy} onChange={(event) => { void handleAutoRigUpload(event.target.files?.[0]); event.currentTarget.value = ''; }} />
              </label>
              <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                Retarget GLB
                <input type="file" accept=".glb,model/gltf-binary" className="hidden" disabled={!asset || busy} onChange={(event) => { void handleRetargetUpload(event.target.files?.[0]); event.currentTarget.value = ''; }} />
              </label>
              <button type="button" onClick={exportLodSet} disabled={busy}
                className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 cursor-pointer">LOD0–LOD2</button>
              <button type="button" onClick={exportDirectionalViews} disabled={!asset || busy}
                className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                title="Export eight gameplay facings plus 96 rendered camera review views">8 directions + camera set</button>
              <button type="button" onClick={exportAnimationDirectionalFrames} disabled={!asset || busy}
                className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 cursor-pointer">8-dir animation frames</button>
            </div>
          </details>
          {preparedDirectionalAtlas && (
            <>
              <label className="flex min-h-9 items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                Target slot
                <select aria-label="Directional atlas target slot" value={directionalTargetSlot} disabled={busy}
                  onChange={(event) => setDirectionalTargetSlot(event.target.value as DirectionalAtlasTargetSlot)}
                  className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090d16] dark:text-white">
                  {DIRECTIONAL_ATLAS_TARGETS.map((target) => <option key={target.value} value={target.value}>{target.label}</option>)}
                </select>
              </label>
              {directionalTargetSlot !== '2d_hero' && preparedDirectionalAtlas.spriteSheet.schemaVersion === 1 && (
                <span className="text-[11px] text-amber-700 dark:text-amber-300">2D Enemy and Companion require the four-state gameplay atlas.</span>
              )}
              <button type="button" onClick={bindDirectionalAtlasToSlot}
                disabled={!preparedDirectionalAtlas.mobileBudgetPassed || busy ||
                  (directionalTargetSlot !== '2d_hero' && preparedDirectionalAtlas.spriteSheet.schemaVersion !== 2) ||
                  !preparedDirectionalAtlas.sourceAnimationNames.every((name) => asset?.animations.some((clip) => clip.name === name)) ||
                  (preparedDirectionalAtlas.spriteSheet.schemaVersion === 1 &&
                    (preparedDirectionalAtlas.sourceAnimationNames[0] !== selectedAnimation || preparedDirectionalAtlas.spriteSheet.loop !== animationLoop))}
                className="min-h-9 rounded-lg border border-amber-400 bg-amber-50 px-3 text-xs font-semibold text-amber-900 disabled:opacity-40 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200 cursor-pointer"
                title="Explicitly bind the generated eight-direction atlas to the selected 2D gameplay slot">
                Bind atlas to {DIRECTIONAL_ATLAS_TARGETS.find((target) => target.value === directionalTargetSlot)?.label ?? 'slot'}
              </button>
            </>
          )}
        </div>

        {status && <p role="status" className="font-mono text-xs text-slate-500 dark:text-slate-400">{status}</p>}
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-6 dark:border-slate-800 dark:bg-[#101725]">
        <div className="relative h-[340px] w-full overflow-hidden rounded-xl border border-slate-200 bg-[#101827] dark:border-slate-800">
          <canvas ref={canvasRef} className="h-full w-full block" aria-label="Generated humanoid 3D preview" />
          {!asset && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Sparkles className="h-6 w-6 opacity-50" />
              <span>Click Generate to preview 3D rig</span>
            </div>
          )}
        </div>
        {asset && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Animation clip"
              value={selectedAnimation}
              disabled={busy}
              onChange={(event) => { setSelectedAnimation(event.target.value); setPreparedDirectionalAtlas(null); }}
              className="min-h-10 min-w-[160px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090d16] dark:text-white"
            >
              {asset.animations.map((clip) => (
                <option key={clip.name} value={clip.name}>{clip.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => setAnimationPlaying((value) => !value)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {animationPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{animationPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <label className="flex min-h-10 items-center gap-1.5 px-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={animationLoop} disabled={busy} onChange={(event) => { setAnimationLoop(event.target.checked); setPreparedDirectionalAtlas(null); }} className="accent-amber-500" />
              Loop
            </label>
          </div>
        )}
        {previewError && <p className="text-xs text-amber-600 dark:text-amber-300">{previewError}</p>}
      </div>
    </div>
  );
};
