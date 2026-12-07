/**
 * Mungil Engine V7 — Portable 3D Math, Geometry Queries & Generational Scene3D Hierarchy
 * Mirrors portable-core/src/math3d.c & portable-core/src/scene3d.c contracts:
 * - Column-major OpenGL [-1, +1] matrices
 * - Overflow-safe normalized vectors & quaternions
 * - Allocation-free slab Ray3-AABB, two-sided Moller-Trumbore Ray3-Triangle, Frustum3-AABB
 * - Cycle-safe fixed-capacity generational Scene3DHierarchy with atomic updateWorld()
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface Aabb3D {
  min: Vec3;
  max: Vec3;
}

export interface Ray3D {
  origin: Vec3;
  dir: Vec3;
}

export interface FrustumPlane {
  nx: number;
  ny: number;
  nz: number;
  d: number;
}

export interface MeshTriangleColorSpec {
  a: number;
  b: number;
  c: number;
  color: string;
}

export interface GeneratedMeshSpec3D {
  prompt?: string;
  category?: string;
  seed?: number;
  vertices: readonly Vec3[];
  triangles: readonly MeshTriangleColorSpec[];
}

export interface MeshValidationReport {
  valid: boolean;
  vertexCount: number;
  triangleCount: number;
  nanVertices: number;
  outOfRangeIndices: number;
  degenerateTris: number;
  withinLowEndBudget: boolean;
}

export function isFiniteVec3(v: Vec3 | null | undefined): v is Vec3 {
  return Boolean(v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z));
}

export function isFiniteQuat(q: Quat | null | undefined): q is Quat {
  return Boolean(q && Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z) && Number.isFinite(q.w));
}

export function normalizeVec3(v: Vec3): Vec3 | null {
  if (!isFiniteVec3(v)) return null;
  const maxAbs = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
  if (maxAbs === 0) return null;
  const x = v.x / maxAbs;
  const y = v.y / maxAbs;
  const z = v.z / maxAbs;
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len <= 0) return null;
  return { x: x / len, y: y / len, z: z / len };
}

export function normalizeQuat(q: Quat): Quat | null {
  if (!isFiniteQuat(q)) return null;
  const maxAbs = Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z), Math.abs(q.w));
  if (maxAbs === 0) return null;
  const x = q.x / maxAbs;
  const y = q.y / maxAbs;
  const z = q.z / maxAbs;
  const w = q.w / maxAbs;
  const len = Math.hypot(x, y, z, w);
  if (!Number.isFinite(len) || len <= 0) return null;
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

export function multiplyQuat(a: Quat, b: Quat): Quat | null {
  if (!isFiniteQuat(a) || !isFiniteQuat(b)) return null;
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(w)) {
    return null;
  }
  return { x, y, z, w };
}

export function writeMat4Identity(out: Float32Array): Float32Array {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

export function writeMat4Multiply(a: Float32Array, b: Float32Array, out: Float32Array): boolean {
  const tmp = a === out || b === out ? new Float32Array(16) : out;
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        const av = a[k * 4 + row]!;
        const bv = b[col * 4 + k]!;
        if (!Number.isFinite(av) || !Number.isFinite(bv)) return false;
        sum += av * bv;
      }
      if (!Number.isFinite(sum)) return false;
      tmp[col * 4 + row] = sum;
    }
  }
  if (tmp !== out) out.set(tmp);
  return true;
}

export function writeMat4FromTransform(
  t: Vec3,
  q: Quat,
  s: Vec3,
  out: Float32Array
): boolean {
  if (!isFiniteVec3(t) || !isFiniteVec3(s)) return false;
  const n = normalizeQuat(q);
  if (!n) return false;
  const { x, y, z, w } = n;
  out[0] = (1 - 2 * (y * y + z * z)) * s.x;
  out[1] = 2 * (x * y + z * w) * s.x;
  out[2] = 2 * (x * z - y * w) * s.x;
  out[3] = 0;
  out[4] = 2 * (x * y - z * w) * s.y;
  out[5] = (1 - 2 * (x * x + z * z)) * s.y;
  out[6] = 2 * (y * z + x * w) * s.y;
  out[7] = 0;
  out[8] = 2 * (x * z + y * w) * s.z;
  out[9] = 2 * (y * z - x * w) * s.z;
  out[10] = (1 - 2 * (x * x + y * y)) * s.z;
  out[11] = 0;
  out[12] = t.x;
  out[13] = t.y;
  out[14] = t.z;
  out[15] = 1;
  for (let i = 0; i < 16; i += 1) {
    if (!Number.isFinite(out[i]!)) return false;
  }
  return true;
}

export function writeMat4Perspective(
  verticalFovRad: number,
  aspect: number,
  nearPlane: number,
  farPlane: number,
  out: Float32Array
): boolean {
  if (
    !Number.isFinite(verticalFovRad) ||
    !Number.isFinite(aspect) ||
    !Number.isFinite(nearPlane) ||
    !Number.isFinite(farPlane) ||
    verticalFovRad <= 0 ||
    verticalFovRad >= Math.PI ||
    aspect <= 0 ||
    nearPlane <= 0 ||
    farPlane <= nearPlane
  ) {
    return false;
  }
  const tanHalf = Math.tan(verticalFovRad * 0.5);
  const depth = nearPlane - farPlane;
  if (!Number.isFinite(tanHalf) || tanHalf <= 1e-12 || depth === 0) return false;
  const f = 1 / tanHalf;
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (farPlane + nearPlane) / depth;
  out[11] = -1;
  out[14] = (2 * farPlane * nearPlane) / depth;
  return Number.isFinite(out[0]!) && Number.isFinite(out[10]!) && Number.isFinite(out[14]!);
}

export function isValidAabb3D(box: Aabb3D | null | undefined): box is Aabb3D {
  return Boolean(
    box &&
      isFiniteVec3(box.min) &&
      isFiniteVec3(box.max) &&
      box.min.x <= box.max.x &&
      box.min.y <= box.max.y &&
      box.min.z <= box.max.z
  );
}

export function intersectRayAabb(ray: Ray3D, box: Aabb3D): { hit: boolean; tMin: number } {
  if (
    !isFiniteVec3(ray.origin) ||
    !isFiniteVec3(ray.dir) ||
    !isValidAabb3D(box) ||
    (ray.dir.x === 0 && ray.dir.y === 0 && ray.dir.z === 0)
  ) {
    return { hit: false, tMin: Infinity };
  }
  let tMin = 0;
  let tMax = Infinity;
  const checkAxis = (o: number, d: number, mn: number, mx: number): boolean => {
    if (d === 0) return o >= mn && o <= mx;
    let t1 = (mn - o) / d;
    let t2 = (mx - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    return tMin <= tMax;
  };
  if (
    !checkAxis(ray.origin.x, ray.dir.x, box.min.x, box.max.x) ||
    !checkAxis(ray.origin.y, ray.dir.y, box.min.y, box.max.y) ||
    !checkAxis(ray.origin.z, ray.dir.z, box.min.z, box.max.z)
  ) {
    return { hit: false, tMin: Infinity };
  }
  return tMax >= 0 ? { hit: true, tMin } : { hit: false, tMin: Infinity };
}

export function intersectRayTriangle(
  ray: Ray3D,
  v0: Vec3,
  v1: Vec3,
  v2: Vec3
): { hit: boolean; distance: number; u: number; v: number } {
  const miss = { hit: false, distance: Infinity, u: 0, v: 0 };
  if (
    !isFiniteVec3(ray.origin) ||
    !isFiniteVec3(ray.dir) ||
    !isFiniteVec3(v0) ||
    !isFiniteVec3(v1) ||
    !isFiniteVec3(v2) ||
    (ray.dir.x === 0 && ray.dir.y === 0 && ray.dir.z === 0)
  ) {
    return miss;
  }
  const e1x = v1.x - v0.x;
  const e1y = v1.y - v0.y;
  const e1z = v1.z - v0.z;
  const e2x = v2.x - v0.x;
  const e2y = v2.y - v0.y;
  const e2z = v2.z - v0.z;

  const px = ray.dir.y * e2z - ray.dir.z * e2y;
  const py = ray.dir.z * e2x - ray.dir.x * e2z;
  const pz = ray.dir.x * e2y - ray.dir.y * e2x;

  const det = e1x * px + e1y * py + e1z * pz;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-8) return miss;

  const inv = 1 / det;
  const tx = ray.origin.x - v0.x;
  const ty = ray.origin.y - v0.y;
  const tz = ray.origin.z - v0.z;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return miss;

  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (ray.dir.x * qx + ray.dir.y * qy + ray.dir.z * qz) * inv;
  if (v < 0 || u + v > 1) return miss;

  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  if (!Number.isFinite(t) || t < 0) return miss;
  return { hit: true, distance: t, u, v };
}

function normalizePlaneEq(a: number, b: number, c: number, d: number): FrustumPlane | null {
  const maxAbs = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || !Number.isFinite(d) || maxAbs === 0) {
    return null;
  }
  const x = a / maxAbs;
  const y = b / maxAbs;
  const z = c / maxAbs;
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len <= 0) return null;
  return {
    nx: x / len,
    ny: y / len,
    nz: z / len,
    d: d / maxAbs / len,
  };
}

export function extractFrustumPlanesFromMatrix(viewProjColMajor: ArrayLike<number>): FrustumPlane[] | null {
  if (!viewProjColMajor || viewProjColMajor.length < 16) return null;
  for (let i = 0; i < 16; i += 1) {
    if (!Number.isFinite(viewProjColMajor[i])) return null;
  }
  const row = (r: number, c: number): number => viewProjColMajor[c * 4 + r]!;
  const specs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [1, 1],
    [-1, 1],
    [1, 2],
    [-1, 2],
  ];
  const planes: FrustumPlane[] = [];
  for (const [sign, axis] of specs) {
    const plane = normalizePlaneEq(
      row(3, 0) + sign * row(axis, 0),
      row(3, 1) + sign * row(axis, 1),
      row(3, 2) + sign * row(axis, 2),
      row(3, 3) + sign * row(axis, 3)
    );
    if (!plane) return null;
    planes.push(plane);
  }
  return planes;
}

export function extractOrthoFrustumPlanes(viewW: number, viewH: number, nearZ = -200, farZ = 200): FrustumPlane[] {
  return [
    { nx: 1, ny: 0, nz: 0, d: 0 },
    { nx: -1, ny: 0, nz: 0, d: viewW },
    { nx: 0, ny: 1, nz: 0, d: 0 },
    { nx: 0, ny: -1, nz: 0, d: viewH },
    { nx: 0, ny: 0, nz: 1, d: -nearZ },
    { nx: 0, ny: 0, nz: -1, d: farZ },
  ];
}

export function intersectFrustumAabb(planes: readonly FrustumPlane[], box: Aabb3D): boolean {
  if (!isValidAabb3D(box) || planes.length === 0) return false;
  for (const p of planes) {
    if (
      !Number.isFinite(p.nx) ||
      !Number.isFinite(p.ny) ||
      !Number.isFinite(p.nz) ||
      !Number.isFinite(p.d) ||
      (p.nx === 0 && p.ny === 0 && p.nz === 0)
    ) {
      return false;
    }
  }
  for (const p of planes) {
    const px = p.nx >= 0 ? box.max.x : box.min.x;
    const py = p.ny >= 0 ? box.max.y : box.min.y;
    const pz = p.nz >= 0 ? box.max.z : box.min.z;
    if (p.nx * px + p.ny * py + p.nz * pz + p.d < 0) return false;
  }
  return true;
}

export function validateMesh3D(mesh: GeneratedMeshSpec3D, maxTris = 800): MeshValidationReport {
  let nanVertices = 0;
  for (const v of mesh.vertices) {
    if (!isFiniteVec3(v)) nanVertices += 1;
  }
  let outOfRangeIndices = 0;
  let degenerateTris = 0;
  for (const t of mesh.triangles) {
    if (
      t.a < 0 ||
      t.a >= mesh.vertices.length ||
      t.b < 0 ||
      t.b >= mesh.vertices.length ||
      t.c < 0 ||
      t.c >= mesh.vertices.length
    ) {
      outOfRangeIndices += 1;
    } else if (t.a === t.b || t.b === t.c || t.a === t.c) {
      degenerateTris += 1;
    }
  }
  const withinLowEndBudget = mesh.triangles.length <= maxTris;
  return {
    valid: nanVertices === 0 && outOfRangeIndices === 0 && mesh.triangles.length > 0,
    vertexCount: mesh.vertices.length,
    triangleCount: mesh.triangles.length,
    nanVertices,
    outOfRangeIndices,
    degenerateTris,
    withinLowEndBudget,
  };
}

export const SCENE3D_MAX_NODES = 128;

export type Scene3DStatus = 'OK' | 'ERR_ARGUMENT' | 'ERR_CAPACITY' | 'ERR_NOT_FOUND' | 'ERR_RANGE';

export interface Scene3DHandle {
  readonly slot: number;
  readonly generation: number;
}

interface InternalScene3DNode {
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  ry: number;
  rz: number;
  rw: number;
  sx: number;
  sy: number;
  sz: number;
  world: Float32Array;
  parentSlot: number; // -1 for root
  parentGen: number;
  generation: number;
  active: boolean;
}

/**
 * Fixed-capacity, cycle-safe generational 3D scene graph matching portable-core/src/scene3d.c.
 * World matrices are computed into scratch storage and committed atomically.
 */
