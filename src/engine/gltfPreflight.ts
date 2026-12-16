/**
 * 3D Asset Preflight, Wavefront OBJ Parser & Mobile Polygon Decimator (Mungil Engine V7)
 * - glTF 2.0 / GLB structural & graph-cycle preflight validation
 * - Spatial-grid vertex clustering decimation for Unreal/heavy meshes down to Itel A70 caps
 *   (<=1,800 tris characters / <=600 tris props + LOD0/LOD1/LOD2 generation)
 */

export type GltfIssue = Readonly<{
  severity: 'error' | 'warning';
  code: string;
  path: string;
  message: string;
}>;

export type GltfPreflightReport = Readonly<{
  ok: boolean;
  format: 'gltf-json' | 'glb' | 'unknown';
  bytes: number;
  issues: readonly GltfIssue[];
  stats: Readonly<{
    nodes: number;
    meshes: number;
    materials: number;
    accessors: number;
    buffers: number;
    estimatedTriangles: number;
  }>;
}>;

export type KhronosValidationMessage = Readonly<{
  code?: string;
  message?: string;
  severity?: number;
  pointer?: string;
}>;

export interface KhronosGltfValidatorAdapter {
  validateBytes(
    bytes: Uint8Array,
    options?: Readonly<Record<string, unknown>>
  ): Promise<Readonly<{ issues?: readonly KhronosValidationMessage[]; errors?: number; warnings?: number }>>;
}

const MAX_BYTES = 32 * 1024 * 1024;
const MAX_JSON_DEPTH = 64;
const MAX_ELEMENTS = 100_000;
export const MAX_OBJ_TEXT_CHARS = 16 * 1024 * 1024;
export const MAX_OBJ_VERTICES = 250_000;
export const MAX_OBJ_TRIANGLES = 500_000;

function u32(data: Uint8Array, offset: number): number {
  return (
    (data[offset]! | (data[offset + 1]! << 8) | (data[offset + 2]! << 16) | (data[offset + 3]! << 24)) >>> 0
  );
}

function issue(
  list: GltfIssue[],
  severity: GltfIssue['severity'],
  code: string,
  path: string,
  message: string
): void {
  list.push(Object.freeze({ severity, code, path, message }));
}

function plainObject(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}

const SAFE_GLTF_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/ktx2']);

function isSafeEmbeddedDataUri(uri: string, allowedMime: ReadonlySet<string>): boolean {
  if (uri.length > MAX_BYTES * 2) return false;
  const comma = uri.indexOf(',');
  if (comma < 0) return false;
  const header = uri.slice(0, comma).toLowerCase();
  if (!header.startsWith('data:') || !header.endsWith(';base64')) return false;
  const mime = header.slice(5, -7);
  if (!allowedMime.has(mime)) return false;
  const payload = uri.slice(comma + 1);
  return payload.length > 0 &&
    payload.length % 4 !== 1 &&
    /^[A-Za-z0-9+/]*={0,2}$/.test(payload) &&
    !/=.+[^=]/.test(payload);
}

const SAFE_GLTF_BUFFER_MIME = new Set(['application/octet-stream', 'application/gltf-buffer']);

function checkDepth(value: unknown, depth = 0, seen = new Set<object>()): boolean {
  if (depth > MAX_JSON_DEPTH) return false;
  if (!value || typeof value !== 'object') return true;
  if (seen.has(value)) return false;
  seen.add(value);
  let valid = true;
  if (Array.isArray(value)) {
    if (value.length > MAX_ELEMENTS) valid = false;
    else {
      for (const item of value) {
        if (!checkDepth(item, depth + 1, seen)) {
          valid = false;
          break;
        }
      }
    }
  } else {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Object.keys(descriptors);
    if (keys.length > MAX_ELEMENTS) valid = false;
    else {
      for (const key of keys) {
        const descriptor = descriptors[key]!;
        if (
          key === '__proto__' ||
          key === 'constructor' ||
          !('value' in descriptor) ||
          descriptor.get ||
          descriptor.set ||
          !checkDepth(descriptor.value, depth + 1, seen)
        ) {
          valid = false;
          break;
        }
      }
    }
  }
  seen.delete(value);
  return valid;
}

