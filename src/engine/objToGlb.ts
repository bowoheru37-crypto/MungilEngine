import { clampFinite } from './runtime/core.ts';
import type { Mesh, Object3D } from 'three';
import { parseObjMesh } from './gltfPreflight.ts';

const MAX_OBJ_VERTICES = 200_000;
const MAX_OBJ_TRIANGLES = 400_000;
const MAX_COMPANION_TEXT_BYTES = 1024 * 1024;
const MAX_TEXTURE_BYTES = 8 * 1024 * 1024;

export interface ObjToGlbOptions {
  companions?: ReadonlyMap<string, Uint8Array>;
}

interface ParsedMtlMaterial {
  name: string;
  baseColorFactor: [number, number, number, number];
  metallicFactor: number;
  roughnessFactor: number;
  doubleSided: boolean;
  alphaMode?: 'BLEND';
  mapKdPath?: string;
}

interface ObjFaceCorner {
  vIdx: number;
  vtIdx: number;
}

interface ObjFaceTri {
  material: string;
  corners: [ObjFaceCorner, ObjFaceCorner, ObjFaceCorner];
}

function align4(value: number): number {
  return (value + 3) & ~3;
}

function accumulateTriangleNormals(
  normals: Float32Array,
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
): void {
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const ia = indices[i]!;
    const ib = indices[i + 1]!;
    const ic = indices[i + 2]!;
    const ax = positions[ia * 3]!, ay = positions[ia * 3 + 1]!, az = positions[ia * 3 + 2]!;
    const bx = positions[ib * 3]!, by = positions[ib * 3 + 1]!, bz = positions[ib * 3 + 2]!;
    const cx = positions[ic * 3]!, cy = positions[ic * 3 + 1]!, cz = positions[ic * 3 + 2]!;
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normals[ia * 3] += nx;
    normals[ia * 3 + 1] += ny;
    normals[ia * 3 + 2] += nz;
    normals[ib * 3] += nx;
    normals[ib * 3 + 1] += ny;
    normals[ib * 3 + 2] += nz;
    normals[ic * 3] += nx;
    normals[ic * 3 + 1] += ny;
    normals[ic * 3 + 2] += nz;
  }
}

function normalizeVertexNormals(normals: Float32Array, vertexCount: number): void {
  for (let i = 0; i < vertexCount; i++) {
    const offset = i * 3;
    const length = Math.hypot(normals[offset]!, normals[offset + 1]!, normals[offset + 2]!);
    if (length > 1e-8) {
      normals[offset] /= length;
      normals[offset + 1] /= length;
      normals[offset + 2] /= length;
    } else {
      normals[offset + 1] = 1;
    }
  }
}

function encodeGlb(json: Record<string, unknown>, binary: Uint8Array): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = align4(jsonBytes.byteLength);
  const binLength = align4(binary.byteLength);
  const total = 12 + 8 + jsonLength + 8 + binLength;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set([0x67, 0x6c, 0x54, 0x46], 0);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jsonLength);
  out.set(jsonBytes, 20);
  const binHeader = 20 + jsonLength;
  view.setUint32(binHeader, binLength, true);
  view.setUint32(binHeader + 4, 0x004e4942, true);
  out.set(binary, binHeader + 8);
  return out;
}

function normalizeLookupPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').trim();
}

function resolveCompanionBytes(
  companions: ReadonlyMap<string, Uint8Array> | undefined,
  sourceName: string,
  refPath: string
): { path: string; bytes: Uint8Array } | null {
  if (!companions || companions.size === 0 || !refPath) return null;
  const cleanRef = normalizeLookupPath(refPath);
  if (!cleanRef || cleanRef.includes('..') || cleanRef.includes(':')) return null;

  const dirIdx = normalizeLookupPath(sourceName).lastIndexOf('/');
  const baseDir = dirIdx >= 0 ? normalizeLookupPath(sourceName).slice(0, dirIdx + 1) : '';
  const candidates = baseDir ? [`${baseDir}${cleanRef}`, cleanRef] : [cleanRef];

  for (const candidate of candidates) {
    const exact = companions.get(candidate);
    if (exact) return { path: candidate, bytes: exact };
  }

  const refLower = cleanRef.toLowerCase();
  const baseNameLower = refLower.slice(refLower.lastIndexOf('/') + 1);
  for (const [key, bytes] of companions) {
    const normKey = normalizeLookupPath(key).toLowerCase();
    if (normKey === refLower || normKey.endsWith(`/${refLower}`)) {
      return { path: key, bytes };
    }
  }
  for (const [key, bytes] of companions) {
    const normKey = normalizeLookupPath(key).toLowerCase();
    const keyBase = normKey.slice(normKey.lastIndexOf('/') + 1);
    if (keyBase === baseNameLower) {
      return { path: key, bytes };
    }
  }
  return null;
}

