/**
 * Pure relational validation for the canonical v1 interchange envelope.
 *
 * Structural field/type/range validation is owned by the canonical JSON Schema.
 * This module validates references and graph invariants that JSON Schema cannot
 * express portably (project ownership, asset links and acyclic entity parents).
 */
export interface CanonicalV1ReferenceValidation {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

import { hasUniqueStrings, isStrictOwnDataRecord } from './runtime/core.ts';

type JsonRecord = Record<string, unknown>;

/** Reuse the runtime's strict own-data record guard; preserve proxy-failure handling. */
function asPlainRecord(value: unknown): JsonRecord | null {
  try {
    return isStrictOwnDataRecord(value) ? value : null;
  } catch {
    return null;
  }
}

function readRecord(parent: JsonRecord, key: string): JsonRecord | null {
  return asPlainRecord(parent[key]);
}

function readString(record: JsonRecord, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asDenseDataArray(value: unknown, maxItems: number): unknown[] | null {
  if (!Array.isArray(value)) return null;
  try {
    if (Object.getPrototypeOf(value) !== Array.prototype) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lengthDescriptor || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')) return null;
    const length = lengthDescriptor.value;
    if (!Number.isInteger(length) || length < 0 || length > maxItems) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== length + 1) return null;
    const copy: unknown[] = new Array(length);
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return null;
      copy[index] = descriptor.value;
    }
    return copy;
  } catch {
    return null;
  }
}

function readStringArray(record: JsonRecord, key: string, maxItems: number): string[] | null {
  const values = asDenseDataArray(record[key], maxItems);
  if (!values) return null;
  const strings: string[] = [];
  for (const entry of values) {
    if (typeof entry !== 'string' || entry.length === 0) return null;
    strings.push(entry);
  }
  return strings;
}

function duplicate(values: readonly string[]): boolean {
  return !hasUniqueStrings(values);
}