function parseContainer(bytes: Uint8Array): {
  format: GltfPreflightReport['format'];
  json: string | null;
  binBytes: number;
} {
  if (bytes.length >= 4 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) {
    if (bytes.length < 20 || u32(bytes, 4) !== 2 || u32(bytes, 8) !== bytes.length) {
      return { format: 'glb', json: null, binBytes: 0 };
    }
    let offset = 12;
    let json: string | null = null;
    let binBytes = 0;
    let chunks = 0;
    while (offset + 8 <= bytes.length && chunks++ < 32) {
      const length = u32(bytes, offset);
      const type = u32(bytes, offset + 4);
      offset += 8;
      if (length % 4 !== 0 || length > bytes.length - offset) {
        return { format: 'glb', json: null, binBytes: 0 };
      }
      if (chunks === 1 && type !== 0x4e4f534a) {
        return { format: 'glb', json: null, binBytes: 0 };
      }
      if (type === 0x4e4f534a && json === null) {
        try {
          json = new TextDecoder('utf-8', { fatal: true })
            .decode(bytes.subarray(offset, offset + length))
            .replace(/[\u0000\u0020]+$/g, '');
        } catch {
          return { format: 'glb', json: null, binBytes: 0 };
        }
      } else if (type === 0x004e4942) {
        binBytes += length;
      }
      offset += length;
    }
    return offset === bytes.length && json !== null
      ? { format: 'glb', json, binBytes }
      : { format: 'glb', json: null, binBytes: 0 };
  }
  try {
    return { format: 'gltf-json', json: new TextDecoder('utf-8', { fatal: true }).decode(bytes), binBytes: 0 };
  } catch {
    return { format: 'unknown', json: null, binBytes: 0 };
  }
}