export class Scene3DHierarchy {
  readonly maxNodes: number;
  private readonly nodes: InternalScene3DNode[];
  private readonly computedWorld: Float32Array[];
  private readonly resolvedFlags: Uint8Array;
  private readonly pathScratch: Int32Array;
  private readonly localScratch = new Float32Array(16);
  private readonly worldScratch = new Float32Array(16);
  private count = 0;

  constructor(maxNodes = SCENE3D_MAX_NODES) {
    this.maxNodes = Math.max(1, Math.min(256, Math.floor(maxNodes)));
    this.nodes = Array.from({ length: this.maxNodes }, () => ({
      tx: 0,
      ty: 0,
      tz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      rw: 1,
      sx: 1,
      sy: 1,
      sz: 1,
      world: writeMat4Identity(new Float32Array(16)),
      parentSlot: -1,
      parentGen: 0,
      generation: 1,
      active: false,
    }));
    this.computedWorld = Array.from({ length: this.maxNodes }, () => new Float32Array(16));
    this.resolvedFlags = new Uint8Array(this.maxNodes);
    this.pathScratch = new Int32Array(this.maxNodes);
  }

  get activeCount(): number {
    return this.count;
  }

  private resolve(handle: Scene3DHandle | null | undefined): InternalScene3DNode | null {
    if (!handle || !Number.isInteger(handle.slot) || handle.slot < 0 || handle.slot >= this.maxNodes) return null;
    if (handle.generation <= 0) return null;
    const node = this.nodes[handle.slot]!;
    return node.active && node.generation === handle.generation ? node : null;
  }

