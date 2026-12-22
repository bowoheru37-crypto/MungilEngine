import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Archive, Download, FileAudio, FileImage, FileText, Film, Gamepad2, Layers3, LoaderCircle, RotateCcw, Trash2, TriangleAlert, Upload } from 'lucide-react';
import {
  DEFAULT_MAX_BATCH_ENTRIES,
  removeOfflineWorkshopQueueEntries,
  tryEnqueueOfflineWorkshopEntries,
  getWorkshopExtension,
  readOfflineWorkshopQueue,
  resolveGltfWithCompanions,
  stageWorkshopAssetBatch,
  type ConflictPolicy,
  type MissingCompanionDiagnostic,
  type UnsupportedAssetDiagnostic,
} from '../engine/assetStaging';
import {
  loadStandardizedGlbFromBytes,
  type StandardizedGlbModel,
} from '../engine/glbRuntime';
import {
  LIVE_GAMEPLAY_SLOTS,
  isAssetCompatibleWithSlot,
  liveAssetBridge,
  suggestGameplaySlot,
  type LiveGameplaySlotId,
} from '../engine/liveAssetBridge';
import { convertObjToGlb } from '../engine/objToGlb';
import { inspectAssetBytes } from '../engine/storage';
import { createZipArchive, ZIP_IMPORT_LIMITS, type ZipImportLimits } from '../engine/zipArchive';
import { formatBytes, triggerBlobDownload } from '../engine/runtime/domUtils';
import { deleteRegisteredAssets, getRegisteredAssetBytes, listRegisteredAssetMetadata, saveRegisteredAssets, type AssetRegistryMetadata } from '../engine/runtime/assetRegistry';
import {
  createGifFrameDecoder,
  decodeBmpToRgba,
  type GifFrameDecoder,
  type GifCompositedFrame,
  inspectVideoContainerBytes,
  parsePlyBytesToMeshData,
  parseStlBytesToMeshData,
  sanitizeSvgBytes,
} from '../engine/mediaFormatDecoders';

type WorkshopAsset = AssetRegistryMetadata;
interface AssetWorkshopPanelProps {
  active: boolean;
  onApplyToPlay?: () => void;
}

const COMPANION_EXTS = new Set(['bin', 'mtl', 'png', 'jpg', 'jpeg', 'webp', 'avif', 'ktx2']);

function toWorkshopMetadata(
  asset: { path: string; name: string; category: WorkshopAsset['category']; mime: string; size: number },
  now: string
): WorkshopAsset {
  return {
    id: asset.path,
    path: asset.path,
    name: asset.name,
    category: asset.category,
    mime: asset.mime,
    size: asset.size,
    createdAt: now,
    updatedAt: now,
  };
}

async function loadWorkshopAssetBytes(asset: WorkshopAsset, ephemeral: ReadonlyMap<string, Uint8Array>): Promise<Uint8Array> {
  const inMemory = ephemeral.get(asset.path);
  if (inMemory) return inMemory;
  const stored = await getRegisteredAssetBytes(asset.id);
  if (!stored) throw new Error('ASSET_REGISTRY_BYTES_NOT_FOUND');
  return stored;
}

async function collectWorkshopCompanions(
  assets: readonly WorkshopAsset[],
  ephemeral: ReadonlyMap<string, Uint8Array>,
  excludePath: string
): Promise<Map<string, Uint8Array>> {
  const map = new Map<string, Uint8Array>();
  for (const candidate of assets) {
    if (candidate.path === excludePath) continue;
    const ext = getWorkshopExtension(candidate.path);
    if (!COMPANION_EXTS.has(ext)) continue;
    try {
      const bytes = await loadWorkshopAssetBytes(candidate, ephemeral);
      map.set(candidate.path, bytes);
    } catch {
      // Skip unreadable companion entry cleanly; resolver reports missing dependencies explicitly
    }
  }
  return map;
}

function getDeviceZipLimits(): ZipImportLimits {
  if (typeof navigator === 'undefined') return {};
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const isAndroidHost = /Android/i.test(
    typeof navigator.userAgent === 'string' ? navigator.userAgent : ''
  );
  // WebView may omit deviceMemory; use conservative limits for Android hosts anyway.
  if ((typeof memory === 'number' && memory <= 2) || isAndroidHost) {
    return {
      maxArchiveBytes: 16 * 1024 * 1024,
      maxEntries: 128,
      maxSingleEntryBytes: 8 * 1024 * 1024,
      maxTotalBytes: 24 * 1024 * 1024,
      maxCompressionRatio: ZIP_IMPORT_LIMITS.maxCompressionRatio,
    };
  }
  return {};
}


interface GifTimelinePreviewProps {
  readonly bytes: Uint8Array;
  readonly alt: string;
  readonly active: boolean;
}

function paintGifFrame(
  context: CanvasRenderingContext2D,
  imageData: ImageData,
  frame: GifCompositedFrame
): void {
  imageData.data.set(frame.rgba);
  context.putImageData(imageData, 0, 0);
}