export function preflightGltf(
  bytes: Uint8Array,
  options: { requireEmbeddedResources?: boolean } = {}
): GltfPreflightReport {
  const issues: GltfIssue[] = [];
  const emptyStats = Object.freeze({
    nodes: 0,
    meshes: 0,
    materials: 0,
    accessors: 0,
    buffers: 0,
    estimatedTriangles: 0,
  });
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > MAX_BYTES) {
    issue(issues, 'error', 'GLTF_FILE_SIZE_LIMIT', '', 'Input must be a Uint8Array of 1 byte to 32 MiB.');
    return Object.freeze({
      ok: false,
      format: 'unknown',
      bytes: bytes?.byteLength ?? 0,
      issues: Object.freeze(issues),
      stats: emptyStats,
    });
  }
  const container = parseContainer(bytes);
  if (!container.json) {
    issue(issues, 'error', 'GLTF_CONTAINER_INVALID', '', 'Invalid glTF JSON or GLB 2.0 header/chunk structure.');
    return Object.freeze({
      ok: false,
      format: container.format,
      bytes: bytes.byteLength,
      issues: Object.freeze(issues),
      stats: emptyStats,
    });
  }
  let root: unknown;
  try {
    root = JSON.parse(container.json);
  } catch {
    issue(issues, 'error', 'GLTF_JSON_INVALID', '', 'JSON parsing failed.');
  }
  if (!root || !plainObject(root) || !checkDepth(root)) {
    issue(issues, 'error', 'GLTF_ROOT_INVALID', '', 'Root must be a bounded plain JSON object.');
    return Object.freeze({
      ok: false,
      format: container.format,
      bytes: bytes.byteLength,
      issues: Object.freeze(issues),
      stats: emptyStats,
    });
  }

  const gltf = root as Record<string, unknown>;
  const asset = plainObject(gltf.asset) ? gltf.asset : null;
  if (!asset || asset.version !== '2.0') {
    issue(issues, 'error', 'GLTF_VERSION_UNSUPPORTED', '/asset/version', 'Only glTF 2.0 assets are accepted.');
  }
  const list = (key: string): unknown[] => {
    const value = gltf[key];
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > MAX_ELEMENTS) {
      issue(issues, 'error', 'GLTF_ARRAY_LIMIT', `/${key}`, 'Expected a bounded array.');
      return [];
    }
    return value;
  };
  const buffers = list('buffers');
  const views = list('bufferViews');
  const accessors = list('accessors');
  const nodes = list('nodes');
  const meshes = list('meshes');
  const materials = list('materials');
  const images = list('images');

  const bufferLengths: number[] = [];
  for (let i = 0; i < buffers.length; i++) {
    const buffer = buffers[i];
    if (!plainObject(buffer) || !Number.isSafeInteger(buffer.byteLength) || Number(buffer.byteLength) < 0) {
      issue(issues, 'error', 'GLTF_BUFFER_INVALID', `/buffers/${i}`, 'Buffer byteLength must be non-negative.');
      bufferLengths.push(0);
      continue;
    }
    bufferLengths.push(Number(buffer.byteLength));
    if (typeof buffer.uri === 'string') {
      const embedded = isSafeEmbeddedDataUri(buffer.uri, SAFE_GLTF_BUFFER_MIME);
      if (!embedded) {
        issue(
          issues,
          options.requireEmbeddedResources ? 'error' : 'warning',
          'GLTF_EXTERNAL_RESOURCE_REJECTED',
          `/buffers/${i}/uri`,
          'Byte-based loading only accepts base64-embedded buffer data.'
        );
      }
    } else if (container.format === 'gltf-json') {
      issue(
        issues,
        options.requireEmbeddedResources ? 'error' : 'warning',
        'GLTF_BUFFER_RESOURCE_MISSING',
        `/buffers/${i}/uri`,
        'JSON glTF buffer has no URI.'
      );
    }
  }

  for (let i = 0; i < images.length; i++) {
    const image = images[i];
    if (!plainObject(image)) {
      issue(issues, 'error', 'GLTF_IMAGE_INVALID', `/images/${i}`, 'Image must be a plain object.');
      continue;
    }
    const hasUri = typeof image.uri === 'string';
    const hasBufferView = image.bufferView !== undefined;
    if (hasUri && hasBufferView) {
      issue(issues, 'error', 'GLTF_IMAGE_SOURCE_AMBIGUOUS', `/images/${i}`, 'Image cannot specify both URI and bufferView.');
      continue;
    }
    if (hasUri) {
      const uri = String(image.uri);
      const mimeMatch = /^data:([^;,]+);base64,/i.exec(uri);
      const mime = mimeMatch?.[1]?.toLowerCase();
      const embedded = isSafeEmbeddedDataUri(uri, SAFE_GLTF_IMAGE_MIME);
      if (!embedded || (image.mimeType !== undefined && String(image.mimeType).toLowerCase() !== mime)) {
        issue(
          issues,
          options.requireEmbeddedResources ? 'error' : 'warning',
          'GLTF_IMAGE_URI_UNSAFE',
          `/images/${i}/uri`,
          'Only base64 data URIs with allow-listed raster image MIME types are accepted by the byte loader.'
        );
      }
    } else if (hasBufferView) {
      const viewIndex = Number(image.bufferView);
      if (!Number.isInteger(viewIndex) || viewIndex < 0 || viewIndex >= views.length ||
          typeof image.mimeType !== 'string' || !SAFE_GLTF_IMAGE_MIME.has(image.mimeType.toLowerCase())) {
        issue(issues, 'error', 'GLTF_IMAGE_BUFFER_VIEW_INVALID', `/images/${i}`, 'Image bufferView or MIME type is invalid.');
      }
    } else {
      issue(issues, 'error', 'GLTF_IMAGE_RESOURCE_MISSING', `/images/${i}`, 'Image must use a data URI or bufferView.');
    }
  }

  if (container.format === 'glb' && buffers.length > 0) {
    const primary = buffers[0];
    if (plainObject(primary) && primary.uri === undefined) {
      const declared = Number(primary.byteLength);
      if (container.binBytes < declared || container.binBytes - declared > 3) {
        issue(
          issues,
          'error',
          'GLB_BINARY_CHUNK_LENGTH_MISMATCH',
          '/buffers/0/byteLength',
          'GLB BIN chunk length mismatch.'
        );
      }
    } else if (container.binBytes > 0) {
      issue(issues, 'warning', 'GLB_BINARY_CHUNK_UNREFERENCED', '/buffers', 'Unreferenced BIN chunk.');
    }
  }

  for (let i = 0; i < views.length; i++) {
    const view = views[i];
    if (
      !plainObject(view) ||
      !Number.isInteger(view.buffer) ||
      Number(view.buffer) < 0 ||
      Number(view.buffer) >= bufferLengths.length ||
      !Number.isSafeInteger(view.byteLength) ||
      Number(view.byteLength) < 0 ||
      !Number.isSafeInteger(view.byteOffset ?? 0) ||
      Number(view.byteOffset ?? 0) < 0
    ) {
      issue(issues, 'error', 'GLTF_BUFFER_VIEW_INVALID', `/bufferViews/${i}`, 'Buffer view indices invalid.');
      continue;
    }
    const end = Number(view.byteOffset ?? 0) + Number(view.byteLength);
    if (!Number.isSafeInteger(end) || end > bufferLengths[Number(view.buffer)]!) {
      issue(issues, 'error', 'GLTF_BUFFER_VIEW_OUT_OF_RANGE', `/bufferViews/${i}`, 'Buffer view exceeds buffer.');
    }
  }

  for (let i = 0; i < accessors.length; i++) {
    const accessor = accessors[i];
    if (
      !plainObject(accessor) ||
      !Number.isSafeInteger(accessor.count) ||
      Number(accessor.count) < 1 ||
      ![5120, 5121, 5122, 5123, 5125, 5126].includes(Number(accessor.componentType)) ||
      !['SCALAR', 'VEC2', 'VEC3', 'VEC4', 'MAT2', 'MAT3', 'MAT4'].includes(String(accessor.type))
    ) {
      issue(issues, 'error', 'GLTF_ACCESSOR_INVALID', `/accessors/${i}`, 'Accessor metadata invalid.');
    }
    if (
      plainObject(accessor) &&
      accessor.bufferView !== undefined &&
      (!Number.isInteger(accessor.bufferView) ||
        Number(accessor.bufferView) < 0 ||
        Number(accessor.bufferView) >= views.length)
    ) {
      issue(issues, 'error', 'GLTF_ACCESSOR_VIEW_MISSING', `/accessors/${i}/bufferView`, 'Missing buffer view.');
    }
  }

  const childOwners = new Map<number, number>();
  const nodeEdges: number[][] = Array.from({ length: nodes.length }, () => []);
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!plainObject(node)) {
      issue(issues, 'error', 'GLTF_NODE_INVALID', `/nodes/${i}`, 'Node must be an object.');
      continue;
    }
    if (
      node.mesh !== undefined &&
      (!Number.isInteger(node.mesh) || Number(node.mesh) < 0 || Number(node.mesh) >= meshes.length)
    ) {
      issue(issues, 'error', 'GLTF_NODE_MESH_MISSING', `/nodes/${i}/mesh`, 'Missing mesh reference.');
    }
    if (node.children !== undefined) {
      if (!Array.isArray(node.children) || node.children.length > MAX_ELEMENTS) {
        issue(issues, 'error', 'GLTF_NODE_CHILDREN_INVALID', `/nodes/${i}/children`, 'Invalid children array.');
      } else {
        for (const child of node.children) {
          if (!Number.isInteger(child) || Number(child) < 0 || Number(child) >= nodes.length) {
            issue(issues, 'error', 'GLTF_NODE_CHILD_MISSING', `/nodes/${i}/children`, 'Missing child node.');
          } else {
            const childIndex = Number(child);
            childOwners.set(childIndex, (childOwners.get(childIndex) ?? 0) + 1);
            nodeEdges[i]!.push(childIndex);
          }
        }
      }
    }
  }

  for (const [child, owners] of childOwners) {
    if (owners > 1) {
      issue(issues, 'error', 'GLTF_NODE_MULTIPLE_PARENTS', `/nodes/${child}`, 'Multiple parents detected.');
    }
  }

  const nodeColor = new Uint8Array(nodes.length);
  for (let rootIndex = 0; rootIndex < nodes.length; rootIndex++) {
    if (nodeColor[rootIndex] !== 0) continue;
    const stackNodes = [rootIndex];
    const stackOffsets = [0];
    nodeColor[rootIndex] = 1;
    while (stackNodes.length) {
      const top = stackNodes.length - 1;
      const current = stackNodes[top]!;
      const children = nodeEdges[current]!;
      if (stackOffsets[top]! >= children.length) {
        nodeColor[current] = 2;
        stackNodes.pop();
        stackOffsets.pop();
        continue;
      }
      const child = children[stackOffsets[top]!]!;
      stackOffsets[top] = stackOffsets[top]! + 1;
      if (nodeColor[child] === 1) {
        issue(issues, 'error', 'GLTF_NODE_CYCLE', `/nodes/${current}/children`, `Cycle through node ${child}.`);
      } else if (nodeColor[child] === 0) {
        nodeColor[child] = 1;
        stackNodes.push(child);
        stackOffsets.push(0);
      }
    }
  }

  let estimatedTriangles = 0;
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    if (!plainObject(m) || !Array.isArray(m.primitives)) {
      issue(issues, 'error', 'GLTF_MESH_INVALID', `/meshes/${i}`, 'Mesh must contain a primitives array.');
      continue;
    }
    for (const prim of m.primitives) {
      if (!plainObject(prim)) continue;
      if (typeof prim.indices === 'number' && plainObject(accessors[prim.indices])) {
        estimatedTriangles += Math.floor(Number((accessors[prim.indices] as Record<string, unknown>).count ?? 0) / 3);
      } else if (plainObject(prim.attributes) && typeof prim.attributes.POSITION === 'number') {
        const acc = accessors[prim.attributes.POSITION];
        if (plainObject(acc)) {
          estimatedTriangles += Math.floor(Number(acc.count ?? 0) / 3);
        }
      }
    }
  }

  const errors = issues.some((item) => item.severity === 'error');
  return Object.freeze({
    ok: !errors,
    format: container.format,
    bytes: bytes.byteLength,
    issues: Object.freeze(issues),
    stats: Object.freeze({
      nodes: nodes.length,
      meshes: meshes.length,
      materials: materials.length,
      accessors: accessors.length,
      buffers: buffers.length,
      estimatedTriangles,
    }),
  });
}