  create(
    translation: Vec3 = { x: 0, y: 0, z: 0 },
    rotation: Quat = { x: 0, y: 0, z: 0, w: 1 },
    scale: Vec3 = { x: 1, y: 1, z: 1 }
  ): { status: Scene3DStatus; handle: Scene3DHandle | null } {
    if (!writeMat4FromTransform(translation, rotation, scale, this.localScratch)) {
      return { status: 'ERR_RANGE', handle: null };
    }
    for (let i = 0; i < this.maxNodes; i += 1) {
      const node = this.nodes[i]!;
      if (node.active) continue;
      node.tx = translation.x;
      node.ty = translation.y;
      node.tz = translation.z;
      node.rx = rotation.x;
      node.ry = rotation.y;
      node.rz = rotation.z;
      node.rw = rotation.w;
      node.sx = scale.x;
      node.sy = scale.y;
      node.sz = scale.z;
      node.world.set(this.localScratch);
      node.parentSlot = -1;
      node.parentGen = 0;
      node.active = true;
      this.count += 1;
      return { status: 'OK', handle: Object.freeze({ slot: i, generation: node.generation }) };
    }
    return { status: 'ERR_CAPACITY', handle: null };
  }

  destroy(handle: Scene3DHandle): Scene3DStatus {
    const node = this.resolve(handle);
    if (!node) return 'ERR_NOT_FOUND';
    for (let i = 0; i < this.maxNodes; i += 1) {
      const candidate = this.nodes[i]!;
      if (candidate.active && candidate.parentSlot === handle.slot && candidate.parentGen === handle.generation) {
        return 'ERR_RANGE';
      }
    }
    node.active = false;
    node.parentSlot = -1;
    node.parentGen = 0;
    node.generation = node.generation >= 0xffffffff ? 1 : node.generation + 1;
    this.count = Math.max(0, this.count - 1);
    return 'OK';
  }