function finiteNumber(record: JsonRecord | null, key: string): number | null {
  const value = record?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function hasFiniteVector3(record: JsonRecord | null): boolean {
  return record !== null && finiteNumber(record, 'x') !== null && finiteNumber(record, 'y') !== null && finiteNumber(record, 'z') !== null;
}

function result(errors: string[]): CanonicalV1ReferenceValidation {
  return { ok: errors.length === 0, errors };
}

type CanonicalEnvelopeReferences = {
  project: Record<string, unknown> | null;
  gameSpec: Record<string, unknown> | null;
  scene: Record<string, unknown> | null;
  simulation: Record<string, unknown> | null;
  physics: Record<string, unknown> | null;
  gameplay: Record<string, unknown> | null;
  animation: Record<string, unknown> | null;
  audio: Record<string, unknown> | null;
  assetRegistry: Record<string, unknown> | null;
  saveGame: Record<string, unknown> | null;
  runtime: Record<string, unknown> | null;
  aiTask: Record<string, unknown> | null;
  buildManifest: Record<string, unknown> | null;
};

function readCanonicalEnvelopeReferences(envelope: Record<string, unknown>): CanonicalEnvelopeReferences {
  return {
    project: readRecord(envelope, 'project'),
    gameSpec: readRecord(envelope, 'gameSpec'),
    scene: readRecord(envelope, 'scene'),
    simulation: readRecord(envelope, 'simulation'),
    physics: readRecord(envelope, 'physics'),
    gameplay: readRecord(envelope, 'gameplay'),
    animation: readRecord(envelope, 'animation'),
    audio: readRecord(envelope, 'audio'),
    assetRegistry: readRecord(envelope, 'assetRegistry'),
    saveGame: readRecord(envelope, 'saveGame'),
    runtime: readRecord(envelope, 'runtime'),
    aiTask: readRecord(envelope, 'aiTask'),
    buildManifest: readRecord(envelope, 'buildManifest'),
  };
}

/**
 * Checks relational invariants for a parsed canonical v1 envelope.
 * The caller must run the normative JSON Schema validator first.
 */
export function validateCanonicalV1References(value: unknown): CanonicalV1ReferenceValidation {
  const envelope = asPlainRecord(value);
  if (!envelope) return result(['ENVELOPE_NOT_PLAIN_OBJECT']);

  const errors: string[] = [];
  const {
    project, gameSpec, scene, simulation, physics, gameplay, animation, audio,
    assetRegistry, saveGame, runtime, aiTask, buildManifest,
  } = readCanonicalEnvelopeReferences(envelope);

  if (!project) errors.push('PROJECT_OBJECT_REQUIRED');
  if (!gameSpec) errors.push('GAME_SPEC_OBJECT_REQUIRED');
  if (!scene) errors.push('SCENE_OBJECT_REQUIRED');
  if (!simulation) errors.push('SIMULATION_OBJECT_REQUIRED');
  if (!physics) errors.push('PHYSICS_OBJECT_REQUIRED');
  if (!gameplay) errors.push('GAMEPLAY_OBJECT_REQUIRED');
  if (!animation) errors.push('ANIMATION_OBJECT_REQUIRED');
  if (!audio) errors.push('AUDIO_OBJECT_REQUIRED');
  if (!assetRegistry) errors.push('ASSET_REGISTRY_OBJECT_REQUIRED');
  if (!saveGame) errors.push('SAVE_GAME_OBJECT_REQUIRED');
  if (!runtime) errors.push('RUNTIME_OBJECT_REQUIRED');
  if (!aiTask) errors.push('AI_TASK_OBJECT_REQUIRED');
  if (!buildManifest) errors.push('BUILD_MANIFEST_OBJECT_REQUIRED');
  if (errors.length > 0 || !project || !gameSpec || !scene || !simulation || !physics ||
      !gameplay || !animation || !audio || !assetRegistry || !saveGame || !runtime ||
      !aiTask || !buildManifest) {
    return result(errors);
  }

  const projectId = readString(project, 'projectId');
  const gameSpecId = readString(gameSpec, 'gameSpecId');
  const sceneId = readString(scene, 'sceneId');
  const sceneIds = readStringArray(project, 'sceneIds', 256);
  if (!projectId) errors.push('PROJECT_ID_REQUIRED');
  if (!gameSpecId || readString(project, 'gameSpecId') !== gameSpecId) errors.push('PROJECT_GAME_SPEC_REFERENCE_MISMATCH');
  if (!sceneId) errors.push('SCENE_ID_REQUIRED');
  if (!sceneIds) errors.push('PROJECT_SCENE_IDS_INVALID');
  else {
    if (duplicate(sceneIds)) errors.push('DUPLICATE_PROJECT_SCENE_ID');
    if (sceneId && !sceneIds.includes(sceneId)) errors.push('SCENE_NOT_DECLARED_BY_PROJECT');
    const defaultSceneId = readString(project, 'defaultSceneId');
    if (!defaultSceneId || !sceneIds.includes(defaultSceneId)) errors.push('DEFAULT_SCENE_NOT_DECLARED_BY_PROJECT');
  }

  const projectOwners: Array<[string, JsonRecord]> = [
    ['GAME_SPEC', gameSpec],
    ['SCENE', scene],
    ['SAVE_GAME', saveGame],
    ['AI_TASK', aiTask],
    ['BUILD_MANIFEST', buildManifest],
  ];
  if (projectId) {
    for (const [label, owner] of projectOwners) {
      if (readString(owner, 'projectId') !== projectId) errors.push(label + '_PROJECT_REFERENCE_MISMATCH');
    }
  }
  if (sceneId && readString(saveGame, 'sceneId') !== sceneId &&
      (!sceneIds || !sceneIds.includes(readString(saveGame, 'sceneId') ?? ''))) {
    errors.push('SAVE_GAME_SCENE_REFERENCE_MISSING');
  }

  const contractVersion = readString(envelope, 'engineContractVersion');
  if (!contractVersion || readString(buildManifest, 'contractVersion') !== contractVersion) {
    errors.push('BUILD_MANIFEST_CONTRACT_VERSION_MISMATCH');
  }

  const targets = readStringArray(gameSpec, 'targetPlatforms', 8);
  const runtimePlatform = readString(runtime, 'platform');
  const buildPlatform = readString(buildManifest, 'targetPlatform');
  if (!targets || duplicate(targets)) errors.push('GAME_SPEC_TARGET_PLATFORMS_INVALID');
  else {
    if (!runtimePlatform || !targets.includes(runtimePlatform)) errors.push('RUNTIME_PLATFORM_NOT_TARGETED');
    if (!buildPlatform || !targets.includes(buildPlatform)) errors.push('BUILD_PLATFORM_NOT_TARGETED');
  }
  if (readString(gameSpec, 'dimension') !== readString(scene, 'dimension')) {
    errors.push('GAME_SPEC_SCENE_DIMENSION_MISMATCH');
  }

  // Cross-domain semantics that structural JSON Schema cannot express.
  const simulationHz = finiteNumber(simulation, 'fixedStepHz');
  const runtimeHz = finiteNumber(runtime, 'fixedStepHz');
  if (simulationHz === null || runtimeHz === null || simulationHz !== runtimeHz) errors.push('RUNTIME_SIMULATION_CADENCE_MISMATCH');
  const runtimeEntityCap = finiteNumber(runtime, 'maxEntities');
  const physicsBodyCap = finiteNumber(physics, 'maxBodies');
  if (runtimeEntityCap === null || physicsBodyCap === null || physicsBodyCap > runtimeEntityCap) errors.push('PHYSICS_BODY_CAP_EXCEEDS_RUNTIME_CAP');
  if (!hasFiniteVector3(readRecord(physics, 'gravity'))) errors.push('PHYSICS_GRAVITY_NOT_FINITE_VEC3');
  const audioRates = new Set([22050, 44100, 48000]);
  const sampleRate = finiteNumber(audio, 'sampleRateHz');
  const bgmVoices = finiteNumber(audio, 'bgmVoices');
  const sfxVoices = finiteNumber(audio, 'sfxVoices');
  const voiceOverVoices = finiteNumber(audio, 'voiceOverVoices');
  const maxVoices = finiteNumber(audio, 'maxConcurrentVoices');
  const decodedAudioBytes = finiteNumber(audio, 'decodedBufferBytes');
  if (sampleRate === null || !audioRates.has(sampleRate)) errors.push('AUDIO_SAMPLE_RATE_UNSUPPORTED');
  if (bgmVoices === null || sfxVoices === null || voiceOverVoices === null || maxVoices === null || bgmVoices + sfxVoices + voiceOverVoices > maxVoices) errors.push('AUDIO_VOICE_BUDGET_EXCEEDED');
  if (decodedAudioBytes === null || decodedAudioBytes < 0 || decodedAudioBytes > 16 * 1024 * 1024) errors.push('AUDIO_DECODED_MEMORY_BUDGET_EXCEEDED');

  const sceneEntities = asDenseDataArray(scene.entities, 256);
  if (!sceneEntities) {
    errors.push('SCENE_ENTITY_CAP_EXCEEDED_OR_INVALID');
  } else {
    const entityIds: string[] = [];
    const parents = new Map<string, string>();
    for (const rawEntity of sceneEntities) {
      const entity = asPlainRecord(rawEntity);
      if (!entity) {
        errors.push('SCENE_ENTITY_NOT_PLAIN_OBJECT');
        continue;
      }
      const entityId = readString(entity, 'entityId');
      if (!entityId) {
        errors.push('SCENE_ENTITY_ID_REQUIRED');
        continue;
      }
      entityIds.push(entityId);
      const transform = readRecord(entity, 'transform');
      const position = readRecord(transform ?? {}, 'position');
      const rotation = readRecord(transform ?? {}, 'rotation');
      const scale = readRecord(transform ?? {}, 'scale');
      if (!hasFiniteVector3(position)) errors.push('ENTITY_POSITION_NOT_FINITE_VEC3');
      if (!hasFiniteVector3(scale) || (finiteNumber(scale, 'x') ?? 0) <= 0 || (finiteNumber(scale, 'y') ?? 0) <= 0 || (finiteNumber(scale, 'z') ?? 0) <= 0) errors.push('ENTITY_SCALE_NOT_POSITIVE_FINITE_VEC3');
      if (rotation === null || finiteNumber(rotation, 'x') === null || finiteNumber(rotation, 'y') === null || finiteNumber(rotation, 'z') === null || finiteNumber(rotation, 'w') === null) {
        errors.push('ENTITY_ROTATION_NOT_FINITE_QUATERNION');
      } else {
        const qx = finiteNumber(rotation, 'x')!;
        const qy = finiteNumber(rotation, 'y')!;
        const qz = finiteNumber(rotation, 'z')!;
        const qw = finiteNumber(rotation, 'w')!;
        const norm = qx * qx + qy * qy + qz * qz + qw * qw;
        if (!Number.isFinite(norm) || Math.abs(norm - 1) > 1e-3) errors.push('ENTITY_ROTATION_QUATERNION_NOT_NORMALIZED');
      }
      const componentIds = readStringArray(entity, 'componentIds', 64);
      if (entity.componentIds !== undefined && (!componentIds || duplicate(componentIds))) errors.push('ENTITY_COMPONENT_IDS_INVALID');
      const parentId = entity.parentEntityId;
      if (parentId !== undefined) {
        if (typeof parentId !== 'string' || parentId.length === 0) errors.push('SCENE_PARENT_ENTITY_ID_INVALID');
        else parents.set(entityId, parentId);
      }
    }
    if (duplicate(entityIds)) errors.push('DUPLICATE_ENTITY_ID');
    const known = new Set(entityIds);
    for (const parentId of parents.values()) {
      if (!known.has(parentId)) errors.push('DANGLING_PARENT_ENTITY_REFERENCE');
    }
    // Iterative path walking avoids recursion and is bounded by the 256-entity cap.
    const reportedCycles = new Set<string>();
    for (const start of parents.keys()) {
      const path = new Set<string>();
      let current: string | undefined = start;
      while (current && parents.has(current)) {
        if (path.has(current)) {
          const canonicalCycleKey = [...path].sort().join('|');
          if (!reportedCycles.has(canonicalCycleKey)) {
            reportedCycles.add(canonicalCycleKey);
            errors.push('CYCLIC_PARENT_ENTITY_GRAPH');
          }
          break;
        }
        path.add(current);
        current = parents.get(current);
      }
    }
  }

  const assets = asDenseDataArray(assetRegistry.assets, 4096);
  const assetIds: string[] = [];
  if (!assets) {
    errors.push('ASSET_REGISTRY_CAP_EXCEEDED_OR_INVALID');
  } else {
    for (const rawAsset of assets) {
      const asset = asPlainRecord(rawAsset);
      const id = asset ? readString(asset, 'assetId') : null;
      if (!id) errors.push('ASSET_ID_REQUIRED');
      else assetIds.push(id);
    }
    if (duplicate(assetIds)) errors.push('DUPLICATE_ASSET_ID');
  }

  const clips = asDenseDataArray(animation.clips, 128);
  if (!clips) {
    errors.push('ANIMATION_CLIP_CAP_EXCEEDED_OR_INVALID');
  } else {
    const clipIds: string[] = [];
    const knownAssets = new Set(assetIds);
    for (const rawClip of clips) {
      const clip = asPlainRecord(rawClip);
      const clipId = clip ? readString(clip, 'clipId') : null;
      const assetId = clip ? readString(clip, 'assetId') : null;
      if (!clipId) errors.push('ANIMATION_CLIP_ID_REQUIRED');
      else clipIds.push(clipId);
      if (!assetId || !knownAssets.has(assetId)) errors.push('ANIMATION_ASSET_REFERENCE_MISSING');
    }
    if (duplicate(clipIds)) errors.push('DUPLICATE_ANIMATION_CLIP_ID');
  }

  if (readString(saveGame, 'format') === 'MNG1-v2' && saveGame.payloadBytes !== 6164) {
    errors.push('MNG1_V2_PAYLOAD_SIZE_MISMATCH');
  }
  const artifacts = readStringArray(buildManifest, 'artifactIds', 256);
  if (!artifacts || duplicate(artifacts)) errors.push('BUILD_ARTIFACT_IDS_INVALID');

  return result([...new Set(errors)]);
}

const CANONICAL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;
const SHA1_HEX_PATTERN = /^[a-f0-9]{40}$/;
const ISO_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const CANONICAL_DIMENSIONS = new Set(['2d', '2.5d', '3d']);
const CANONICAL_PLATFORMS = new Set(['web', 'android', 'wasm', 'desktop']);
const CANONICAL_ENTITY_KINDS = new Set(['player', 'npc', 'enemy', 'prop', 'terrain', 'trigger', 'light', 'camera', 'ui']);
const CANONICAL_PHYSICS_MODES = new Set(['arcade', 'realistic', 'zero_g']);
const CANONICAL_ASSET_CLASSES = new Set(['image', 'sprite', 'glb', 'humanoid', 'hud', 'audio', 'vfx']);
const CANONICAL_SAVE_FORMATS = new Set(['MNG1-v2', 'JSON-v1']);
const CANONICAL_AI_TASK_TYPES = new Set(['concept', 'scene', 'asset', 'code', 'qa', 'build']);
const CANONICAL_CAMERA_PROJECTIONS = new Set(['perspective', 'orthographic']);
const CANONICAL_CAMERA_PERSPECTIVES = new Set([
  'auto', 'side_scroll_2d', '2d_side_h', '2d_side_v', 'top_down', 'isometric',
  'hexagonal', '2_5d_parallax', 'parallax_2_5d', 'pseudo_3d_zstack', 'fake_3d_raycast',
  'first_person', 'third_person', 'third_person_orbit', 'three_quarter', 'portrait_bust',
  'dynamic_action', 'side_scrolling', 'chase', 'orbit', 'fixed', 'free',
]);
const EXPECTED_PHASE_ORDER = ['input', 'ai', 'physics', 'scripts', 'events', 'render'];
const TOP_LEVEL_ENVELOPE_KEYS = new Set([
  'schemaVersion', 'engineContractVersion', 'project', 'gameSpec', 'scene', 'simulation',
  'physics', 'gameplay', 'animation', 'audio', 'assetRegistry', 'saveGame', 'runtime',
  'aiTask', 'buildManifest',
]);

function checkAllowedKeys(rec: JsonRecord, allowed: readonly string[], prefix: string, errors: string[]): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(rec)) {
    if (!allowedSet.has(key)) errors.push(`${prefix}:UNEXPECTED_KEY:${key}`);
  }
}