function GifTimelinePreview({ bytes, alt, active }: GifTimelinePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const decoderRef = useRef<GifFrameDecoder | null>(null);
  const contextRef = useRef<CanvasRenderingContext2D | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  const loopCountRef = useRef<number | null>(null);
  const completedLoopsRef = useRef(0);
  const currentDelayRef = useRef(100);
  const [frameCount, setFrameCount] = useState(0);
  const [frameIndex, setFrameIndex] = useState(0);
  const [frameDelayMs, setFrameDelayMs] = useState(100);
  const [gifMetadata, setGifMetadata] = useState<{
    version: string;
    width: number;
    height: number;
    totalDurationMs: number;
    hasTransparency: boolean;
  } | null>(null);
  const [loopCount, setLoopCount] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => setReducedMotion(preference.matches);
    syncPreference();
    if (typeof preference.addEventListener === 'function') {
      preference.addEventListener('change', syncPreference);
      return () => preference.removeEventListener('change', syncPreference);
    }
    preference.addListener(syncPreference);
    return () => preference.removeListener(syncPreference);
  }, []);

  useEffect(() => {
    setPlaying(false);
    setEnded(false);
    setError('');
    setFrameCount(0);
    setFrameIndex(0);
    setFrameDelayMs(100);
    setGifMetadata(null);
    setLoopCount(null);
    completedLoopsRef.current = 0;
    currentDelayRef.current = 100;

    if (!active) return;

    const created = createGifFrameDecoder(bytes);
    if (!created.ok) {
      setError(created.reason);
      return;
    }

    const decoder = created.decoder;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !context) {
      decoder.dispose();
      setError('GIF_CANVAS_UNAVAILABLE');
      return;
    }

    const info = decoder.info;
    setGifMetadata({
      version: info.version,
      width: info.width,
      height: info.height,
      totalDurationMs: info.totalDurationMs,
      hasTransparency: info.hasTransparency,
    });
    canvas.width = info.width;
    canvas.height = info.height;
    context.imageSmoothingEnabled = false;
    const imageData = context.createImageData(info.width, info.height);

    decoderRef.current = decoder;
    contextRef.current = context;
    imageDataRef.current = imageData;
    loopCountRef.current = info.loopCount;
    setFrameCount(info.frameCount);
    setLoopCount(info.loopCount);

    const first = decoder.nextFrame();
    if (!first || !first.ok) {
      decoder.dispose();
      decoderRef.current = null;
      contextRef.current = null;
      imageDataRef.current = null;
      setError(first?.reason ?? 'GIF_NO_IMAGE_FRAMES');
      return;
    }

    paintGifFrame(context, imageData, first.frame);
    currentDelayRef.current = first.frame.delayMs;
    setFrameDelayMs(first.frame.delayMs);
    setFrameIndex(first.frame.index);

    return () => {
      decoder.dispose();
      if (decoderRef.current === decoder) decoderRef.current = null;
      contextRef.current = null;
      imageDataRef.current = null;
      loopCountRef.current = null;
      const currentCanvas = canvasRef.current;
      if (currentCanvas) {
        currentCanvas.width = 0;
        currentCanvas.height = 0;
      }
    };
  }, [active, bytes]);

  useEffect(() => {
    if (reducedMotion) setPlaying(false);
  }, [reducedMotion]);

  useEffect(() => {
    if (!active || !playing || reducedMotion) return;
    const timer = window.setTimeout(() => {
      const decoder = decoderRef.current;
      const context = contextRef.current;
      const imageData = imageDataRef.current;
      if (!decoder || !context || !imageData) {
        setPlaying(false);
        return;
      }

      let next = decoder.nextFrame();
      if (next === null) {
        const canRepeat = loopCountRef.current === 0 ||
          (loopCountRef.current !== null && completedLoopsRef.current < loopCountRef.current);
        if (!canRepeat) {
          setPlaying(false);
          setEnded(true);
          return;
        }
        completedLoopsRef.current += 1;
        if (!decoder.reset()) {
          setPlaying(false);
          setError('GIF_DECODER_CLOSED');
          return;
        }
        next = decoder.nextFrame();
      }

      if (!next || !next.ok) {
        setPlaying(false);
        setError(next?.reason ?? 'GIF_FRAME_DECODE_FAILED');
        return;
      }

      paintGifFrame(context, imageData, next.frame);
      currentDelayRef.current = next.frame.delayMs;
      setFrameDelayMs(next.frame.delayMs);
      setFrameIndex(next.frame.index);
    }, Math.max(20, currentDelayRef.current));

    return () => window.clearTimeout(timer);
  }, [active, playing, reducedMotion, frameDelayMs, frameIndex]);

  const drawNextFrame = () => {
    const decoder = decoderRef.current;
    const context = contextRef.current;
    const imageData = imageDataRef.current;
    if (!decoder || !context || !imageData) return;

    let next = decoder.nextFrame();
    if (next === null) {
      completedLoopsRef.current = 0;
      if (!decoder.reset()) return;
      next = decoder.nextFrame();
    }
    if (!next || !next.ok) {
      setError(next?.reason ?? 'GIF_FRAME_DECODE_FAILED');
      setPlaying(false);
      return;
    }
    setEnded(false);
    paintGifFrame(context, imageData, next.frame);
    currentDelayRef.current = next.frame.delayMs;
    setFrameDelayMs(next.frame.delayMs);
    setFrameIndex(next.frame.index);
  };

  const restart = () => {
    setPlaying(false);
    const decoder = decoderRef.current;
    const context = contextRef.current;
    const imageData = imageDataRef.current;
    if (!decoder || !context || !imageData || !decoder.reset()) return;
    completedLoopsRef.current = 0;
    const first = decoder.nextFrame();
    if (!first || !first.ok) {
      setError(first?.reason ?? 'GIF_NO_IMAGE_FRAMES');
      return;
    }
    setEnded(false);
    setError('');
    paintGifFrame(context, imageData, first.frame);
    currentDelayRef.current = first.frame.delayMs;
    setFrameDelayMs(first.frame.delayMs);
    setFrameIndex(first.frame.index);
  };

  const play = () => {
    if (reducedMotion || frameCount < 2) return;
    if (ended) restart();
    setPlaying(true);
  };

  return (
    <div className="flex w-full flex-col items-center gap-3">
      {error ? (
        <div role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          GIF preview unavailable: {error}
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={alt}
          className="pixel-crisp max-h-[320px] max-w-full object-contain"
          style={{ imageRendering: 'pixelated' }}
        />
      )}
      <div className="flex w-full flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={playing ? () => setPlaying(false) : play}
          disabled={frameCount < 2 || reducedMotion || Boolean(error)}
          aria-pressed={playing}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          onClick={() => { setPlaying(false); drawNextFrame(); }}
          disabled={frameCount < 2 || playing || Boolean(error)}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
        >
          Step
        </button>
        <button
          type="button"
          onClick={restart}
          disabled={frameCount === 0 || Boolean(error)}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
        >
          Restart
        </button>
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            aria-label="Reduce motion"
            checked={reducedMotion}
            onChange={(event) => setReducedMotion(event.currentTarget.checked)}
          />
          Reduce motion
        </label>
      </div>
      {gifMetadata && (
        <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          {gifMetadata.version} · {gifMetadata.width}×{gifMetadata.height} · {frameCount} frames · {gifMetadata.totalDurationMs} ms
          {gifMetadata.hasTransparency ? ' · alpha' : ''}
        </div>
      )}
      {frameCount > 0 && (
        <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          Frame {frameIndex + 1} / {frameCount} · {frameDelayMs} ms
          {loopCount !== null && (loopCount === 0 ? ' · infinite loop' : ' · ' + String(loopCount) + ' repeats')}
          {ended ? ' · Ended' : ''}
        </div>
      )}
    </div>
  );
}