  setParent(child: Scene3DHandle, parent: Scene3DHandle | null): Scene3DStatus {
    const childNode = this.resolve(child);
    if (!childNode) return 'ERR_NOT_FOUND';
    if (!parent) {
      childNode.parentSlot = -1;
      childNode.parentGen = 0;
      return 'OK';
    }
    if (!this.resolve(parent)) return 'ERR_NOT_FOUND';
    if (child.slot === parent.slot && child.generation === parent.generation) return 'ERR_RANGE';

    let cursorSlot = parent.slot;
    let cursorGen = parent.generation;
    for (let depth = 0; depth < this.maxNodes; depth += 1) {
      if (cursorSlot === child.slot && cursorGen === child.generation) return 'ERR_RANGE';
      const ancestor = this.resolve({ slot: cursorSlot, generation: cursorGen });
      if (!ancestor) return 'ERR_NOT_FOUND';
      if (ancestor.parentSlot < 0) {
        childNode.parentSlot = parent.slot;
        childNode.parentGen = parent.generation;
        return 'OK';
      }
      cursorSlot = ancestor.parentSlot;
      cursorGen = ancestor.parentGen;
    }
    return 'ERR_RANGE';
  }

  setLocalTransform(handle: Scene3DHandle, translation: Vec3, rotation: Quat, scale: Vec3): Scene3DStatus {
    const node = this.resolve(handle);
    if (!node) return 'ERR_NOT_FOUND';
    if (!writeMat4FromTransform(translation, rotation, scale, this.localScratch)) return 'ERR_RANGE';
    node.tx = translation.x;
    node.ty = translation.y;
    node.tz = translation.z;
    node.rx = rotation.x;
    node.ry = rotation.y;
    node.rz = rotation.z;
    node.rw = rotation.w;
    node.sx = scale.x;
    node.sy = scale.y;
    node.sz = scale.z;
    return 'OK';
  }