function detectImageMime(path: string, bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.byteLength < 8 || bytes.byteLength > MAX_TEXTURE_BYTES) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  const lower = path.toLowerCase();
  if (lower.endsWith('.png') && bytes.byteLength >= 8) return 'image/png';
  if ((lower.endsWith('.jpg') || lower.endsWith('.jpeg')) && bytes.byteLength >= 3) return 'image/jpeg';
  return null;
}

function parseMtlFile(mtlBytes: Uint8Array, outMap: Map<string, ParsedMtlMaterial>): void {
  if (mtlBytes.byteLength === 0 || mtlBytes.byteLength > MAX_COMPANION_TEXT_BYTES) return;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: false }).decode(mtlBytes);
  } catch {
    return;
  }
  let current: ParsedMtlMaterial | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const spaceIdx = line.search(/\s/);
    const cmd = (spaceIdx < 0 ? line : line.slice(0, spaceIdx)).toLowerCase();
    const rest = spaceIdx < 0 ? '' : line.slice(spaceIdx + 1).trim();
    if (cmd === 'newmtl' && rest) {
      current = {
        name: rest,
        baseColorFactor: [0.85, 0.85, 0.85, 1],
        metallicFactor: 0.05,
        roughnessFactor: 0.65,
        doubleSided: false,
      };
      outMap.set(rest, current);
      continue;
    }
    if (!current || !rest) continue;
    if (cmd === 'kd') {
      const [r, g, b] = rest.split(/\s+/).map(Number);
      current.baseColorFactor[0] = clampFinite(r ?? 0.85, 0, 1, 0.85);
      current.baseColorFactor[1] = clampFinite(g ?? 0.85, 0, 1, 0.85);
      current.baseColorFactor[2] = clampFinite(b ?? 0.85, 0, 1, 0.85);
    } else if (cmd === 'd') {
      const alpha = clampFinite(Number(rest.split(/\s+/)[0]), 0, 1, 1);
      current.baseColorFactor[3] = alpha;
      if (alpha < 0.999) {
        current.alphaMode = 'BLEND';
        current.doubleSided = true;
      }
    } else if (cmd === 'tr') {
      const transparency = clampFinite(Number(rest.split(/\s+/)[0]), 0, 1, 0);
      const alpha = clampFinite(1 - transparency, 0, 1, 1);
      current.baseColorFactor[3] = alpha;
      if (alpha < 0.999) {
        current.alphaMode = 'BLEND';
        current.doubleSided = true;
      }
    } else if (cmd === 'ns') {
      const ns = Number(rest.split(/\s+/)[0]);
      if (Number.isFinite(ns) && ns >= 0) {
        current.roughnessFactor = clampFinite(1 - Math.sqrt(Math.min(1000, ns)) / 32, 0, 1, 0.65);
      }
    } else if (cmd === 'map_kd') {
      // Handle optional flags like -bm 1.0 tex.png -> take last token or remainder if simple filename
      const tokens = rest.split(/\s+/);
      const mapPath = tokens[tokens.length - 1] ?? rest;
      if (mapPath && !mapPath.startsWith('-')) {
        current.mapKdPath = mapPath;
      }
    }
  }
}