export async function validateGltfWithKhronos(
  bytes: Uint8Array,
  adapter: KhronosGltfValidatorAdapter
): Promise<GltfPreflightReport> {
  const base = preflightGltf(bytes);
  if (!base.ok) return base;
  if (!adapter || typeof adapter.validateBytes !== 'function') {
    return Object.freeze({
      ...base,
      issues: Object.freeze([
        ...base.issues,
        Object.freeze({
          severity: 'warning' as const,
          code: 'KHRONOS_VALIDATOR_NOT_CONFIGURED',
          path: '',
          message: 'Structural preflight passed; full Khronos validator not configured.',
        }),
      ]),
    });
  }
  try {
    const result = await adapter.validateBytes(bytes);
    const issues = [...base.issues];
    for (const item of result.issues ?? []) {
      issues.push(
        Object.freeze({
          severity: item.severity === 0 ? 'error' : 'warning',
          code: String(item.code ?? 'KHRONOS_ISSUE').slice(0, 80),
          path: String(item.pointer ?? '').slice(0, 512),
          message: String(item.message ?? 'Validation issue').slice(0, 1000),
        })
      );
    }
    return Object.freeze({ ...base, ok: !issues.some((i) => i.severity === 'error'), issues: Object.freeze(issues) });
  } catch {
    return Object.freeze({
      ...base,
      issues: Object.freeze([
        ...base.issues,
        Object.freeze({
          severity: 'warning' as const,
          code: 'KHRONOS_VALIDATOR_FAILED',
          path: '',
          message: 'Khronos validator execution failed; structural preflight retained.',
        }),
      ]),
    });
  }
}

