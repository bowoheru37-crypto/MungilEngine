import { validateCanonicalV1Envelope, type CanonicalV1ReferenceValidation } from './canonicalContractV1.ts';

type RecordValue = Record<string, unknown>;
const MISSING = Symbol('missing');
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const U32 = 0xffff_ffff;
const BASE = ['schemaVersion','engineContractVersion','project','gameSpec','scene','simulation','physics','gameplay','animation','audio','assetRegistry','saveGame','runtime','aiTask','buildManifest'] as const;
const EXTRA = ['input','simulationSnapshot','audioEvents','vfxEvents','quests','inventory','story'] as const;
const PHASES = ['input','ai','physics','scripts','events','render'];

function record(value: unknown): RecordValue | null {
  if (value === null || typeof value !== 'object') return null;
  try {
    if (Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const snapshot = Object.create(null) as RecordValue;
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== 'string') return null;
      const descriptor = descriptors[key];
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return null;
      Object.defineProperty(snapshot, key, {
        value: descriptor.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return snapshot;
  } catch { return null; }
}

function get(source: RecordValue, key: string): unknown | typeof MISSING {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value') ? descriptor.value : MISSING;
  } catch { return MISSING; }
}

function list(value: unknown, maximum: number): unknown[] | null {
  try {
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value) as Record<string, PropertyDescriptor>;
    const length = descriptors.length?.value;
    if (!Number.isInteger(length) || length < 0 || length > maximum) return null;
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length !== length + 1) return null;
    const copy: unknown[] = new Array(length);
    for (let i = 0; i < length; i += 1) {
      const descriptor = descriptors[String(i)];
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return null;
      copy[i] = descriptor.value;
    }
    return copy;
  } catch { return null; }
}

function object(value: unknown, label: string, allowed: readonly string[], required: readonly string[], errors: string[]): RecordValue | null {
  const result = record(value);
  if (!result) { errors.push(label + '_INVALID'); return null; }
  const names = new Set(allowed);
  for (const key of Reflect.ownKeys(result)) {
    if (typeof key !== 'string' || !names.has(key)) errors.push(label + '_UNEXPECTED_KEY');
  }
  for (const key of required) {
    if (get(result, key) === MISSING) errors.push(label + '_' + key.toUpperCase() + '_REQUIRED');
  }
  return result;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value);
}
function isNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
function isText(value: unknown, min: number, max: number): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}
function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}
function enumValue(value: unknown, allowed: readonly string[]): boolean {
  return typeof value === 'string' && allowed.includes(value);
}
function vector3(value: unknown, label: string, errors: string[]): void {
  const v = object(value, label, ['x','y','z'], ['x','y','z'], errors);
  if (v && !['x','y','z'].every((axis) => isNum(get(v, axis)))) errors.push(label + '_NOT_FINITE');
}
function transform(value: unknown, label: string, errors: string[]): void {
  const t = object(value, label, ['position','rotation','scale'], ['position','rotation','scale'], errors);
  if (!t) return;
  vector3(get(t, 'position'), label + '_POSITION', errors);
  const scale = object(get(t, 'scale'), label + '_SCALE', ['x','y','z'], ['x','y','z'], errors);
  if (scale && !['x','y','z'].every((axis) => isNum(get(scale, axis)) && (get(scale, axis) as number) > 0)) {
    errors.push(label + '_SCALE_NOT_POSITIVE_FINITE');
  }
  const q = object(get(t, 'rotation'), label + '_ROTATION', ['x','y','z','w'], ['x','y','z','w'], errors);
  if (q) {
    const vals = ['x','y','z','w'].map((key) => get(q, key));
    if (!vals.every(isNum)) errors.push(label + '_ROTATION_NOT_FINITE');
    else {
      const norm = vals.reduce<number>((sum, value) => sum + (value as number) * (value as number), 0);
      if (!Number.isFinite(norm) || Math.abs(norm - 1) > 1e-3) errors.push(label + '_ROTATION_NOT_NORMALIZED');
    }
  }
}
function checkOrderedTicks(events: readonly unknown[], maximum: number, label: string, errors: string[]): void {
  let previous = -1;
  for (const raw of events) {
    const event = record(raw);
    const tick = event ? get(event, 'tick') : MISSING;
    if (!isInt(tick, 0, U32)) continue;
    if (tick > maximum) errors.push(label + '_FUTURE_TICK');
    if (tick < previous) errors.push(label + '_TICK_ORDER_INVALID');
    previous = tick;
  }
}