function parseRichObjWithMaterials(
  source: string,
  sourceName: string,
  companions: ReadonlyMap<string, Uint8Array>
): {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  hasUvs: boolean;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  groups: Array<{ materialName: string; indices: Uint32Array }>;
  materials: Map<string, ParsedMtlMaterial>;
  mtlBasePath: string;
} | null {
  const hasMtlDirective = /^\s*(?:mtllib|usemtl|vt)\s+/m.test(source);
  if (!hasMtlDirective) return null;

  const rawPos: number[] = [];
  const rawUvs: number[] = [];
  const mtlLibs: string[] = [];
  const faces: ObjFaceTri[] = [];
  let activeMat = 'default';

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      if (rawPos.length >= MAX_OBJ_VERTICES * 3) throw new Error('OBJ_COMPLEXITY_LIMIT');
      const parts = line.split(/\s+/);
      const x = Number(parts[1] ?? 0);
      const y = Number(parts[2] ?? 0);
      const z = Number(parts[3] ?? 0);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        rawPos.push(x, y, z);
      }
    } else if (line.startsWith('vt ')) {
      const parts = line.split(/\s+/);
      const u = Number(parts[1] ?? 0);
      const v = Number(parts[2] ?? 0);
      rawUvs.push(Number.isFinite(u) ? u : 0, Number.isFinite(v) ? 1 - v : 0);
    } else if (line.toLowerCase().startsWith('mtllib ')) {
      const lib = line.slice(7).trim();
      if (lib) mtlLibs.push(lib);
    } else if (line.toLowerCase().startsWith('usemtl ')) {
      activeMat = line.slice(7).trim() || 'default';
    } else if (line.startsWith('f ')) {
      const parts = line.split(/\s+/).slice(1);
      const vTotal = rawPos.length / 3;
      const vtTotal = rawUvs.length / 2;
      const corners: ObjFaceCorner[] = [];
      for (const token of parts) {
        const segs = token.split('/');
        const rawV = parseInt(segs[0] ?? '', 10);
        if (!Number.isFinite(rawV) || rawV === 0) continue;
        const vIdx = rawV > 0 ? rawV - 1 : vTotal + rawV;
        if (vIdx < 0 || vIdx >= vTotal) continue;
        let vtIdx = -1;
        if (segs[1]) {
          const rawVt = parseInt(segs[1], 10);
          if (Number.isFinite(rawVt) && rawVt !== 0) {
            const resolvedVt = rawVt > 0 ? rawVt - 1 : vtTotal + rawVt;
            if (resolvedVt >= 0 && resolvedVt < vtTotal) vtIdx = resolvedVt;
          }
        }
        corners.push({ vIdx, vtIdx });
      }
      for (let i = 1; i + 1 < corners.length; i++) {
        if (faces.length >= MAX_OBJ_TRIANGLES) throw new Error('OBJ_COMPLEXITY_LIMIT');
        faces.push({
          material: activeMat,
          corners: [corners[0]!, corners[i]!, corners[i + 1]!],
        });
      }
    }
  }

  if (rawPos.length < 9 || faces.length < 1) return null;

  const materials = new Map<string, ParsedMtlMaterial>();
  let mtlBasePath = sourceName;
  for (const lib of mtlLibs) {
    const resolved = resolveCompanionBytes(companions, sourceName, lib);
    if (resolved) {
      mtlBasePath = resolved.path;
      parseMtlFile(resolved.bytes, materials);
    }
  }

  // If no .mtl resolved and no UVs exist, allow falling back to fast single-mesh path
  const hasUvs = rawUvs.length >= 2;
  if (materials.size === 0 && !hasUvs) return null;

  // Deduplicate (vIdx, vtIdx) vertices while computing bounds & smooth normals
  const vertexLookup = new Map<string, number>();
  const outPos: number[] = [];
  const outUvs: number[] = [];
  const groupIndices = new Map<string, number[]>();
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const internCorner = (corner: ObjFaceCorner): number => {
    const key = `${corner.vIdx}:${corner.vtIdx}`;
    const existing = vertexLookup.get(key);
    if (existing !== undefined) return existing;
    const nextIdx = outPos.length / 3;
    if (nextIdx >= MAX_OBJ_VERTICES) throw new Error('OBJ_COMPLEXITY_LIMIT');
    const x = rawPos[corner.vIdx * 3]!;
    const y = rawPos[corner.vIdx * 3 + 1]!;
    const z = rawPos[corner.vIdx * 3 + 2]!;
    outPos.push(x, y, z);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    if (hasUvs) {
      if (corner.vtIdx >= 0) {
        outUvs.push(rawUvs[corner.vtIdx * 2]!, rawUvs[corner.vtIdx * 2 + 1]!);
      } else {
        outUvs.push(0, 0);
      }
    }
    vertexLookup.set(key, nextIdx);
    return nextIdx;
  };

  for (const tri of faces) {
    let bucket = groupIndices.get(tri.material);
    if (!bucket) {
      bucket = [];
      groupIndices.set(tri.material, bucket);
    }
    bucket.push(
      internCorner(tri.corners[0]),
      internCorner(tri.corners[1]),
      internCorner(tri.corners[2])
    );
  }

  const vertexCount = outPos.length / 3;
  const normals = new Float32Array(vertexCount * 3);
  for (const bucket of groupIndices.values()) {
    accumulateTriangleNormals(normals, outPos, bucket);
  }
  normalizeVertexNormals(normals, vertexCount);

  return {
    positions: new Float32Array(outPos),
    normals,
    uvs: new Float32Array(outUvs),
    hasUvs,
    boundsMin: [minX, minY, minZ],
    boundsMax: [maxX, maxY, maxZ],
    groups: [...groupIndices.entries()].map(([materialName, indices]) => ({
      materialName,
      indices: new Uint32Array(indices),
    })),
    materials,
    mtlBasePath,
  };
}

