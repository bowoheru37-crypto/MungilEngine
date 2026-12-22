import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  Axe,
  Backpack,
  BookOpen,
  Flame,
  Hammer,
  MessageCircle,
  MoreHorizontal,
  Pause,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Utensils,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { createMungilAudioBus, type MungilAudioBus } from '../engine/audio';
import {
  createAudioFxPresetConfig,
  loadSavedAudioFxConfig,
  normalizeAudioFxConfig,
  saveAudioFxConfig,
  type AudioFxConfig,
  type AudioFxPresetId,
} from '../engine/audioEqualizer';
import { AudioFxOverlay, type AudioFxTestSoundKind } from './AudioFxOverlay';
import { mungilDiagnostics } from '../engine/diagnostics/logStorage';
import { cloudSaveManager } from '../engine/cloudSaveSync';
import {
  ConfigurableParticleEmitter,
  createParticlePresetConfig,
  createThreeParticleRig,
  normalizeParticleConfig,
  type ParticleEmitterAnchor,
  type ParticleEmitterConfig,
  type ParticleEmitterPresetId,
} from '../engine/vfxParticles';
import {
  createContactShadowTexture,
  disposeThreeTree,
  loadStandardizedGlbFromBytes,
  loadTextureFromImageBytes,
  type StandardizedGlbModel,
} from '../engine/glbRuntime';
import { attachLiveAudioSlots, liveAssetBridge } from '../engine/liveAssetBridge';
import {
  applyAnimatedWaterShader,
  applyFoliageWindShader,
  applyPhotorealisticTerrainShader,
  createAtmosphericSkyDome,
  createDriftingCloudDeck,
  createNatureShaderUniforms,
  type NatureShaderUniforms,
} from '../engine/natureShaders';
import { BatterySaverUtility, DynamicResolutionScaler, type PowerScheduleDecision } from '../engine/powerScaler';
import {
  buildInstancedMeadowTuftsSpec,
  computeGroundAwareCameraPosition,
  createGroundNaturePbrTextureSet,
  type CameraTerrainGuardOutput,
} from '../engine/proceduralPbrTextures';
import { FixedStepClock } from '../engine/runtime/core';
import { readStandardGamepadInput } from '../engine/runtime/deviceInput';
import {
  defaultOfflineNpcAdapter,
  openNpcDialogue,
  type NpcDialogueChoice,
  type NpcDialogueTurn,
} from '../sandbox/npcAi';
import {
  confirmRespawnAtCheckpoint,
  craftRecipe,
  createSandboxWorld,
  eatFoodItem,
  findNearestInteractableNode,
  getPlacementPreviewCoords,
  harvestNode,
  hasSavedSandboxWorld,
  loadSandboxWorldSlot,
  placeStructureBlock,
  removeNearestStructure,
  restoreSandboxWorldFromSlot,
  saveSandboxWorld,
  stepSandboxWorld,
} from '../sandbox/sandboxSim';
import type {
  HotbarSlotId,
  ItemId,
  QualityPreset,
  SandboxPerformanceMetrics,
  SandboxStatus,
  SandboxWorldState,
  StructureBlock,
  StructureKind,
} from '../sandbox/types';
import {
  ISLAND_RADIUS,
  QUALITY_PRESETS,
  groundHeightAt,
  normalizeSeed,
} from '../sandbox/worldGen';
import {
  InventoryCraftingModal,
  NpcDialogueModal,
  PauseSettingsModal,
  QuestJournalModal,
  RespawnOverlay,
  SandboxTitleOverlay,
  VictoryOverlay,
} from './SandboxModals';

import type { ArtStyleId } from '../engine/types';

export interface SandboxViewportProps {
  autoStart?: boolean;
  styleId?: ArtStyleId;
  initialSeed?: number;
  initialBrief?: string;
  onSwitchToClassicModes: () => void;
}

const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camGuardOut: CameraTerrainGuardOutput = { x: 0, y: 0, z: 0, pulledIn: false };
const _frustum = new THREE.Frustum();
const _projScreenMat = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _dummy = new THREE.Object3D();
const _instTint = new THREE.Color();
const _particleOrigin = { x: 0, y: 0, z: 0 };

function buildTerrainGeometry(seed: number): THREE.PlaneGeometry {
  const size = 160;
  const segs = 64;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = groundHeightAt(seed, x, z);
    pos.setY(i, h);

    const r = Math.hypot(x, z);
    if (h < 0.55) {
      cColor.set('#e7cf9e'); // Warm beach sand
    } else if (r < 18.5) {
      cColor.set('#84b96a'); // Sunlit village meadow
    } else if (h > 4.2 || (x > 10 && z < 8)) {
      cColor.set(h > 6.4 ? '#94a3b8' : '#64748b'); // Rocky highland stone & slate
    } else {
      cColor.set('#3d8b53'); // Forest moss green
    }
    colors[i * 3] = cColor.r;
    colors[i * 3 + 1] = cColor.g;
    colors[i * 3 + 2] = cColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildCharacterRig(
  tunicColor: string,
  hatColor: string,
  shadowTex: THREE.CanvasTexture,
  hasTool: boolean
): { group: THREE.Group; proceduralRoot: THREE.Group; customMount: THREE.Group; armGroup: THREE.Group } {
  const group = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const proceduralRoot = new THREE.Group();
  group.add(proceduralRoot);

  const customMount = new THREE.Group();
  group.add(customMount);

  const tunicMat = new THREE.MeshStandardMaterial({ color: tunicColor, roughness: 0.72, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#fde0b6', roughness: 0.55, metalness: 0.02 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.8, metalness: 0.1 });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.65, metalness: 0.1 });

  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.62, 8), leatherMat);
  legs.position.y = 0.31;
  legs.castShadow = true;
  proceduralRoot.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.38), tunicMat);
  torso.position.y = 0.96;
  torso.castShadow = true;
  proceduralRoot.add(torso);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.24), leatherMat);
  pack.position.set(0, 1.0, -0.28);
  proceduralRoot.add(pack);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 10), skinMat);
  head.position.y = 1.54;
  head.castShadow = true;
  proceduralRoot.add(head);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.08, 12), hatMat);
  brim.position.y = 1.72;
  proceduralRoot.add(brim);

  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.34, 10), hatMat);
  crown.position.y = 1.9;
  proceduralRoot.add(crown);

  const armGroup = new THREE.Group();
  armGroup.position.set(0.42, 1.12, 0.08);
  if (hasTool) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.82, 6), leatherMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.34;
    armGroup.add(shaft);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.24, 0.14),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.65 })
    );
    blade.position.set(0, 0.06, 0.72);
    armGroup.add(blade);
  } else {
    const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.22), leatherMat);
    satchel.position.set(0, -0.18, 0.1);
    armGroup.add(satchel);
  }
  proceduralRoot.add(armGroup);

  return { group, proceduralRoot, customMount, armGroup };
}

function buildLandmarkGroup(kind: string, shadowTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85, metalness: 0.08 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.75, metalness: 0.05 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.7, metalness: 0.05 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: '#f1e7d2', roughness: 0.88, metalness: 0.02 });
  const emberMat = new THREE.MeshStandardMaterial({
    color: '#fb923c',
    emissive: '#f97316',
    emissiveIntensity: 1.7,
    roughness: 0.25,
  });

  if (kind === 'cottage') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.5, 4.2), stoneMat);
    base.position.y = 0.25;
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.3, 3.8), plasterMat);
    walls.position.y = 1.65;
    walls.castShadow = true;
    walls.receiveShadow = true;
    g.add(walls);

    const beamL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.35, 3.95), timberMat);
    beamL.position.set(-2.12, 1.65, 0);
    g.add(beamL);
    const beamR = beamL.clone();
    beamR.position.x = 2.12;
    g.add(beamR);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.45, 2.0, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 3.75;
    roof.castShadow = true;
    g.add(roof);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.65, 0.2), timberMat);
    door.position.set(0, 1.32, 1.92);
    g.add(door);

    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.32), emberMat);
    lantern.position.set(0.85, 2.1, 2.08);
    g.add(lantern);
  } else if (kind === 'stall') {
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 1.4), timberMat);
    counter.position.y = 0.45;
    counter.castShadow = true;
    g.add(counter);

    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6), timberMat);
    postL.position.set(-1.25, 1.2, 0.55);
    g.add(postL);
    const postR = postL.clone();
    postR.position.x = 1.25;
    g.add(postR);

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 0.22, 1.9),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.68 })
    );
    awning.position.set(0, 2.4, 0);
    awning.rotation.x = 0.16;
    awning.castShadow = true;
    g.add(awning);
  } else if (kind === 'hearth') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.24, 7, 12), stoneMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.18;
    g.add(ring);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.1, 7), emberMat);
    flame.position.y = 0.65;
    flame.name = 'hearthFlame';
    g.add(flame);

    const light = new THREE.PointLight('#fb923c', 1.8, 13, 1.6);
    light.position.set(0, 1.6, 0);
    g.add(light);
  } else if (kind === 'watchtower') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 1.2, 8), stoneMat);
    plinth.position.y = 0.6;
    plinth.castShadow = true;
    g.add(plinth);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 4.2, 8), timberMat);
    tower.position.y = 3.2;
    tower.castShadow = true;
    g.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.5, 8), roofMat);
    roof.position.y = 6.0;
    roof.castShadow = true;
    g.add(roof);
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.5 })
    );
    beacon.position.y = 7.1;
    g.add(beacon);
  } else {
    // Signpost
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    g.add(shadow);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.9, 6), timberMat);
    post.position.y = 0.95;
    g.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 0.1), plasterMat);
    board.position.set(0.2, 1.65, 0);
    g.add(board);
  }

  return g;
}

function prepMergedPart(
  geo: THREE.BufferGeometry,
  tx = 0,
  ty = 0,
  tz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (tx !== 0 || ty !== 0 || tz !== 0) g.translate(tx, ty, tz);
  g.computeVertexNormals();
  return g;
}

function mergeNonIndexedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

