import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { preflightGltf, type GltfPreflightReport } from './gltfPreflight';
import { clamp } from './runtime/core';
import { parseSvgDimsAndCheckSafe } from './storage';

export interface StandardizedGlbModel {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  triangleCount: number;
  preflight: GltfPreflightReport;
  dispose: () => void;
}

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'specularMap',
  'lightMap',
  'envMap',
  'displacementMap',
  'gradientMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'specularIntensityMap',
  'specularColorMap',
  'anisotropyMap',
] as const;

/**
 * Safely disposes all geometries, materials, and texture maps inside a Three.js subtree.
 */
export function disposeThreeTree(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();
  const closedBitmaps = new Set<ImageBitmap>();

  const closeBitmap = (image: unknown) => {
    if (typeof ImageBitmap === 'undefined' || !(image instanceof ImageBitmap) || closedBitmaps.has(image)) return;
    closedBitmaps.add(image);
    image.close();
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (!mat || disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      const matRecord = mat as unknown as Record<string, unknown>;
      for (const key of MATERIAL_TEXTURE_KEYS) {
        const tex = matRecord[key];
        if (tex instanceof THREE.Texture && !disposedTex.has(tex)) {
          disposedTex.add(tex);
          const image = tex.image;
          if (Array.isArray(image)) {
            for (const item of image) closeBitmap(item);
          } else {
            closeBitmap(image);
          }
          tex.dispose();
        }
      }
      mat.dispose();
    }
  });
}

function countSceneTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry;
    if (geo.index) {
      tris += Math.floor(geo.index.count / 3);
    } else {
      const pos = geo.getAttribute('position');
      if (pos) tris += Math.floor(pos.count / 3);
    }
  });
  return tris;
}

/**
 * Parses binary .glb or embedded-buffer .gltf bytes into a normalized Three.js Group:
 * - Runs structural preflightGltf() validation first
 * - Uniformly scales model to targetHeight while centering X/Z at 0 and resting min.y at y = 0
 * - Enforces SRGBColorSpace on color/emissive maps and enables mesh shadows cleanly
 */
export async function loadStandardizedGlbFromBytes(
  bytes: Uint8Array,
  opts: { targetHeight?: number; scaleByMaxAxis?: boolean; castShadow?: boolean } = {}
): Promise<StandardizedGlbModel> {
  const preflight = preflightGltf(bytes, { requireEmbeddedResources: true });
  if (!preflight.ok) {
    const topIssue = preflight.issues[0];
    throw new Error(topIssue ? `${topIssue.code}: ${topIssue.message}` : 'GLTF_PREFLIGHT_FAILED');
  }

  const targetHeight = Math.max(0.25, opts.targetHeight ?? 1.85);
  const castShadow = opts.castShadow ?? true;
  const loader = new GLTFLoader();
  const isolatedBuffer = new Uint8Array(bytes).buffer;
  const gltf = await loader.parseAsync(isolatedBuffer, '');

  const modelScene = gltf.scene || new THREE.Group();
  modelScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const m = mat as THREE.MeshStandardMaterial;
      if (m.map && m.map.colorSpace !== THREE.SRGBColorSpace) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.needsUpdate = true;
      }
      if (m.emissiveMap && m.emissiveMap.colorSpace !== THREE.SRGBColorSpace) {
        m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        m.emissiveMap.needsUpdate = true;
      }
    }
  });

  modelScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(modelScene);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const refExtent = opts.scaleByMaxAxis
      ? Math.max(0.05, size.x, size.y, size.z)
      : size.y > 0.05
        ? size.y
        : Math.max(0.05, size.x, size.z);
    const uniformScale = targetHeight / refExtent;
    modelScene.scale.multiplyScalar(uniformScale);
    modelScene.updateMatrixWorld(true);
    box.setFromObject(modelScene);
    const center = box.getCenter(new THREE.Vector3());
    modelScene.position.x -= center.x;
    modelScene.position.z -= center.z;
    modelScene.position.y -= box.min.y;
    modelScene.updateMatrixWorld(true);
  }

  const wrapper = new THREE.Group();
  wrapper.name = 'standardized_glb_root';
  wrapper.add(modelScene);

  const triangleCount = countSceneTriangles(wrapper) || preflight.stats.estimatedTriangles;

  return {
    group: wrapper,
    animations: Array.isArray(gltf.animations) ? gltf.animations : [],
    triangleCount,
    preflight,
    dispose: () => disposeThreeTree(wrapper),
  };
}

/**
 * Decodes PNG / SVG / WEBP / JPG image bytes into an sRGB repeating Three.js Texture.
 */
export function loadTextureFromImageBytes(
  bytes: Uint8Array,
  mime: string,
  opts: { repeat?: number; anisotropy?: number } = {}
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      reject(new Error('NO_DOM_TEXTURE_LOADER'));
      return;
    }
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > 16 * 1024 * 1024) {
      reject(new Error('IMAGE_TEXTURE_SIZE_INVALID'));
      return;
    }
    const cleanMime = (mime || 'image/png').toLowerCase().split(';')[0]!.trim();
    if (cleanMime === 'image/svg+xml') {
      let svgText = '';
      try {
        svgText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        reject(new Error('INVALID_SVG_ENCODING'));
        return;
      }
      const check = parseSvgDimsAndCheckSafe(svgText);
      if (!check.safe) {
        reject(new Error(check.reason || 'SVG_UNSAFE_CONTENT'));
        return;
      }
    }
    const blob = new Blob([new Uint8Array(bytes)], { type: cleanMime || 'image/png' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0 || img.naturalWidth > 4096 || img.naturalHeight > 4096) {
        reject(new Error('IMAGE_TEXTURE_DIMENSIONS_OUT_OF_RANGE'));
        return;
      }
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      const rep = opts.repeat ?? 1;
      tex.repeat.set(rep, rep);
      if (typeof opts.anisotropy === 'number' && opts.anisotropy > 0) {
        tex.anisotropy = opts.anisotropy;
      }
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('IMAGE_TEXTURE_DECODE_FAILED'));
    };
    img.src = url;
  });
}

export function createContactShadowTexture(opacity = 0.5): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const clampedOpacity = clamp(opacity, 0, 1);
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, `rgba(0, 0, 0, ${clampedOpacity})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