export interface ParsedObjMesh {
  vertices: Float32Array;
  triangles: Uint32Array;
  vertexCount: number;
  triangleCount: number;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
}

export function parseObjMesh(objText: string): ParsedObjMesh {
  if (typeof objText !== 'string' || objText.length > MAX_OBJ_TEXT_CHARS) {
    throw new RangeError(`OBJ payload exceeds ${MAX_OBJ_TEXT_CHARS} character safety ceiling.`);
  }
  const verts: number[] = [];
  const tris: number[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const maxVertCoords = MAX_OBJ_VERTICES * 3;
  const maxTriIndices = MAX_OBJ_TRIANGLES * 3;
  let lineStart = 0;
  const len = objText.length;

  while (lineStart < len) {
    let lineEnd = objText.indexOf('\n', lineStart);
    if (lineEnd === -1) lineEnd = len;
    const line = objText.slice(lineStart, lineEnd).trim();
    lineStart = lineEnd + 1;
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('v ')) {
      if (verts.length >= maxVertCoords) {
        throw new RangeError(`OBJ vertex count exceeds safety ceiling (${MAX_OBJ_VERTICES}).`);
      }
      const parts = line.split(/\s+/);
      const x = Number(parts[1] ?? 0);
      const y = Number(parts[2] ?? 0);
      const z = Number(parts[3] ?? 0);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        verts.push(x, y, z);
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
      }
    } else if (line.startsWith('f ')) {
      const parts = line.split(/\s+/).slice(1);
      const vTotal = verts.length / 3;
      const indices: number[] = [];
      for (const token of parts) {
        const rawIdx = parseInt(token.split('/')[0] ?? '', 10);
        if (!Number.isFinite(rawIdx) || rawIdx === 0) continue;
        const resolved = rawIdx > 0 ? rawIdx - 1 : vTotal + rawIdx;
        if (resolved >= 0 && resolved < vTotal) indices.push(resolved);
      }
      for (let i = 1; i + 1 < indices.length; i++) {
        if (tris.length >= maxTriIndices) {
          throw new RangeError(`OBJ triangle count exceeds safety ceiling (${MAX_OBJ_TRIANGLES}).`);
        }
        tris.push(indices[0]!, indices[i]!, indices[i + 1]!);
      }
    }
  }

  if (verts.length === 0) {
    minX = minY = minZ = maxX = maxY = maxZ = 0;
  }

  return {
    vertices: new Float32Array(verts),
    triangles: new Uint32Array(tris),
    vertexCount: verts.length / 3,
    triangleCount: tris.length / 3,
    boundsMin: [minX, minY, minZ],
    boundsMax: [maxX, maxY, maxZ],
  };
}

