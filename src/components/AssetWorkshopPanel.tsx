import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Archive, Download, FileAudio, FileImage, FileText, FolderOpen, Layers3, LoaderCircle, RotateCcw, ShieldCheck, TriangleAlert, Upload } from 'lucide-react';
import {
  loadStandardizedGlbFromBytes,
  type StandardizedGlbModel,
} from '../engine/glbRuntime';
import { createZipArchive, parseZipArchive, ZIP_IMPORT_LIMITS, type ZipAssetFile, type ZipImportLimits } from '../engine/zipArchive';
import { triggerBlobDownload } from '../engine/runtime/domUtils';
import { analyzeGameProject, analyzeIso9660, extractIso9660Files, ISO9660_EXTRACTION_LIMITS, type Iso9660Report, type ProjectAnalysisReport } from '../engine/projectAnalyzer';

type AssetCategory = '3D' | 'Image' | 'Audio' | 'Other';
interface WorkshopAsset extends ZipAssetFile {
  category: AssetCategory;
  mime: string;
}
interface AssetWorkshopPanelProps {
  active: boolean;
}

const BLOCKED_EXTENSIONS = new Set([
  'aab', 'apk', 'bat', 'class', 'cmd', 'com', 'cpl', 'csh', 'dll', 'dmg', 'exe',
  'hta', 'html', 'htm', 'jar', 'js', 'jse', 'mjs', 'cjs', 'msi', 'php', 'phtml',
  'ps1', 'py', 'rb', 'scr', 'sh', 'so', 'vbs', 'wasm', 'wsf',
]);