export function AssetWorkshopPanel({ active, onApplyToPlay }: AssetWorkshopPanelProps) {
  const [assets, setAssets] = useState<WorkshopAsset[]>([]);
  const [ephemeralAssets, setEphemeralAssets] = useState<Map<string, Uint8Array>>(() => new Map());
  const [persistedPaths, setPersistedPaths] = useState<Set<string>>(() => new Set());
  const [selectedAssetPayload, setSelectedAssetPayload] = useState<{ path: string; updatedAt: string; bytes: Uint8Array } | null>(null);
  const [assetBytesLoading, setAssetBytesLoading] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());
  const [selectedModelPath, setSelectedModelPath] = useState('');
  const [conflictPolicy, setConflictPolicy] = useState<ConflictPolicy>('overwrite');
  const [unsupportedDiagnostics, setUnsupportedDiagnostics] = useState<readonly UnsupportedAssetDiagnostic[]>([]);
  const [missingCompanionDiagnostics, setMissingCompanionDiagnostics] = useState<readonly MissingCompanionDiagnostic[]>([]);
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(() => readOfflineWorkshopQueue().length);
  const [applySlot, setApplySlot] = useState<LiveGameplaySlotId>('2d_hero');
  const [applyingSlot, setApplyingSlot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [triangleCount, setTriangleCount] = useState(0);
  const [animationCount, setAnimationCount] = useState(0);
  const [meshStats, setMeshStats] = useState({ meshCount: 0, vertexCount: 0, materialCount: 0 });
  const [wireframeMode, setWireframeMode] = useState(false);
  const [objectUrl, setObjectUrl] = useState('');
  const viewportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void listRegisteredAssetMetadata().then((records) => {
      if (cancelled) return;
      setPersistedPaths(new Set(records.map((record) => record.path)));
      setAssets((current) => {
        const byPath = new Map(records.map((record) => [record.path, record]));
        for (const asset of current) if (ephemeralAssets.has(asset.path)) byPath.set(asset.path, asset);
        return [...byPath.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
    }).catch(() => {
      if (!cancelled) setNotice('Session-only asset storage active.');
    });
    return () => { cancelled = true; };
  }, [active, ephemeralAssets]);

  const selectedAsset = useMemo(
    () => assets.find((asset) => asset.path === selectedModelPath) ?? null,
    [assets, selectedModelPath]
  );
  const selectedExt = selectedAsset ? getWorkshopExtension(selectedAsset.path) : '';
  const selectedModel =
    selectedAsset?.category === '3D' &&
    (selectedExt === 'glb' ||
      selectedExt === 'gltf' ||
      selectedExt === 'obj' ||
      selectedExt === 'stl' ||
      selectedExt === 'ply')
      ? selectedAsset
      : null;
  const selectedMedia = selectedAsset && (selectedAsset.category === 'Image' || selectedAsset.category === 'Audio' || selectedAsset.category === 'Video')
    ? selectedAsset
    : null;
  const selectedIsGif = Boolean(selectedMedia && (
    selectedMedia.mime === 'image/gif' || getWorkshopExtension(selectedMedia.path) === 'gif'
  ));
  const selectedAssetBytes = selectedAsset && selectedAssetPayload && selectedAssetPayload.path === selectedAsset.path && selectedAssetPayload.updatedAt === selectedAsset.updatedAt
    ? selectedAssetPayload.bytes
    : null;
  const compatibleApplySlots = useMemo(() => {
    if (!selectedAsset || !selectedAssetBytes) return [];
    const inspected = inspectAssetBytes(selectedAssetBytes, selectedAsset.name || selectedAsset.path);
    if (!inspected.ok) return [];
    return LIVE_GAMEPLAY_SLOTS.filter((slot) => isAssetCompatibleWithSlot(inspected.asset, slot.id));
  }, [selectedAsset, selectedAssetBytes]);

  useEffect(() => {
    if (!selectedAsset || !selectedAssetBytes || compatibleApplySlots.length === 0) return;
    const inspected = inspectAssetBytes(selectedAssetBytes, selectedAsset.name || selectedAsset.path);
    const suggested = inspected.ok ? suggestGameplaySlot(inspected.asset) : null;
    if (suggested && compatibleApplySlots.some((s) => s.id === suggested)) {
      setApplySlot(suggested);
    } else if (!compatibleApplySlots.some((s) => s.id === applySlot)) {
      setApplySlot(compatibleApplySlots[0]!.id);
    }
  }, [selectedAsset?.path, selectedAssetBytes, compatibleApplySlots]);

  const selectedCount = selectedPaths.size;
  const selectedBytes = assets.reduce((sum, asset) => selectedPaths.has(asset.path) ? sum + asset.size : sum, 0);
  const displayLimits = getDeviceZipLimits();

  useEffect(() => {
    if (!active || !selectedAsset) {
      setSelectedAssetPayload(null);
      setAssetBytesLoading(false);
      return;
    }
    const previewLimit = displayLimits.maxSingleEntryBytes ?? ZIP_IMPORT_LIMITS.maxSingleEntryBytes;
    if (selectedAsset.size > previewLimit) {
      setSelectedAssetPayload(null);
      setAssetBytesLoading(false);
      setPreviewError(`Exceeds preview limit (${formatBytes(previewLimit)}).`);
      return;
    }
    let cancelled = false;
    setSelectedAssetPayload(null);
    setAssetBytesLoading(true);
    setPreviewError('');
    void loadWorkshopAssetBytes(selectedAsset, ephemeralAssets).then((bytes) => {
      if (!cancelled) setSelectedAssetPayload({ path: selectedAsset.path, updatedAt: selectedAsset.updatedAt, bytes });
    }).catch((caught) => {
      if (!cancelled) setPreviewError(caught instanceof Error ? caught.message.slice(0, 180) : 'ASSET_BYTES_LOAD_FAILED');
    }).finally(() => {
      if (!cancelled) setAssetBytesLoading(false);
    });
    return () => { cancelled = true; };
  }, [active, selectedAsset?.path, selectedAsset?.id, selectedAsset?.category, selectedAsset?.updatedAt, selectedAsset?.size, ephemeralAssets, displayLimits.maxSingleEntryBytes]);

  const mediaFormatSummary = useMemo<string[]>(() => {
    if (!selectedMedia || !selectedAssetBytes) return [];
    const ext = getWorkshopExtension(selectedMedia.path);
    const items: string[] = [formatBytes(selectedMedia.size)];
    if (selectedMedia.mime === 'image/gif' || ext === 'gif') {
      items.push('GIF');
    } else if (selectedMedia.mime === 'image/bmp' || ext === 'bmp') {
      const bmp = decodeBmpToRgba(selectedAssetBytes);
      if (bmp.ok) items.push('BMP', `${bmp.width}x${bmp.height}`, `${bmp.bitsPerPixel}-bit`);
    } else if (selectedMedia.mime === 'image/svg+xml' || ext === 'svg') {
      const svg = sanitizeSvgBytes(selectedAssetBytes);
      if (svg.ok) {
        items.push('SVG sanitized');
        if (svg.width && svg.height) items.push(`${svg.width}x${svg.height}`);
        items.push(`${svg.elementCount} elems`);
        if (svg.strippedCount > 0) items.push(`stripped ${svg.strippedCount}`);
      }
    } else if (selectedMedia.category === 'Video') {
      const vid = inspectVideoContainerBytes(selectedAssetBytes);
      if (vid.ok) {
        items.push(vid.container.toUpperCase());
        if (vid.majorBrand) items.push(vid.majorBrand);
        if (vid.width && vid.height) items.push(`${vid.width}x${vid.height}`);
        if (vid.durationSec !== null) items.push(`${vid.durationSec.toFixed(1)}s`);
        if (vid.codecs.length > 0) items.push(vid.codecs.join('/'));
      }
    } else {
      const inspected = inspectAssetBytes(selectedAssetBytes, selectedMedia.name || selectedMedia.path);
      if (inspected.ok && inspected.asset.width && inspected.asset.height) {
        items.push(`${inspected.asset.width}x${inspected.asset.height}`);
      }
      items.push(selectedMedia.mime);
    }
    return items;
  }, [selectedMedia, selectedAssetBytes]);

  useEffect(() => {
    if (!active || !selectedMedia || !selectedAssetBytes || selectedIsGif) {
      setObjectUrl('');
      return;
    }
    let payloadBytes = selectedAssetBytes;
    if (selectedMedia.mime === 'image/svg+xml' || getWorkshopExtension(selectedMedia.path) === 'svg') {
      const sanitized = sanitizeSvgBytes(selectedAssetBytes);
      if (!sanitized.ok) {
        setPreviewError(sanitized.reason ?? 'SVG_SANITIZATION_FAILED');
        setObjectUrl('');
        return;
      }
      payloadBytes = sanitized.sanitizedBytes;
    }
    const blob = new Blob([payloadBytes.slice().buffer as ArrayBuffer], { type: selectedMedia.mime });
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [active, selectedMedia?.path, selectedMedia?.mime, selectedAssetBytes, selectedIsGif]);

  useEffect(() => {
    if (!active || !selectedModel || !selectedAssetBytes || !viewportRef.current) return;
    const host = viewportRef.current;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let model: {
      group: THREE.Group;
      animations: THREE.AnimationClip[];
      triangleCount: number;
      dispose: () => void;
    } | null = null;
    let disposed = false;
    let contextLost = false;
    let resizeObserver: ResizeObserver | null = null;
    let animationMixer: THREE.AnimationMixer | null = null;
    let animationFrameId: number | null = null;
    let animationClock: THREE.Clock | null = null;
    let lastAnimationFrameAt = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10_000);
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x334155, 2.0));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);

    const render = () => {
      if (!disposed && !contextLost && renderer) renderer.render(scene, camera);
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      setPreviewError('WebGL context lost. Re-select the model.');
    };

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: false,
        depth: true,
        stencil: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
      renderer.setClearColor(0x0b1220, 1);
      renderer.domElement.className = 'block h-full w-full';
      renderer.domElement.style.touchAction = 'pan-y';
      renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
      host.replaceChildren(renderer.domElement);
    } catch {
      setPreviewError('WebGL unavailable on this device.');
      return () => {
        disposed = true;
        renderer?.dispose();
        host.replaceChildren();
      };
    }

    const resize = () => {
      if (!renderer || disposed) return;
      const width = Math.max(1, Math.floor(host.clientWidth));
      const height = Math.max(1, Math.floor(host.clientHeight));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      render();
    };

    const load = async () => {
      try {
        setPreviewError('');
        setTriangleCount(0);
        setAnimationCount(0);
        setMeshStats({ meshCount: 0, vertexCount: 0, materialCount: 0 });
        const ext = getWorkshopExtension(selectedModel.path);
        let customGroup: THREE.Group | null = null;
        let customGeometry: THREE.BufferGeometry | null = null;
        let customMaterial: THREE.MeshStandardMaterial | null = null;

        if (ext === 'stl' || ext === 'ply') {
          const parsed = ext === 'stl' ? parseStlBytesToMeshData(selectedAssetBytes) : parsePlyBytesToMeshData(selectedAssetBytes);
          if (!parsed.ok) {
            setPreviewError(parsed.reason ?? 'MESH_PARSE_FAILED');
            return;
          }
          customGeometry = new THREE.BufferGeometry();
          customGeometry.setAttribute('position', new THREE.BufferAttribute(parsed.positions, 3));
          customGeometry.setAttribute('normal', new THREE.BufferAttribute(parsed.normals, 3));
          customGeometry.computeBoundingBox();
          const b = customGeometry.boundingBox;
          if (b) {
            const size = new THREE.Vector3();
            const mid = new THREE.Vector3();
            b.getSize(size);
            b.getCenter(mid);
            const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
            const scale = 2 / maxDim;
            customGeometry.translate(-mid.x, -mid.y, -mid.z);
            customGeometry.scale(scale, scale, scale);
          }
          customMaterial = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            roughness: 0.42,
            metalness: 0.2,
            wireframe: wireframeMode,
            side: THREE.DoubleSide,
          });
          const mesh = new THREE.Mesh(customGeometry, customMaterial);
          customGroup = new THREE.Group();
          customGroup.add(mesh);
          model = {
            group: customGroup,
            animations: [],
            triangleCount: parsed.triangleCount,
            dispose: () => {
              customGeometry?.dispose();
              customMaterial?.dispose();
            },
          };
        } else {
          let modelBytes = selectedAssetBytes;
          if (ext === 'obj' || ext === 'gltf') {
            const companions = await collectWorkshopCompanions(assets, ephemeralAssets, selectedModel.path);
            if (disposed) return;
            if (ext === 'obj') {
              modelBytes = convertObjToGlb(selectedAssetBytes, selectedModel.path, { companions });
            } else {
              const resolved = resolveGltfWithCompanions(selectedModel.path, selectedAssetBytes, companions);
              if (!resolved.ok) {
                setPreviewError(resolved.error.slice(0, 180));
                return;
              }
              modelBytes = resolved.bundledBytes;
            }
          }
          model = await loadStandardizedGlbFromBytes(modelBytes, {
            targetHeight: 2,
            castShadow: false,
          });
        }
        const loadedModel = model;
        if (!loadedModel) return;
        if (disposed) {
          loadedModel.dispose();
          model = null;
          return;
        }
        scene.add(loadedModel.group);
        if (loadedModel.animations.length > 0) {
          // Play the first authored clip in the existing preview scene. Keep the
          // animation loop local to this active preview and throttle rendering to 30 FPS.
          animationMixer = new THREE.AnimationMixer(loadedModel.group);
          animationMixer.clipAction(loadedModel.animations[0]!).reset().play();
          animationClock = new THREE.Clock();
          const animate = (timestamp: number) => {
            if (disposed || contextLost || !renderer || !animationMixer || !animationClock) return;
            animationFrameId = window.requestAnimationFrame(animate);
            if (timestamp - lastAnimationFrameAt < 1000 / 30) return;
            lastAnimationFrameAt = timestamp;
            animationMixer.update(Math.min(animationClock.getDelta(), 0.05));
            renderer.render(scene, camera);
          };
          animationFrameId = window.requestAnimationFrame(animate);
        }
        const box = new THREE.Box3().setFromObject(loadedModel.group);
        const sphere = new THREE.Sphere();
        box.getBoundingSphere(sphere);
        const radius = Math.max(0.25, sphere.radius);
        const center = sphere.center;
        let meshCount = 0;
        let vertexCount = 0;
        const uniqueMaterials = new Set<THREE.Material>();
        loadedModel.group.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshCount++;
          vertexCount += mesh.geometry.getAttribute('position')?.count ?? 0;
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const material of materials) {
            if ('wireframe' in material) {
              (material as THREE.MeshStandardMaterial).wireframe = wireframeMode;
            }
            uniqueMaterials.add(material);
          }
        });
        setMeshStats({ meshCount, vertexCount, materialCount: uniqueMaterials.size });
        camera.near = Math.max(0.005, radius / 1000);
        camera.far = Math.max(100, radius * 100);
        camera.position.copy(center).add(new THREE.Vector3(radius * 2.4, radius * 1.7, radius * 2.4));
        camera.lookAt(center);
        camera.updateProjectionMatrix();
        controls = new OrbitControls(camera, renderer!.domElement);
        controls.target.copy(center);
        controls.enableDamping = false;
        controls.enablePan = true;
        controls.minDistance = radius * 0.45;
        controls.maxDistance = radius * 16;
        controls.addEventListener('change', render);
        controls.update();
        setTriangleCount(loadedModel.triangleCount);
        setAnimationCount(loadedModel.animations.length);
        resize();
      } catch (caught) {
        if (!disposed) {
          const message = caught instanceof Error ? caught.message : 'GLB_PREVIEW_FAILED';
          setPreviewError(message.slice(0, 180));
        }
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
    } else {
      window.addEventListener('resize', resize);
    }
    void load();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
      controls?.removeEventListener('change', render);
      controls?.dispose();
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
      animationMixer?.stopAllAction();
      if (model) {
        animationMixer?.uncacheRoot(model.group);
        scene.remove(model.group);
        model.dispose();
        model = null;
      }
      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.dispose();
        renderer.domElement.remove();
        renderer = null;
      }
      disposeSceneExtras(scene);
      host.replaceChildren();
    };
  }, [active, selectedModel?.path, selectedAssetBytes, wireframeMode]);

  const onUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (fileList.length === 0) return;
    setError('');
    setNotice('');
    setUnsupportedDiagnostics([]);
    setMissingCompanionDiagnostics([]);
    const limits = getDeviceZipLimits();
    const archiveLimit = limits.maxArchiveBytes ?? ZIP_IMPORT_LIMITS.maxArchiveBytes;
    const singleLimit = limits.maxSingleEntryBytes ?? ZIP_IMPORT_LIMITS.maxSingleEntryBytes;
    const maxInputBytes = limits.maxTotalBytes ?? ZIP_IMPORT_LIMITS.maxTotalBytes;

    // Preflight the whole selection before allocating ArrayBuffers. This matters
    // on WebView devices where navigator.deviceMemory is not exposed.
    if (fileList.length > DEFAULT_MAX_BATCH_ENTRIES) {
      setError('Select no more than ' + DEFAULT_MAX_BATCH_ENTRIES + ' files per import batch.');
      return;
    }
    let selectedInputBytes = 0;
    for (const file of fileList) {
      if (!Number.isSafeInteger(file.size) || file.size < 0 ||
          selectedInputBytes > maxInputBytes - file.size) {
        setError('Selected files exceed the combined import budget (' + formatBytes(maxInputBytes) + '). Nothing was read or imported.');
        return;
      }
      selectedInputBytes += file.size;
    }

    setBusy(true);
    try {
      const inputs: Array<{ path: string; bytes: Uint8Array; isZip?: boolean }> = [];
      for (const file of fileList) {
        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith('.zip')) {
          if (file.size < 22 || file.size > archiveLimit) {
            setError(`ZIP size must be within ${formatBytes(archiveLimit)}.`);
            continue;
          }
          inputs.push({ path: file.name, bytes: new Uint8Array(await file.arrayBuffer()), isZip: true });
          continue;
        }
        if (file.size < 1 || file.size > singleLimit) {
          setError(`${file.name} exceeds limit (${formatBytes(singleLimit)}).`);
          continue;
        }
        inputs.push({ path: file.name, bytes: new Uint8Array(await file.arrayBuffer()), isZip: false });
      }

      if (inputs.length === 0) {
        setError((prev) => prev || 'No readable files selected.');
        return;
      }

      const existingCompanions = await collectWorkshopCompanions(assets, ephemeralAssets, '');
      const batch = await stageWorkshopAssetBatch(inputs, assets, {
        conflictPolicy,
        zipLimits: limits,
        maxSingleAssetBytes: singleLimit,
        maxExpandedBatchBytes: maxInputBytes,
        existingCompanions,
      });

      setUnsupportedDiagnostics(batch.unsupportedFiles);
      setMissingCompanionDiagnostics(batch.missingDependencies);

      if (!batch.ok) {
        const details: string[] = [];
        if (batch.unsupportedFiles.length > 0) {
          details.push(`${batch.unsupportedFiles.length} unsupported (${batch.unsupportedFiles[0]!.ext || 'unknown'})`);
        }
        if (batch.blockedFiles.length > 0) {
          details.push(`${batch.blockedFiles.length} blocked`);
        }
        if (batch.skippedConflicts.length > 0) {
          details.push(`${batch.skippedConflicts.length} skipped`);
        }
        setError(
          batch.error === 'ASSET_REGISTRY_QUOTA_LIMIT'
            ? 'Storage quota exceeded; import rolled back.'
            : details.length > 0
              ? `No supported assets imported (${details.join(' · ')}).`
              : batch.error || 'No supported asset files selected.'
        );
        return;
      }

      let persistedSaveCompleted = false;
      let sessionFallbackNotice = '';
      const commitOutcome = await batch.commit(
        async (staged) => {
          await saveRegisteredAssets(
            staged.map((asset) => ({
              path: asset.path,
              category: asset.category,
              mime: asset.mime,
              size: asset.size,
              bytes: asset.bytes,
            })),
            {
              // Staging already applies the user's conflict choice. Reject any
              // new collision introduced before persistence for skip/keep_both.
              collisionPolicy: conflictPolicy === 'overwrite' ? 'replace' : 'reject',
            }
          );
          persistedSaveCompleted = true;
          const records = await listRegisteredAssetMetadata();
          setAssets(records);
          setPersistedPaths(new Set(records.map((record) => record.path)));
          const committedPaths = new Set(staged.map((asset) => asset.path));
          setEphemeralAssets((current) => new Map(
            [...current].filter(([path]) => !committedPaths.has(path))
          ));
          const queueResult = removeOfflineWorkshopQueueEntries([...committedPaths]);
          setOfflineQueueCount(queueResult.entries.length);
          if (!queueResult.ok) {
            sessionFallbackNotice = 'Assets were saved, but offline queue metadata could not be reconciled. Retry persistence to verify the remaining entries.';
          }
        },
        async (staged) => {
          // Session fallback preserves assets if IndexedDB is unavailable while queuing metadata
          const stagedPaths = new Set(staged.map((asset) => asset.path));
          if (persistedSaveCompleted) {
            setPersistedPaths((current) => new Set([...current, ...stagedPaths]));
            setEphemeralAssets((current) => new Map([...current].filter(([path]) => !stagedPaths.has(path))));
          } else {
            setEphemeralAssets(
              (current) => new Map([...current, ...staged.map((asset) => [asset.path, asset.bytes] as const)])
            );
            const queueResult = tryEnqueueOfflineWorkshopEntries(
              staged.map((asset) => ({
                id: asset.path,
                path: asset.path,
                category: asset.category,
                mime: asset.mime,
                size: asset.size,
                reason: 'IDB_UNAVAILABLE_SESSION_FALLBACK',
              }))
            );
            if (queueResult.ok) {
              setOfflineQueueCount(queueResult.entries.length);
              sessionFallbackNotice = 'SESSION ONLY: IndexedDB unavailable; retry metadata is queued locally, but asset bytes remain in this session until remote sync is implemented.';
            } else {
              setOfflineQueueCount(queueResult.entries.length);
              const queueFailureMessage = queueResult.reason === 'QUEUE_LIMIT'
                ? 'The offline metadata queue is full; older pending entries were preserved.'
                : queueResult.reason === 'INVALID_ENTRY'
                  ? 'The offline metadata queue rejected invalid asset metadata.'
                  : queueResult.reason === 'WRITE_NOT_VERIFIED'
                    ? 'The offline metadata queue write could not be verified.'
                    : 'Offline metadata storage is unavailable or over quota.';
              sessionFallbackNotice = `SESSION ONLY: ${queueFailureMessage} Asset bytes remain in memory and will be lost when this session ends.`;
            }
          }
          const now = new Date().toISOString();
          const metadata = staged.map((asset) => toWorkshopMetadata(asset, now));
          setAssets((current) => {
            const byPath = new Map(current.map((asset) => [asset.path, asset]));
            for (const asset of metadata) byPath.set(asset.path, asset);
            return [...byPath.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          });
        }
      );

      if (commitOutcome.rolledBack) {
        setNotice(sessionFallbackNotice || `SESSION ONLY: IndexedDB persistence failed for ${batch.stagedRecords.length} file(s); assets remain in memory for this session.`);
      }

      const accepted = batch.stagedRecords;
      setSelectedPaths(new Set(accepted.map((asset) => asset.path)));
      const firstPreviewable = accepted.find((asset) => asset.category !== 'Other') ?? accepted[0];
      setSelectedModelPath(firstPreviewable?.path ?? '');
      setPreviewError('');
      setTriangleCount(0);
      setAnimationCount(0);
      const total = accepted.reduce((sum, asset) => sum + asset.size, 0);
      const summaryParts = [
        `Loaded ${accepted.length} file${accepted.length > 1 ? 's' : ''} (${formatBytes(total)})`,
      ];
      if (batch.skippedConflicts.length > 0) summaryParts.push(`${batch.skippedConflicts.length} skipped`);
      if (batch.unsupportedFiles.length > 0) summaryParts.push(`${batch.unsupportedFiles.length} unsupported`);
      if (batch.blockedFiles.length > 0) summaryParts.push(`${batch.blockedFiles.length} blocked`);
      if (!commitOutcome.rolledBack) {
        setNotice(summaryParts.join(' · '));
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'IMPORT_FAILED';
      setError(`Import aborted: ${message.slice(0, 140)}`);
    } finally {
      setBusy(false);
    }
  };

  const retryEphemeralPersistence = async () => {
    if (ephemeralAssets.size === 0) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const currentRegistry = await listRegisteredAssetMetadata();
      const currentByPath = new Map(currentRegistry.map((record) => [record.path, record]));
      const recordsToSave: Array<{
        path: string;
        category: WorkshopAsset['category'];
        mime: string;
        size: number;
        bytes: Uint8Array;
      }> = [];
      const alreadyPersisted: string[] = [];
      const conflicts: string[] = [];

      for (const [path, bytes] of ephemeralAssets) {
        const metadata = assets.find((asset) => asset.path === path);
        if (!metadata || bytes.byteLength !== metadata.size) {
          conflicts.push(path);
          continue;
        }
        if (currentByPath.has(path)) {
          const stored = await getRegisteredAssetBytes(path);
          if (
            stored &&
            stored.byteLength === bytes.byteLength &&
            stored.every((value, index) => value === bytes[index])
          ) {
            alreadyPersisted.push(path);
          } else {
            // Never overwrite a registry entry that appeared after the session fallback.
            conflicts.push(path);
          }
          continue;
        }
        recordsToSave.push({
          path,
          category: metadata.category,
          mime: metadata.mime,
          size: bytes.byteLength,
          bytes: bytes.slice(),
        });
      }

      if (recordsToSave.length > 0) {
        await saveRegisteredAssets(recordsToSave, { collisionPolicy: 'reject' });
      }

      const resolved = new Set([
        ...alreadyPersisted,
        ...recordsToSave.map((record) => record.path),
      ]);
      const refreshed = await listRegisteredAssetMetadata();
      const displayByPath = new Map(refreshed.map((record) => [record.path, record]));
      for (const [path] of ephemeralAssets) {
        if (resolved.has(path)) continue;
        const metadata = assets.find((asset) => asset.path === path);
        if (metadata) displayByPath.set(path, metadata);
      }
      const displayRecords = [...displayByPath.values()]
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      setAssets(displayRecords);
      setPersistedPaths(new Set(refreshed.map((record) => record.path)));
      setEphemeralAssets((current) => new Map(
        [...current].filter(([path]) => !resolved.has(path))
      ));

      const queueResult = removeOfflineWorkshopQueueEntries([...resolved]);
      setOfflineQueueCount(queueResult.entries.length);
      if (!queueResult.ok) {
        setNotice(
          'Persisted ' + String(resolved.size) + ' asset(s), but the offline queue could not be updated. Its metadata remains pending.'
        );
      } else if (conflicts.length > 0) {
        setNotice(
          'Persisted ' + String(resolved.size) + ' asset(s). ' + String(conflicts.length) + ' conflicting asset(s) were kept in memory and not overwritten.'
        );
      } else if (resolved.size > 0) {
        setNotice('Persisted ' + String(resolved.size) + ' previously session-only asset(s) to the local Asset Registry.');
      } else {
        setNotice('No session-only asset could be reconciled. Existing registry data was left unchanged.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.slice(0, 160) : 'OFFLINE_ASSET_RETRY_FAILED');
    } finally {
      setBusy(false);
    }
  };
  const handleApplySelectedToGameplay = async (jumpToPlay: boolean) => {
    if (!selectedAsset || !selectedAssetBytes) return;
    setError('');
    setNotice('');
    setApplyingSlot(true);
    try {
      const fileName = selectedAsset.name || selectedAsset.path.slice(selectedAsset.path.lastIndexOf('/') + 1) || 'asset.bin';
      const uploadFile = new File([selectedAssetBytes.slice().buffer as ArrayBuffer], fileName, {
        type: selectedAsset.mime || 'application/octet-stream',
      });
      const ext = getWorkshopExtension(selectedAsset.path);
      const companions = (ext === 'obj' || ext === 'gltf')
        ? await collectWorkshopCompanions(assets, ephemeralAssets, selectedAsset.path)
        : undefined;
      const res = await liveAssetBridge.importAndBindFile(uploadFile, applySlot, { companions });
      if (!res.ok) {
        setError(`Apply failed: ${res.error}`);
        return;
      }
      const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === res.slotApplied)?.label ?? applySlot;
      setNotice(`Applied ${fileName} → ${slotLabel}`);
      if (jumpToPlay) {
        onApplyToPlay?.();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message.slice(0, 140) : 'APPLY_FAILED');
    } finally {
      setApplyingSlot(false);
    }
  };

  const toggleSelected = (path: string, checked: boolean) => {
    setSelectedPaths((current) => {
      const next = new Set(current);
      if (checked) next.add(path);
      else next.delete(path);
      return next;
    });
  };

  const downloadSelected = async () => {
    setError('');
    const selected = assets.filter((asset) => selectedPaths.has(asset.path));
    if (selected.length === 0) return;
    const exportLimit = Math.floor((displayLimits.maxTotalBytes ?? ZIP_IMPORT_LIMITS.maxTotalBytes) / 2);
    const selectedTotal = selected.reduce((sum, asset) => sum + asset.size, 0);
    if (selectedTotal > exportLimit) {
      setError(`Export exceeds device limit (${formatBytes(exportLimit)}).`);
      return;
    }
    setBusy(true);
    try {
      const files: Array<{ path: string; bytes: Uint8Array }> = [];
      for (const asset of selected) files.push({ path: asset.path, bytes: await loadWorkshopAssetBytes(asset, ephemeralAssets) });
      const archive = createZipArchive(files, exportLimit);
      triggerBlobDownload('mungil-game-assets.zip', archive.buffer as ArrayBuffer, 'application/zip');
      setNotice(`Exported ${selected.length} files (${formatBytes(archive.byteLength)}).`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ZIP_EXPORT_FAILED';
      setError(message.slice(0, 140));
    } finally {
      setBusy(false);
    }
  };

  const removeSelected = async () => {
    const selected = assets.filter((asset) => selectedPaths.has(asset.path));
    if (selected.length === 0) {
      setConfirmDeleteOpen(false);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const removedPaths = new Set(selected.map((asset) => asset.path));
      const persistedIds = selected.filter((asset) => persistedPaths.has(asset.path)).map((asset) => asset.id);
      if (persistedIds.length > 0) await deleteRegisteredAssets(persistedIds);
      setPersistedPaths((current) => new Set([...current].filter((path) => !removedPaths.has(path))));
      setEphemeralAssets((current) => new Map([...current].filter(([path]) => !removedPaths.has(path))));
      setAssets((current) => current.filter((asset) => !removedPaths.has(asset.path)));
      setSelectedPaths((current) => new Set([...current].filter((path) => !removedPaths.has(path))));
      if (removedPaths.has(selectedModelPath)) setSelectedModelPath('');
      setNotice(`Removed ${selected.length} files.`);
      setConfirmDeleteOpen(false);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ASSET_DELETE_FAILED';
      setError(message.slice(0, 140));
    } finally {
      setBusy(false);
    }
  };

  const downloadOne = async (asset: WorkshopAsset) => {
    const singleLimit = displayLimits.maxSingleEntryBytes ?? ZIP_IMPORT_LIMITS.maxSingleEntryBytes;
    if (asset.size > singleLimit) {
      setError(`Exceeds direct download limit (${formatBytes(singleLimit)}).`);
      return;
    }
    setBusy(true);
    try {
      const bytes = await loadWorkshopAssetBytes(asset, ephemeralAssets);
      const filename = asset.path.slice(asset.path.lastIndexOf('/') + 1).replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 100) || 'asset.bin';
      triggerBlobDownload(filename, bytes.slice().buffer as ArrayBuffer, asset.mime);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ASSET_DOWNLOAD_FAILED';
      setError(message.slice(0, 140));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={active ? 'h-full min-h-0 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8' : 'hidden'} aria-label="Asset Workshop">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Assets</h1>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {assets.length} files{selectedCount > 0 ? ` · ${selectedCount} (${formatBytes(selectedBytes)})` : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Conflict policy"
              data-testid="workshop-conflict-policy"
              value={conflictPolicy}
              onChange={(e) => setConflictPolicy(e.target.value as ConflictPolicy)}
              disabled={busy}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200"
            >
              <option value="overwrite">On conflict: Overwrite</option>
              <option value="keep_both">On conflict: Rename</option>
              <option value="skip">On conflict: Skip</option>
            </select>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-400">
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              <span>{busy ? 'Importing…' : 'Upload Files / ZIP'}</span>
              <input
                data-testid="workshop-asset-upload"
                className="sr-only"
                type="file"
                multiple
                accept=".zip,application/zip,.png,.webp,.jpg,.jpeg,.svg,.gif,.glb,.gltf,.bin,.obj,.mtl,.stl,.ply,.wav,.ogg,.mp3,.m4a,.mp4,.webm,.json"
                disabled={busy}
                onChange={onUpload}
              />
            </label>
          </div>
        </div>

        {(error || notice || offlineQueueCount > 0 || ephemeralAssets.size > 0) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
              error
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-200'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
            }`}
          >
            {error && <TriangleAlert className="h-4 w-4 shrink-0" />}
            <span className="min-w-0 flex-1">
              {error || notice || (ephemeralAssets.size > 0
                ? 'Some asset bytes are retained only in this session until local persistence succeeds.'
                : 'Offline queue metadata remains, but its original asset bytes are not available in this session.')}
            </span>
            {offlineQueueCount > 0 && (
              <span className="font-mono text-[11px] opacity-80">
                {offlineQueueCount} queued
              </span>
            )}
            {ephemeralAssets.size > 0 && (
              <button
                type="button"
                onClick={retryEphemeralPersistence}
                disabled={busy}
                className="rounded-md border border-current/30 px-2.5 py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? 'Saving…' : `Retry local persistence (${ephemeralAssets.size})`}
              </button>
            )}
          </div>
        )}

        {(unsupportedDiagnostics.length > 0 || missingCompanionDiagnostics.length > 0) && (
          <div
            data-testid="workshop-diagnostics-banner"
            className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200"
          >
            {unsupportedDiagnostics.slice(0, 4).map((item) => (
              <div key={item.path} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong className="font-semibold">{item.path}</strong>: {item.reason}
                </span>
              </div>
            ))}
            {missingCompanionDiagnostics.slice(0, 4).map((dep) => (
              <div key={`${dep.assetPath}:${dep.missingUri}`} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong className="font-semibold">{dep.assetPath}</strong> missing companion{' '}
                  <code className="font-mono">{dep.missingUri}</code> ({dep.kind}).
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="grid min-h-[420px] gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)]">
          <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#101725]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!assets.length}
                  onClick={() => setSelectedPaths(new Set(assets.map((asset) => asset.path)))}
                  className="min-h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Select all
                </button>
                <button
                  type="button"
                  disabled={!selectedCount || busy}
                  onClick={() => { setSelectedPaths(new Set()); setConfirmDeleteOpen(false); }}
                  className="min-h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {confirmDeleteOpen && selectedCount > 0 ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { void removeSelected(); }}
                      className="min-h-9 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
                    >
                      Confirm ({selectedCount})
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="min-h-9 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={selectedCount === 0 || busy}
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-xs font-semibold text-rose-600 disabled:opacity-40 dark:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={selectedCount === 0 || busy}
                  onClick={() => { void downloadSelected(); }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-950 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>ZIP</span>
                </button>
              </div>
            </div>

            {assets.length === 0 ? (
              <div className="flex min-h-[280px] flex-1 flex-col items-center justify-center p-6 text-center">
                <Archive className="h-8 w-8 text-slate-400 dark:text-slate-600" />
                <p className="mt-2.5 text-sm font-medium text-slate-600 dark:text-slate-300">No assets loaded</p>
              </div>
            ) : (
              <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
                {assets.map((asset) => {
                  const Icon = asset.category === '3D' ? Layers3 : asset.category === 'Image' ? FileImage : asset.category === 'Audio' ? FileAudio : asset.category === 'Video' ? Film : FileText;
                  const isPreview = selectedModelPath === asset.path;
                  return (
                    <div
                      key={asset.path}
                      className={`flex items-center gap-3 px-3 py-2.5 transition ${isPreview ? 'bg-amber-500/10' : ''}`}
                    >
                      <input
                        aria-label={'Select ' + asset.path}
                        type="checkbox"
                        checked={selectedPaths.has(asset.path)}
                        onChange={(event) => toggleSelected(asset.path, event.currentTarget.checked)}
                        className="h-4 w-4 shrink-0 accent-amber-500"
                      />
                      <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left cursor-pointer"
                        onClick={() => setSelectedModelPath(asset.path)}
                        title={asset.path}
                      >
                        <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{asset.path}</span>
                        <span className="text-[11px] text-slate-500 tabular-nums">{asset.category} · {formatBytes(asset.size)}</span>
                      </button>
                      <button
                        className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                        title="Download"
                        aria-label={'Download ' + asset.name}
                        type="button"
                        disabled={busy}
                        onClick={() => { void downloadOne(asset); }}
                      >
                        <Download className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#101725]">
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Preview</span>
              {selectedAsset && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                  onClick={() => setSelectedModelPath('')}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Close</span>
                </button>
              )}
            </div>

            {selectedModel ? (
              <>
                <div className="relative flex-1">
                  <div ref={viewportRef} className="h-[320px] min-h-[240px] w-full touch-pan-y sm:h-[380px]" />
                  {assetBytesLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-xs text-slate-200">
                      Loading…
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 font-mono text-[11px] text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{selectedExt.toUpperCase()}</span>
                    <span>{formatBytes(selectedModel.size)}</span>
                    <span>{meshStats.meshCount} mesh</span>
                    <span>{triangleCount.toLocaleString()} tris</span>
                    <span>{animationCount} anim</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWireframeMode((v) => !v)}
                    className={
                      'rounded-md border px-2 py-1 text-[10px] font-semibold cursor-pointer ' +
                      (wireframeMode
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                        : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300')
                    }
                  >
                    Wireframe
                  </button>
                </div>
              </>
            ) : selectedMedia && assetBytesLoading ? (
              <div className="flex min-h-[320px] items-center justify-center p-6 text-xs text-slate-500">Loading…</div>
            ) : selectedMedia && selectedIsGif && selectedAssetBytes ? (
              <div className="flex min-h-[300px] w-full flex-col items-center justify-center bg-[repeating-conic-gradient(#cbd5e1_0%_25%,#e2e8f0_0%_50%)] bg-[length:20px_20px] p-4 dark:bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)]">
                <GifTimelinePreview
                  key={selectedMedia.path + selectedMedia.updatedAt}
                  bytes={selectedAssetBytes}
                  alt={selectedMedia.path}
                  active={active}
                />
                <div className="mt-2 w-full border-t border-slate-200 pt-2 text-center font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  {formatBytes(selectedMedia.size)}
                </div>
              </div>
            ) : selectedMedia && objectUrl ? (
              <>
                <div className="flex min-h-[300px] items-center justify-center bg-[repeating-conic-gradient(#cbd5e1_0%_25%,#e2e8f0_0%_50%)] bg-[length:20px_20px] p-4 dark:bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)]">
                  {selectedMedia.category === 'Image' ? (
                    <img
                      src={objectUrl}
                      alt={selectedMedia.path}
                      className="pixel-crisp min-h-28 min-w-28 max-h-[320px] max-w-full object-contain"
                    />
                  ) : selectedMedia.category === 'Video' ? (
                    <video className="max-h-[340px] w-full rounded-lg bg-black" controls loop playsInline src={objectUrl} />
                  ) : (
                    <div className="w-full max-w-sm space-y-2">
                      <div className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">{selectedMedia.path}</div>
                      <audio className="w-full" controls preload="none" src={objectUrl} />
                    </div>
                  )}
                </div>
                {mediaFormatSummary.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200 px-3 py-2 font-mono text-[11px] text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
                    {mediaFormatSummary.map((item, idx) => (
                      <span key={`${item}_${idx}`}>{item}</span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex min-h-[320px] flex-1 flex-col items-center justify-center p-6 text-center text-xs text-slate-400 dark:text-slate-500">
                <Layers3 className="h-7 w-7 opacity-60" />
                <span className="mt-2">Select a file to preview</span>
              </div>
            )}

            {compatibleApplySlots.length > 0 && selectedAsset && (
              <div
                data-testid="workshop-apply-bar"
                className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#090d16]/70"
              >
                <select
                  aria-label="Target gameplay slot"
                  value={applySlot}
                  onChange={(e) => setApplySlot(e.target.value as LiveGameplaySlotId)}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#101725] dark:text-white"
                >
                  {compatibleApplySlots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={applyingSlot}
                  onClick={() => void handleApplySelectedToGameplay(false)}
                  className="min-h-11 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  Apply
                </button>
                {onApplyToPlay && (
                  <button
                    type="button"
                    disabled={applyingSlot}
                    onClick={() => void handleApplySelectedToGameplay(true)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <Gamepad2 className="h-3.5 w-3.5" />
                    <span>Apply &amp; Play</span>
                  </button>
                )}
              </div>
            )}

            {previewError && (
              <div className="border-t border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-200">
                {previewError}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function disposeSceneExtras(scene: THREE.Scene): void {
  for (const child of [...scene.children]) {
    if ((child as THREE.Light).isLight) scene.remove(child);
  }
}