/**
 * Converts static Wavefront OBJ geometry to a self-contained glTF 2.0 GLB.
 * Optionally resolves .mtl materials, UV texcoords, and diffuse textures from companions.
 */
export function convertObjToGlb(
  objBytes: Uint8Array,
  sourceName = 'imported.obj',
  options?: ObjToGlbOptions
): Uint8Array {
  if (!(objBytes instanceof Uint8Array) || objBytes.byteLength === 0 || objBytes.byteLength > 16 * 1024 * 1024) {
    throw new Error('OBJ_SIZE_OUT_OF_RANGE');
  }
  const source = new TextDecoder('utf-8', { fatal: true }).decode(objBytes);
  const safeName = sourceName.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 96);

  if (options?.companions && options.companions.size > 0) {
    const rich = parseRichObjWithMaterials(source, sourceName, options.companions);
    if (rich) {
      const vertexCount = rich.positions.length / 3;
      const useUint32 = vertexCount > 65_535;
      const indexComponentType = useUint32 ? 5125 : 5123;

      const bufferChunks: Uint8Array[] = [];
      const bufferViews: Array<Record<string, unknown>> = [];
      const accessors: Array<Record<string, unknown>> = [];
      let byteOffset = 0;

      const appendView = (bytes: Uint8Array, target?: number): number => {
        const paddedLen = align4(bytes.byteLength);
        const viewIndex = bufferViews.length;
        const viewSpec: Record<string, unknown> = {
          buffer: 0,
          byteOffset,
          byteLength: bytes.byteLength,
        };
        if (target !== undefined) viewSpec.target = target;
        bufferViews.push(viewSpec);
        const slice = new Uint8Array(paddedLen);
        slice.set(bytes, 0);
        bufferChunks.push(slice);
        byteOffset += paddedLen;
        return viewIndex;
      };

      const posBytes = new Uint8Array(rich.positions.buffer, rich.positions.byteOffset, rich.positions.byteLength);
      const posView = appendView(posBytes, 34962);
      const posAcc = accessors.length;
      accessors.push({
        bufferView: posView,
        componentType: 5126,
        count: vertexCount,
        type: 'VEC3',
        min: rich.boundsMin,
        max: rich.boundsMax,
      });

      const normBytes = new Uint8Array(rich.normals.buffer, rich.normals.byteOffset, rich.normals.byteLength);
      const normView = appendView(normBytes, 34962);
      const normAcc = accessors.length;
      accessors.push({
        bufferView: normView,
        componentType: 5126,
        count: vertexCount,
        type: 'VEC3',
      });

      let uvAcc: number | null = null;
      if (rich.hasUvs) {
        const uvBytes = new Uint8Array(rich.uvs.buffer, rich.uvs.byteOffset, rich.uvs.byteLength);
        const uvView = appendView(uvBytes, 34962);
        uvAcc = accessors.length;
        accessors.push({
          bufferView: uvView,
          componentType: 5126,
          count: vertexCount,
          type: 'VEC2',
        });
      }

      const gltfImages: Array<Record<string, unknown>> = [];
      const gltfTextures: Array<Record<string, unknown>> = [];
      const imageCache = new Map<string, number>();

      const getOrEmbedTexture = (mapKdPath: string): number | null => {
        const resolved = resolveCompanionBytes(options.companions, rich.mtlBasePath, mapKdPath);
        if (!resolved) return null;
        const cached = imageCache.get(resolved.path);
        if (cached !== undefined) return cached;
        const mime = detectImageMime(resolved.path, resolved.bytes);
        if (!mime) return null;
        const imgView = appendView(resolved.bytes);
        const imgIndex = gltfImages.length;
        gltfImages.push({ bufferView: imgView, mimeType: mime, name: resolved.path.slice(0, 64) });
        const texIndex = gltfTextures.length;
        gltfTextures.push({ sampler: 0, source: imgIndex });
        imageCache.set(resolved.path, texIndex);
        return texIndex;
      };

      const gltfMaterials: Array<Record<string, unknown>> = [];
      const materialIndexMap = new Map<string, number>();
      const primitives: Array<Record<string, unknown>> = [];

      for (const group of rich.groups) {
        const idxTyped = useUint32 ? group.indices : new Uint16Array(group.indices);
        const idxBytes = new Uint8Array(idxTyped.buffer, idxTyped.byteOffset, idxTyped.byteLength);
        const idxView = appendView(idxBytes, 34963);
        const idxAcc = accessors.length;
        let maxIndex = 0;
        for (let i = 0; i < group.indices.length; i++) {
          if (group.indices[i]! > maxIndex) maxIndex = group.indices[i]!;
        }
        accessors.push({
          bufferView: idxView,
          componentType: indexComponentType,
          count: group.indices.length,
          type: 'SCALAR',
          min: [0],
          max: [maxIndex],
        });

        let matIdx = materialIndexMap.get(group.materialName);
        if (matIdx === undefined) {
          const parsedMat = rich.materials.get(group.materialName);
          const pbr: Record<string, unknown> = {
            baseColorFactor: parsedMat ? parsedMat.baseColorFactor : [0.85, 0.85, 0.85, 1],
            metallicFactor: parsedMat?.metallicFactor ?? 0.05,
            roughnessFactor: parsedMat?.roughnessFactor ?? 0.65,
          };
          if (parsedMat?.mapKdPath && rich.hasUvs) {
            const texIndex = getOrEmbedTexture(parsedMat.mapKdPath);
            if (texIndex !== null) {
              pbr.baseColorTexture = { index: texIndex };
              // Preserve texture albedo without darkening unless tinted explicitly
              if (parsedMat.baseColorFactor[0] === 0.85 && parsedMat.baseColorFactor[1] === 0.85 && parsedMat.baseColorFactor[2] === 0.85) {
                pbr.baseColorFactor = [1, 1, 1, parsedMat.baseColorFactor[3]];
              }
            }
          }
          const matSpec: Record<string, unknown> = {
            name: group.materialName.slice(0, 64),
            pbrMetallicRoughness: pbr,
          };
          if (parsedMat?.doubleSided) matSpec.doubleSided = true;
          if (parsedMat?.alphaMode) matSpec.alphaMode = parsedMat.alphaMode;
          matIdx = gltfMaterials.length;
          gltfMaterials.push(matSpec);
          materialIndexMap.set(group.materialName, matIdx);
        }

        const attributes: Record<string, number> = {
          POSITION: posAcc,
          NORMAL: normAcc,
        };
        if (uvAcc !== null) attributes.TEXCOORD_0 = uvAcc;

        primitives.push({
          attributes,
          indices: idxAcc,
          material: matIdx,
          mode: 4,
        });
      }

      const binary = new Uint8Array(byteOffset);
      let cursor = 0;
      for (const chunk of bufferChunks) {
        binary.set(chunk, cursor);
        cursor += chunk.byteLength;
      }

      const gltf: Record<string, unknown> = {
        asset: { version: '2.0', generator: 'MUNGIL OBJ+MTL Importer', extras: { sourceFormat: 'OBJ', sourceName: safeName } },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ name: safeName.replace(/\.obj$/i, '') || 'Imported OBJ', mesh: 0 }],
        meshes: [{ name: safeName, primitives }],
        materials: gltfMaterials,
        buffers: [{ byteLength: binary.byteLength }],
        bufferViews,
        accessors,
      };
      if (gltfTextures.length > 0) {
        gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
        gltf.textures = gltfTextures;
        gltf.images = gltfImages;
      }
      return encodeGlb(gltf, binary);
    }
  }

  const mesh = parseObjMesh(source);
  if (mesh.vertexCount < 3 || mesh.triangleCount < 1) throw new Error('OBJ_GEOMETRY_MISSING');
  if (mesh.vertexCount > MAX_OBJ_VERTICES || mesh.triangleCount > MAX_OBJ_TRIANGLES) {
    throw new Error('OBJ_COMPLEXITY_LIMIT');
  }

  const normals = new Float32Array(mesh.vertexCount * 3);
  accumulateTriangleNormals(normals, mesh.vertices, mesh.triangles);
  normalizeVertexNormals(normals, mesh.vertexCount);

  const useUint32 = mesh.vertexCount > 65_535;
  const indices = useUint32 ? new Uint32Array(mesh.triangles) : new Uint16Array(mesh.triangles);
  const positionsBytes = new Uint8Array(mesh.vertices.buffer, mesh.vertices.byteOffset, mesh.vertices.byteLength);
  const normalsBytes = new Uint8Array(normals.buffer, normals.byteOffset, normals.byteLength);
  const indicesBytes = new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength);
  const binary = new Uint8Array(positionsBytes.byteLength + normalsBytes.byteLength + indicesBytes.byteLength);
  binary.set(positionsBytes, 0);
  binary.set(normalsBytes, positionsBytes.byteLength);
  binary.set(indicesBytes, positionsBytes.byteLength + normalsBytes.byteLength);

  const positionView = 0;
  const normalView = positionsBytes.byteLength;
  const indexView = normalView + normalsBytes.byteLength;
  const indexComponentType = useUint32 ? 5125 : 5123;
  const gltf = {
    asset: { version: '2.0', generator: 'MUNGIL OBJ Importer', extras: { sourceFormat: 'OBJ', sourceName: safeName } },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: safeName.replace(/\.obj$/i, '') || 'Imported OBJ', mesh: 0 }],
    meshes: [{ name: safeName, primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, mode: 4 }] }],
    buffers: [{ byteLength: binary.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: positionView, byteLength: positionsBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: normalView, byteLength: normalsBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: indexView, byteLength: indicesBytes.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: mesh.vertexCount, type: 'VEC3', min: mesh.boundsMin, max: mesh.boundsMax },
      { bufferView: 1, componentType: 5126, count: mesh.vertexCount, type: 'VEC3' },
      { bufferView: 2, componentType: indexComponentType, count: mesh.triangles.length, type: 'SCALAR', min: [0], max: [mesh.vertexCount - 1] },
    ],
  };
  return encodeGlb(gltf, binary);
}

