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

type JsonRecord = Record<string, unknown>;

function asPlainRecord(value: unknown): JsonRecord | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const keys = Reflect.ownKeys(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of keys) {
      if (typeof key !== 'string') return null;
      const descriptor = descriptors[key];
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return null;
    }
    return value as JsonRecord;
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
  return new Set(values).size !== values.length;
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

/**
 * Checks relational invariants for a parsed canonical v1 envelope.
 * The caller must run the normative JSON Schema validator first.
 */
export function validateCanonicalV1References(value: unknown): CanonicalV1ReferenceValidation {
  const envelope = asPlainRecord(value);
  if (!envelope) return result(['ENVELOPE_NOT_PLAIN_OBJECT']);

  const errors: string[] = [];
  const project = readRecord(envelope, 'project');
  const gameSpec = readRecord(envelope, 'gameSpec');
  const scene = readRecord(envelope, 'scene');
  const simulation = readRecord(envelope, 'simulation');
  const physics = readRecord(envelope, 'physics');
  const gameplay = readRecord(envelope, 'gameplay');
  const animation = readRecord(envelope, 'animation');
  const audio = readRecord(envelope, 'audio');
  const assetRegistry = readRecord(envelope, 'assetRegistry');
  const saveGame = readRecord(envelope, 'saveGame');
  const runtime = readRecord(envelope, 'runtime');
  const aiTask = readRecord(envelope, 'aiTask');
  const buildManifest = readRecord(envelope, 'buildManifest');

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