function getExtension(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function textAt(bytes: Uint8Array, offset: number, value: string): boolean {
  if (offset < 0 || offset + value.length > bytes.length) return false;
  for (let i = 0; i < value.length; i++) if (bytes[offset + i] !== value.charCodeAt(i)) return false;
  return true;
}

function hasImageOrAudioSignature(ext: string, bytes: Uint8Array): boolean {
  if (ext === 'png') return bytes.length >= 8 &&
    bytes[0] === 0x89 && textAt(bytes, 1, 'PNG') && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (ext === 'jpg' || ext === 'jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (ext === 'webp') return bytes.length >= 12 && textAt(bytes, 0, 'RIFF') && textAt(bytes, 8, 'WEBP');
  if (ext === 'avif') return bytes.length >= 12 && textAt(bytes, 4, 'ftyp') &&
    (textAt(bytes, 8, 'avif') || textAt(bytes, 8, 'avis') || textAt(bytes, 8, 'mif1'));
  if (ext === 'wav') return bytes.length >= 12 && textAt(bytes, 0, 'RIFF') && textAt(bytes, 8, 'WAVE');
  if (ext === 'ogg' || ext === 'oga') return bytes.length >= 4 && textAt(bytes, 0, 'OggS');
  if (ext === 'mp3') return bytes.length >= 3 &&
    (textAt(bytes, 0, 'ID3') || (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0));
  if (ext === 'm4a') return bytes.length >= 12 && textAt(bytes, 4, 'ftyp');
  return true;
}

function classifyAsset(path: string, bytes: Uint8Array): { category: AssetCategory; mime: string } {
  const ext = getExtension(path);
  if (ext === 'glb') return { category: '3D', mime: 'model/gltf-binary' };
  const candidate = (() => {
    if (ext === 'png') return { category: 'Image' as const, mime: 'image/png' };
    if (ext === 'jpg' || ext === 'jpeg') return { category: 'Image' as const, mime: 'image/jpeg' };
    if (ext === 'webp') return { category: 'Image' as const, mime: 'image/webp' };
    if (ext === 'avif') return { category: 'Image' as const, mime: 'image/avif' };
    if (ext === 'wav') return { category: 'Audio' as const, mime: 'audio/wav' };
    if (ext === 'ogg' || ext === 'oga') return { category: 'Audio' as const, mime: 'audio/ogg' };
    if (ext === 'mp3') return { category: 'Audio' as const, mime: 'audio/mpeg' };
    if (ext === 'm4a') return { category: 'Audio' as const, mime: 'audio/mp4' };
    return null;
  })();
  if (candidate && hasImageOrAudioSignature(ext, bytes)) return candidate;
  return { category: 'Other', mime: 'application/octet-stream' };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function getDeviceZipLimits(): ZipImportLimits {
  if (typeof navigator === 'undefined') return {};
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof memory === 'number' && memory <= 2) {
    return {
      maxArchiveBytes: 24 * 1024 * 1024,
      maxEntries: 128,
      maxSingleEntryBytes: 16 * 1024 * 1024,
      maxTotalBytes: 32 * 1024 * 1024,
      maxCompressionRatio: ZIP_IMPORT_LIMITS.maxCompressionRatio,
    };
  }
  return {};
}

const baseButton = 'min-h-10 rounded-lg border px-3 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed';
const secondaryButton = baseButton + ' border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800';

export function AssetWorkshopPanel({ active }: AssetWorkshopPanelProps) {
  const [assets, setAssets] = useState<WorkshopAsset[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());
  const [selectedModelPath, setSelectedModelPath] = useState('');
  const [archiveName, setArchiveName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [projectReport, setProjectReport] = useState<ProjectAnalysisReport | null>(null);
  const [isoReport, setIsoReport] = useState<Iso9660Report | null>(null);
  const [isoFileName, setIsoFileName] = useState('');
  const [isoSourceFile, setIsoSourceFile] = useState<File | null>(null);
  const [isoSelectedPaths, setIsoSelectedPaths] = useState<Set<string>>(() => new Set());
  const [isoOwnershipConfirmed, setIsoOwnershipConfirmed] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [triangleCount, setTriangleCount] = useState(0);
  const [animationCount, setAnimationCount] = useState(0);
  const [meshStats, setMeshStats] = useState({ meshCount: 0, vertexCount: 0, materialCount: 0 });
  const [modelDimensions, setModelDimensions] = useState<[number, number, number] | null>(null);
  const [objectUrl, setObjectUrl] = useState('');
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const selectedAsset = useMemo(
    () => assets.find((asset) => asset.path === selectedModelPath) ?? null,
    [assets, selectedModelPath]
  );
  const selectedModel = selectedAsset?.category === '3D' ? selectedAsset : null;
  const selectedMedia = selectedAsset && (selectedAsset.category === 'Image' || selectedAsset.category === 'Audio')
    ? selectedAsset
    : null;
  const selectedCount = selectedPaths.size;
  const selectedBytes = assets.reduce(
    (sum, asset) => selectedPaths.has(asset.path) ? sum + asset.bytes.byteLength : sum,
    0
  );
  const displayLimits = getDeviceZipLimits();
  const isoExtractionLimits = {
    maxFiles: Math.min(ISO9660_EXTRACTION_LIMITS.maxFiles, displayLimits.maxEntries ?? ISO9660_EXTRACTION_LIMITS.maxFiles),
    maxSingleFileBytes: Math.min(ISO9660_EXTRACTION_LIMITS.maxSingleFileBytes, displayLimits.maxSingleEntryBytes ?? ISO9660_EXTRACTION_LIMITS.maxSingleFileBytes),
    maxTotalBytes: Math.min(ISO9660_EXTRACTION_LIMITS.maxTotalBytes, displayLimits.maxTotalBytes ?? ISO9660_EXTRACTION_LIMITS.maxTotalBytes),
  };
  const isoSelectedBytes = isoReport
    ? isoReport.files.reduce((sum, entry) => isoSelectedPaths.has(entry.path) ? sum + entry.byteLength : sum, 0)
    : 0;

  useEffect(() => {
    if (!active || !selectedMedia) {
      setObjectUrl('');
      return;
    }
    const blob = new Blob([selectedMedia.bytes.slice().buffer as ArrayBuffer], { type: selectedMedia.mime });
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [active, selectedMedia]);

  useEffect(() => {
    if (!active || !selectedModel || !viewportRef.current) return;
    const host = viewportRef.current;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let model: StandardizedGlbModel | null = null;
    let disposed = false;
    let contextLost = false;
    let resizeObserver: ResizeObserver | null = null;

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
      setPreviewError('Konteks WebGL terputus. Pilih ulang model untuk membuat preview baru.');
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
      setPreviewError('WebGL tidak tersedia pada browser atau perangkat ini.');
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
        setModelDimensions(null);
        model = await loadStandardizedGlbFromBytes(selectedModel.bytes, {
          targetHeight: 2,
          castShadow: false,
        });
        if (disposed) {
          model.dispose();
          model = null;
          return;
        }
        scene.add(model.group);
        const box = new THREE.Box3().setFromObject(model.group);
        const sphere = new THREE.Sphere();
        box.getBoundingSphere(sphere);
        const radius = Math.max(0.25, sphere.radius);
        const center = sphere.center;
        const dimensions = box.getSize(new THREE.Vector3());
        setModelDimensions([dimensions.x, dimensions.y, dimensions.z]);
        let meshCount = 0;
        let vertexCount = 0;
        const uniqueMaterials = new Set<THREE.Material>();
        model.group.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshCount++;
          vertexCount += mesh.geometry.getAttribute('position')?.count ?? 0;
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const material of materials) uniqueMaterials.add(material);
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
        setTriangleCount(model.triangleCount);
        setAnimationCount(model.animations.length);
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
      if (model) {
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
  }, [active, selectedModel?.path, selectedModel?.bytes]);

  const onUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setError('Pilih arsip .zip. Format yang didukung: ZIP standar single-disk, tanpa ZIP64 atau enkripsi.');
      return;
    }
    const limits = getDeviceZipLimits();
    const archiveLimit = limits.maxArchiveBytes ?? ZIP_IMPORT_LIMITS.maxArchiveBytes;
    if (file.size < 22 || file.size > archiveLimit) {
      setError('Ukuran ZIP harus antara 22 B dan ' + formatBytes(archiveLimit) + ' pada perangkat ini.');
      return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const imported = await parseZipArchive(bytes, limits);
      try {
        setProjectReport(await analyzeGameProject(imported));
      } catch {
        setProjectReport(null);
      }
      setIsoReport(null);
      setIsoFileName('');
      setIsoSourceFile(null);
      setIsoSelectedPaths(new Set());
      setIsoOwnershipConfirmed(false);
      const accepted: WorkshopAsset[] = [];
      let blockedCount = 0;
      for (const asset of imported) {
        const ext = getExtension(asset.path);
        if (BLOCKED_EXTENSIONS.has(ext)) {
          blockedCount++;
          continue;
        }
        accepted.push({ ...asset, ...classifyAsset(asset.path, asset.bytes) });
      }
      if (accepted.length === 0) {
        setError('Arsip valid, tetapi tidak berisi aset yang dapat ditambahkan ke Asset Workshop.');
        return;
      }
      setAssets(accepted);
      setArchiveName(file.name);
      setSelectedPaths(new Set(accepted.map((asset) => asset.path)));
      const firstModel = accepted.find((asset) => asset.category === '3D');
      setSelectedModelPath(firstModel?.path ?? '');
      setPreviewError('');
      setTriangleCount(0);
      setAnimationCount(0);
      const total = accepted.reduce((sum, asset) => sum + asset.bytes.byteLength, 0);
      setNotice(
        accepted.length + ' aset dimuat (' + formatBytes(total) + '). ' +
        (blockedCount > 0 ? blockedCount + ' file executable/active content diabaikan.' : 'File non-aset tidak dieksekusi.')
      );
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ZIP_IMPORT_FAILED';
      setError('Import dibatalkan: ' + message.slice(0, 180) + '. Tidak ada aset yang diganti.');
    } finally {
      setBusy(false);
    }
  };

  const onIsoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    if (!file.name.toLowerCase().endsWith('.iso')) {
      setError('Pilih file .iso. Format yang didukung saat ini adalah ISO-9660/ECMA-119 standar.');
      return;
    }
    if (file.size < 17 * 2048 || file.size > 64 * 1024 * 1024 * 1024) {
      setError('Ukuran ISO berada di luar rentang inspeksi yang didukung.');
      return;
    }
    setBusy(true);
    try {
      const report = await analyzeIso9660(file);
      setIsoReport(report);
      setIsoFileName(file.name);
      setIsoSourceFile(file);
      setIsoSelectedPaths(new Set());
      setIsoOwnershipConfirmed(false);
      setNotice('Struktur ISO berhasil dianalisis. Pilih file yang ingin diekstrak setelah mengonfirmasi hak penggunaan.');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ISO_ANALYSIS_FAILED';
      setError('Analisis ISO dibatalkan: ' + message.slice(0, 180));
    } finally {
      setBusy(false);
    }
  };

  const toggleIsoSelected = (path: string, checked: boolean) => {
    if (!isoReport) return;
    const next = new Set(isoSelectedPaths);
    if (checked) {
      const entry = isoReport.files.find((candidate) => candidate.path === path);
      if (!entry || entry.isDirectory || entry.multiExtent || entry.byteLength > isoExtractionLimits.maxSingleFileBytes) return;
      if (!next.has(path) && next.size >= isoExtractionLimits.maxFiles) {
        setError('Batas pilihan ISO perangkat ini adalah ' + isoExtractionLimits.maxFiles + ' file.');
        return;
      }
      const currentBytes = isoReport.files.reduce((sum, candidate) => next.has(candidate.path) ? sum + candidate.byteLength : sum, 0);
      if (currentBytes + entry.byteLength > isoExtractionLimits.maxTotalBytes) {
        setError('Batas total ekstraksi ISO perangkat ini adalah ' + formatBytes(isoExtractionLimits.maxTotalBytes) + '.');
        return;
      }
      next.add(path);
    } else {
      next.delete(path);
    }
    setError('');
    setIsoSelectedPaths(next);
  };

  const downloadIsoSelected = async () => {
    if (!isoSourceFile || !isoReport || !isoOwnershipConfirmed) return;
    setError('');
    setBusy(true);
    try {
      const selected = await extractIso9660Files(isoSourceFile, isoReport, [...isoSelectedPaths], isoExtractionLimits);
      const archive = createZipArchive(selected, isoExtractionLimits.maxTotalBytes);
      triggerBlobDownload('mungil-iso-extracted-files.zip', archive.buffer as ArrayBuffer, 'application/zip');
      setNotice(selected.length + ' file ISO diekspor secara lokal ke ZIP (' + formatBytes(archive.byteLength) + ').');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ISO9660_EXTRACTION_FAILED';
      setError('Ekstraksi ISO dibatalkan: ' + message.slice(0, 180));
    } finally {
      setBusy(false);
    }
  };

  const downloadJsonReport = (filename: string, value: unknown) => {
    const bytes = new TextEncoder().encode(JSON.stringify(value, null, 2));
    triggerBlobDownload(filename, bytes.buffer as ArrayBuffer, 'application/json');
  };

  const toggleSelected = (path: string, checked: boolean) => {
    setSelectedPaths((current) => {
      const next = new Set(current);
      if (checked) next.add(path);
      else next.delete(path);
      return next;
    });
  };

  const downloadSelected = () => {
    setError('');
    try {
      const selected = assets.filter((asset) => selectedPaths.has(asset.path));
      if (selected.length === 0) {
        setError('Pilih minimal satu aset untuk diunduh.');
        return;
      }
      const archive = createZipArchive(
        selected.map((asset) => ({ path: asset.path, bytes: asset.bytes })),
        displayLimits.maxTotalBytes ?? ZIP_IMPORT_LIMITS.maxTotalBytes
      );
      triggerBlobDownload('mungil-game-assets.zip', archive.buffer as ArrayBuffer, 'application/zip');
      setNotice(selected.length + ' aset disiapkan sebagai ZIP (' + formatBytes(archive.byteLength) + ').');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ZIP_EXPORT_FAILED';
      setError('Export gagal: ' + message.slice(0, 160));
    }
  };

  const downloadOne = (asset: WorkshopAsset) => {
    const filename = asset.path.slice(asset.path.lastIndexOf('/') + 1).replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 100) || 'asset.bin';
    triggerBlobDownload(filename, asset.bytes.slice().buffer as ArrayBuffer, asset.mime);
  };

  return (
    <section className={active ? 'h-full min-h-0 overflow-y-auto bg-[#080c14] p-3 text-slate-100 sm:p-5' : 'hidden'} aria-label="Asset Workshop">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-amber-300">
              <Layers3 className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-[0.18em]">MungilEngine</span>
            </div>
            <h1 className="mt-1 text-xl font-bold text-white sm:text-2xl">Asset Workshop</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">Impor aset game dari ZIP, periksa model GLB, lalu unduh aset yang dipilih.</p>
          </div>
          <label className={baseButton + ' cursor-pointer border-amber-400/60 bg-amber-400 text-slate-950 hover:bg-amber-300'}>
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {busy ? 'Memeriksa ZIP…' : 'Upload ZIP'}
            <input className="sr-only" type="file" accept=".zip,application/zip" disabled={busy} onChange={onUpload} />
          </label>
          <label className={secondaryButton + ' cursor-pointer'}>
            <FileText className="h-4 w-4" />
            Upload ISO (inspeksi)
            <input className="sr-only" type="file" accept=".iso,application/x-iso9660-image,application/octet-stream" disabled={busy} onChange={onIsoUpload} />
          </label>
        </header>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="text-xs text-slate-400">Aset dimuat</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{assets.length}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="text-xs text-slate-400">Dipilih untuk export</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{selectedCount} <span className="text-sm font-normal text-slate-500">· {formatBytes(selectedBytes)}</span></div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="text-xs text-slate-400">Arsip sumber</div>
            <div className="mt-1 truncate text-sm font-semibold">{archiveName || 'Belum ada ZIP'}</div>
          </div>
        </div>

        {projectReport && (
          <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 sm:p-4" aria-label="Analisis project game">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-100">Project analyzer · {projectReport.engine.toUpperCase()}</div>
                <div className="mt-1 text-xs text-slate-400">{projectReport.projectName} · {projectReport.engineVersion || 'versi belum terdeteksi'} · confidence {projectReport.confidence}</div>
              </div>
              <button type="button" className={secondaryButton} onClick={() => downloadJsonReport('mungil-project-analysis.json', projectReport)}>
                <Download className="h-4 w-4" /> Download report
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-950/70 p-2"><div className="text-[11px] text-slate-500">File</div><div className="text-lg font-semibold tabular-nums">{projectReport.fileCount}</div></div>
              <div className="rounded-lg bg-slate-950/70 p-2"><div className="text-[11px] text-slate-500">Scene / level</div><div className="text-lg font-semibold tabular-nums">{projectReport.scenes.length}</div></div>
              <div className="rounded-lg bg-slate-950/70 p-2"><div className="text-[11px] text-slate-500">Dependency</div><div className="text-lg font-semibold tabular-nums">{projectReport.dependencies.length}</div></div>
              <div className="rounded-lg bg-slate-950/70 p-2"><div className="text-[11px] text-slate-500">Missing reference</div><div className="text-lg font-semibold tabular-nums">{projectReport.missingReferences.length}</div></div>
            </div>
            {projectReport.scenes.length > 0 && <div className="mt-3 text-xs text-slate-300"><span className="font-semibold text-slate-100">Scene:</span> {projectReport.scenes.slice(0, 8).join(' · ')}{projectReport.scenes.length > 8 ? ' …' : ''}</div>}
            <details className="mt-3 rounded-lg bg-slate-950/70 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-slate-200">Dependency map, unsupported files and suggested asset targets</summary>
              <div className="mt-2 space-y-2 text-xs text-slate-400">
                {projectReport.dependencies.slice(0, 24).map((edge, index) => <div key={edge.sourcePath + ':' + edge.targetPath + ':' + index} className="break-all"><span className={edge.resolved ? 'text-emerald-300' : 'text-amber-300'}>{edge.resolved ? 'Resolved' : 'Missing'}</span> · {edge.sourcePath} → {edge.targetPath}</div>)}
                {projectReport.missingReferences.length > 0 && <div className="text-amber-200">Missing: {projectReport.missingReferences.slice(0, 24).join(', ')}</div>}
                {projectReport.unsupportedFiles.length > 0 && <div>Opaque / unsupported: {projectReport.unsupportedFiles.slice(0, 24).join(', ')}</div>}
                <div className="border-t border-slate-800 pt-2 text-slate-300">Saran pemetaan (tidak diterapkan otomatis):</div>
                {projectReport.assets.slice(0, 32).map((asset) => <div key={asset.path} className="break-all">{asset.path} → {asset.suggestedTarget} <span className="text-slate-600">· suggested-only</span></div>)}
                {projectReport.warnings.map((warning) => <div key={warning} className="text-amber-300">{warning}</div>)}
              </div>
            </details>
            <p className="mt-2 text-[11px] text-slate-500">Analisis hanya-baca. Scene, hierarki, transform, material, animation ID, input, metadata gameplay, dan prompt sumber tidak ditulis ulang. Mapping baru memerlukan review dan persetujuan user.</p>
          </section>
        )}

        {isoReport && (
          <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 sm:p-4" aria-label="Analisis ISO-9660">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-100">ISO / optical media analyzer</div>
                <div className="mt-1 text-xs text-slate-400">{isoFileName} · {isoReport.format} · volume {isoReport.volumeIdentifier || '(tanpa nama)'}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={secondaryButton} onClick={() => downloadJsonReport('mungil-iso9660-analysis.json', isoReport)}><Download className="h-4 w-4" /> Download report</button>
                <button type="button" className={baseButton + ' border-emerald-500/40 bg-emerald-500/15 text-emerald-200'} disabled={!isoOwnershipConfirmed || isoSelectedPaths.size === 0 || busy} onClick={() => void downloadIsoSelected()}><Download className="h-4 w-4" /> Extract selected ZIP ({isoSelectedPaths.size})</button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-950/70 p-2"><div className="text-[11px] text-slate-500">Sector</div><div className="text-lg font-semibold">2,048 B</div></div>
              <div className="rounded-lg bg-slate-950/70 p-2"><div className="text-[11px] text-slate-500">Volume sectors</div><div className="text-lg font-semibold tabular-nums">{isoReport.volumeSectors.toLocaleString('id-ID')}</div></div>
              <div className="rounded-lg bg-slate-950/70 p-2"><div className="text-[11px] text-slate-500">Directory entries</div><div className="text-lg font-semibold tabular-nums">{isoReport.files.length}</div></div>
            </div>
            <details className="mt-3 rounded-lg bg-slate-950/70 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-slate-200">Pilih file untuk ekstraksi terbatas ({isoReport.files.filter((entry) => !entry.isDirectory && !entry.multiExtent).length})</summary>
              <div className="mt-2 max-h-60 space-y-1 overflow-y-auto text-xs text-slate-400">
                {isoReport.files.slice(0, 256).map((entry) => <label key={entry.path} className="flex items-start gap-2 break-all py-1">
                  <input type="checkbox" className="mt-0.5 accent-emerald-400" checked={isoSelectedPaths.has(entry.path)} disabled={entry.isDirectory || entry.multiExtent || entry.byteLength > isoExtractionLimits.maxSingleFileBytes || busy} onChange={(event) => toggleIsoSelected(entry.path, event.currentTarget.checked)} />
                  <span>{entry.isDirectory ? '[DIR] ' : ''}{entry.path} · {entry.byteLength.toLocaleString('id-ID')} B · offset {entry.byteOffset.toLocaleString('id-ID')}{entry.multiExtent ? ' · multi-extent unsupported' : ''}</span>
                </label>)}
                {isoReport.files.length > 256 && <div className="text-amber-300">UI menampilkan 256 entri pertama; laporan JSON memuat seluruh daftar yang terdeteksi.</div>}
              </div>
              <label className="mt-3 flex items-start gap-2 text-xs text-slate-300">
                <input type="checkbox" className="mt-0.5 accent-emerald-400" checked={isoOwnershipConfirmed} onChange={(event) => setIsoOwnershipConfirmed(event.currentTarget.checked)} />
                Saya memiliki image ini atau berwenang mengekstrak kontennya, dan memahami batas lisensi/ketentuan distribusinya.
              </label>
              <p className="mt-2 text-[11px] text-slate-500">Batas ekstraksi perangkat ini: {isoExtractionLimits.maxFiles} file, {formatBytes(isoExtractionLimits.maxSingleFileBytes)} per file, {formatBytes(isoExtractionLimits.maxTotalBytes)} total. Terpilih {formatBytes(isoSelectedBytes)}. File multi-extent tidak didukung.</p>
            </details>
            {isoReport.warnings.map((warning) => <div key={warning} className="mt-2 text-xs text-amber-300">{warning}</div>)}
            <p className="mt-2 text-[11px] text-slate-500">Metadata dan ekstraksi file pilihan berjalan lokal. Tidak menjalankan emulator/binary, menangani key, melewati DRM/copy protection, atau merekonstruksi ROM komersial terproteksi.</p>
          </section>
        )}

        <div className="grid min-h-[380px] gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
          <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 p-3">
              <div className="flex items-center gap-2 text-sm font-bold"><FolderOpen className="h-4 w-4 text-amber-300" /> File aset</div>
              <div className="flex flex-wrap gap-2">
                <button className={secondaryButton} type="button" disabled={!assets.length} onClick={() => setSelectedPaths(new Set(assets.map((asset) => asset.path)))}>Pilih semua</button>
                <button className={secondaryButton} type="button" disabled={!assets.length} onClick={() => setSelectedPaths(new Set())}>Hapus pilihan</button>
                <button className={baseButton + ' border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'} type="button" disabled={selectedCount === 0 || busy} onClick={downloadSelected}>
                  <Download className="h-4 w-4" /> Download ZIP
                </button>
              </div>
            </div>
            {assets.length === 0 ? (
              <div className="flex min-h-[250px] flex-1 flex-col items-center justify-center p-6 text-center">
                <Archive className="h-10 w-10 text-slate-600" />
                <div className="mt-3 text-sm font-semibold text-slate-300">Belum ada aset</div>
                <p className="mt-1 max-w-sm text-xs text-slate-500">Upload ZIP berisi GLB, gambar, audio, mesh, material, atau metadata game.</p>
              </div>
            ) : (
              <div className="max-h-[540px] divide-y divide-slate-800/80 overflow-y-auto">
                {assets.map((asset) => {
                  const Icon = asset.category === '3D' ? Layers3 : asset.category === 'Image' ? FileImage : asset.category === 'Audio' ? FileAudio : FileText;
                  const isPreview = selectedModelPath === asset.path;
                  return (
                    <div key={asset.path} className={'flex items-center gap-3 px-3 py-2.5 ' + (isPreview ? 'bg-amber-500/10' : '')}>
                      <input
                        aria-label={'Pilih ' + asset.path}
                        type="checkbox"
                        checked={selectedPaths.has(asset.path)}
                        onChange={(event) => toggleSelected(asset.path, event.currentTarget.checked)}
                        className="h-4 w-4 shrink-0 accent-amber-400"
                      />
                      <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => setSelectedModelPath(asset.path)}
                        title={asset.path}
                      >
                        <span className="block truncate text-sm font-medium text-slate-100">{asset.path}</span>
                        <span className="text-[11px] text-slate-500">{asset.category} · {formatBytes(asset.bytes.byteLength)}</span>
                      </button>
                      <button className="rounded-md p-2 text-slate-400 hover:bg-slate-800 hover:text-white" title="Download file" type="button" onClick={() => downloadOne(asset)}>
                        <Download className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-col gap-3">
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
                <div className="flex items-center gap-2 text-sm font-bold"><Layers3 className="h-4 w-4 text-amber-300" /> 3D Preview</div>
                <span className="text-[11px] text-slate-500">On-demand render</span>
              </div>
              {selectedModel ? (
                <>
                  <div ref={viewportRef} className="h-[300px] min-h-[240px] w-full touch-pan-y sm:h-[360px]" />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-800 px-3 py-2 text-xs text-slate-400">
                    <span>{formatBytes(selectedModel.bytes.byteLength)}</span>
                    <span>{meshStats.meshCount.toLocaleString('id-ID')} mesh</span>
                    <span>{meshStats.vertexCount.toLocaleString('id-ID')} vertex</span>
                    <span>{triangleCount.toLocaleString('id-ID')} tris</span>
                    <span>{meshStats.materialCount} material</span>
                    <span>{animationCount} animasi</span>
                    {modelDimensions && <span>{modelDimensions.map((value) => value.toFixed(2)).join(' × ')} unit</span>}
                    <button type="button" className="ml-auto inline-flex items-center gap-1 text-slate-300 hover:text-white" onClick={() => setSelectedModelPath('')}>
                      <RotateCcw className="h-3.5 w-3.5" /> Tutup preview
                    </button>
                  </div>
                </>
              ) : selectedMedia && objectUrl ? (
                <div className="flex min-h-[300px] items-center justify-center bg-slate-950 p-4">
                  {selectedMedia.category === 'Image' ? (
                    <img src={objectUrl} alt={selectedMedia.path} className="max-h-[320px] max-w-full object-contain" />
                  ) : (
                    <div className="w-full max-w-sm">
                      <div className="mb-3 text-sm font-medium">{selectedMedia.path}</div>
                      <audio className="w-full" controls preload="none" src={objectUrl} />
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex min-h-[300px] flex-col items-center justify-center p-6 text-center text-sm text-slate-500">
                  <Layers3 className="h-8 w-8 text-slate-700" />
                  <span className="mt-2">Pilih file GLB, gambar, atau audio untuk preview.</span>
                </div>
              )}
              {previewError && (
                <div className="border-t border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{previewError}</div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Import guard</div>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                ZIP maks {formatBytes(displayLimits.maxArchiveBytes ?? ZIP_IMPORT_LIMITS.maxArchiveBytes)}, {displayLimits.maxEntries ?? ZIP_IMPORT_LIMITS.maxEntries} entry, {formatBytes(displayLimits.maxSingleEntryBytes ?? ZIP_IMPORT_LIMITS.maxSingleEntryBytes)} per file, {formatBytes(displayLimits.maxTotalBytes ?? ZIP_IMPORT_LIMITS.maxTotalBytes)} hasil ekstrak, rasio maksimum 120:1. Path traversal, duplikat, symlink, enkripsi, CRC rusak, ZIP64, dan format kompresi lain ditolak.
              </p>
              <p className="mt-2 text-xs text-slate-500">GLB diverifikasi lagi oleh preflight glTF engine sebelum diparse. File script/binary executable tidak ditampilkan atau diekspor.</p>
            </div>
          </div>
        </div>

        {(error || notice) && (
          <div role={error ? 'alert' : 'status'} className={'flex items-start gap-2 rounded-lg border p-3 text-xs ' + (error ? 'border-rose-500/30 bg-rose-950/30 text-rose-200' : 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200')}>
            {error ? <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{error || notice}</span>
          </div>
        )}
        <p className="text-[11px] text-slate-600">Import berlangsung lokal di browser. Arsip tidak dikirim ke backend. Preview model hanya berjalan saat tab aktif dan dirender ulang saat interaksi atau ukuran viewport berubah.</p>
      </div>
    </section>
  );
}

function disposeSceneExtras(scene: THREE.Scene): void {
  for (const child of [...scene.children]) {
    if ((child as THREE.Light).isLight) scene.remove(child);
  }
}
