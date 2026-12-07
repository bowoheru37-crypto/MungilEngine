import * as THREE from 'three';
import {
  createAtmosphericSkyDome,
  createDriftingCloudDeck,
  createNatureShaderUniforms,
  type NatureShaderUniforms,
} from './natureShaders';

export type NatureQualityTier = 0 | 1 | 2;

export interface NatureWorld3DOptions {
  seed?: number;
  arenaRadius?: number;
  quality?: NatureQualityTier;
}

export interface NatureWorld3D {
  group: THREE.Group;
  uniforms: NatureShaderUniforms;
  step(deltaSeconds: number): void;
  dispose(): void;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14) >>> 0) >>> 0) / 4294967296;
  };
}

function setInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  position: THREE.Vector3,
  scale: THREE.Vector3,
  rotationY: number,
  dummy: THREE.Object3D
): void {
  dummy.position.copy(position);
  dummy.scale.copy(scale);
  dummy.rotation.set(0, rotationY, 0);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

/**
 * Adds a bounded, deterministic outdoor dressing layer around the existing gameplay arena.
 * It is presentation-only: it never creates physics bodies or changes authoritative world state.
 */
export function createNatureWorld3D(options: NatureWorld3DOptions = {}): NatureWorld3D {
  const seed = Number.isSafeInteger(options.seed) ? Number(options.seed) : 1337;
  const arenaRadius = Number.isFinite(options.arenaRadius)
    ? Math.max(4, Math.min(128, Number(options.arenaRadius)))
    : 16;
  const quality: NatureQualityTier = options.quality === 0 ? 0 : options.quality === 2 ? 2 : 1;
  const random = seededRandom(seed);
  const group = new THREE.Group();
  group.name = 'mungil_nature_world';
  const uniforms = createNatureShaderUniforms(arenaRadius + 3);
  const sky = createAtmosphericSkyDome(uniforms, 195);
  group.add(sky.mesh);

  const cloudCount = quality === 0 ? 6 : quality === 1 ? 12 : 18;
  const clouds = createDriftingCloudDeck(seed ^ 0x51f15e, cloudCount);
  group.add(clouds.instancedMesh);

  const treeCount = quality === 0 ? 12 : quality === 1 ? 28 : 44;
  const trunkGeometry = new THREE.CylinderGeometry(0.12, 0.2, 2.2, 5);
  const crownGeometry = new THREE.IcosahedronGeometry(1, 1);
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#60452e', roughness: 0.94, metalness: 0,
  });
  const crownMaterial = new THREE.MeshStandardMaterial({
    color: '#315f3b', roughness: 0.92, metalness: 0,
  });
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeometry, crownMaterial, treeCount);
  trunks.name = 'nature_tree_trunks';
  crowns.name = 'nature_tree_canopies';
  trunks.castShadow = quality > 0;
  crowns.castShadow = quality > 0;
  trunks.receiveShadow = true;
  crowns.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeCount; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = arenaRadius + 8 + random() * (quality === 0 ? 12 : 28);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const height = 2.8 + random() * 2.6;
    const crownScale = 1.15 + random() * 1.1;
    setInstance(trunks, i, new THREE.Vector3(x, height * 0.5, z), new THREE.Vector3(0.75, height / 2.2, 0.75), random() * Math.PI, dummy);
    setInstance(crowns, i, new THREE.Vector3(x, height + crownScale * 0.45, z), new THREE.Vector3(crownScale, crownScale * 0.9, crownScale), random() * Math.PI, dummy);
    const tint = new THREE.Color().setHSL(0.29 + random() * 0.07, 0.28 + random() * 0.2, 0.22 + random() * 0.13);
    crowns.setColorAt(i, tint);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  group.add(trunks, crowns);

  const grassCount = quality === 0 ? 48 : quality === 1 ? 112 : 192;
  const grassGeometry = new THREE.ConeGeometry(0.12, 0.72, 3, 1);
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: '#65934d', roughness: 0.98, metalness: 0,
    side: THREE.DoubleSide,
  });
  const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, grassCount);
  grass.name = 'nature_grass_instances';
  grass.castShadow = false;
  grass.receiveShadow = true;
  for (let i = 0; i < grassCount; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = arenaRadius + 1.8 + random() * 10;
    const height = 0.55 + random() * 0.65;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    setInstance(grass, i, new THREE.Vector3(x, height * 0.5, z), new THREE.Vector3(0.65 + random() * 0.5, height, 0.65 + random() * 0.5), random() * Math.PI, dummy);
    grass.setColorAt(i, new THREE.Color().setHSL(0.25 + random() * 0.1, 0.35 + random() * 0.28, 0.28 + random() * 0.18));
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  group.add(grass);

  let disposed = false;
  return {
    group,
    uniforms,
    step(deltaSeconds: number): void {
      if (disposed) return;
      const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(0.05, deltaSeconds)) : 0;
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 4096;
      clouds.step(dt);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      clouds.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      trunkGeometry.dispose();
      crownGeometry.dispose();
      trunkMaterial.dispose();
      crownMaterial.dispose();
      grassGeometry.dispose();
      grassMaterial.dispose();
      group.clear();
    },
  };
}