export const MUNGIL_MESH_EXPORT_LIMITS = Object.freeze({
  maxVertices: 250_000,
  maxTriangles: 200_000,
  maxObjChars: 16 * 1024 * 1024,
});

interface ExportMeshBatch {
  readonly name: string;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

function sanitizeMeshExportName(value: string, fallback: string): string {
  const safe = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_.-]/gu, '_')
    .slice(0, 80);
  return safe || fallback;
}

function collectExportMeshBatches(root: Object3D): ExportMeshBatch[] {
  if (!root || typeof root.traverse !== 'function' || typeof root.updateMatrixWorld !== 'function') {
    throw new TypeError('MESH_EXPORT_ROOT_INVALID');
  }
  root.updateMatrixWorld(true);
  const batches: ExportMeshBatch[] = [];
  let totalVertices = 0;
  let totalTriangles = 0;

  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const sourcePositions = mesh.geometry.getAttribute('position');
    if (!sourcePositions || !Number.isSafeInteger(sourcePositions.count) || sourcePositions.count < 3) return;
    if (sourcePositions.count > MUNGIL_MESH_EXPORT_LIMITS.maxVertices - totalVertices) {
      throw new RangeError('MESH_EXPORT_VERTEX_LIMIT_EXCEEDED');
    }

    const sourceIndex = mesh.geometry.getIndex();
    const elementCount = sourceIndex ? sourceIndex.count : sourcePositions.count;
    if (!Number.isSafeInteger(elementCount) || elementCount < 3 || elementCount % 3 !== 0) {
      throw new Error('MESH_EXPORT_TRIANGLE_INDEX_COUNT_INVALID');
    }
    const triangleCount = elementCount / 3;
    if (triangleCount > MUNGIL_MESH_EXPORT_LIMITS.maxTriangles - totalTriangles) {
      throw new RangeError('MESH_EXPORT_TRIANGLE_LIMIT_EXCEEDED');
    }

    const elements = mesh.matrixWorld.elements;
    if (!elements || elements.length !== 16 || Array.from(elements).some((value) => !Number.isFinite(value))) {
      throw new Error('MESH_EXPORT_WORLD_MATRIX_INVALID');
    }

    const positions = new Float32Array(sourcePositions.count * 3);
    for (let index = 0; index < sourcePositions.count; index += 1) {
      const x = sourcePositions.getX(index);
      const y = sourcePositions.getY(index);
      const z = sourcePositions.getZ(index);
      if (![x, y, z].every(Number.isFinite)) throw new Error('MESH_EXPORT_VERTEX_NON_FINITE');

      const w = elements[3]! * x + elements[7]! * y + elements[11]! * z + elements[15]!;
      if (!Number.isFinite(w) || Math.abs(w) < 1e-12) throw new Error('MESH_EXPORT_VERTEX_TRANSFORM_INVALID');
      const inverseW = 1 / w;
      const worldX = (elements[0]! * x + elements[4]! * y + elements[8]! * z + elements[12]!) * inverseW;
      const worldY = (elements[1]! * x + elements[5]! * y + elements[9]! * z + elements[13]!) * inverseW;
      const worldZ = (elements[2]! * x + elements[6]! * y + elements[10]! * z + elements[14]!) * inverseW;
      if (![worldX, worldY, worldZ].every((value) =>
        Number.isFinite(value) && Math.abs(value) <= 3.402823466e38)) {
        throw new Error('MESH_EXPORT_VERTEX_TRANSFORM_INVALID');
      }
      const offset = index * 3;
      positions[offset] = worldX;
      positions[offset + 1] = worldY;
      positions[offset + 2] = worldZ;
    }

    const indices = new Uint32Array(elementCount);
    for (let index = 0; index < elementCount; index += 1) {
      const vertexIndex = sourceIndex ? sourceIndex.getX(index) : index;
      if (!Number.isSafeInteger(vertexIndex) || vertexIndex < 0 || vertexIndex >= sourcePositions.count) {
        throw new Error('MESH_EXPORT_INDEX_OUT_OF_RANGE');
      }
      indices[index] = vertexIndex;
    }

    batches.push({
      name: sanitizeMeshExportName(mesh.name, 'Mesh_' + String(batches.length + 1)),
      positions,
      indices,
    });
    totalVertices += sourcePositions.count;
    totalTriangles += triangleCount;
  });

  if (batches.length === 0 || totalTriangles === 0) throw new Error('MESH_EXPORT_GEOMETRY_MISSING');
  return batches;
}