export interface DecimatedMeshLod {
  lodLevel: 0 | 1 | 2;
  vertices: Float32Array;
  triangles: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface MobileDecimationResult {
  sourceTriangles: number;
  sourceVertices: number;
  targetMaxTris: number;
  lods: [DecimatedMeshLod, DecimatedMeshLod, DecimatedMeshLod];
  reductionPct: number;
}

function clusterDecimateOnce(mesh: ParsedObjMesh, gridResolution: number): { vertices: Float32Array; triangles: Uint32Array } {
  const [minX, minY, minZ] = mesh.boundsMin;
  const [maxX, maxY, maxZ] = mesh.boundsMax;
  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);
  const spanZ = Math.max(1e-4, maxZ - minZ);
  const res = Math.max(2, Math.min(1024, gridResolution));
  const invSpanX = (res - 1) / spanX;
  const invSpanY = (res - 1) / spanY;
  const invSpanZ = (res - 1) / spanZ;

  const cellToNewIndex = new Map<number, number>();
  const accumPos: number[] = [];
  const accumCount: number[] = [];
  const oldToNew = new Int32Array(mesh.vertexCount);

  for (let i = 0; i < mesh.vertexCount; i++) {
    const x = mesh.vertices[i * 3]!;
    const y = mesh.vertices[i * 3 + 1]!;
    const z = mesh.vertices[i * 3 + 2]!;
    const gx = Math.min(res - 1, Math.max(0, Math.floor((x - minX) * invSpanX)));
    const gy = Math.min(res - 1, Math.max(0, Math.floor((y - minY) * invSpanY)));
    const gz = Math.min(res - 1, Math.max(0, Math.floor((z - minZ) * invSpanZ)));
    // 10-bit packed 3D grid coordinate key (exact collision-free integer lookup for res <= 1024)
    const key = ((gx & 0x3ff) << 20) | ((gy & 0x3ff) << 10) | (gz & 0x3ff);
    let newIdx = cellToNewIndex.get(key);
    if (newIdx === undefined) {
      newIdx = accumCount.length;
      cellToNewIndex.set(key, newIdx);
      accumPos.push(x, y, z);
      accumCount.push(1);
    } else {
      accumPos[newIdx * 3] += x;
      accumPos[newIdx * 3 + 1] += y;
      accumPos[newIdx * 3 + 2] += z;
      accumCount[newIdx] += 1;
    }
    oldToNew[i] = newIdx;
  }

  const uniqueCount = accumCount.length;
  const outVerts = new Float32Array(uniqueCount * 3);
  for (let i = 0; i < uniqueCount; i++) {
    const c = accumCount[i]!;
    outVerts[i * 3] = accumPos[i * 3]! / c;
    outVerts[i * 3 + 1] = accumPos[i * 3 + 1]! / c;
    outVerts[i * 3 + 2] = accumPos[i * 3 + 2]! / c;
  }