interface ResourceBatchPool {
  group: THREE.Group;
  shadowMesh: THREE.InstancedMesh;
  woodTrunk: THREE.InstancedMesh;
  woodCanopyHigh: THREE.InstancedMesh;
  woodLow: THREE.InstancedMesh;
  stoneHigh: THREE.InstancedMesh;
  stoneLow: THREE.InstancedMesh;
  oreBase: THREE.InstancedMesh;
  oreCrystal: THREE.InstancedMesh;
  oreLow: THREE.InstancedMesh;
  berryBushHigh: THREE.InstancedMesh;
  berryFruit: THREE.InstancedMesh;
  berryLow: THREE.InstancedMesh;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

function createResourceBatchPool(
  nodes: SandboxWorldState['island']['nodes'],
  shadowTex: THREE.CanvasTexture,
  natureUniforms: NatureShaderUniforms,
  seed: number,
  foliageDensity: number
): ResourceBatchPool {
  const group = new THREE.Group();
  const totalCount = Math.max(1, nodes.length);
  const woodCount = Math.max(1, nodes.filter((n) => n.kind === 'wood').length);
  const stoneCount = Math.max(1, nodes.filter((n) => n.kind === 'stone').length);
  const oreCount = Math.max(1, nodes.filter((n) => n.kind === 'ore').length);
  const berryCount = Math.max(1, nodes.filter((n) => n.kind === 'berry').length);

  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  shadowGeo.translate(0, 0.02, 0);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.85, metalness: 0.04 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#228b3b', roughness: 0.72, metalness: 0.03 });
  applyFoliageWindShader(leafMat, natureUniforms, { baseHeight: 1.6, amplitude: 0.14, variant: 'canopy' });
  const rockMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.88, metalness: 0.08 });
  const oreBaseMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85, metalness: 0.15 });
  const gemMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 1.2,
    roughness: 0.22,
    metalness: 0.45,
  });
  const bushMat = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.78 });
  applyFoliageWindShader(bushMat, natureUniforms, { baseHeight: 0.12, amplitude: 0.07, variant: 'bush' });
  const berryMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 });

  // Single-draw-call meadow grass tufts grounded across meadow & forest hills
  const bladeA = prepMergedPart(new THREE.ConeGeometry(0.11, 0.55, 3), 0, 0.275, 0);
  const bladeB = prepMergedPart(new THREE.ConeGeometry(0.09, 0.45, 3), 0.14, 0.225, 0.08);
  const bladeC = prepMergedPart(new THREE.ConeGeometry(0.09, 0.48, 3), -0.12, 0.24, -0.09);
  const grassGeo = mergeNonIndexedParts([bladeA, bladeB, bladeC]);
  const grassMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, metalness: 0.02 });
  applyFoliageWindShader(grassMat, natureUniforms, { baseHeight: 0.04, amplitude: 0.16, variant: 'grass' });
  const tuftSpec = buildInstancedMeadowTuftsSpec(
    seed,
    foliageDensity,
    (x, z) => groundHeightAt(seed, x, z),
    ISLAND_RADIUS - 8
  );
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, Math.max(1, tuftSpec.count));
  grassMesh.count = tuftSpec.count;
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;
  for (let i = 0; i < tuftSpec.count; i++) {
    _dummy.position.set(tuftSpec.positionsX[i]!, tuftSpec.positionsY[i]!, tuftSpec.positionsZ[i]!);
    _dummy.rotation.set(0, tuftSpec.rotationsY[i]!, 0);
    _dummy.scale.setScalar(tuftSpec.scales[i]!);
    _dummy.updateMatrix();
    grassMesh.setMatrixAt(i, _dummy.matrix);
    _instTint.setRGB(tuftSpec.tintsRgb[i * 3]!, tuftSpec.tintsRgb[i * 3 + 1]!, tuftSpec.tintsRgb[i * 3 + 2]!);
    grassMesh.setColorAt(i, _instTint);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  group.add(grassMesh);

  const woodTrunkGeo = prepMergedPart(new THREE.CylinderGeometry(0.22, 0.36, 2.2, 7), 0, 1.1, 0);
  const woodCanopyHighGeo = mergeNonIndexedParts([
    prepMergedPart(new THREE.ConeGeometry(1.45, 2.1, 7), 0, 2.75, 0),
    prepMergedPart(new THREE.ConeGeometry(1.1, 1.8, 7), 0, 3.85, 0),
    prepMergedPart(new THREE.ConeGeometry(0.7, 1.35, 7), 0, 4.75, 0),
  ]);
  const woodLowGeo = prepMergedPart(new THREE.ConeGeometry(1.3, 3.6, 5), 0, 2.1, 0);

  const stoneHighGeo = mergeNonIndexedParts([
    prepMergedPart(new THREE.DodecahedronGeometry(0.95, 0), 0, 0.7, 0, 1.2, 0.85, 1.0),
    prepMergedPart(new THREE.DodecahedronGeometry(0.55, 0), 0.65, 0.4, 0.3),
  ]);
  const stoneLowGeo = prepMergedPart(new THREE.DodecahedronGeometry(0.95, 0), 0, 0.65, 0);

  const oreBaseGeo = prepMergedPart(new THREE.DodecahedronGeometry(0.9, 0), 0, 0.65, 0);
  const oreCrystalGeo = mergeNonIndexedParts([
    prepMergedPart(new THREE.OctahedronGeometry(0.36, 0), 0.35, 1.05, 0.2),
    prepMergedPart(new THREE.OctahedronGeometry(0.28, 0), -0.35, 0.95, -0.15),
  ]);
  const oreLowGeo = prepMergedPart(new THREE.DodecahedronGeometry(0.85, 0), 0, 0.65, 0);

  const berryBushHighGeo = prepMergedPart(new THREE.DodecahedronGeometry(0.68, 0), 0, 0.52, 0);
  const berryParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    berryParts.push(
      prepMergedPart(
        new THREE.SphereGeometry(0.11, 6, 6),
        Math.cos(a) * 0.45,
        0.58 + (i % 2) * 0.14,
        Math.sin(a) * 0.45
      )
    );
  }
  const berryFruitGeo = mergeNonIndexedParts(berryParts);
  const berryLowGeo = prepMergedPart(new THREE.DodecahedronGeometry(0.62, 0), 0, 0.5, 0);

  const makeInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number,
    castShadow = false
  ): THREE.InstancedMesh => {
    const inst = new THREE.InstancedMesh(geo, mat, capacity);
    inst.count = 0;
    inst.frustumCulled = false;
    inst.castShadow = castShadow;
    inst.receiveShadow = castShadow;
    group.add(inst);
    return inst;
  };

  const shadowMesh = makeInstanced(shadowGeo, shadowMat, totalCount, false);
  const woodTrunk = makeInstanced(woodTrunkGeo, trunkMat, woodCount, true);
  const woodCanopyHigh = makeInstanced(woodCanopyHighGeo, leafMat, woodCount, true);
  const woodLow = makeInstanced(woodLowGeo, leafMat, woodCount, false);
  const stoneHigh = makeInstanced(stoneHighGeo, rockMat, stoneCount, true);
  const stoneLow = makeInstanced(stoneLowGeo, rockMat, stoneCount, false);
  const oreBase = makeInstanced(oreBaseGeo, oreBaseMat, oreCount, true);
  const oreCrystal = makeInstanced(oreCrystalGeo, gemMat, oreCount, false);
  const oreLow = makeInstanced(oreLowGeo, gemMat, oreCount, false);
  const berryBushHigh = makeInstanced(berryBushHighGeo, bushMat, berryCount, false);
  const berryFruit = makeInstanced(berryFruitGeo, berryMat, berryCount, false);
  const berryLow = makeInstanced(berryLowGeo, bushMat, berryCount, false);

  return {
    group,
    shadowMesh,
    woodTrunk,
    woodCanopyHigh,
    woodLow,
    stoneHigh,
    stoneLow,
    oreBase,
    oreCrystal,
    oreLow,
    berryBushHigh,
    berryFruit,
    berryLow,
    geometries: [
      shadowGeo,
      woodTrunkGeo,
      woodCanopyHighGeo,
      woodLowGeo,
      stoneHighGeo,
      stoneLowGeo,
      oreBaseGeo,
      oreCrystalGeo,
      oreLowGeo,
      berryBushHighGeo,
      berryFruitGeo,
      berryLowGeo,
      grassGeo,
    ],
    materials: [shadowMat, trunkMat, leafMat, rockMat, oreBaseMat, gemMat, bushMat, berryMat, grassMat],
  };
}

function disposeResourceBatchPool(pool: ResourceBatchPool | null): void {
  if (!pool) return;
  for (const g of pool.geometries) g.dispose();
  for (const m of pool.materials) m.dispose();
}

function buildStructureMesh(blk: StructureBlock): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.72, metalness: 0.05 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.8, metalness: 0.08 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85, metalness: 0.1 });

  if (blk.kind === 'timber_wall') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.55, 1.45), woodMat);
    body.position.y = 0.78;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.22, 1.52), trimMat);
    cap.position.y = 1.55;
    g.add(cap);
  } else if (blk.kind === 'timber_floor') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 1.48), woodMat);
    deck.position.y = 0.12;
    deck.receiveShadow = true;
    g.add(deck);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.35), trimMat);
    beam.position.y = 0.25;
    g.add(beam);
  } else if (blk.kind === 'stone_wall') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.46, 1.58, 1.46), stoneMat);
    body.position.y = 0.79;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
  } else {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.14, 6, 10), stoneMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    g.add(ring);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.75, 6),
      new THREE.MeshStandardMaterial({
        color: '#fb923c',
        emissive: '#f97316',
        emissiveIntensity: 1.6,
        roughness: 0.25,
      })
    );
    flame.position.y = 0.45;
    g.add(flame);
  }
  g.position.set(blk.x, blk.y, blk.z);
  return g;
}