/** Additive v1.1 validator. Core v1.0 semantics remain delegated to the unchanged v1 validator. */
export function validateCanonicalV11Envelope(value: unknown): CanonicalV1ReferenceValidation {
  const root = record(value);
  if (!root) return { ok: false, errors: ['ENVELOPE_NOT_PLAIN_OBJECT'] };
  const errors: string[] = [];
  const allowed = new Set<string>([...BASE, ...EXTRA]);
  for (const key of Reflect.ownKeys(root)) {
    if (typeof key !== 'string' || !allowed.has(key)) errors.push('ENVELOPE_UNEXPECTED_KEY');
  }
  for (const key of BASE) if (get(root, key) === MISSING) errors.push('ENVELOPE_' + key.toUpperCase() + '_REQUIRED');
  if (get(root, 'schemaVersion') !== '1.1.0') errors.push('SCHEMA_VERSION_INVALID');
  if (get(root, 'engineContractVersion') !== '7.1.0') errors.push('ENGINE_CONTRACT_VERSION_INVALID');

  const core = Object.create(null) as RecordValue;
  for (const key of BASE) {
    if (key !== 'schemaVersion') {
      const entry = get(root, key);
      if (entry !== MISSING) core[key] = entry;
    }
  }
  core.schemaVersion = '1.0.0';
  const baseResult = validateCanonicalV1Envelope(core);
  if (!baseResult.ok) errors.push(...baseResult.errors.map((entry) => 'V1_' + entry));

  const registry = record(get(root, 'assetRegistry'));
  const assets = new Set<string>();
  const registryAssets = registry ? list(get(registry, 'assets'), 4096) : null;
  if (registryAssets) {
    for (const raw of registryAssets) {
      const asset = record(raw);
      const assetId = asset ? get(asset, 'assetId') : MISSING;
      if (isId(assetId)) assets.add(assetId);
    }
  }

  const inputValue = get(root, 'input');
  if (inputValue !== MISSING) {
    const input = object(inputValue, 'INPUT', ['frame','tick','actions'], ['frame','tick','actions'], errors);
    if (input) {
      if (!isInt(get(input,'frame'),0,U32)) errors.push('INPUT_FRAME_INVALID');
      if (!isInt(get(input,'tick'),0,U32)) errors.push('INPUT_TICK_INVALID');
      const actions = list(get(input,'actions'),256);
      if (!actions) errors.push('INPUT_ACTIONS_INVALID_OR_OVER_CAP');
      else {
        const actionIds: string[] = [];
        for (const raw of actions) {
          const action = object(raw,'INPUT_ACTION',['actionId','source','phase','value'],['actionId','source','value'],errors);
          if (!action) continue;
          const actionId = get(action,'actionId');
          const source = get(action,'source');
          const phase = get(action,'phase');
          const data = get(action,'value');
          if (!isId(actionId)) errors.push('INPUT_ACTION_ID_INVALID'); else actionIds.push(actionId);
          if (!enumValue(source, ['keyboard','touch','gamepad','sensor','remote'])) errors.push('INPUT_ACTION_SOURCE_INVALID');
          if (phase !== MISSING && !enumValue(phase, ['pressed','held','released'])) errors.push('INPUT_ACTION_PHASE_INVALID');
          const vector = list(data,3);
          if (!(isNum(data) || typeof data === 'boolean' || isText(data,0,128) ||
              (vector !== null && vector.length >= 2 && vector.every(isNum)))) {
            errors.push('INPUT_ACTION_VALUE_INVALID');
          }
        }
        if (!unique(actionIds)) errors.push('DUPLICATE_INPUT_ACTION_ID');
      }
    }
  }

  const snapshotValue = get(root,'simulationSnapshot');
  let snapshotTick: number | null = null;
  if (snapshotValue !== MISSING) {
    const snapshot = object(snapshotValue,'SIMULATION_SNAPSHOT',
      ['tick','fixedStepHz','phaseOrder','entities'],['tick','fixedStepHz','phaseOrder','entities'],errors);
    if (snapshot) {
      const tick = get(snapshot,'tick');
      if (!isInt(tick,0,U32)) errors.push('SIMULATION_SNAPSHOT_TICK_INVALID'); else snapshotTick = tick;
      if (get(snapshot,'fixedStepHz') !== 30) errors.push('SIMULATION_SNAPSHOT_FIXED_STEP_INVALID');
      const phases = list(get(snapshot,'phaseOrder'),PHASES.length);
      if (!phases || phases.length !== PHASES.length || !PHASES.every((phase,index)=>phases[index]===phase)) errors.push('SIMULATION_SNAPSHOT_PHASE_ORDER_INVALID');
      const entities = list(get(snapshot,'entities'),256);
      if (!entities) errors.push('SIMULATION_SNAPSHOT_ENTITIES_INVALID_OR_OVER_CAP');
      else {
        const ids: string[] = [];
        for (const raw of entities) {
          const entity = object(raw,'SIMULATION_SNAPSHOT_ENTITY',
            ['entityId','transform','velocity','enabled'],['entityId','transform','velocity','enabled'],errors);
          if (!entity) continue;
          const entityId = get(entity,'entityId');
          if (!isId(entityId)) errors.push('SIMULATION_SNAPSHOT_ENTITY_ID_INVALID'); else ids.push(entityId);
          transform(get(entity,'transform'),'SIMULATION_SNAPSHOT_ENTITY',errors);
          vector3(get(entity,'velocity'),'SIMULATION_SNAPSHOT_VELOCITY',errors);
          if (typeof get(entity,'enabled') !== 'boolean') errors.push('SIMULATION_SNAPSHOT_ENABLED_INVALID');
        }
        if (!unique(ids)) errors.push('DUPLICATE_SIMULATION_SNAPSHOT_ENTITY_ID');
      }
    }
  }

  const simulation = record(get(root,'simulation'));
  if (snapshotTick !== null && simulation && get(simulation,'tick') !== snapshotTick) {
    errors.push('SIMULATION_SNAPSHOT_TICK_MISMATCH');
  }
  const input = record(inputValue);
  if (snapshotTick !== null && input && get(input,'tick') !== snapshotTick) errors.push('INPUT_SIMULATION_TICK_MISMATCH');

  for (const [field,label] of [['audioEvents','AUDIO_EVENT'],['vfxEvents','VFX_EVENT']] as const) {
    const rawEvents = get(root,field);
    if (rawEvents === MISSING) continue;
    const events = list(rawEvents,256);
    if (!events) { errors.push(label + 'S_INVALID_OR_OVER_CAP'); continue; }
    const ids: string[] = [];
    for (const raw of events) {
      const event = record(raw);
      if (!event) { errors.push(label + '_INVALID'); continue; }
      const eventId = get(event,'eventId');
      const tick = get(event,'tick');
      if (!isId(eventId)) errors.push(label + '_ID_INVALID'); else ids.push(eventId);
      if (!isInt(tick,0,U32)) errors.push(label + '_TICK_INVALID');
      if (label === 'AUDIO_EVENT') {
        const allowedAudio = ['eventId','tick','kind','bus','assetId','gain','pan','loop','priority'];
        const audio = object(raw,label,allowedAudio,['eventId','tick','kind','bus','gain','pan'],errors);
        if (!audio) continue;
        const kind = get(audio,'kind');
        const assetId = get(audio,'assetId');
        if (!enumValue(kind, ['play','stop','pause','resume'])) errors.push('AUDIO_EVENT_KIND_INVALID');
        if (!enumValue(get(audio,'bus'), ['bgm','sfx','voice','ambient'])) errors.push('AUDIO_EVENT_BUS_INVALID');
        if (kind === 'play' && !isId(assetId)) errors.push('AUDIO_EVENT_ASSET_REQUIRED');
        if (assetId !== MISSING && (!isId(assetId) || !assets.has(assetId))) errors.push('AUDIO_EVENT_ASSET_REFERENCE_MISSING');
        const gain = get(audio,'gain'), pan = get(audio,'pan');
        if (!isNum(gain) || gain < 0 || gain > 1) errors.push('AUDIO_EVENT_GAIN_INVALID');
        if (!isNum(pan) || pan < -1 || pan > 1) errors.push('AUDIO_EVENT_PAN_INVALID');
        const loop = get(audio,'loop'), priority = get(audio,'priority');
        if (loop !== MISSING && typeof loop !== 'boolean') errors.push('AUDIO_EVENT_LOOP_INVALID');
        if (priority !== MISSING && !isInt(priority,0,255)) errors.push('AUDIO_EVENT_PRIORITY_INVALID');
      } else {
        const vfx = object(raw,label,['eventId','tick','kind','assetId','position','lifetimeMs','seed'],
          ['eventId','tick','kind','assetId','position','lifetimeMs','seed'],errors);
        if (!vfx) continue;
        const assetId = get(vfx,'assetId');
        if (!enumValue(get(vfx,'kind'), ['spawn','stop','burst'])) errors.push('VFX_EVENT_KIND_INVALID');
        if (!isId(assetId) || !assets.has(assetId)) errors.push('VFX_EVENT_ASSET_REFERENCE_MISSING');
        vector3(get(vfx,'position'),'VFX_EVENT_POSITION',errors);
        if (!isInt(get(vfx,'lifetimeMs'),0,600000)) errors.push('VFX_EVENT_LIFETIME_INVALID');
        if (!isInt(get(vfx,'seed'),0,U32)) errors.push('VFX_EVENT_SEED_INVALID');
      }
    }
    if (!unique(ids)) errors.push('DUPLICATE_' + label + '_ID');
    if (snapshotTick !== null) checkOrderedTicks(events,snapshotTick,label,errors);
  }

  const gameplay = record(get(root,'gameplay'));
  const declaredQuestValue = gameplay ? get(gameplay,'questIds') : MISSING;
  let declaredQuests: Set<string> | null = null;
  if (declaredQuestValue !== MISSING) {
    const declared = list(declaredQuestValue,256);
    if (!declared || declared.some((entry)=>!isId(entry)) || !unique(declared as string[])) errors.push('GAMEPLAY_QUEST_IDS_INVALID');
    else declaredQuests = new Set(declared as string[]);
  }
  const questsValue = get(root,'quests');
  if (questsValue !== MISSING) {
    const quests = list(questsValue,256);
    if (!quests) errors.push('QUESTS_INVALID_OR_OVER_CAP');
    else {
      const questIds: string[] = [];
      for (const raw of quests) {
        const quest = object(raw,'QUEST',['questId','status','objectives'],['questId','status','objectives'],errors);
        if (!quest) continue;
        const questId = get(quest,'questId');
        if (!isId(questId)) errors.push('QUEST_ID_INVALID'); else questIds.push(questId);
        if (!enumValue(get(quest,'status'), ['inactive','available','active','completed','failed'])) errors.push('QUEST_STATUS_INVALID');
        const objectives = list(get(quest,'objectives'),64);
        if (!objectives) { errors.push('QUEST_OBJECTIVES_INVALID_OR_OVER_CAP'); continue; }
        const objectiveIds: string[] = [];
        for (const rawObjective of objectives) {
          const objective = object(rawObjective,'QUEST_OBJECTIVE',
            ['objectiveId','status','progress'],['objectiveId','status','progress'],errors);
          if (!objective) continue;
          const objectiveId = get(objective,'objectiveId');
          if (!isId(objectiveId)) errors.push('QUEST_OBJECTIVE_ID_INVALID'); else objectiveIds.push(objectiveId);
          if (!enumValue(get(objective,'status'), ['pending','active','completed','failed'])) errors.push('QUEST_OBJECTIVE_STATUS_INVALID');
          const progress = get(objective,'progress');
          if (!isNum(progress) || progress < 0 || progress > 1) errors.push('QUEST_OBJECTIVE_PROGRESS_INVALID');
        }
        if (!unique(objectiveIds)) errors.push('DUPLICATE_QUEST_OBJECTIVE_ID');
      }
      if (!unique(questIds)) errors.push('DUPLICATE_QUEST_ID');
      if (declaredQuests && questIds.some((questId)=>!declaredQuests?.has(questId))) errors.push('QUEST_NOT_DECLARED_BY_GAMEPLAY');
    }
  }

  const inventoryValue = get(root,'inventory');
  if (inventoryValue !== MISSING) {
    const inventory = object(inventoryValue,'INVENTORY',['capacity','items'],['capacity','items'],errors);
    if (inventory) {
      const capacity = get(inventory,'capacity');
      if (!isInt(capacity,0,256)) errors.push('INVENTORY_CAPACITY_INVALID');
      const gameplayCapacity = gameplay ? get(gameplay,'inventorySlots') : MISSING;
      if (isInt(capacity,0,256) && isInt(gameplayCapacity,0,256) && capacity > gameplayCapacity) errors.push('INVENTORY_EXCEEDS_GAMEPLAY_CAPACITY');
      const items = list(get(inventory,'items'),256);
      if (!items) errors.push('INVENTORY_ITEMS_INVALID_OR_OVER_CAP');
      else {
        if (isInt(capacity,0,256) && items.length > capacity) errors.push('INVENTORY_ITEM_COUNT_EXCEEDS_CAPACITY');
        const slots: number[] = [];
        for (const raw of items) {
          const item = object(raw,'INVENTORY_ITEM',['slot','itemId','quantity','stackLimit'],
            ['slot','itemId','quantity','stackLimit'],errors);
          if (!item) continue;
          const slot=get(item,'slot'), quantity=get(item,'quantity'), stack=get(item,'stackLimit');
          if (!isInt(slot,0,255)) errors.push('INVENTORY_SLOT_INVALID');
          else { slots.push(slot); if (isInt(capacity,0,256) && slot >= capacity) errors.push('INVENTORY_SLOT_OUT_OF_RANGE'); }
          if (!isId(get(item,'itemId'))) errors.push('INVENTORY_ITEM_ID_INVALID');
          if (!isInt(quantity,1,65535)) errors.push('INVENTORY_QUANTITY_INVALID');
          if (!isInt(stack,1,65535)) errors.push('INVENTORY_STACK_LIMIT_INVALID');
          if (isInt(quantity,1,65535) && isInt(stack,1,65535) && quantity > stack) errors.push('INVENTORY_STACK_LIMIT_EXCEEDED');
        }
        if (!unique(slots.map(String))) errors.push('DUPLICATE_INVENTORY_SLOT');
      }
    }
  }

  const storyValue = get(root,'story');
  if (storyValue !== MISSING) {
    const story = object(storyValue,'STORY',['storyId','activeNodeId','locale','dialogue'],
      ['storyId','activeNodeId','locale','dialogue'],errors);
    if (story) {
      if (!isId(get(story,'storyId'))) errors.push('STORY_ID_INVALID');
      if (!isId(get(story,'activeNodeId'))) errors.push('STORY_ACTIVE_NODE_ID_INVALID');
      if (!isText(get(story,'locale'),2,32)) errors.push('STORY_LOCALE_INVALID');
      const lines = list(get(story,'dialogue'),256);
      if (!lines) errors.push('STORY_DIALOGUE_INVALID_OR_OVER_CAP');
      else {
        const lineIds: string[] = [], choiceIds: string[] = [];
        for (const raw of lines) {
          const line = object(raw,'STORY_DIALOGUE_LINE',['lineId','speakerId','text','choices'],
            ['lineId','speakerId','text','choices'],errors);
          if (!line) continue;
          const lineId = get(line,'lineId');
          if (!isId(lineId)) errors.push('STORY_DIALOGUE_LINE_ID_INVALID'); else lineIds.push(lineId);
          if (!isId(get(line,'speakerId'))) errors.push('STORY_DIALOGUE_SPEAKER_ID_INVALID');
          if (!isText(get(line,'text'),0,4096)) errors.push('STORY_DIALOGUE_TEXT_INVALID');
          const choices = list(get(line,'choices'),32);
          if (!choices) { errors.push('STORY_DIALOGUE_CHOICES_INVALID_OR_OVER_CAP'); continue; }
          for (const rawChoice of choices) {
            const choice = object(rawChoice,'STORY_DIALOGUE_CHOICE',['choiceId','targetNodeId','label'],
              ['choiceId','targetNodeId','label'],errors);
            if (!choice) continue;
            const choiceId = get(choice,'choiceId');
            if (!isId(choiceId)) errors.push('STORY_DIALOGUE_CHOICE_ID_INVALID'); else choiceIds.push(choiceId);
            if (!isId(get(choice,'targetNodeId'))) errors.push('STORY_DIALOGUE_TARGET_NODE_ID_INVALID');
            if (!isText(get(choice,'label'),1,512)) errors.push('STORY_DIALOGUE_CHOICE_LABEL_INVALID');
          }
        }
        if (!unique(lineIds)) errors.push('DUPLICATE_STORY_DIALOGUE_LINE_ID');
        if (!unique(choiceIds)) errors.push('DUPLICATE_STORY_DIALOGUE_CHOICE_ID');
      }
    }
  }

  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}


/** Route a canonical envelope to its exact schema-version validator. */
export function validateCanonicalEnvelope(value: unknown): CanonicalV1ReferenceValidation {
  const envelope = record(value);
  if (!envelope) return { ok: false, errors: ['ENVELOPE_NOT_PLAIN_OBJECT'] };
  const version = get(envelope, 'schemaVersion');
  if (version === '1.0.0') return validateCanonicalV1Envelope(envelope);
  if (version === '1.1.0') return validateCanonicalV11Envelope(envelope);
  return { ok: false, errors: ['SCHEMA_VERSION_UNSUPPORTED'] };
}