function readExportTriangle(
  batch: ExportMeshBatch,
  triangleIndex: number,
): readonly [number, number, number, number, number, number, number, number, number] {
  const offset = triangleIndex * 3;
  const a = batch.indices[offset]!;
  const b = batch.indices[offset + 1]!;
  const c = batch.indices[offset + 2]!;
  const ax = batch.positions[a * 3]!, ay = batch.positions[a * 3 + 1]!, az = batch.positions[a * 3 + 2]!;
  const bx = batch.positions[b * 3]!, by = batch.positions[b * 3 + 1]!, bz = batch.positions[b * 3 + 2]!;
  const cx = batch.positions[c * 3]!, cy = batch.positions[c * 3 + 1]!, cz = batch.positions[c * 3 + 2]!;
  return [ax, ay, az, bx, by, bz, cx, cy, cz];
}

function computeExportTriangleNormal(
  triangle: readonly [number, number, number, number, number, number, number, number, number],
): readonly [number, number, number] {
  const abx = triangle[3] - triangle[0], aby = triangle[4] - triangle[1], abz = triangle[5] - triangle[2];
  const acx = triangle[6] - triangle[0], acy = triangle[7] - triangle[1], acz = triangle[8] - triangle[2];
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const length = Math.hypot(nx, ny, nz);
  if (!Number.isFinite(length) || length <= 1e-12) throw new Error('MESH_EXPORT_DEGENERATE_TRIANGLE');
  return [nx / length, ny / length, nz / length];
}