export const SandboxViewport: React.FC<SandboxViewportProps> = ({
  autoStart = false,
  styleId = 'pixel',
  initialSeed = 4207,
  initialBrief = '',
  onSwitchToClassicModes,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const savedInitially = hasSavedSandboxWorld();
  const safeInitialSeed = Number.isSafeInteger(initialSeed) ? initialSeed : 4207;

  const [seedInput, setSeedInput] = useState(String(safeInitialSeed));
  const [qualityState, setQualityState] = useState<QualityPreset>('medium');
  const [touchControlsVisible, setTouchControlsVisible] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [initialWorld] = useState(() => {
    const world = createSandboxWorld(safeInitialSeed, 'medium', autoStart);
    if (initialBrief.trim()) world.lastEventText = initialBrief.trim().slice(0, 180);
    return world;
  });
  const worldRef = useRef<SandboxWorldState>(initialWorld);

  // Input refs (zero React reconciliation in simulation loop)
  const keysRef = useRef<Set<string>>(new Set());
  const gamepadButtonsRef = useRef<readonly boolean[]>([]);
  const jumpQueuedRef = useRef(false);
  const lookDeltaRef = useRef<{ yaw: number; pitch: number }>({ yaw: 0, pitch: 0 });
  const joyRef = useRef<{ active: boolean; x: number; y: number; originX: number; originY: number; pointerId: number | null }>({
    active: false,
    x: 0,
    y: 0,
    originX: 0,
    originY: 0,
    pointerId: null,
  });
  const camDragRef = useRef<{ active: boolean; lastX: number; lastY: number; pointerId: number | null; movedDist: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
    pointerId: null,
    movedDist: 0,
  });
  useEffect(() => {
    const pointerQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)')
      : null;
    const updateTouchAvailability = () => {
      setTouchControlsVisible(Boolean(pointerQuery?.matches || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)));
    };
    updateTouchAvailability();
    pointerQuery?.addEventListener?.('change', updateTouchAvailability);
    window.addEventListener('orientationchange', updateTouchAvailability);
    return () => {
      pointerQuery?.removeEventListener?.('change', updateTouchAvailability);
      window.removeEventListener('orientationchange', updateTouchAvailability);
    };
  }, []);

  const sceneRebuildRef = useRef<() => void>(() => undefined);
  const structureSyncRef = useRef<() => void>(() => undefined);
  const qualityApplyRef = useRef<(q: QualityPreset) => void>(() => undefined);
  const batterySaverRef = useRef(
    new BatterySaverUtility({
      profile: 'auto',
      activeFps: 45,
      idleFps: 12,
      idleThresholdMs: 9000,
    })
  );
  const resolutionScalerRef = useRef(
    new DynamicResolutionScaler({
      targetFps: 30,
      minScale: 0.6,
      maxScale: 1.0,
      initialScale: 0.85,
      maxDpr: 1.5,
      sampleCount: 30,
    })
  );
  const audioRef = useRef<MungilAudioBus | null>(null);
  const [isMuted, setIsMuted] = useState(false);

  const toggleMute = () => {
    const bus = audioRef.current;
    if (!bus) return;
    bus.unlock();
    const nextMuted = bus.toggleMuted();
    setIsMuted(nextMuted);
    if (!nextMuted) bus.playUi();
  };

  const [hud, setHud] = useState({
    status: worldRef.current.status as SandboxStatus,
    health: 100,
    stamina: 100,
    food: 88,
    biome: 'village',
    selectedHotbar: 'tool_action' as HotbarSlotId,
    wood: 0,
    stone: 0,
    ore: 0,
    berry: 2,
    ration: 1,
    hasAxe: false,
    hasPick: false,
    timberWall: 0,
    timberFloor: 0,
    stoneWall: 0,
    campfire: 0,
    questStage: worldRef.current.quest.stage,
    blocksPlaced: 0,
    npcNear: false,
    nodePrompt: '',
    banner: worldRef.current.lastEventText,
    respawnSec: 0,
    seed: worldRef.current.seed,
  });

  const [metrics, setMetrics] = useState<SandboxPerformanceMetrics>({
    fps: 30,
    frameTimeMs: 16.0,
    ramMb: null,
    drawCalls: 0,
    loadTimeMs: 0,
    visibleChunks: 0,
    lodTierSummary: 'LOD0+1',
    renderScale: 0.85,
    powerMode: 'active',
  });

  const [activeModal, setActiveModal] = useState<'none' | 'bag' | 'quest' | 'dialogue'>('none');
  const activeModalRef = useRef(activeModal);
  activeModalRef.current = activeModal;
  const [particlesOpen, setParticlesOpen] = useState(false);
  const [audioFxOpen, setAudioFxOpen] = useState(false);
  const [audioFxConfig, setAudioFxConfig] = useState<AudioFxConfig>(loadSavedAudioFxConfig);
  const audioFxConfigRef = useRef<AudioFxConfig>(audioFxConfig);
  const [particleConfig, setParticleConfig] = useState<ParticleEmitterConfig>(() =>
    createParticlePresetConfig('magic_aura')
  );
  const [activeParticleCount, setActiveParticleCount] = useState(0);
  const particleConfigRef = useRef<ParticleEmitterConfig>(particleConfig);
  const particleBurstQueueRef = useRef<number>(0);
  const particleClearQueueRef = useRef<boolean>(false);
  const hearthCoordRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 1.0, z: -2.0 });
  const [dialogueTurn, setDialogueTurn] = useState<NpcDialogueTurn | null>(null);
  const [aiEnhancing, setAiEnhancing] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState('');
  const [hasSaved, setHasSaved] = useState(savedInitially);
  const [joyOffset, setJoyOffset] = useState({ x: 0, y: 0 });
  const [webglContextLost, setWebglContextLost] = useState(false);

  const updateAudioFxConfig = (updater: (prev: AudioFxConfig) => AudioFxConfig) => {
    setAudioFxConfig((prev) => {
      const next = normalizeAudioFxConfig(updater(prev));
      audioFxConfigRef.current = next;
      audioRef.current?.setAudioFxConfig(next);
      saveAudioFxConfig(next);
      return next;
    });
  };

  const handleSelectAudioFxPreset = (presetId: AudioFxPresetId) => {
    const next = createAudioFxPresetConfig(presetId);
    audioFxConfigRef.current = next;
    setAudioFxConfig(next);
    audioRef.current?.setAudioFxConfig(next);
    saveAudioFxConfig(next);
    audioRef.current?.unlock();
    audioRef.current?.playUi();
  };

  const handleTestAudioFxSound = (kind: AudioFxTestSoundKind) => {
    const bus = audioRef.current;
    if (!bus) return;
    if (bus.isMuted()) {
      bus.setMuted(false);
      setIsMuted(false);
    }
    bus.unlock();
    bus.setAudioFxConfig(audioFxConfigRef.current);
    if (kind === 'shard') bus.playShard();
    else if (kind === 'hit') bus.playEnemyHit(false);
    else bus.playJump();
  };

  const updateParticleConfig = (updater: (prev: ParticleEmitterConfig) => ParticleEmitterConfig) => {
    setParticleConfig((prev) => {
      const next = normalizeParticleConfig(updater(prev));
      particleConfigRef.current = next;
      return next;
    });
  };

  const handleSelectParticlePreset = (preset: ParticleEmitterPresetId) => {
    const next = createParticlePresetConfig(preset, {
      enabled: true,
      anchor: preset === 'dust' ? 'ambient' : particleConfigRef.current.anchor,
    });
    particleConfigRef.current = next;
    setParticleConfig(next);
    particleClearQueueRef.current = true;
    particleBurstQueueRef.current = 18;
    audioRef.current?.playUi();
  };

  const handleTriggerParticleBurst = () => {
    particleBurstQueueRef.current = Math.max(particleBurstQueueRef.current, 24);
    audioRef.current?.playUi();
  };

  const syncHudFromWorld = () => {
    const w = worldRef.current;
    const nearNode = findNearestInteractableNode(w, 4.2);
    const npcDist = Math.hypot(w.npc.x - w.player.x, w.npc.z - w.player.z);
    setHud({
      status: w.status,
      health: Math.round(w.player.health),
      stamina: Math.round(w.player.stamina),
      food: Math.round(w.player.food),
      biome: w.player.biome,
      selectedHotbar: w.selectedHotbar,
      wood: w.inventory.wood,
      stone: w.inventory.stone,
      ore: w.inventory.ore,
      berry: w.inventory.berry,
      ration: w.inventory.ration,
      hasAxe: w.inventory.stone_axe > 0,
      hasPick: w.inventory.stone_pickaxe > 0,
      timberWall: w.inventory.timber_wall,
      timberFloor: w.inventory.timber_floor,
      stoneWall: w.inventory.stone_wall,
      campfire: w.inventory.campfire,
      questStage: w.quest.stage,
      blocksPlaced: w.structures.filter((s) => s.placedByPlayer).length,
      npcNear: npcDist <= 5.2,
      nodePrompt: nearNode ? `${nearNode.kind.toUpperCase()} (${nearNode.hp}/${nearNode.maxHp})` : '',
      banner: w.lastEventText,
      respawnSec: w.respawnTimerSec,
      seed: w.seed,
    });
  };

  // Audio lifecycle (StrictMode-safe) + live uploaded BGM/SFX sync
  useEffect(() => {
    const bus = createMungilAudioBus({
      onDiagnostic: (ev) => {
        mungilDiagnostics.record({
          category: 'audio',
          severity: ev.severity,
          code: ev.code,
          message: ev.message,
          fields: ev.fields,
        });
      },
    });
    bus.setAudioFxConfig(audioFxConfigRef.current);
    audioRef.current = bus;

    const onVis = () => {
      if (document.hidden) bus.suspend();
      else bus.resume();
    };
    const detachBattery = batterySaverRef.current.attachBatteryMonitor(
      navigator as unknown as Parameters<BatterySaverUtility['attachBatteryMonitor']>[0],
      document
    );
    document.addEventListener('visibilitychange', onVis);
    const detachAudioSlots = attachLiveAudioSlots(bus);

    return () => {
      detachAudioSlots();
      detachBattery();
      document.removeEventListener('visibilitychange', onVis);
      bus.dispose();
      if (audioRef.current === bus) {
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setStyleTheme(styleId ?? 'pixel');
  }, [styleId]);

  // Keep body[data-state] strictly synced for E2E & Accessibility state checks
  useEffect(() => {
    document.body.dataset.state =
      hud.status === 'victory' || hud.status === 'respawn' ? 'gameover' : hud.status;
  }, [hud.status]);

  // Actions
  const handleStartNewWorld = () => {
    const parsed = normalizeSeed(seedInput);
    const nextWorld = createSandboxWorld(parsed, qualityState, true);
    worldRef.current = nextWorld;
    setActiveModal('none');
    setDialogueTurn(null);
    setSaveFeedback('');
    sceneRebuildRef.current();
    qualityApplyRef.current(qualityState);
    audioRef.current?.unlock();
    audioRef.current?.setStyleTheme(styleId ?? 'pixel');
    audioRef.current?.setChapter(1);
    audioRef.current?.playUi();
    syncHudFromWorld();
    (document.activeElement as HTMLElement | null)?.blur?.();
  };

  const handleContinueSaved = () => {
    const slot = loadSandboxWorldSlot();
    if (!slot) return;
    const restored = restoreSandboxWorldFromSlot(slot, true);
    worldRef.current = restored;
    setSeedInput(String(restored.seed));
    setQualityState(restored.qualityPreset);
    setActiveModal('none');
    setDialogueTurn(null);
    setSaveFeedback('');
    sceneRebuildRef.current();
    qualityApplyRef.current(restored.qualityPreset);
    audioRef.current?.unlock();
    audioRef.current?.playUi();
    syncHudFromWorld();
    (document.activeElement as HTMLElement | null)?.blur?.();
  };

  const handlePrimaryAction = () => {
    const w = worldRef.current;
    if (w.status !== 'playing') return;
    audioRef.current?.unlock();
    const slot = w.selectedHotbar;
    if (slot === 'tool_action') {
      const res = harvestNode(w);
      if (res.ok) {
        if (!audioRef.current?.playCustomSfx()) {
          (audioRef.current?.playAttack ?? audioRef.current?.playSlash)?.();
        }
        if (res.harvested) audioRef.current?.playShard();
      } else {
        (audioRef.current?.playAttack ?? audioRef.current?.playSlash)?.();
      }
      syncHudFromWorld();
      return;
    }
    if (slot === 'eat_food') {
      const ate = eatFoodItem(w);
      if (ate.ok) audioRef.current?.playHeal();
      syncHudFromWorld();
      return;
    }
    const res = placeStructureBlock(w, slot as StructureKind);
    if (res.ok) {
      structureSyncRef.current();
      if (!audioRef.current?.playCustomSfx()) audioRef.current?.playGateOpen();
    }
    syncHudFromWorld();
  };

  const handleRemoveAction = () => {
    const w = worldRef.current;
    if (w.status !== 'playing') return;
    const res = removeNearestStructure(w);
    if (res.ok) {
      structureSyncRef.current();
      audioRef.current?.playHit(false);
    }
    syncHudFromWorld();
  };

  const handleOpenDialogueOrInteract = () => {
    const w = worldRef.current;
    if (w.status !== 'playing') return;
    const distNpc = Math.hypot(w.npc.x - w.player.x, w.npc.z - w.player.z);
    if (distNpc <= 5.2) {
      const turn = openNpcDialogue(w);
      setDialogueTurn(turn);
      setActiveModal('dialogue');
      syncHudFromWorld();
    } else {
      // Otherwise trigger harvest/eat gracefully
      harvestNode(w);
      syncHudFromWorld();
    }
  };

  const handleDialogueChoice = (choiceId: NpcDialogueChoice['id']) => {
    const w = worldRef.current;
    const turn = openNpcDialogue(w, choiceId);
    setDialogueTurn(turn);
    if (turn.questCompletedNow) {
      w.status = 'victory';
      w.victoryTimestampSec = w.worldTimeSec;
      setActiveModal('none');
    }
    syncHudFromWorld();
  };

  const handleAskCustomNpcQuestion = async (question: string) => {
    setAiEnhancing(true);
    const w = worldRef.current;
    const reply = await defaultOfflineNpcAdapter.enhanceAsync!(w, question);
    setDialogueTurn((prev) =>
      prev
        ? {
            ...prev,
            text: `${reply.text} [${reply.source === 'local-api' ? 'Local/Online Enhanced' : 'Offline Fallback'}]`,
          }
        : prev
    );
    setAiEnhancing(false);
  };

  const computeSandboxScore = () => {
    const w = worldRef.current;
    const questBonus =
      w.quest.stage === 'completed'
        ? 450
        : w.quest.stage === 'report_kael'
          ? 280
          : w.quest.stage === 'build_shelter'
            ? 150
            : w.quest.stage === 'gather_and_craft'
              ? 60
              : 15;
    const placed = w.structures.filter((s) => s.placedByPlayer).length;
    return questBonus + placed * 25 + w.inventory.wood * 4 + w.inventory.stone * 6 + w.inventory.ore * 12;
  };

  useEffect(() => {
    if (hud.status === 'title') return;
    if (hud.questStage === 'meet_kael' && hud.blocksPlaced === 0 && hud.wood === 0 && hud.stone === 0) return;
    const unlockedLevel = hud.questStage === 'completed' || hud.status === 'victory' ? 2 : 1;
    cloudSaveManager.recordGameplayProgress({
      mode: 'sandbox',
      score: computeSandboxScore(),
      level: 1,
      unlockedLevel,
      hp: hud.health,
      maxHp: 100,
      shardsCollected: hud.blocksPlaced,
      title: `Sandbox Island #${hud.seed}`,
      styleId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud.status, hud.questStage, hud.blocksPlaced, hud.seed, styleId]);

  const handleSaveWorld = () => {
    const res = saveSandboxWorld(worldRef.current);
    setHasSaved(true);
    cloudSaveManager.recordGameplayProgress({
      mode: 'sandbox',
      score: computeSandboxScore(),
      level: 1,
      unlockedLevel: worldRef.current.quest.stage === 'completed' ? 2 : 1,
      hp: Math.round(worldRef.current.player.health),
      maxHp: 100,
      shardsCollected: worldRef.current.structures.filter((s) => s.placedByPlayer).length,
      title: `Sandbox Island #${worldRef.current.seed}`,
      styleId,
    });
    setSaveFeedback(res.ok ? `Saved locally & queued sync (${res.bytes} bytes)` : res.reason || 'Save failed');
    syncHudFromWorld();
  };

  // Keyboard listener (always cleared on blur)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      batterySaverRef.current.recordInteraction(performance.now());
      const k = e.key.toLowerCase();
      keysRef.current.add(k);

      const w = worldRef.current;
      if (w.status === 'title' && (k === 'enter' || k === ' ')) {
        e.preventDefault();
        handleStartNewWorld();
        return;
      }

      if (k === 'escape' || k === 'p') {
        if (activeModal !== 'none') {
          setActiveModal('none');
          return;
        }
        if (w.status === 'playing') {
          document.exitPointerLock?.();
          w.status = 'paused';
          syncHudFromWorld();
        } else if (w.status === 'paused') {
          w.status = 'playing';
          syncHudFromWorld();
        }
        return;
      }

      if (w.status !== 'playing') return;

      if (k === 'tab' || k === 'i') {
        e.preventDefault();
        setActiveModal((m) => (m === 'bag' ? 'none' : 'bag'));
      } else if (k === 'j') {
        setActiveModal((m) => (m === 'quest' ? 'none' : 'quest'));
      } else if (k === 'm') {
        toggleMute();
      } else if (k === ' ' && activeModal === 'none') {
        e.preventDefault();
        audioRef.current?.unlock();
        jumpQueuedRef.current = true;
      } else if (k === 'e' && activeModal === 'none') {
        e.preventDefault();
        handleOpenDialogueOrInteract();
      } else if (k === 'f' && activeModal === 'none') {
        handlePrimaryAction();
      } else if (k === 'x' && activeModal === 'none') {
        handleRemoveAction();
      } else if (k === '1') {
        w.selectedHotbar = 'tool_action';
        syncHudFromWorld();
      } else if (k === '2') {
        w.selectedHotbar = 'timber_wall';
        syncHudFromWorld();
      } else if (k === '3') {
        w.selectedHotbar = 'timber_floor';
        syncHudFromWorld();
      } else if (k === '4') {
        w.selectedHotbar = 'stone_wall';
        syncHudFromWorld();
      } else if (k === '5') {
        w.selectedHotbar = 'campfire';
        syncHudFromWorld();
      } else if (k === '6') {
        w.selectedHotbar = 'eat_food';
        syncHudFromWorld();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      keysRef.current.clear();
      joyRef.current.active = false;
      joyRef.current.x = 0;
      joyRef.current.y = 0;
      setJoyOffset({ x: 0, y: 0 });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal, qualityState, seedInput]);

  // Single-mount Three.js renderer with full software-WebGL afterDraw(tick) pacing
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const tMountStart = performance.now();

    const canvas = document.createElement('canvas');
    canvas.dataset.testid = 'sandbox-canvas-3d';
    canvas.className = 'w-full h-full block';
    mount.appendChild(canvas);

    const glProbe = canvas.getContext('webgl2') || canvas.getContext('webgl');
    let isSoftwareGl = false;
    if (glProbe) {
      const dbg = glProbe.getExtension('WEBGL_debug_renderer_info');
      const unmasked = dbg ? String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(unmasked);
    }

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const roomEnv = pmrem.fromScene(envScene, 0.04).texture;
    envScene.dispose();

    const scene = new THREE.Scene();
    scene.environment = roomEnv;
    scene.environmentIntensity = 0.42;
    scene.background = new THREE.Color('#bae6fd');
    scene.fog = new THREE.FogExp2('#bae6fd', 0.0055);

    const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.15, 220);

    // Outdoor three-point sunlit palette calibrated for low-entry mobile LCD visibility
    const hemi = new THREE.HemisphereLight('#dff2ff', '#2c4714', 0.66);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff5db', 1.54);
    sun.position.set(28, 42, 22);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 115;
    sun.shadow.camera.left = -38;
    sun.shadow.camera.right = 38;
    sun.shadow.camera.top = 38;
    sun.shadow.camera.bottom = -38;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);

    const natureUniforms = createNatureShaderUniforms(ISLAND_RADIUS);
    const skyDome = createAtmosphericSkyDome(natureUniforms, { radius: 205 });
    scene.add(skyDome.mesh);
    const cloudDeck = createDriftingCloudDeck(worldRef.current.seed, 16);
    scene.add(cloudDeck.instancedMesh);

    const terrainPbr = createGroundNaturePbrTextureSet(renderer, {
      size: 128,
      repeat: 14,
      anisotropy: 4,
      normalStrength: 2.0,
      seed: 4207,
      respectTierCap: true,
    });
    const terrainTex = terrainPbr.albedoMap;
    const shadowTex = createContactShadowTexture(0.48);

    // Animated surrounding coastal water plane + shallow turquoise shoreline ring
    const waterGeo = new THREE.CircleGeometry(180, 40);
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      roughness: 0.2,
      metalness: 0.16,
      transparent: true,
      opacity: 0.92,
    });
    applyAnimatedWaterShader(waterMat, natureUniforms);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.0;
    scene.add(waterMesh);

    const shoreGeo = new THREE.RingGeometry(24.2, 31.0, 36);
    shoreGeo.rotateX(-Math.PI / 2);
    const shoreMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const shoreMesh = new THREE.Mesh(shoreGeo, shoreMat);
    shoreMesh.position.y = 0.03;
    scene.add(shoreMesh);

    const terrainMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: terrainTex,
      normalMap: terrainPbr.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: terrainPbr.roughnessMap,
      envMapIntensity: 0.28,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    applyPhotorealisticTerrainShader(terrainMat, natureUniforms, {
      cavityStrength: 0.28,
      mossStrength: 0.46,
    });

    const composer = !isSoftwareGl ? new EffectComposer(renderer) : null;
    const renderPass = composer ? new RenderPass(scene, camera) : null;
    const bloomPass = composer
      ? new UnrealBloomPass(new THREE.Vector2(320, 240), 0.16, 0.4, 0.88)
      : null;
    const outputPass = composer ? new OutputPass() : null;
    if (composer && renderPass && bloomPass && outputPass) {
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
    }

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const structuresGroup = new THREE.Group();
    scene.add(structuresGroup);

    // Dedicated generated-environment preview mount; simulation ownership stays unchanged.
    const environmentMount = new THREE.Group();
    environmentMount.name = 'generated_environment_preview_mount';
    scene.add(environmentMount);

    let resourcePool: ResourceBatchPool | null = null;
    let terrainMesh: THREE.Mesh | null = null;
    let hearthFlameRef: THREE.Object3D | null = null;
    let cameraNeedsSnap = true;

    // Placement preview ghost box
    const previewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 1.56, 1.48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', wireframe: true, transparent: true, opacity: 0.7 })
    );
    previewMesh.visible = false;
    scene.add(previewMesh);

    const heroRig = buildCharacterRig('#2563eb', '#f59e0b', shadowTex, true);
    scene.add(heroRig.group);

    const npcRig = buildCharacterRig('#b45309', '#fde68a', shadowTex, false);
    scene.add(npcRig.group);

    const customPropMount = new THREE.Group();
    customPropMount.position.set(-4.8, groundHeightAt(worldRef.current.seed, -4.8, 1.8), 1.8);
    scene.add(customPropMount);

    const particleRig = createThreeParticleRig(160, particleConfigRef.current.pointSize);
    const particleEmitter = new ConfigurableParticleEmitter();
    scene.add(particleRig.points);

    let customHeroLoaded: StandardizedGlbModel | null = null;
    let customNpcLoaded: StandardizedGlbModel | null = null;
    let customPropLoaded: StandardizedGlbModel | null = null;
    let customEnvironmentLoaded: StandardizedGlbModel | null = null;
    let customTerrainTex: THREE.Texture | null = null;
    let heroMixer: THREE.AnimationMixer | null = null;
    let npcMixer: THREE.AnimationMixer | null = null;
    let lastHeroChk = '';
    let lastNpcChk = '';
    let lastPropChk = '';
    let lastEnvironmentChk = '';
    let lastTexChk = '';
    let lastVfxChk = '';
    let sceneAlive = true;

    const syncCustomSandboxAssets = async () => {
      if (!sceneAlive) return;
      const heroSlot = await liveAssetBridge.getSlotBytes('3d_hero');
      if (!sceneAlive) return;
      const hChk = heroSlot?.binding.checksum ?? '';
      if (hChk !== lastHeroChk) {
        lastHeroChk = hChk;
        heroMixer = null;
        while (heroRig.customMount.children.length > 0) {
          heroRig.customMount.remove(heroRig.customMount.children[0]!);
        }
        customHeroLoaded?.dispose();
        customHeroLoaded = null;
        if (heroSlot) {
          try {
            const loaded = await loadStandardizedGlbFromBytes(heroSlot.bytes, { targetHeight: 1.9 });
            if (!sceneAlive) {
              loaded.dispose();
              return;
            }
            customHeroLoaded = loaded;
            heroRig.customMount.add(loaded.group);
            heroRig.proceduralRoot.visible = false;
            if (loaded.animations.length > 0) {
              heroMixer = new THREE.AnimationMixer(loaded.group);
              heroMixer.clipAction(loaded.animations[0]!).play();
            }
          } catch {
            heroRig.proceduralRoot.visible = true;
          }
        } else {
          heroRig.proceduralRoot.visible = true;
        }
      }

      const npcSlot = await liveAssetBridge.getSlotBytes('3d_npc');
      if (!sceneAlive) return;
      const nChk = npcSlot?.binding.checksum ?? '';
      if (nChk !== lastNpcChk) {
        lastNpcChk = nChk;
        npcMixer = null;
        while (npcRig.customMount.children.length > 0) {
          npcRig.customMount.remove(npcRig.customMount.children[0]!);
        }
        customNpcLoaded?.dispose();
        customNpcLoaded = null;
        if (npcSlot) {
          try {
            const loaded = await loadStandardizedGlbFromBytes(npcSlot.bytes, { targetHeight: 1.9 });
            if (!sceneAlive) {
              loaded.dispose();
              return;
            }
            customNpcLoaded = loaded;
            npcRig.customMount.add(loaded.group);
            npcRig.proceduralRoot.visible = false;
            if (loaded.animations.length > 0) {
              npcMixer = new THREE.AnimationMixer(loaded.group);
              npcMixer.clipAction(loaded.animations[0]!).play();
            }
          } catch {
            npcRig.proceduralRoot.visible = true;
          }
        } else {
          npcRig.proceduralRoot.visible = true;
        }
      }

      const environmentSlot = await liveAssetBridge.getSlotBytes('3d_environment');
      if (!sceneAlive) return;
      const environmentChecksum = environmentSlot?.binding.checksum ?? '';
      if (environmentChecksum !== lastEnvironmentChk) {
        lastEnvironmentChk = environmentChecksum;
        while (environmentMount.children.length > 0) {
          environmentMount.remove(environmentMount.children[0]!);
        }
        customEnvironmentLoaded?.dispose();
        customEnvironmentLoaded = null;
        worldGroup.visible = true;
        structuresGroup.visible = true;
        if (environmentSlot) {
          try {
            const loaded = await loadStandardizedGlbFromBytes(environmentSlot.bytes, {
              targetHeight: 24,
              scaleByMaxAxis: true,
            });
            if (!sceneAlive || liveAssetBridge.getBinding('3d_environment')?.checksum !== environmentChecksum) {
              loaded.dispose();
              return;
            }
            customEnvironmentLoaded = loaded;
            environmentMount.add(loaded.group);
            // Visual-only: grounding, collision and navigation remain simulation-owned.
            worldGroup.visible = false;
            structuresGroup.visible = false;
          } catch {
            worldGroup.visible = true;
            structuresGroup.visible = true;
          }
        }
      }

      const propSlot = await liveAssetBridge.getSlotBytes('3d_prop');
      if (!sceneAlive) return;
      const pChk = propSlot?.binding.checksum ?? '';
      if (pChk !== lastPropChk) {
        lastPropChk = pChk;
        while (customPropMount.children.length > 0) {
          customPropMount.remove(customPropMount.children[0]!);
        }
        customPropLoaded?.dispose();
        customPropLoaded = null;
        if (propSlot) {
          try {
            const loaded = await loadStandardizedGlbFromBytes(propSlot.bytes, {
              targetHeight: 2.3,
              scaleByMaxAxis: true,
            });
            if (!sceneAlive) {
              loaded.dispose();
              return;
            }
            customPropLoaded = loaded;
            customPropMount.add(loaded.group);
          } catch {
            customPropLoaded = null;
          }
        }
      }

      const texSlot = await liveAssetBridge.getSlotBytes('3d_texture');
      if (!sceneAlive) return;
      const tChk = texSlot?.binding.checksum ?? '';
      if (tChk !== lastTexChk) {
        lastTexChk = tChk;
        if (customTerrainTex) {
          customTerrainTex.dispose();
          customTerrainTex = null;
        }
        if (texSlot) {
          try {
            const loadedTex = await loadTextureFromImageBytes(texSlot.bytes, texSlot.binding.mime, {
              repeat: 14,
              anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
            });
            if (!sceneAlive) {
              loadedTex.dispose();
              return;
            }
            customTerrainTex = loadedTex;
            terrainMat.map = loadedTex;
            terrainMat.needsUpdate = true;
          } catch {
            terrainMat.map = terrainTex;
            terrainMat.needsUpdate = true;
          }
        } else {
          terrainMat.map = terrainTex;
          terrainMat.needsUpdate = true;
        }
      }

      const vfxSlot = liveAssetBridge.getBinding('vfx_effect');
      const vChk = vfxSlot?.checksum ?? '';
      if (vChk !== lastVfxChk) {
        lastVfxChk = vChk;
        const liveVfx = liveAssetBridge.getLiveVfxConfig();
        if (liveVfx) {
          updateParticleConfig((prev) => ({
            ...prev,
            colorHex: liveVfx.primaryHex,
            secondaryColorHex: liveVfx.secondaryHex,
            maxParticles: Math.max(16, Math.min(160, liveVfx.maxParticles)),
          }));
        }
      }
    };

    const syncStructures = () => {
      while (structuresGroup.children.length > 0) {
        const child = structuresGroup.children[0]!;
        structuresGroup.remove(child);
        disposeThreeTree(child);
      }
      for (const blk of worldRef.current.structures) {
        structuresGroup.add(buildStructureMesh(blk));
      }
    };

    const rebuildIslandScene = () => {
      const w = worldRef.current;
      while (worldGroup.children.length > 0) {
        const child = worldGroup.children[0]!;
        worldGroup.remove(child);
        if (child !== resourcePool?.group && child !== terrainMesh) {
          disposeThreeTree(child);
        }
      }
      disposeResourceBatchPool(resourcePool);
      resourcePool = null;
      hearthFlameRef = null;

      if (terrainMesh) {
        terrainMesh.geometry.dispose();
      }
      const tGeo = buildTerrainGeometry(w.seed);
      terrainMesh = new THREE.Mesh(tGeo, terrainMat);
      terrainMesh.receiveShadow = true;
      worldGroup.add(terrainMesh);

      for (const lm of w.island.landmarks) {
        const lg = buildLandmarkGroup(lm.kind, shadowTex);
        lg.position.set(lm.x, lm.y, lm.z);
        lg.rotation.y = lm.rotationY;
        worldGroup.add(lg);
        if (lm.kind === 'hearth') {
          hearthFlameRef = lg.getObjectByName('hearthFlame') ?? null;
          hearthCoordRef.current = { x: lm.x, y: lm.y + 0.65, z: lm.z };
        }
      }

      resourcePool = createResourceBatchPool(
        w.island.nodes,
        shadowTex,
        natureUniforms,
        w.seed,
        QUALITY_PRESETS[w.qualityPreset].foliageDensity
      );
      worldGroup.add(resourcePool.group);
      customPropMount.position.set(-4.8, groundHeightAt(w.seed, -4.8, 1.8), 1.8);
      cameraNeedsSnap = true;

      syncStructures();
    };

    let activeQuality: QualityPreset = worldRef.current.qualityPreset;
    let lastW = 0;
    let lastH = 0;
    let lastDpr = -1;

    const applyQuality = (q: QualityPreset) => {
      const prevFoliage = QUALITY_PRESETS[activeQuality].foliageDensity;
      activeQuality = q;
      const cfg = QUALITY_PRESETS[q];
      const saver = batterySaverRef.current;
      const scaler = resolutionScalerRef.current;
      if (q === 'low') {
        saver.setProfile('battery_saver');
        saver.setActiveFps(30);
        scaler.setTargetFps(30);
        scaler.setMaxScaleCap(0.82);
      } else if (q === 'high') {
        saver.setProfile('performance');
        saver.setActiveFps(60);
        scaler.setTargetFps(60);
        scaler.setMaxScaleCap(1.0);
      } else {
        saver.setProfile('auto');
        saver.setActiveFps(45);
        scaler.setTargetFps(30);
        scaler.setMaxScaleCap(0.95);
      }
      renderer.shadowMap.enabled = cfg.shadowsEnabled && !isSoftwareGl;
      sun.castShadow = cfg.shadowsEnabled && !isSoftwareGl;
      if (sun.shadow.mapSize.width !== cfg.shadowMapSize) {
        sun.shadow.mapSize.width = cfg.shadowMapSize;
        sun.shadow.mapSize.height = cfg.shadowMapSize;
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      if (Math.abs(prevFoliage - cfg.foliageDensity) > 0.05 && resourcePool) {
        rebuildIslandScene();
      }
      lastDpr = -1;
    };

    sceneRebuildRef.current = rebuildIslandScene;
    structureSyncRef.current = syncStructures;
    qualityApplyRef.current = applyQuality;

    rebuildIslandScene();
    applyQuality(worldRef.current.qualityPreset);
    void syncCustomSandboxAssets();
    const unsubSandboxAssets = liveAssetBridge.subscribe(() => {
      void syncCustomSandboxAssets();
    });

    const loadMs = Math.round(performance.now() - tMountStart);
    setMetrics((m) => ({ ...m, loadTimeMs: loadMs }));

    const resizeIfNeeded = () => {
      const cw = Math.max(320, mount.clientWidth || 800);
      const ch = Math.max(240, mount.clientHeight || 480);
      const cfg = QUALITY_PRESETS[activeQuality];
      const scaled = resolutionScalerRef.current.computeCanvasSize(
        cw,
        ch,
        window.devicePixelRatio || 1,
        isSoftwareGl
      );
      const targetDpr = Math.min(cfg.pixelRatioCap, scaled.pixelRatio);
      if (cw !== lastW || ch !== lastH || Math.abs(targetDpr - lastDpr) > 0.01) {
        lastW = cw;
        lastH = ch;
        lastDpr = targetDpr;
        renderer.setPixelRatio(targetDpr);
        renderer.setSize(cw, ch, false);
        composer?.setPixelRatio(targetDpr);
        composer?.setSize(cw, ch);
        bloomPass?.resolution.set(cw, ch);
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
      }
    };

    const simClock = new FixedStepClock({ stepSec: 1 / 30, maxDeltaSec: 0.1, maxSubsteps: 3 });
    let disposed = false;
    let contextLost = false;
    let timerType: 'raf' | 'timeout' | 'paused' = 'raf';
    let loopHandle = 0;
    let lastNow = performance.now();
    let fpsCounter = 0;
    let fpsTimer = lastNow;
    let hudAccum = 0;
    let flyAngle = 0.4;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      setWebglContextLost(true);
    };
    const onContextRestored = () => {
      contextLost = false;
      setWebglContextLost(false);
      lastDpr = -1;
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    let pendingSync: WebGLSync | null = null;
    let pendingSyncGl: WebGL2RenderingContext | null = null;
    const clearPendingSync = () => {
      if (pendingSync && pendingSyncGl) {
        pendingSyncGl.deleteSync?.(pendingSync);
      }
      pendingSync = null;
      pendingSyncGl = null;
    };

    const afterDraw = (cb: () => void) => {
      if (disposed || contextLost) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        clearPendingSync();
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        pendingSync = sync;
        pendingSyncGl = gl;
        gl.flush();
        const poll = () => {
          if (disposed || contextLost || pendingSync !== sync) {
            if (sync) gl.deleteSync?.(sync);
            if (pendingSync === sync) {
              pendingSync = null;
              pendingSyncGl = null;
            }
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            timerType = 'timeout';
            loopHandle = window.setTimeout(poll, 5);
          } else {
            clearPendingSync();
            timerType = 'timeout';
            loopHandle = window.setTimeout(cb, 80);
          }
        };
        timerType = 'timeout';
        loopHandle = window.setTimeout(poll, 5);
      } else {
        timerType = 'timeout';
        loopHandle = window.setTimeout(cb, 80);
      }
    };

    const scheduleScratch: PowerScheduleDecision = {
      mode: 'active',
      targetFps: 45,
      shouldSimulate: true,
      shouldRender: true,
      shouldPauseLoop: false,
      useTimeout: false,
      delayMs: 0,
      recommendedMaxScale: 1,
      allowShadows: true,
      allowPostProcessing: true,
      particleCapScale: 1,
      simSubstepCap: 4,
      audioLowPower: false,
      thermalThrottled: false,
      deepIdle: false,
    };

    const tick = (nowArg?: number) => {
      if (disposed) return;
      if (contextLost) {
        timerType = 'timeout';
        loopHandle = window.setTimeout(() => tick(), 120);
        return;
      }
      const now = typeof nowArg === 'number' ? nowArg : performance.now();
      const frameDeltaMs = Math.max(1, now - lastNow);
      lastNow = now;
      const sched = batterySaverRef.current.getScheduleDecisionInto(now, scheduleScratch);
      audioRef.current?.setLowPowerMode?.(sched.audioLowPower);

      if (sched.shouldPauseLoop) {
        timerType = 'paused';
        loopHandle = 0;
        setMetrics((prev) => (prev.powerMode === 'background_paused' ? prev : { ...prev, powerMode: 'background_paused' }));
        return;
      }

      const w = worldRef.current;

      if (w.status === 'title') {
        cameraNeedsSnap = true;
        // Live World Camera Tour orbiting the sunlit 3-biome island
        if (sched.shouldRender) {
          flyAngle += Math.min(0.05, frameDeltaMs / 1000) * 0.16;
          _camDesired.set(Math.cos(flyAngle) * 36, 17, Math.sin(flyAngle) * 36);
          camera.position.copy(_camDesired);
          _camTarget.set(0, 2.2, -2);
          camera.lookAt(_camTarget);
        }
      } else if (sched.shouldSimulate) {
        simClock.tick(now, (dt) => {
          const keys = keysRef.current;
          let mx = joyRef.current.active ? joyRef.current.x : 0;
          let mz = joyRef.current.active ? joyRef.current.y : 0;
          if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
          if (keys.has('d') || keys.has('arrowright')) mx += 1;
          if (keys.has('w') || keys.has('arrowup')) mz -= 1;
          if (keys.has('s') || keys.has('arrowdown')) mz += 1;

          let rawGamepads: ArrayLike<Gamepad | null> | null = null;
          try {
            if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
              rawGamepads = navigator.getGamepads();
            }
          } catch {
            rawGamepads = null;
          }
          const gamepadInput = readStandardGamepadInput(rawGamepads, gamepadButtonsRef.current);
          gamepadButtonsRef.current = gamepadInput.pressedButtons;
          if (
            gamepadInput.moveX !== 0 ||
            gamepadInput.moveY !== 0 ||
            gamepadInput.attackPressed ||
            gamepadInput.dashPressed ||
            gamepadInput.healPressed ||
            gamepadInput.jumpPressed
          ) {
            batterySaverRef.current.recordInteraction(now);
          }
          mx += gamepadInput.moveX;
          mz += gamepadInput.moveY;
          if (gamepadInput.jumpPressed) jumpQueuedRef.current = true;
          if (gamepadInput.attackPressed && activeModalRef.current === 'none') handlePrimaryAction();
          if (gamepadInput.healPressed && activeModalRef.current === 'none') handleOpenDialogueOrInteract();

          const yawDelta = lookDeltaRef.current.yaw;
          const pitchDelta = lookDeltaRef.current.pitch;
          lookDeltaRef.current.yaw = 0;
          lookDeltaRef.current.pitch = 0;

          const jump = jumpQueuedRef.current;
          jumpQueuedRef.current = false;
          const wasGrounded = w.player.grounded;

          stepSandboxWorld(w, dt, {
            moveX: mx,
            moveZ: mz,
            yawDelta,
            pitchDelta,
            sprint: keys.has('shift') || gamepadInput.pressedButtons[1] === true || gamepadInput.pressedButtons[4] === true,
            jumpPressed: jump,
          });
          if (jump && wasGrounded && !w.player.grounded) {
            audioRef.current?.unlock();
            audioRef.current?.playJump();
          }
        }, undefined, sched.simSubstepCap);

        // Sync Hero & Villager Kael transforms + optional custom GLB mixers
        heroRig.group.position.set(w.player.x, w.player.y, w.player.z);
        heroRig.group.rotation.y = w.player.yaw;
        heroRig.armGroup.rotation.x =
          w.player.swingTimer > 0 ? -Math.sin((w.player.swingTimer / 0.28) * Math.PI) * 1.35 : 0;

        npcRig.group.position.set(w.npc.x, w.npc.y, w.npc.z);
        npcRig.group.rotation.y = w.npc.yaw;

        const mixerDt = Math.min(0.05, frameDeltaMs / 1000);
        heroMixer?.update(mixerDt);
        npcMixer?.update(mixerDt);

        // Build placement ghost preview
        const hotbar = w.selectedHotbar;
        if (
          w.status === 'playing' &&
          (hotbar === 'timber_wall' ||
            hotbar === 'timber_floor' ||
            hotbar === 'stone_wall' ||
            hotbar === 'campfire')
        ) {
          const prev = getPlacementPreviewCoords(w);
          previewMesh.visible = true;
          previewMesh.position.set(prev.x, prev.y + 0.8, prev.z);
        } else {
          previewMesh.visible = false;
        }

        // Smooth third-person camera behind player yaw/pitch with terrain anti-clipping pull-in
        const camDist = 8.4;
        const camHoriz = Math.cos(w.player.pitch) * camDist;
        const camVert = 2.6 + Math.sin(w.player.pitch) * camDist;
        _camTarget.set(w.player.x, w.player.y + 1.4, w.player.z);
        computeGroundAwareCameraPosition(
          {
            targetX: _camTarget.x,
            targetY: _camTarget.y,
            targetZ: _camTarget.z,
            desiredX: w.player.x - Math.sin(w.player.yaw) * camHoriz,
            desiredY: w.player.y + camVert,
            desiredZ: w.player.z - Math.cos(w.player.yaw) * camHoriz,
            sampleHeight: (x, z) => groundHeightAt(w.seed, x, z),
            minGroundClearance: 1.15,
          },
          _camGuardOut
        );
        _camDesired.set(_camGuardOut.x, _camGuardOut.y, _camGuardOut.z);
        if (cameraNeedsSnap) {
          camera.position.copy(_camDesired);
          cameraNeedsSnap = false;
        } else {
          camera.position.lerp(_camDesired, 1 - Math.exp(-9.5 * Math.min(0.05, frameDeltaMs / 1000)));
        }
        camera.lookAt(_camTarget);
      }

      const scaler = resolutionScalerRef.current;
      scaler.setMaxScaleCap(sched.recommendedMaxScale);
      const qCfg = QUALITY_PRESETS[activeQuality];
      const refX = w.status === 'title' ? 0 : w.player.x;
      const refZ = w.status === 'title' ? 0 : w.player.z;
      const allowShadows =
        qCfg.shadowsEnabled && !isSoftwareGl && sched.allowShadows && scaler.shadowsRecommended;
      sun.castShadow = allowShadows;

      const shouldRender = sched.shouldRender;
      let lod0 = 0;
      let lod1 = 0;
      let visibleChunks = 0;
      let renderWorkMs = scaler.averageWorkMs || 8;

      if (shouldRender) {
        // Advance shared nature shaders, solar arc & drifting cloud deck only on rendered frames
        const dtSec = Math.min(0.05, frameDeltaMs / 1000);
        natureUniforms.uTime.value = now * 0.001;
        const dayPhase = ((w.worldTimeSec % w.dayCycleSec) / w.dayCycleSec) * Math.PI * 2;
        const sunElev = 0.52 + 0.32 * Math.sin(dayPhase + 0.45);
        const sunAzim = 0.65 + 0.35 * Math.cos(dayPhase);
        natureUniforms.uSunDir.value.set(Math.cos(sunAzim), sunElev, Math.sin(sunAzim)).normalize();
        cloudDeck.step(dtSec);

        // Subtle Hearth animation
        if (hearthFlameRef) {
          const s = 0.92 + Math.sin(now * 0.012) * 0.14;
          hearthFlameRef.scale.set(s, 0.95 + Math.cos(now * 0.015) * 0.18, s);
        }

        // Advance configurable Three.js particle emitter scaled by power-saving particle budget
        const pCfg = particleConfigRef.current;
        const baseParticleCap =
          isSoftwareGl || activeQuality === 'low' ? 64 : activeQuality === 'medium' ? 128 : 160;
        const tierParticleCap = Math.max(12, Math.round(baseParticleCap * sched.particleCapScale));
        let anchorOrigin = hearthCoordRef.current;
        if (w.status !== 'title' && pCfg.anchor !== 'hearth') {
          _particleOrigin.x = w.player.x;
          _particleOrigin.y = w.player.y + 0.45;
          _particleOrigin.z = w.player.z;
          anchorOrigin = _particleOrigin;
        }
        if (particleClearQueueRef.current) {
          particleRig.pool.clear();
          particleEmitter.resetAccumulator();
          particleClearQueueRef.current = false;
        }
        if (particleBurstQueueRef.current > 0) {
          particleEmitter.triggerBurst(
            particleRig.pool,
            anchorOrigin.x,
            anchorOrigin.y,
            anchorOrigin.z,
            pCfg,
            particleBurstQueueRef.current,
            tierParticleCap
          );
          particleBurstQueueRef.current = 0;
        }
        particleRig.material.size = pCfg.pointSize;
        particleEmitter.step(
          particleRig.pool,
          dtSec,
          anchorOrigin.x,
          anchorOrigin.y,
          anchorOrigin.z,
          pCfg,
          tierParticleCap
        );
        (particleRig.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (particleRig.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

        // Tiered World Streaming / Distance LOD & Frustum Culling per chunk/node
        camera.updateMatrixWorld();
        _projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMat);

        if (resourcePool) {
          let shadowIdx = 0;
          let woodHIdx = 0;
          let woodLIdx = 0;
          let stoneHIdx = 0;
          let stoneLIdx = 0;
          let oreHIdx = 0;
          let oreLIdx = 0;
          let berryHIdx = 0;
          let berryLIdx = 0;

          for (const node of w.island.nodes) {
            if (node.harvested) continue;
            const dist = Math.hypot(node.x - refX, node.z - refZ);
            if (dist > qCfg.chunkDrawRadius) continue;
            _sphere.center.set(node.x, node.y + 1.5, node.z);
            _sphere.radius = 3.2;
            if (!_frustum.intersectsSphere(_sphere)) continue;

            _dummy.position.set(node.x, node.y, node.z);
            _dummy.rotation.set(0, node.rotationY, 0);
            _dummy.scale.setScalar(node.scale);
            _dummy.updateMatrix();

            const tintVar = ((node.x * 13.7 + node.z * 7.3) % 1 + 1) % 1;
            const useHigh = dist <= qCfg.lod0Distance;
            if (useHigh) lod0++;
            else lod1++;

            if (node.kind === 'wood') {
              if (useHigh) {
                resourcePool.woodTrunk.setMatrixAt(woodHIdx, _dummy.matrix);
                resourcePool.woodCanopyHigh.setMatrixAt(woodHIdx, _dummy.matrix);
                _instTint.setRGB(0.86 + tintVar * 0.24, 0.92 + tintVar * 0.14, 0.84 + tintVar * 0.16);
                resourcePool.woodCanopyHigh.setColorAt(woodHIdx, _instTint);
                woodHIdx++;
              } else {
                resourcePool.woodLow.setMatrixAt(woodLIdx, _dummy.matrix);
                _instTint.setRGB(0.86 + tintVar * 0.24, 0.92 + tintVar * 0.14, 0.84 + tintVar * 0.16);
                resourcePool.woodLow.setColorAt(woodLIdx, _instTint);
                woodLIdx++;
              }
            } else if (node.kind === 'stone') {
              _instTint.setRGB(0.88 + tintVar * 0.2, 0.9 + tintVar * 0.18, 0.93 + tintVar * 0.15);
              if (useHigh) {
                resourcePool.stoneHigh.setMatrixAt(stoneHIdx, _dummy.matrix);
                resourcePool.stoneHigh.setColorAt(stoneHIdx, _instTint);
                stoneHIdx++;
              } else {
                resourcePool.stoneLow.setMatrixAt(stoneLIdx, _dummy.matrix);
                resourcePool.stoneLow.setColorAt(stoneLIdx, _instTint);
                stoneLIdx++;
              }
            } else if (node.kind === 'ore') {
              if (useHigh) {
                resourcePool.oreBase.setMatrixAt(oreHIdx, _dummy.matrix);
                resourcePool.oreCrystal.setMatrixAt(oreHIdx, _dummy.matrix);
                oreHIdx++;
              } else {
                resourcePool.oreLow.setMatrixAt(oreLIdx++, _dummy.matrix);
              }
            } else {
              if (useHigh) {
                resourcePool.berryBushHigh.setMatrixAt(berryHIdx, _dummy.matrix);
                resourcePool.berryFruit.setMatrixAt(berryHIdx, _dummy.matrix);
                berryHIdx++;
              } else {
                resourcePool.berryLow.setMatrixAt(berryLIdx++, _dummy.matrix);
              }
            }

            const sSize = (node.kind === 'wood' ? 2.4 : 1.5) * node.scale;
            _dummy.scale.set(sSize, 1, sSize);
            _dummy.updateMatrix();
            resourcePool.shadowMesh.setMatrixAt(shadowIdx++, _dummy.matrix);
          }

          const applyInstCount = (inst: THREE.InstancedMesh, count: number) => {
            inst.count = count;
            if (count > 0) {
              inst.instanceMatrix.needsUpdate = true;
              if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
              inst.computeBoundingSphere();
            }
          };
          applyInstCount(resourcePool.shadowMesh, shadowIdx);
          applyInstCount(resourcePool.woodTrunk, woodHIdx);
          applyInstCount(resourcePool.woodCanopyHigh, woodHIdx);
          applyInstCount(resourcePool.woodLow, woodLIdx);
          applyInstCount(resourcePool.stoneHigh, stoneHIdx);
          applyInstCount(resourcePool.stoneLow, stoneLIdx);
          applyInstCount(resourcePool.oreBase, oreHIdx);
          applyInstCount(resourcePool.oreCrystal, oreHIdx);
          applyInstCount(resourcePool.oreLow, oreLIdx);
          applyInstCount(resourcePool.berryBushHigh, berryHIdx);
          applyInstCount(resourcePool.berryFruit, berryHIdx);
          applyInstCount(resourcePool.berryLow, berryLIdx);
        }

        for (const ch of w.island.chunks) {
          const d = Math.hypot(ch.centerX - refX, ch.centerZ - refZ);
          if (d <= qCfg.chunkDrawRadius) visibleChunks++;
        }

        if (allowShadows) {
          sun.target.position.set(refX, 0, refZ);
          sun.target.updateMatrixWorld();
          sun.position.set(
            refX + natureUniforms.uSunDir.value.x * 46,
            natureUniforms.uSunDir.value.y * 46 + 8,
            refZ + natureUniforms.uSunDir.value.z * 46
          );
        }

        const workStart = performance.now();
        resizeIfNeeded();
        const usePost = Boolean(
          composer && !isSoftwareGl && activeQuality === 'high' && sched.allowPostProcessing && sched.mode === 'active'
        );
        if (usePost && composer) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
        renderWorkMs = performance.now() - workStart;
        batterySaverRef.current.recordFrameWorkMs(renderWorkMs);
        scaler.recordFrame(renderWorkMs);
        fpsCounter++;
      }

      if (now - fpsTimer >= 1000) {
        const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        const ramMb =
          perfMem && Number.isFinite(perfMem.usedJSHeapSize)
            ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024))
            : null;
        setMetrics({
          fps: fpsCounter,
          frameTimeMs: Number((renderWorkMs > 0 ? renderWorkMs : frameDeltaMs).toFixed(1)),
          ramMb,
          drawCalls: renderer.info.render.calls,
          loadTimeMs: loadMs,
          visibleChunks,
          lodTierSummary: `L0:${lod0} L1:${lod1}`,
          renderScale: scaler.renderScale,
          powerMode: sched.mode,
        });
        setActiveParticleCount(particleRig.pool.getActiveCount());
        fpsCounter = 0;
        fpsTimer = now;
      }

      hudAccum += frameDeltaMs;
      if (hudAccum >= 140) {
        hudAccum = 0;
        syncHudFromWorld();
      }

      if (isSoftwareGl) {
        if (shouldRender) {
          afterDraw(() => tick());
        } else {
          timerType = 'timeout';
          loopHandle = window.setTimeout(() => tick(), Math.max(95, sched.delayMs || 95));
        }
      } else if (sched.useTimeout) {
        timerType = 'timeout';
        loopHandle = window.setTimeout(() => tick(), sched.delayMs);
      } else {
        timerType = 'raf';
        loopHandle = requestAnimationFrame(tick);
      }
    };

    const wakeLoop = () => {
      if (disposed || contextLost) return;
      if (timerType === 'paused' || timerType === 'timeout') {
        if (timerType === 'timeout') {
          clearTimeout(loopHandle);
          clearPendingSync();
        }
        lastNow = performance.now();
        if (isSoftwareGl) {
          timerType = 'timeout';
          loopHandle = window.setTimeout(() => tick(), 0);
        } else {
          timerType = 'raf';
          loopHandle = requestAnimationFrame(tick);
        }
      }
    };
    const unsubWake = batterySaverRef.current.onWake(wakeLoop);

    if (isSoftwareGl) {
      timerType = 'timeout';
      loopHandle = window.setTimeout(() => tick(), 32);
    } else {
      timerType = 'raf';
      loopHandle = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      sceneAlive = false;
      unsubWake();
      unsubSandboxAssets();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      if (timerType === 'raf') cancelAnimationFrame(loopHandle);
      else if (timerType === 'timeout') clearTimeout(loopHandle);
      clearPendingSync();
      while (structuresGroup.children.length > 0) {
        const child = structuresGroup.children[0]!;
        structuresGroup.remove(child);
        disposeThreeTree(child);
      }
      while (worldGroup.children.length > 0) {
        const child = worldGroup.children[0]!;
        worldGroup.remove(child);
        if (child !== resourcePool?.group && child !== terrainMesh) {
          disposeThreeTree(child);
        }
      }
      disposeThreeTree(customPropMount);
      customEnvironmentLoaded?.dispose();
      scene.remove(environmentMount);
      customHeroLoaded?.dispose();
      customNpcLoaded?.dispose();
      customPropLoaded?.dispose();
      customTerrainTex?.dispose();
      disposeThreeTree(heroRig.group);
      disposeThreeTree(npcRig.group);
      scene.remove(particleRig.points);
      particleRig.dispose();
      disposeResourceBatchPool(resourcePool);
      previewMesh.geometry.dispose();
      (previewMesh.material as THREE.Material).dispose();
      skyDome.dispose();
      cloudDeck.dispose();
      terrainPbr.dispose();
      roomEnv.dispose();
      shadowTex.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      shoreGeo.dispose();
      shoreMat.dispose();
      terrainMat.dispose();
      terrainMesh?.geometry.dispose();
      sun.shadow.map?.dispose();
      bloomPass?.dispose();
      composer?.dispose();
      renderer.renderLists.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (canvas.parentElement === mount) {
        mount.removeChild(canvas);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pointer drag look + click action on canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    batterySaverRef.current.recordInteraction(performance.now());
    if (worldRef.current.status !== 'playing' || activeModal !== 'none') return;
    if (camDragRef.current.pointerId !== null) return;
    camDragRef.current = {
      active: true,
      lastX: e.clientX,
      lastY: e.clientY,
      pointerId: e.pointerId,
      movedDist: 0,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!camDragRef.current.active || camDragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - camDragRef.current.lastX;
    const dy = e.clientY - camDragRef.current.lastY;
    camDragRef.current.lastX = e.clientX;
    camDragRef.current.lastY = e.clientY;
    camDragRef.current.movedDist += Math.hypot(dx, dy);
    lookDeltaRef.current.yaw -= dx * 0.0065;
    lookDeltaRef.current.pitch += dy * 0.0045;
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camDragRef.current.pointerId !== e.pointerId) return;
    const wasClick = camDragRef.current.movedDist < 7;
    camDragRef.current.active = false;
    camDragRef.current.pointerId = null;
    if (wasClick && worldRef.current.status === 'playing' && activeModal === 'none') {
      if (e.button === 2) {
        handleRemoveAction();
      } else {
        handlePrimaryAction();
      }
    }
  };

  // Left Virtual Joystick handlers (Mobile Touch)
  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    batterySaverRef.current.recordInteraction(performance.now());
    const rect = e.currentTarget.getBoundingClientRect();
    joyRef.current = {
      active: true,
      x: 0,
      y: 0,
      originX: rect.left + rect.width / 2,
      originY: rect.top + rect.height / 2,
      pointerId: e.pointerId,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyRef.current.active || joyRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const maxR = Math.max(24, e.currentTarget.clientWidth * 0.36);
    const dx = e.clientX - joyRef.current.originX;
    const dy = e.clientY - joyRef.current.originY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const ang = Math.atan2(dy, dx);
    const ox = Math.cos(ang) * clamped;
    const oy = Math.sin(ang) * clamped;
    joyRef.current.x = ox / maxR;
    joyRef.current.y = oy / maxR;
    setJoyOffset({ x: ox, y: oy });
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    joyRef.current.active = false;
    joyRef.current.x = 0;
    joyRef.current.y = 0;
    joyRef.current.pointerId = null;
    setJoyOffset({ x: 0, y: 0 });
  };

  const hotbarSlots: Array<{
    id: HotbarSlotId;
    keyLabel: string;
    label: string;
    count: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'tool_action',
      keyLabel: '1',
      label: hud.hasAxe ? 'Axe' : hud.hasPick ? 'Pick' : 'Gather',
      count: `${hud.wood}W·${hud.stone}S`,
      icon: <Axe className="w-4 h-4" />,
    },
    {
      id: 'timber_wall',
      keyLabel: '2',
      label: 'T.Wall',
      count: String(hud.timberWall),
      icon: <Hammer className="w-4 h-4" />,
    },
    {
      id: 'timber_floor',
      keyLabel: '3',
      label: 'Floor',
      count: String(hud.timberFloor),
      icon: <Hammer className="w-4 h-4" />,
    },
    {
      id: 'stone_wall',
      keyLabel: '4',
      label: 'Stone',
      count: String(hud.stoneWall),
      icon: <Hammer className="w-4 h-4" />,
    },
    {
      id: 'campfire',
      keyLabel: '5',
      label: 'Fire',
      count: String(hud.campfire),
      icon: <Flame className="w-4 h-4" />,
    },
    {
      id: 'eat_food',
      keyLabel: '6',
      label: 'Food',
      count: String(hud.berry + hud.ration),
      icon: <Utensils className="w-4 h-4" />,
    },
  ];

  const questGoalText: Record<string, string> = {
    meet_kael: 'Speak with Kael [E] in Village',
    gather_and_craft: `Gather 3 Wood (${hud.wood}) & 2 Stone (${hud.stone}), Craft Tool`,
    build_shelter: `Build 2 Shelter Blocks (${hud.blocksPlaced}/2)`,
    report_kael: 'Report back to Kael [E]!',
    completed: 'Homestead Quest Complete',
  };

  return (
    <div
      className="relative w-full h-full bg-[#0a1622] overflow-hidden select-none touch-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Dedicated WebGL Canvas Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
      />

      {webglContextLost && (
        <div
          role="status"
          data-testid="webgl-context-lost-banner"
          className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded-xl border border-amber-400/60 bg-[#0b1520]/95 px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-lg"
        >
          Restoring 3D graphics context…
        </div>
      )}

      {/* Playing / Victory Perimeter HUD (<= 3 corner clusters, >85% viewport clear) */}
      {(hud.status === 'playing' || hud.status === 'victory') && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2 sm:p-3.5">
          {/* Top Bar */}
          <div className="flex items-start justify-between gap-2 min-w-0">
            {/* Cluster 1: Survival Bars & Biome */}
            <div className="pointer-events-auto rounded-xl bg-[#0b1520]/88 border border-slate-700/75 px-2 py-1.5 sm:px-3 sm:py-2 w-[132px] sm:w-auto sm:min-w-[215px] shrink-0">
              <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <span className="truncate">{hud.biome}</span>
                <span className="font-mono text-slate-300 tabular-nums shrink-0">
                  <span className="sm:hidden">{metrics.fps}·{metrics.drawCalls}c</span>
                  <span className="hidden sm:inline">{metrics.fps} FPS · {metrics.drawCalls}c</span>
                </span>
              </div>
              <div className="mt-1 sm:mt-1.5 space-y-1">
                <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px]">
                  <span className="w-6 sm:w-7 text-rose-300 font-bold">HP</span>
                  <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-rose-500 transition-all" style={{ width: `${hud.health}%` }} />
                  </div>
                  <span className="w-6 sm:w-7 text-right font-mono text-white tabular-nums">{hud.health}</span>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px]">
                  <span className="w-6 sm:w-7 text-cyan-300 font-bold">STA</span>
                  <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-cyan-400 transition-all" style={{ width: `${hud.stamina}%` }} />
                  </div>
                  <span className="w-6 sm:w-7 text-right font-mono text-white tabular-nums">{hud.stamina}</span>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px]">
                  <span className="w-6 sm:w-7 text-amber-300 font-bold">FD</span>
                  <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-amber-400 transition-all" style={{ width: `${hud.food}%` }} />
                  </div>
                  <span className="w-6 sm:w-7 text-right font-mono text-white tabular-nums">{hud.food}</span>
                </div>
              </div>
            </div>

            {/* Cluster 2: Objective + Quick Utility Actions */}
            <div className="pointer-events-auto min-w-0 flex-1 flex flex-col items-end gap-1.5 relative">
              <div className="flex flex-nowrap items-center justify-end gap-1 sm:gap-1.5 max-w-full">
                {/* Mobile < sm overflow trigger so top HUD never wraps */}
                <button
                  type="button"
                  aria-label="Toggle HUD Tools"
                  aria-expanded={mobileToolsOpen}
                  onClick={() => setMobileToolsOpen((open) => !open)}
                  className={`sm:hidden min-w-[44px] min-h-[44px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer shrink-0 ${
                    mobileToolsOpen || particlesOpen || audioFxOpen
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-[#0b1520]/88 border-slate-700/75 text-slate-100'
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4 shrink-0" />
                </button>
                <div className="hidden sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveModal((m) => (m === 'quest' ? 'none' : 'quest'))}
                    aria-label={questGoalText[hud.questStage]}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#0b1520]/88 border border-slate-700/75 text-xs font-bold text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="hidden md:inline max-w-[200px] truncate">{questGoalText[hud.questStage]}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="sandbox-particles-toggle"
                    aria-expanded={particlesOpen}
                    aria-controls="sandbox-particles-overlay"
                    onClick={() =>
                      setParticlesOpen((open) => {
                        const next = !open;
                        if (next) setAudioFxOpen(false);
                        return next;
                      })
                    }
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition whitespace-nowrap shrink-0 ${
                      particlesOpen
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[#0b1520]/88 border-slate-700/75 text-cyan-300 hover:border-cyan-400/60'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span className="hidden lg:inline">Particles</span>
                  </button>
                  <button
                    type="button"
                    data-testid="sandbox-audio-fx-toggle"
                    aria-label="Audio Equalizer and Reverb"
                    aria-expanded={audioFxOpen}
                    aria-controls="sandbox-audio-fx-overlay"
                    onClick={() =>
                      setAudioFxOpen((open) => {
                        const next = !open;
                        if (next) setParticlesOpen(false);
                        return next;
                      })
                    }
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition whitespace-nowrap shrink-0 ${
                      audioFxOpen
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                        : 'bg-[#0b1520]/88 border-slate-700/75 text-cyan-300 hover:border-cyan-400/60'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4 shrink-0" />
                    <span className="hidden lg:inline">Audio FX</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveWorld}
                    aria-label="Quick Save World"
                    className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-[#0b1520]/88 border border-slate-700/75 text-emerald-300 flex items-center justify-center gap-1 text-xs font-bold cursor-pointer"
                  >
                    <Save className="w-4 h-4 shrink-0" />
                    <span className="hidden lg:inline">Save</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0b1520]/88 border border-slate-700/75 text-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  {isMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    worldRef.current.status = 'paused';
                    syncHudFromWorld();
                  }}
                  aria-label="Pause Menu"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0b1520]/88 border border-slate-700/75 text-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
              {mobileToolsOpen && (
                <div className="sm:hidden flex items-center gap-1.5 rounded-xl bg-[#0b1520]/94 border border-slate-700/80 p-1 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setActiveModal((m) => (m === 'quest' ? 'none' : 'quest'));
                    }}
                    aria-label={questGoalText[hud.questStage]}
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-900/90 border border-slate-700 text-amber-300 flex items-center justify-center cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Particle FX"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setAudioFxOpen(false);
                      setParticlesOpen((open) => !open);
                    }}
                    className={`min-w-[44px] min-h-[44px] rounded-lg border flex items-center justify-center cursor-pointer ${
                      particlesOpen ? 'bg-amber-500 text-slate-950 border-amber-400' : 'bg-slate-900/90 border-slate-700 text-cyan-300'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Audio Equalizer and Reverb"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setParticlesOpen(false);
                      setAudioFxOpen((open) => !open);
                    }}
                    className={`min-w-[44px] min-h-[44px] rounded-lg border flex items-center justify-center cursor-pointer ${
                      audioFxOpen ? 'bg-cyan-500 text-slate-950 border-cyan-400' : 'bg-slate-900/90 border-slate-700 text-cyan-300'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Quick Save World"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      handleSaveWorld();
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-900/90 border border-slate-700 text-emerald-300 flex items-center justify-center cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                  </button>
                </div>
              )}
              {hud.banner && (
                <div className="max-w-[205px] sm:max-w-sm truncate rounded-lg bg-[#0b1520]/85 border border-slate-700/60 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] text-slate-200">
                  {hud.banner}
                </div>
              )}

              {particlesOpen && (
                <div
                  id="sandbox-particles-overlay"
                  data-testid="sandbox-particles-overlay"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-[312px] sm:w-[348px] max-w-[calc(100vw-20px)] max-h-[calc(100dvh-12rem)] overflow-y-auto rounded-2xl bg-[#0b1520]/94 border border-slate-700/85 p-3 shadow-2xl text-slate-100"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                        Particle FX
                      </h2>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {activeParticleCount} active
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-pressed={particleConfig.enabled}
                        onClick={() =>
                          updateParticleConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
                        }
                        className={`min-h-8 rounded-lg px-2.5 text-[11px] font-bold cursor-pointer ${
                          particleConfig.enabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {particleConfig.enabled ? 'On' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        aria-label="Close Particle Settings"
                        onClick={() => setParticlesOpen(false)}
                        className="min-h-8 min-w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-3 gap-1.5" role="group" aria-label="Particle effect preset">
                    {(
                      [
                        { id: 'sparks', label: 'Sparks', icon: <Zap className="w-3.5 h-3.5" /> },
                        { id: 'dust', label: 'Dust', icon: <Wind className="w-3.5 h-3.5" /> },
                        { id: 'magic_aura', label: 'Magic Aura', icon: <Sparkles className="w-3.5 h-3.5" /> },
                      ] as const
                    ).map((presetOpt) => {
                      const active = particleConfig.preset === presetOpt.id;
                      return (
                        <button
                          key={presetOpt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectParticlePreset(presetOpt.id)}
                          className={`min-h-9 rounded-xl px-1.5 text-[11px] font-bold flex items-center justify-center gap-1 border transition whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-amber-500 text-slate-950 border-amber-400'
                              : 'bg-[#081018] text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {presetOpt.icon}
                          <span>{presetOpt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400 font-semibold">Emitter Anchor</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'player', label: 'Hero' },
                          { id: 'hearth', label: 'Hearth' },
                          { id: 'ambient', label: 'Area' },
                        ] as const
                      ).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          aria-pressed={particleConfig.anchor === a.id}
                          onClick={() =>
                            updateParticleConfig((prev) => ({
                              ...prev,
                              anchor: a.id as ParticleEmitterAnchor,
                            }))
                          }
                          className={`min-h-7 rounded-lg px-2 text-[11px] font-semibold border cursor-pointer ${
                            particleConfig.anchor === a.id
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-[#081018] border-slate-700 text-slate-300'
                          }`}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-2.5 space-y-2 text-[11px]">
                    <label className="block">
                      <div className="flex justify-between text-slate-300 mb-0.5">
                        <span>Emission Rate</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {Math.round(particleConfig.ratePerSec)}/s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        step={1}
                        value={particleConfig.ratePerSec}
                        onChange={(e) =>
                          updateParticleConfig((prev) => ({
                            ...prev,
                            ratePerSec: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>

                    <label className="block">
                      <div className="flex justify-between text-slate-300 mb-0.5">
                        <span>Speed</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {particleConfig.speed.toFixed(1)} m/s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={5.5}
                        step={0.1}
                        value={particleConfig.speed}
                        onChange={(e) =>
                          updateParticleConfig((prev) => ({
                            ...prev,
                            speed: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <div className="flex justify-between text-slate-300 mb-0.5">
                          <span>Spread</span>
                          <span className="font-mono tabular-nums text-amber-300">
                            {particleConfig.spreadRadius.toFixed(1)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={4.5}
                          step={0.1}
                          value={particleConfig.spreadRadius}
                          onChange={(e) =>
                            updateParticleConfig((prev) => ({
                              ...prev,
                              spreadRadius: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </label>

                      <label className="block">
                        <div className="flex justify-between text-slate-300 mb-0.5">
                          <span>Size</span>
                          <span className="font-mono tabular-nums text-amber-300">
                            {particleConfig.pointSize.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.14}
                          max={1.15}
                          step={0.02}
                          value={particleConfig.pointSize}
                          onChange={(e) =>
                            updateParticleConfig((prev) => ({
                              ...prev,
                              pointSize: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <div className="flex justify-between text-slate-300 mb-0.5">
                          <span>Gravity</span>
                          <span className="font-mono tabular-nums text-amber-300">
                            {particleConfig.gravity.toFixed(1)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-6.0}
                          max={3.0}
                          step={0.2}
                          value={particleConfig.gravity}
                          onChange={(e) =>
                            updateParticleConfig((prev) => ({
                              ...prev,
                              gravity: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </label>

                      <label className="block">
                        <div className="flex justify-between text-slate-300 mb-0.5">
                          <span>Swirl</span>
                          <span className="font-mono tabular-nums text-amber-300">
                            {particleConfig.swirl.toFixed(1)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={5.0}
                          step={0.1}
                          value={particleConfig.swirl}
                          onChange={(e) =>
                            updateParticleConfig((prev) => ({
                              ...prev,
                              swirl: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="flex items-center gap-1.5 text-slate-300">
                        <span>Tint</span>
                        <input
                          type="color"
                          aria-label="Particle tint color"
                          value={particleConfig.colorHex}
                          onChange={(e) =>
                            updateParticleConfig((prev) => ({
                              ...prev,
                              colorHex: e.target.value,
                            }))
                          }
                          className="h-7 w-8 rounded border border-slate-700 bg-transparent cursor-pointer"
                        />
                      </label>
                      <div className="flex items-center gap-1">
                        {['#fbbf24', '#f97316', '#e7d7b1', '#38bdf8', '#c084fc', '#34d399'].map(
                          (hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Color ${hex}`}
                              onClick={() =>
                                updateParticleConfig((prev) => ({ ...prev, colorHex: hex }))
                              }
                              className={`h-5 w-5 rounded border cursor-pointer ${
                                particleConfig.colorHex === hex
                                  ? 'border-white scale-110'
                                  : 'border-slate-700'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={handleTriggerParticleBurst}
                      className="min-h-9 flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      Trigger Burst
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectParticlePreset(particleConfig.preset)}
                      aria-label="Reset particle preset"
                      className="min-h-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
              )}

              {audioFxOpen && (
                <AudioFxOverlay
                  config={audioFxConfig}
                  isMuted={isMuted}
                  onUpdateConfig={updateAudioFxConfig}
                  onSelectPreset={handleSelectAudioFxPreset}
                  onTestSfx={handleTestAudioFxSound}
                  onReset={() => handleSelectAudioFxPreset('balanced')}
                  onClose={() => setAudioFxOpen(false)}
                />
              )}
            </div>
          </div>

          {/* Bottom Controls + Hotbar */}
          <div className="flex items-end justify-between gap-2">
            {/* Left Virtual Touch Stick */}
            <div
              role="application"
              aria-label="Movement Joystick"
              onPointerDown={handleJoyDown}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyUp}
              onPointerCancel={handleJoyUp}
              style={{ display: touchControlsVisible ? 'flex' : 'none' }}
              className="pointer-events-auto relative w-20 h-20 [@media(max-height:440px)]:w-16 [@media(max-height:440px)]:h-16 sm:w-24 sm:h-24 rounded-full bg-[#0b1520]/80 border border-slate-500/80 flex items-center justify-center touch-none shrink-0"
            >
              <div
                className="w-8 h-8 [@media(max-height:440px)]:w-6 [@media(max-height:440px)]:h-6 sm:w-10 sm:h-10 rounded-full bg-amber-500/95 border-2 border-amber-200 shadow-lg pointer-events-none"
                style={{ transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)` }}
              />
            </div>

            {/* Center Hotbar (Compact Desktop + Tablet) */}
            <div className="pointer-events-auto hidden md:flex items-center gap-1 rounded-2xl bg-[#0b1520]/90 border border-slate-700/80 p-1.5">
              {hotbarSlots.map((slot) => {
                const selected = hud.selectedHotbar === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => {
                      worldRef.current.selectedHotbar = slot.id;
                      syncHudFromWorld();
                    }}
                    className={`min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl flex flex-col items-center justify-center text-[11px] font-bold transition cursor-pointer ${
                      selected
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      {slot.icon}
                      <span className="font-mono text-[10px] opacity-75">[{slot.keyLabel}]</span>
                    </div>
                    <span className="truncate">{slot.label} · {slot.count}</span>
                  </button>
                );
              })}
            </div>

            {/* Right Touch Action Buttons (2-row stack on <640px for ample center clearance) */}
            <div className="pointer-events-auto ml-auto flex flex-col items-end gap-1.5 shrink-0">
              {hud.npcNear && (
                <button
                  type="button"
                  onClick={handleOpenDialogueOrInteract}
                  className="min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Talk to Kael [E]</span>
                </button>
              )}
              {!hud.npcNear && hud.nodePrompt && (
                <div className="rounded-lg bg-[#0b1520]/88 border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                  {hud.nodePrompt}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5">
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    aria-label="Cycle Hotbar Slot"
                    onClick={() => {
                      const order: HotbarSlotId[] = [
                        'tool_action',
                        'timber_wall',
                        'timber_floor',
                        'stone_wall',
                        'campfire',
                        'eat_food',
                      ];
                      const idx = order.indexOf(worldRef.current.selectedHotbar);
                      worldRef.current.selectedHotbar = order[(idx + 1) % order.length]!;
                      syncHudFromWorld();
                    }}
                    className="md:hidden min-w-[44px] min-h-[44px] sm:min-w-[46px] sm:min-h-[46px] px-1.5 rounded-xl bg-[#0b1520]/90 border border-slate-600 text-cyan-200 flex flex-col items-center justify-center text-[10px] font-bold cursor-pointer"
                  >
                    <Hammer className="w-3.5 h-3.5 text-cyan-300" />
                    <span>{hud.selectedHotbar === 'tool_action' ? 'Tool' : hud.selectedHotbar === 'eat_food' ? 'Food' : 'Blk'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Open Backpack & Craft"
                    onClick={() => setActiveModal((m) => (m === 'bag' ? 'none' : 'bag'))}
                    className="min-w-[44px] min-h-[44px] sm:min-w-[46px] sm:min-h-[46px] rounded-xl bg-[#0b1520]/90 border border-slate-600 text-slate-100 flex flex-col items-center justify-center text-[10px] font-bold cursor-pointer"
                  >
                    <Backpack className="w-3.5 h-3.5 text-amber-300" />
                    <span>Bag</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove Nearby Block"
                    onClick={handleRemoveAction}
                    className="min-w-[44px] min-h-[44px] sm:min-w-[46px] sm:min-h-[46px] rounded-xl bg-[#0b1520]/90 border border-slate-600 text-rose-200 flex flex-col items-center justify-center text-[10px] font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Del</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Jump"
                    onClick={() => {
                      audioRef.current?.unlock();
                      jumpQueuedRef.current = true;
                    }}
                    className="min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] rounded-xl bg-slate-800/95 border border-slate-500 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Jump
                  </button>
                  <button
                    type="button"
                    aria-label="Use Tool or Build"
                    onClick={handlePrimaryAction}
                    className="min-w-[50px] min-h-[50px] sm:min-w-[56px] sm:min-h-[56px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex flex-col items-center justify-center shadow-lg cursor-pointer"
                  >
                    <Axe className="w-4 h-4" />
                    <span>{hud.selectedHotbar === 'tool_action' ? 'Act' : 'Build'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Overlays & Modals */}
      {hud.status === 'title' && (
        <SandboxTitleOverlay
          seedInput={seedInput}
          onChangeSeedInput={setSeedInput}
          onRandomizeSeed={() => setSeedInput(String(Math.floor(1000 + Math.random() * 8999)))}
          qualityPreset={qualityState}
          onChangeQuality={(q) => {
            setQualityState(q);
            worldRef.current.qualityPreset = q;
            qualityApplyRef.current(q);
          }}
          hasSavedWorld={hasSaved}
          onStartNewWorld={handleStartNewWorld}
          onContinueSavedWorld={handleContinueSaved}
          onOpenClassicModes={onSwitchToClassicModes}
        />
      )}

      {activeModal === 'bag' && hud.status === 'playing' && (
        <InventoryCraftingModal
          world={worldRef.current}
          onCraft={(recipeId) => {
            craftRecipe(worldRef.current, recipeId);
            syncHudFromWorld();
          }}
          onEat={(item) => {
            eatFoodItem(worldRef.current, item);
            syncHudFromWorld();
          }}
          onSelectHotbar={(slot) => {
            worldRef.current.selectedHotbar = slot;
            syncHudFromWorld();
          }}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'quest' && (hud.status === 'playing' || hud.status === 'victory') && (
        <QuestJournalModal
          quest={worldRef.current.quest}
          inventory={worldRef.current.inventory}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'dialogue' && dialogueTurn && (
        <NpcDialogueModal
          turn={dialogueTurn}
          aiEnhancing={aiEnhancing}
          onSelectChoice={handleDialogueChoice}
          onAskCustomQuestion={handleAskCustomNpcQuestion}
          onClose={() => setActiveModal('none')}
        />
      )}

      {hud.status === 'paused' && (
        <PauseSettingsModal
          qualityPreset={qualityState}
          metrics={metrics}
          hasSaved={hasSaved}
          saveStatusText={saveFeedback}
          onChangeQuality={(q) => {
            setQualityState(q);
            worldRef.current.qualityPreset = q;
            qualityApplyRef.current(q);
          }}
          onSaveWorld={handleSaveWorld}
          onLoadWorld={handleContinueSaved}
          onResume={() => {
            worldRef.current.status = 'playing';
            setSaveFeedback('');
            syncHudFromWorld();
          }}
          onReturnToTitle={() => {
            worldRef.current = createSandboxWorld(normalizeSeed(seedInput), qualityState, false);
            setActiveModal('none');
            sceneRebuildRef.current();
            syncHudFromWorld();
          }}
        />
      )}

      {hud.status === 'respawn' && (
        <RespawnOverlay
          secondsLeft={hud.respawnSec}
          onConfirmRespawn={() => {
            confirmRespawnAtCheckpoint(worldRef.current);
            syncHudFromWorld();
          }}
        />
      )}

      {hud.status === 'victory' && activeModal === 'none' && (
        <VictoryOverlay
          seed={hud.seed}
          blocksBuilt={hud.blocksPlaced}
          trust={worldRef.current.npc.memory.trust}
          onSaveAndContinue={() => {
            saveSandboxWorld(worldRef.current);
            setHasSaved(true);
            worldRef.current.status = 'playing';
            syncHudFromWorld();
          }}
          onReturnToTitle={() => {
            worldRef.current = createSandboxWorld(normalizeSeed(seedInput), qualityState, false);
            sceneRebuildRef.current();
            syncHudFromWorld();
          }}
        />
      )}
    </div>
  );
};