  updateWorld(): Scene3DStatus {
    this.resolvedFlags.fill(0);
    for (let start = 0; start < this.maxNodes; start += 1) {
      if (!this.nodes[start]!.active || this.resolvedFlags[start]) continue;
      let pathCount = 0;
      let cursor = start;
      while (!this.resolvedFlags[cursor]) {
        if (pathCount >= this.maxNodes) return 'ERR_RANGE';
        this.pathScratch[pathCount++] = cursor;
        const node = this.nodes[cursor]!;
        if (!node.active) return 'ERR_NOT_FOUND';
        if (node.parentSlot < 0) break;
        const parentNode = this.resolve({ slot: node.parentSlot, generation: node.parentGen });
        if (!parentNode) return 'ERR_NOT_FOUND';
        cursor = node.parentSlot;
      }

      while (pathCount > 0) {
        const slot = this.pathScratch[--pathCount]!;
        const node = this.nodes[slot]!;
        const okLocal = writeMat4FromTransform(
          { x: node.tx, y: node.ty, z: node.tz },
          { x: node.rx, y: node.ry, z: node.rz, w: node.rw },
          { x: node.sx, y: node.sy, z: node.sz },
          this.localScratch
        );
        if (!okLocal) return 'ERR_RANGE';
        if (node.parentSlot < 0) {
          this.computedWorld[slot]!.set(this.localScratch);
        } else {
          if (!this.resolvedFlags[node.parentSlot]) return 'ERR_RANGE';
          if (!writeMat4Multiply(this.computedWorld[node.parentSlot]!, this.localScratch, this.worldScratch)) {
            return 'ERR_RANGE';
          }
          this.computedWorld[slot]!.set(this.worldScratch);
        }
        this.resolvedFlags[slot] = 1;
      }
    }

    for (let i = 0; i < this.maxNodes; i += 1) {
      if (this.nodes[i]!.active) {
        this.nodes[i]!.world.set(this.computedWorld[i]!);
      }
    }
    return 'OK';
  }

  readWorld(handle: Scene3DHandle, outMat?: Float32Array): Float32Array | null {
    const node = this.resolve(handle);
    if (!node) return null;
    if (outMat && outMat.length >= 16) {
      outMat.set(node.world);
      return outMat;
    }
    return node.world.slice();
  }
}