function formatObjFloat(value: number): string {
  const fixed = value.toFixed(6);
  return fixed === '-0.000000' ? '0.000000' : fixed;
}

/**
 * Exports transformed world-space geometry to OBJ with one flat normal per face.
 * The exporter is bounded and dependency-light; it does not duplicate the GLB importer.
 */
export function exportObjectToObjAscii(root: Object3D, sceneName = 'MungilScene'): string {
  const batches = collectExportMeshBatches(root);
  const lines: string[] = [];
  let charCount = 0;
  const addLine = (line: string): void => {
    charCount += line.length + 1;
    if (charCount > MUNGIL_MESH_EXPORT_LIMITS.maxObjChars) {
      throw new RangeError('MESH_EXPORT_OBJ_SIZE_LIMIT_EXCEEDED');
    }
    lines.push(line);
  };

  addLine('# ' + sanitizeMeshExportName(sceneName, 'MungilScene') + ' — MungilEngine OBJ Export');
  let vertexOffset = 1;
  let normalOffset = 1;
  for (const batch of batches) {
    addLine('o ' + batch.name);
    for (let vertex = 0; vertex < batch.positions.length / 3; vertex += 1) {
      const offset = vertex * 3;
      addLine('v ' + formatObjFloat(batch.positions[offset]!) + ' ' +
        formatObjFloat(batch.positions[offset + 1]!) + ' ' +
        formatObjFloat(batch.positions[offset + 2]!));
    }
    for (let triangle = 0; triangle < batch.indices.length / 3; triangle += 1) {
      const face = readExportTriangle(batch, triangle);
      const normal = computeExportTriangleNormal(face);
      addLine('vn ' + formatObjFloat(normal[0]) + ' ' +
        formatObjFloat(normal[1]) + ' ' + formatObjFloat(normal[2]));
      const a = batch.indices[triangle * 3]! + vertexOffset;
      const b = batch.indices[triangle * 3 + 1]! + vertexOffset;
      const c = batch.indices[triangle * 3 + 2]! + vertexOffset;
      const n = normalOffset + triangle;
      addLine('f ' + a + '//' + n + ' ' + b + '//' + n + ' ' + c + '//' + n);
    }
    vertexOffset += batch.positions.length / 3;
    normalOffset += batch.indices.length / 3;
  }
  return lines.join('\n') + '\n';
}