function isCanonicalId(val: unknown): val is string {
  return typeof val === 'string' && CANONICAL_ID_PATTERN.test(val);
}

function isSafeIntInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isSafeInteger(val) && val >= min && val <= max;
}

/**
 * Full structural + relational validator matching `contracts/canonical/v1/engine-contracts.schema.json`.
 */
export function validateCanonicalV1Envelope(value: unknown): CanonicalV1ReferenceValidation {
  const envelope = asPlainRecord(value);
  if (!envelope) return result(['ENVELOPE_NOT_PLAIN_OBJECT']);

  const errors: string[] = [];
  for (const key of Object.keys(envelope)) {
    if (!TOP_LEVEL_ENVELOPE_KEYS.has(key)) {
      errors.push(`ENVELOPE:UNEXPECTED_KEY:${key}`);
    }
  }
  if (envelope.schemaVersion !== '1.0.0') errors.push('SCHEMA_VERSION_INVALID');
  if (envelope.engineContractVersion !== '7.1.0') errors.push('ENGINE_CONTRACT_VERSION_INVALID');

  const {
    project, gameSpec, scene, simulation, physics, gameplay, animation, audio,
    assetRegistry, saveGame, runtime, aiTask, buildManifest,
  } = readCanonicalEnvelopeReferences(envelope);

  if (project) {
    checkAllowedKeys(project, ['projectId', 'name', 'gameSpecId', 'sceneIds', 'defaultSceneId', 'createdAt', 'updatedAt'], 'project', errors);
    if (!isCanonicalId(project.projectId)) errors.push('PROJECT_ID_FORMAT_INVALID');
    if (typeof project.name !== 'string' || project.name.length < 1 || project.name.length > 120) errors.push('PROJECT_NAME_INVALID');
    if (!isCanonicalId(project.gameSpecId)) errors.push('PROJECT_GAME_SPEC_ID_FORMAT_INVALID');
    if (!isCanonicalId(project.defaultSceneId)) errors.push('PROJECT_DEFAULT_SCENE_ID_FORMAT_INVALID');
    if (typeof project.createdAt !== 'string' || !ISO_DATE_TIME_PATTERN.test(project.createdAt)) errors.push('PROJECT_CREATED_AT_INVALID');
    if (typeof project.updatedAt !== 'string' || !ISO_DATE_TIME_PATTERN.test(project.updatedAt)) errors.push('PROJECT_UPDATED_AT_INVALID');
  }

  if (gameSpec) {
    checkAllowedKeys(gameSpec, ['gameSpecId', 'projectId', 'title', 'genre', 'camera', 'dimension', 'targetPlatforms', 'offlineFirst'], 'gameSpec', errors);
    if (!isCanonicalId(gameSpec.gameSpecId)) errors.push('GAME_SPEC_ID_FORMAT_INVALID');
    if (!isCanonicalId(gameSpec.projectId)) errors.push('GAME_SPEC_PROJECT_ID_FORMAT_INVALID');
    if (typeof gameSpec.title !== 'string' || gameSpec.title.length < 1 || gameSpec.title.length > 120) errors.push('GAME_SPEC_TITLE_INVALID');
    if (!CANONICAL_DIMENSIONS.has(String(gameSpec.dimension))) errors.push('GAME_SPEC_DIMENSION_INVALID');
    if (typeof gameSpec.offlineFirst !== 'boolean') errors.push('GAME_SPEC_OFFLINE_FIRST_INVALID');
    const platforms = asDenseDataArray(gameSpec.targetPlatforms, 8);
    if (!platforms || platforms.length < 1 || platforms.some((p) => !CANONICAL_PLATFORMS.has(String(p)))) {
      errors.push('GAME_SPEC_TARGET_PLATFORMS_SCHEMA_INVALID');
    }
    const genre = readRecord(gameSpec, 'genre');
    if (!genre) {
      errors.push('GAME_SPEC_GENRE_REQUIRED');
    } else {
      checkAllowedKeys(genre, ['primary', 'tags'], 'gameSpec.genre', errors);
      if (typeof genre.primary !== 'string' || genre.primary.length < 1 || genre.primary.length > 48) errors.push('GAME_SPEC_GENRE_PRIMARY_INVALID');
      const tags = readStringArray(genre, 'tags', 16);
      if (!tags || duplicate(tags) || tags.some((t) => t.length > 48)) errors.push('GAME_SPEC_GENRE_TAGS_INVALID');
    }
    const camera = readRecord(gameSpec, 'camera');
    if (!camera) {
      errors.push('GAME_SPEC_CAMERA_REQUIRED');
    } else {
      checkAllowedKeys(camera, ['projection', 'perspective', 'fieldOfViewDegrees', 'orthographicSize'], 'gameSpec.camera', errors);
      if (!CANONICAL_CAMERA_PROJECTIONS.has(String(camera.projection))) errors.push('GAME_SPEC_CAMERA_PROJECTION_INVALID');
      if (!CANONICAL_CAMERA_PERSPECTIVES.has(String(camera.perspective))) errors.push('GAME_SPEC_CAMERA_PERSPECTIVE_INVALID');
      if (camera.fieldOfViewDegrees !== undefined) {
        const fov = finiteNumber(camera, 'fieldOfViewDegrees');
        if (fov === null || fov < 1 || fov > 179) errors.push('GAME_SPEC_CAMERA_FOV_INVALID');
      }
      if (camera.orthographicSize !== undefined) {
        const ortho = finiteNumber(camera, 'orthographicSize');
        if (ortho === null || ortho <= 0) errors.push('GAME_SPEC_CAMERA_ORTHO_INVALID');
      }
    }
  }

  if (scene) {
    checkAllowedKeys(scene, ['sceneId', 'projectId', 'dimension', 'entities'], 'scene', errors);
    if (!isCanonicalId(scene.sceneId)) errors.push('SCENE_ID_FORMAT_INVALID');
    if (!isCanonicalId(scene.projectId)) errors.push('SCENE_PROJECT_ID_FORMAT_INVALID');
    if (!CANONICAL_DIMENSIONS.has(String(scene.dimension))) errors.push('SCENE_DIMENSION_INVALID');
    const ents = asDenseDataArray(scene.entities, 256);
    if (ents) {
      for (const rawEnt of ents) {
        const ent = asPlainRecord(rawEnt);
        if (!ent) continue;
        checkAllowedKeys(ent, ['entityId', 'kind', 'parentEntityId', 'transform', 'enabled', 'componentIds'], 'scene.entity', errors);
        if (!isCanonicalId(ent.entityId)) errors.push('SCENE_ENTITY_ID_FORMAT_INVALID');
        if (!CANONICAL_ENTITY_KINDS.has(String(ent.kind))) errors.push('SCENE_ENTITY_KIND_INVALID');
        if (typeof ent.enabled !== 'boolean') errors.push('SCENE_ENTITY_ENABLED_INVALID');
        if (ent.parentEntityId !== undefined && !isCanonicalId(ent.parentEntityId)) errors.push('SCENE_PARENT_ID_FORMAT_INVALID');
        const tr = readRecord(ent, 'transform');
        if (!tr) {
          errors.push('SCENE_ENTITY_TRANSFORM_REQUIRED');
        } else {
          checkAllowedKeys(tr, ['position', 'rotation', 'scale'], 'scene.entity.transform', errors);
          const pos = readRecord(tr, 'position');
          const rot = readRecord(tr, 'rotation');
          const scl = readRecord(tr, 'scale');
          if (pos) checkAllowedKeys(pos, ['x', 'y', 'z'], 'position', errors);
          if (rot) checkAllowedKeys(rot, ['x', 'y', 'z', 'w'], 'rotation', errors);
          if (scl) checkAllowedKeys(scl, ['x', 'y', 'z'], 'scale', errors);
        }
      }
    }
  }

  if (simulation) {
    checkAllowedKeys(simulation, ['tick', 'fixedStepHz', 'maxSubsteps', 'phaseOrder', 'authoritative'], 'simulation', errors);
    if (!isSafeIntInRange(simulation.tick, 0, 4294967295)) errors.push('SIMULATION_TICK_INVALID');
    if (simulation.fixedStepHz !== 30) errors.push('SIMULATION_FIXED_STEP_HZ_MUST_BE_30');
    if (simulation.maxSubsteps !== 3) errors.push('SIMULATION_MAX_SUBSTEPS_MUST_BE_3');
    if (typeof simulation.authoritative !== 'boolean') errors.push('SIMULATION_AUTHORITATIVE_INVALID');
    const phases = asDenseDataArray(simulation.phaseOrder, 16);
    if (!phases || phases.length !== EXPECTED_PHASE_ORDER.length || phases.some((p, i) => p !== EXPECTED_PHASE_ORDER[i])) {
      errors.push('SIMULATION_PHASE_ORDER_INVALID');
    }
  }

  if (physics) {
    checkAllowedKeys(physics, ['enabled', 'mode', 'gravity', 'maxBodies'], 'physics', errors);
    if (typeof physics.enabled !== 'boolean') errors.push('PHYSICS_ENABLED_INVALID');
    if (!CANONICAL_PHYSICS_MODES.has(String(physics.mode))) errors.push('PHYSICS_MODE_INVALID');
    if (!isSafeIntInRange(physics.maxBodies, 0, 256)) errors.push('PHYSICS_MAX_BODIES_INVALID');
    const grav = readRecord(physics, 'gravity');
    if (grav) checkAllowedKeys(grav, ['x', 'y', 'z'], 'physics.gravity', errors);
  }

  if (gameplay) {
    checkAllowedKeys(gameplay, ['rulesetId', 'maxActiveRules', 'deterministic', 'questIds', 'inventorySlots'], 'gameplay', errors);
    if (!isCanonicalId(gameplay.rulesetId)) errors.push('GAMEPLAY_RULESET_ID_INVALID');
    if (!isSafeIntInRange(gameplay.maxActiveRules, 0, 512)) errors.push('GAMEPLAY_MAX_ACTIVE_RULES_INVALID');
    if (typeof gameplay.deterministic !== 'boolean') errors.push('GAMEPLAY_DETERMINISTIC_INVALID');
    if (gameplay.questIds !== undefined) {
      const qids = readStringArray(gameplay, 'questIds', 256);
      if (!qids || duplicate(qids) || qids.some((q) => !isCanonicalId(q))) errors.push('GAMEPLAY_QUEST_IDS_INVALID');
    }
    if (gameplay.inventorySlots !== undefined && !isSafeIntInRange(gameplay.inventorySlots, 0, 256)) {
      errors.push('GAMEPLAY_INVENTORY_SLOTS_INVALID');
    }
  }

  if (animation) {
    checkAllowedKeys(animation, ['maxActiveClips', 'clips'], 'animation', errors);
    if (!isSafeIntInRange(animation.maxActiveClips, 0, 128)) errors.push('ANIMATION_MAX_ACTIVE_CLIPS_INVALID');
    const clips = asDenseDataArray(animation.clips, 128);
    if (clips) {
      for (const rawClip of clips) {
        const clip = asPlainRecord(rawClip);
        if (!clip) { errors.push('ANIMATION_CLIP_NOT_OBJECT'); continue; }
        checkAllowedKeys(clip, ['clipId', 'assetId', 'durationMs', 'loop'], 'animation.clip', errors);
        if (!isCanonicalId(clip.clipId)) errors.push('ANIMATION_CLIP_ID_FORMAT_INVALID');
        if (!isCanonicalId(clip.assetId)) errors.push('ANIMATION_CLIP_ASSET_ID_FORMAT_INVALID');
        if (!isSafeIntInRange(clip.durationMs, 1, 3600000)) errors.push('ANIMATION_CLIP_DURATION_INVALID');
        if (typeof clip.loop !== 'boolean') errors.push('ANIMATION_CLIP_LOOP_INVALID');
      }
    }
  }

  if (audio) {
    checkAllowedKeys(audio, ['sampleRateHz', 'maxConcurrentVoices', 'bgmVoices', 'sfxVoices', 'voiceOverVoices', 'decodedBufferBytes'], 'audio', errors);
    if (!isSafeIntInRange(audio.maxConcurrentVoices, 1, 16)) errors.push('AUDIO_MAX_CONCURRENT_VOICES_INVALID');
    if (!isSafeIntInRange(audio.bgmVoices, 0, 2)) errors.push('AUDIO_BGM_VOICES_INVALID');
    if (!isSafeIntInRange(audio.sfxVoices, 0, 12)) errors.push('AUDIO_SFX_VOICES_INVALID');
    if (!isSafeIntInRange(audio.voiceOverVoices, 0, 2)) errors.push('AUDIO_VO_VOICES_INVALID');
  }

  if (assetRegistry) {
    checkAllowedKeys(assetRegistry, ['registryVersion', 'assets'], 'assetRegistry', errors);
    if (assetRegistry.registryVersion !== 1) errors.push('ASSET_REGISTRY_VERSION_INVALID');
    const assets = asDenseDataArray(assetRegistry.assets, 4096);
    if (assets) {
      for (const rawAsset of assets) {
        const asset = asPlainRecord(rawAsset);
        if (!asset) { errors.push('ASSET_NOT_OBJECT'); continue; }
        checkAllowedKeys(asset, ['assetId', 'assetClass', 'mime', 'byteLength', 'sha256', 'width', 'height'], 'asset', errors);
        if (!isCanonicalId(asset.assetId)) errors.push('ASSET_ID_FORMAT_INVALID');
        if (!CANONICAL_ASSET_CLASSES.has(String(asset.assetClass))) errors.push('ASSET_CLASS_INVALID');
        if (typeof asset.mime !== 'string' || asset.mime.length < 3 || asset.mime.length > 64) errors.push('ASSET_MIME_INVALID');
        if (!isSafeIntInRange(asset.byteLength, 1, 8388608)) errors.push('ASSET_BYTE_LENGTH_INVALID');
        if (typeof asset.sha256 !== 'string' || !SHA256_HEX_PATTERN.test(asset.sha256)) errors.push('ASSET_SHA256_INVALID');
        if (asset.width !== undefined && !isSafeIntInRange(asset.width, 1, 8192)) errors.push('ASSET_WIDTH_INVALID');
        if (asset.height !== undefined && !isSafeIntInRange(asset.height, 1, 8192)) errors.push('ASSET_HEIGHT_INVALID');
      }
    }
  }

  if (saveGame) {
    checkAllowedKeys(saveGame, ['saveId', 'projectId', 'sceneId', 'tick', 'format', 'payloadSha256', 'payloadBytes'], 'saveGame', errors);
    if (!isCanonicalId(saveGame.saveId)) errors.push('SAVE_GAME_ID_FORMAT_INVALID');
    if (!isCanonicalId(saveGame.sceneId)) errors.push('SAVE_GAME_SCENE_ID_FORMAT_INVALID');
    if (!isSafeIntInRange(saveGame.tick, 0, 4294967295)) errors.push('SAVE_GAME_TICK_INVALID');
    if (!CANONICAL_SAVE_FORMATS.has(String(saveGame.format))) errors.push('SAVE_GAME_FORMAT_INVALID');
    if (typeof saveGame.payloadSha256 !== 'string' || !SHA256_HEX_PATTERN.test(saveGame.payloadSha256)) errors.push('SAVE_GAME_SHA256_INVALID');
    if (!isSafeIntInRange(saveGame.payloadBytes, 1, 1048576)) errors.push('SAVE_GAME_BYTES_INVALID');
  }

  if (runtime) {
    checkAllowedKeys(runtime, ['platform', 'capabilities', 'maxEntities', 'fixedStepHz'], 'runtime', errors);
    if (!CANONICAL_PLATFORMS.has(String(runtime.platform))) errors.push('RUNTIME_PLATFORM_INVALID');
    const caps = readStringArray(runtime, 'capabilities', 64);
    if (!caps || duplicate(caps) || caps.some((c) => c.length > 64)) errors.push('RUNTIME_CAPABILITIES_INVALID');
    if (!isSafeIntInRange(runtime.maxEntities, 1, 256)) errors.push('RUNTIME_MAX_ENTITIES_INVALID');
    if (runtime.fixedStepHz !== 30) errors.push('RUNTIME_FIXED_STEP_HZ_MUST_BE_30');
  }

  if (aiTask) {
    checkAllowedKeys(aiTask, ['taskId', 'taskType', 'projectId', 'requestedCapabilities', 'maxInputBytes', 'maxOutputBytes', 'maxCostMicros', 'idempotencyKey'], 'aiTask', errors);
    if (!isCanonicalId(aiTask.taskId)) errors.push('AI_TASK_ID_FORMAT_INVALID');
    if (!CANONICAL_AI_TASK_TYPES.has(String(aiTask.taskType))) errors.push('AI_TASK_TYPE_INVALID');
    const reqCaps = readStringArray(aiTask, 'requestedCapabilities', 32);
    if (!reqCaps || duplicate(reqCaps) || reqCaps.some((c) => c.length > 64)) errors.push('AI_TASK_CAPABILITIES_INVALID');
    if (!isSafeIntInRange(aiTask.maxInputBytes, 1, 1048576)) errors.push('AI_TASK_MAX_INPUT_INVALID');
    if (!isSafeIntInRange(aiTask.maxOutputBytes, 1, 8388608)) errors.push('AI_TASK_MAX_OUTPUT_INVALID');
    if (!isSafeIntInRange(aiTask.maxCostMicros, 0, 1000000000)) errors.push('AI_TASK_MAX_COST_INVALID');
    if (typeof aiTask.idempotencyKey !== 'string' || aiTask.idempotencyKey.length < 16 || aiTask.idempotencyKey.length > 128) {
      errors.push('AI_TASK_IDEMPOTENCY_KEY_INVALID');
    }
  }

  if (buildManifest) {
    checkAllowedKeys(buildManifest, ['buildId', 'projectId', 'contractVersion', 'targetPlatform', 'artifactIds', 'sourceRevision', 'reproducible'], 'buildManifest', errors);
    if (!isCanonicalId(buildManifest.buildId)) errors.push('BUILD_ID_FORMAT_INVALID');
    if (!CANONICAL_PLATFORMS.has(String(buildManifest.targetPlatform))) errors.push('BUILD_TARGET_PLATFORM_INVALID');
    if (typeof buildManifest.sourceRevision !== 'string' || !SHA1_HEX_PATTERN.test(buildManifest.sourceRevision)) errors.push('BUILD_SOURCE_REVISION_INVALID');
    if (typeof buildManifest.reproducible !== 'boolean') errors.push('BUILD_REPRODUCIBLE_INVALID');
  }

  const refValidation = validateCanonicalV1References(value);
  return result([...new Set([...errors, ...refValidation.errors])]);
}