  const seenTris = new Set<number>();
  const outTris: number[] = [];
  const stride1 = Math.max(1, uniqueCount + 1);
  const stride2 = stride1 * stride1;
  const useNumericTriKey = stride2 <= Number.MAX_SAFE_INTEGER / Math.max(1, uniqueCount);
  const seenFallback = useNumericTriKey ? null : new Set<string>();

  for (let i = 0; i < mesh.triangleCount; i++) {
    const a = oldToNew[mesh.triangles[i * 3]!]!;
    const b = oldToNew[mesh.triangles[i * 3 + 1]!]!;
    const c = oldToNew[mesh.triangles[i * 3 + 2]!]!;
    if (a === b || b === c || a === c) continue;
    // Branch-minimal 3-element sorting network (0 array/string allocations)
    let s0 = a;
    let s1 = b;
    let s2 = c;
    if (s0 > s1) { const t = s0; s0 = s1; s1 = t; }
    if (s1 > s2) { const t = s1; s1 = s2; s2 = t; }
    if (s0 > s1) { const t = s0; s0 = s1; s1 = t; }
    if (useNumericTriKey) {
      const sig = s0 * stride2 + s1 * stride1 + s2;
      if (seenTris.has(sig)) continue;
      seenTris.add(sig);
    } else if (seenFallback) {
      const sigStr = `${s0}_${s1}_${s2}`;
      if (seenFallback.has(sigStr)) continue;
      seenFallback.add(sigStr);
    }
    outTris.push(a, b, c);
  }

  return { vertices: outVerts, triangles: new Uint32Array(outTris) };
}

function decimateToCap(mesh: ParsedObjMesh, targetTris: number): DecimatedMeshLod & { lodLevel: 0 } {
  if (mesh.triangleCount <= targetTris) {
    return {
      lodLevel: 0,
      vertices: mesh.vertices,
      triangles: mesh.triangles,
      vertexCount: mesh.vertexCount,
      triangleCount: mesh.triangleCount,
    };
  }

  // Binary search or iterative spatial grid resolution that meets triangle target cleanly
  let best = { vertices: mesh.vertices, triangles: mesh.triangles };
  let low = 4;
  let high = 96;
  for (let iter = 0; iter < 8; iter++) {
    const mid = Math.floor((low + high) / 2);
    const candidate = clusterDecimateOnce(mesh, mid);
    const triCount = candidate.triangles.length / 3;
    if (triCount <= targetTris) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  // Hard cap slice if grid coarsest still exceeded targetTris (slice releases oversized backing buffer)
  let finalTris = best.triangles;
  if (finalTris.length / 3 > targetTris) {
    finalTris = finalTris.slice(0, targetTris * 3);
  }
  return {
    lodLevel: 0,
    vertices: best.vertices,
    triangles: finalTris,
    vertexCount: best.vertices.length / 3,
    triangleCount: finalTris.length / 3,
  };
}

/**
 * Decimates heavy .obj geometry into LOD0 (targetMaxTris), LOD1 (~45%), and LOD2 (~20%)
 * tailored for low-end mobile GPUs (Mali-G57 / Itel A70).
 */
export function decimateMeshToMobileBudget(
  mesh: ParsedObjMesh,
  targetMaxTris = 600
): MobileDecimationResult {
  const safeCap = Math.max(12, Math.floor(targetMaxTris));
  const lod0Base = decimateToCap(mesh, safeCap);
  const lod1Cap = Math.max(12, Math.floor(safeCap * 0.45));
  const lod2Cap = Math.max(8, Math.floor(safeCap * 0.2));

  const lod1Base = decimateToCap(mesh, Math.min(lod0Base.triangleCount, lod1Cap));
  const lod2Base = decimateToCap(mesh, Math.min(lod1Base.triangleCount, lod2Cap));

  const reductionPct =
    mesh.triangleCount > 0
      ? Number((((mesh.triangleCount - lod0Base.triangleCount) / mesh.triangleCount) * 100).toFixed(1))
      : 0;

  return {
    sourceTriangles: mesh.triangleCount,
    sourceVertices: mesh.vertexCount,
    targetMaxTris: safeCap,
    lods: [
      { ...lod0Base, lodLevel: 0 },
      { ...lod1Base, lodLevel: 1 },
      { ...lod2Base, lodLevel: 2 },
    ],
    reductionPct,
  };
}