/** Exports bounded world-space triangles to a little-endian binary STL file. */
export function exportObjectToStlBinary(root: Object3D): Uint8Array {
  const batches = collectExportMeshBatches(root);
  const triangleCount = batches.reduce((total, batch) => total + batch.indices.length / 3, 0);
  if (!Number.isSafeInteger(triangleCount) || triangleCount < 1 ||
      triangleCount > MUNGIL_MESH_EXPORT_LIMITS.maxTriangles) {
    throw new RangeError('MESH_EXPORT_TRIANGLE_LIMIT_EXCEEDED');
  }

  const output = new Uint8Array(84 + triangleCount * 50);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);
  const header = 'MungilEngine Binary STL';
  for (let index = 0; index < header.length; index += 1) view.setUint8(index, header.charCodeAt(index));
  view.setUint32(80, triangleCount, true);

  let cursor = 84;
  for (const batch of batches) {
    for (let triangle = 0; triangle < batch.indices.length / 3; triangle += 1) {
      const face = readExportTriangle(batch, triangle);
      const normal = computeExportTriangleNormal(face);
      for (const value of normal) {
        view.setFloat32(cursor, value, true);
        cursor += 4;
      }
      for (const value of face) {
        view.setFloat32(cursor, value, true);
        cursor += 4;
      }
      view.setUint16(cursor, 0, true);
      cursor += 2;
    }
  }
  return output;
}
