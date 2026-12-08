import { parseObjMesh } from './gltfPreflight.ts';

const MAX_OBJ_VERTICES = 200_000;
const MAX_OBJ_TRIANGLES = 400_000;

function align4(value: number): number {
  return (value + 3) & ~3;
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

/**
 * Converts static Wavefront OBJ geometry to a self-contained glTF 2.0 GLB.
 * OBJ has no standard skeleton or animation support; the result is a static mesh.
 */
export function convertObjToGlb(objBytes: Uint8Array, sourceName = 'imported.obj'): Uint8Array {
  if (!(objBytes instanceof Uint8Array) || objBytes.byteLength === 0 || objBytes.byteLength > 16 * 1024 * 1024) {
    throw new Error('OBJ_SIZE_OUT_OF_RANGE');
  }
  const source = new TextDecoder('utf-8', { fatal: true }).decode(objBytes);
  const mesh = parseObjMesh(source);
  if (mesh.vertexCount < 3 || mesh.triangleCount < 1) throw new Error('OBJ_GEOMETRY_MISSING');
  if (mesh.vertexCount > MAX_OBJ_VERTICES || mesh.triangleCount > MAX_OBJ_TRIANGLES) {
    throw new Error('OBJ_COMPLEXITY_LIMIT');
  }

  const normals = new Float32Array(mesh.vertexCount * 3);
  for (let i = 0; i < mesh.triangleCount; i++) {
    const ia = mesh.triangles[i * 3]!;
    const ib = mesh.triangles[i * 3 + 1]!;
    const ic = mesh.triangles[i * 3 + 2]!;
    const ax = mesh.vertices[ia * 3]!, ay = mesh.vertices[ia * 3 + 1]!, az = mesh.vertices[ia * 3 + 2]!;
    const bx = mesh.vertices[ib * 3]!, by = mesh.vertices[ib * 3 + 1]!, bz = mesh.vertices[ib * 3 + 2]!;
    const cx = mesh.vertices[ic * 3]!, cy = mesh.vertices[ic * 3 + 1]!, cz = mesh.vertices[ic * 3 + 2]!;
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const index of [ia, ib, ic]) {
      normals[index * 3] += nx;
      normals[index * 3 + 1] += ny;
      normals[index * 3 + 2] += nz;
    }
  }
  for (let i = 0; i < mesh.vertexCount; i++) {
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
  const safeName = sourceName.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 96);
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
