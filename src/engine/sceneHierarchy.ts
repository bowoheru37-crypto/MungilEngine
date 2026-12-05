import {
  computeIncrementalAStar,
  evaluateBehaviorTree,
  intersectRayAabb,
} from './architectureCore';
import {
  ArenaCoachDirective,
  ArenaCompanionOrder,
  ArenaDifficulty,
  ArenaMode,
  ColliderShapeKind,
  CollisionOverlapInfo,
  DEFAULT_MATERIAL_PBR,
  EntityPhysicsProps,
  MaterialPbrProps,
  PhysicsPresetId,
  SceneEntityNode,
  WizardGameSpec,
  createUniqueId,
} from './models';
import { fastClampDt, isValidMove } from './qolbuCore';

export interface PhysicsPresetSpec {
  id: PhysicsPresetId;
  label: string;
  desc: string;
  config: EntityPhysicsProps;
}

export const MAX_SCENE_ENTITIES = 256;

export const PHYSICS_PRESETS: Record<PhysicsPresetId, PhysicsPresetSpec> = {
  normal: {
    id: 'normal',
    label: 'NORMAL',
    desc: 'Balanced hero gravity & friction',
    config: { presetId: 'normal', mass: 1, friction: 0.6, restitution: 0.2, gravityScale: 1, linearDamp: 0.08, isTrigger: false, ccd: false },
  },
  bouncy: {
    id: 'bouncy',
    label: 'BOUNCY',
    desc: 'High restitution spring bounce',
    config: { presetId: 'bouncy', mass: 0.8, friction: 0.35, restitution: 0.88, gravityScale: 0.9, linearDamp: 0.04, isTrigger: false, ccd: false },
  },
  heavy: {
    id: 'heavy',
    label: 'HEAVY',
    desc: 'Armored boss inertia & low bounce',
    config: { presetId: 'heavy', mass: 4.5, friction: 0.85, restitution: 0.05, gravityScale: 1.4, linearDamp: 0.2, isTrigger: false, ccd: false },
  },
  ghost: {
    id: 'ghost',
    label: 'GHOST',
    desc: 'Sensor trigger pass-through',
    config: { presetId: 'ghost', mass: 0.2, friction: 0.05, restitution: 0, gravityScale: 0, linearDamp: 0.02, isTrigger: true, ccd: false },
  },
  slippery: {
    id: 'slippery',
    label: 'SLIPPERY',
    desc: 'Low ice friction glide',
    config: { presetId: 'slippery', mass: 1, friction: 0.08, restitution: 0.15, gravityScale: 1, linearDamp: 0.01, isTrigger: false, ccd: false },
  },
  ball: {
    id: 'ball',
    label: 'BALL',
    desc: 'Continuous collision detection projectile',
    config: { presetId: 'ball', mass: 0.6, friction: 0.2, restitution: 0.72, gravityScale: 0.75, linearDamp: 0.02, isTrigger: false, ccd: true },
  },
};

export function createSceneEntity(partial: Partial<SceneEntityNode> & { id: string; name: string; kind: string }): SceneEntityNode {
  return {
    parentId: null,
    children: [],
    x: 180,
    y: 120,
    localX: 0,
    localY: 0,
    scaleX: 1,
    scaleY: 1,
    localScaleX: 1,
    localScaleY: 1,
    rotationDeg: 0,
    localRotationDeg: 0,
    visible: true,
    physics: { ...PHYSICS_PRESETS.normal.config },
    collider: { kind: 'box', width: 32, height: 32, radius: 16, polygonPoints: [] },
    material: { ...DEFAULT_MATERIAL_PBR },
    ...partial,
  };
}

export function createDefaultSceneEntities(level = 1): SceneEntityNode[] {
  return [
    createSceneEntity({
      id: 'ent_bowo',
      name: 'Bowo Guardian',
      kind: 'player',
      x: 90,
      y: 148,
      collider: { kind: 'box', width: 32, height: 44, radius: 20, polygonPoints: [] },
    }),
    createSceneEntity({
      id: 'ent_luma',
      name: 'Luma Companion',
      kind: 'companion',
      x: 58,
      y: 110,
      physics: { ...PHYSICS_PRESETS.ghost.config },
      collider: { kind: 'circle', width: 24, height: 24, radius: 13, polygonPoints: [] },
    }),
    createSceneEntity({
      id: 'ent_enemy_1',
      name: level === 3 ? 'Boss Kala' : 'Shadow Slime',
      kind: 'enemy',
      x: 236,
      y: 148,
      physics: { ...PHYSICS_PRESETS[level === 3 ? 'heavy' : 'bouncy'].config },
      collider: { kind: 'circle', width: 36, height: 36, radius: level === 3 ? 26 : 18, polygonPoints: [] },
    }),
    createSceneEntity({
      id: 'ent_shard_1',
      name: 'Light Shard #1',
      kind: 'pickup',
      x: 165,
      y: 92,
      physics: { ...PHYSICS_PRESETS.ghost.config },
      collider: { kind: 'polygon', width: 24, height: 24, radius: 14, polygonPoints: [[0, -14], [12, 0], [0, 14], [-12, 0]] },
    }),
    createSceneEntity({
      id: 'ent_platform_1',
      name: 'Stone Bridge',
      kind: 'platform',
      x: 180,
      y: 196,
      physics: { ...PHYSICS_PRESETS.heavy.config },
      collider: { kind: 'box', width: 240, height: 22, radius: 20, polygonPoints: [] },
    }),
  ];
}

export function appendEntity(entities: SceneEntityNode[], entity: SceneEntityNode): SceneEntityNode[] | null {
  if (
    entities.length >= MAX_SCENE_ENTITIES ||
    entities.some((e) => e.id === entity.id) ||
    !entity.id.trim() || entity.id.length > 64 ||
    !entity.name.trim() || entity.name.length > 80 ||
    !entity.kind.trim() || entity.kind.length > 24 ||
    entity.parentId !== null || entity.children.length > 0 ||
    !Number.isFinite(entity.x) || !Number.isFinite(entity.y) ||
    !Number.isFinite(entity.scaleX) || !Number.isFinite(entity.scaleY) ||
    entity.scaleX < 0.01 || entity.scaleX > 10 || entity.scaleY < 0.01 || entity.scaleY > 10 ||
    !Number.isFinite(entity.rotationDeg) ||
    !Number.isFinite(entity.collider.width) || entity.collider.width <= 0 ||
    !Number.isFinite(entity.collider.height) || entity.collider.height <= 0 ||
    !Number.isFinite(entity.collider.radius) || entity.collider.radius <= 0
  ) {
    return null;
  }
  return [...entities, entity];
}

export function groupEntitiesIntoContainer(
  entities: SceneEntityNode[],
  selectedIds: string[],
  containerName = 'Group Container'
): { entities: SceneEntityNode[]; containerId: string | null } {
  const valid = entities.filter((e) => selectedIds.includes(e.id) && e.kind !== 'container');
  if (valid.length < 2) return { entities, containerId: null };
  const cx = valid.reduce((acc, v) => acc + v.x, 0) / valid.length;
  const cy = valid.reduce((acc, v) => acc + v.y, 0) / valid.length;
  const containerId = createUniqueId('grp', entities.map((e) => e.id));
  const container = createSceneEntity({
    id: containerId,
    name: containerName.trim() || 'Group Container',
    kind: 'container',
    children: valid.map((v) => v.id),
    x: cx,
    y: cy,
    collider: { kind: 'box', width: 90, height: 64, radius: 40, polygonPoints: [] },
  });
  const updated = entities.map((node) => {
    if (selectedIds.includes(node.id) && node.kind !== 'container') {
      return {
        ...node,
        parentId: containerId,
        localX: node.x - cx,
        localY: node.y - cy,
        localScaleX: node.scaleX,
        localScaleY: node.scaleY,
        localRotationDeg: node.rotationDeg,
      };
    }
    return node;
  });
  return { entities: [...updated, container], containerId };
}

export function ungroupContainer(entities: SceneEntityNode[], containerId: string): SceneEntityNode[] {
  return entities
    .filter((e) => e.id !== containerId)
    .map((node) =>
      node.parentId === containerId
        ? {
            ...node,
            parentId: null,
            localX: 0,
            localY: 0,
            localScaleX: 1,
            localScaleY: 1,
            localRotationDeg: 0,
          }
        : node
    );
}

export function updateEntityTransform(
  entities: SceneEntityNode[],
  id: string,
  patch: { x?: number; y?: number; scaleX?: number; scaleY?: number; rotationDeg?: number }
): SceneEntityNode[] {
  const target = entities.find((e) => e.id === id);
  if (!target) return entities;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const tx = clamp(patch.x ?? target.x, 10, 350);
  const ty = clamp(patch.y ?? target.y, 10, 230);
  const tsx = clamp(patch.scaleX ?? target.scaleX, 0.4, 2.5);
  const tsy = clamp(patch.scaleY ?? target.scaleY, 0.4, 2.5);
  const trot = patch.rotationDeg ?? target.rotationDeg;

  return entities.map((node) => {
    if (node.id === id) {
      return { ...node, x: tx, y: ty, scaleX: tsx, scaleY: tsy, rotationDeg: trot };
    }
    if (node.parentId === id) {
      const rad = (trot * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);
      const lx = node.localX * tsx;
      const ly = node.localY * tsy;
      const wx = clamp(tx + lx * cosA - ly * sinA, 10, 350);
      const wy = clamp(ty + lx * sinA + ly * cosA, 10, 230);
      return {
        ...node,
        x: wx,
        y: wy,
        scaleX: node.localScaleX * tsx,
        scaleY: node.localScaleY * tsy,
        rotationDeg: node.localRotationDeg + trot,
      };
    }
    return node;
  });
}

export function applyPhysicsPreset(entities: SceneEntityNode[], id: string, presetId: PhysicsPresetId): SceneEntityNode[] {
  const preset = PHYSICS_PRESETS[presetId];
  if (!preset) return entities;
  return entities.map((e) => (e.id === id ? { ...e, physics: { ...preset.config } } : e));
}

export function toggleEntityTrigger(entities: SceneEntityNode[], id: string): SceneEntityNode[] {
  return entities.map((e) =>
    e.id === id ? { ...e, physics: { ...e.physics, isTrigger: !e.physics.isTrigger } } : e
  );
}

export function updateEntityCollider(
  entities: SceneEntityNode[],
  id: string,
  patch: { kind?: ColliderShapeKind; width?: number; height?: number; radius?: number }
): SceneEntityNode[] {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return entities.map((node) => {
    if (node.id !== id) return node;
    return {
      ...node,
      collider: {
        ...node.collider,
        kind: patch.kind ?? node.collider.kind,
        width: clamp(patch.width ?? node.collider.width, 12, 280),
        height: clamp(patch.height ?? node.collider.height, 12, 180),
        radius: clamp(patch.radius ?? node.collider.radius, 8, 96),
      },
    };
  });
}

export function wouldCreateCycle(
  entities: SceneEntityNode[],
  childId: string,
  candidateParentId: string | null
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === childId) return true;
  const byId = new Map(entities.map((e) => [e.id, e]));
  let curr: string | null = candidateParentId;
  let hops = 0;
  while (curr && hops < MAX_SCENE_ENTITIES) {
    if (curr === childId) return true;
    curr = byId.get(curr)?.parentId ?? null;
    hops += 1;
  }
  return false;
}

export function setEntityParentSafe(
  entities: SceneEntityNode[],
  childId: string,
  newParentId: string | null
): { entities: SceneEntityNode[]; ok: boolean; reason: string } {
  if (wouldCreateCycle(entities, childId, newParentId)) {
    return { entities, ok: false, reason: 'Cycle detected: parenting rejected' };
  }
  const parent = newParentId ? entities.find((e) => e.id === newParentId) : null;
  if (newParentId && !parent) {
    return { entities, ok: false, reason: 'Target parent not found' };
  }
  const updated = entities.map((n) => {
    if (n.id === childId) {
      return {
        ...n,
        parentId: newParentId,
        localX: parent ? n.x - parent.x : 0,
        localY: parent ? n.y - parent.y : 0,
      };
    }
    const nextChildren = n.children.filter((cid) => cid !== childId);
    if (parent && n.id === parent.id) nextChildren.push(childId);
    return { ...n, children: nextChildren };
  });
  return { entities: updated, ok: true, reason: parent ? `Parented to ${parent.name}` : 'Detached to root' };
}

export function updateEntityMaterial(
  entities: SceneEntityNode[],
  id: string,
  patch: Partial<MaterialPbrProps>
): SceneEntityNode[] {
  return entities.map((n) =>
    n.id === id
      ? {
          ...n,
          material: {
            ...(n.material ?? DEFAULT_MATERIAL_PBR),
            ...patch,
          },
        }
      : n
  );
}

export function pickSceneEntityWithRay(
  entities: SceneEntityNode[],
  sceneX: number,
  sceneY: number
): { entityId: string | null; hitDistance: number } {
  const ray = {
    origin: { x: sceneX, y: sceneY, z: 120 },
    dir: { x: 0, y: 0, z: -1 },
  };
  let bestId: string | null = null;
  let bestDist = Infinity;
  for (const node of entities) {
    if (!node.visible) continue;
    const hw = Math.max(12, node.collider.width * node.scaleX * 0.5);
    const hh = Math.max(12, node.collider.height * node.scaleY * 0.5);
    const res = intersectRayAabb(ray, {
      min: { x: node.x - hw, y: node.y - hh, z: -20 },
      max: { x: node.x + hw, y: node.y + hh, z: 20 },
    });
    if (res.hit && res.tMin < bestDist) {
      bestDist = res.tMin;
      bestId = node.id;
    }
  }
  return { entityId: bestId, hitDistance: bestDist };
}

export function detectEntityOverlaps(entities: SceneEntityNode[]): CollisionOverlapInfo[] {
  const active = entities.filter((e) => e.visible && e.kind !== 'container');
  const results: CollisionOverlapInfo[] = [];
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const a = active[i];
      const b = active[j];
      const aw = (a.collider.kind === 'circle' ? a.collider.radius * 2 : a.collider.width) * a.scaleX;
      const ah = (a.collider.kind === 'circle' ? a.collider.radius * 2 : a.collider.height) * a.scaleY;
      const bw = (b.collider.kind === 'circle' ? b.collider.radius * 2 : b.collider.width) * b.scaleX;
      const bh = (b.collider.kind === 'circle' ? b.collider.radius * 2 : b.collider.height) * b.scaleY;

      let pen = 0;
      let near = false;
      if (a.collider.kind === 'circle' && b.collider.kind === 'circle') {
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const sumR = a.collider.radius * a.scaleX + b.collider.radius * b.scaleX;
        pen = sumR - dist;
        near = pen <= 0 && pen >= -8;
      } else {
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        const px = (aw + bw) * 0.5 - dx;
        const py = (ah + bh) * 0.5 - dy;
        pen = Math.min(px, py);
        near = pen <= 0 && pen >= -8;
      }

      if (pen > 0 || near) {
        results.push({
          aId: a.id,
          aName: a.name,
          bId: b.id,
          bName: b.name,
          penetrationPx: Math.max(0, pen),
          isTriggerOverlap: a.physics.isTrigger || b.physics.isTrigger,
          near,
        });
      }
    }
  }
  return results;
}

export interface ArenaActor {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  fsm: string;
  name: string;
  attackCd: number;
  dashCd: number;
  invuln: number;
}

export interface ArenaEnemy {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  isBoss: boolean;
  phase: number;
  dead: boolean;
  hurtFlash: number;
  telegraph: number;
  cooldown: number;
}

export interface ArenaItem {
  id: string;
  kind: 'potion' | 'coin';
  x: number;
  y: number;
  collected: boolean;
}

export interface ArenaWorld {
  mode: ArenaMode;
  difficulty: ArenaDifficulty;
  autoDifficulty: boolean;
  player: ArenaActor;
  companion: ArenaActor;
  companionReviveLeft: number;
  enemies: ArenaEnemy[];
  items: ArenaItem[];
  score: number;
  status: 'playing' | 'victory' | 'gameover';
  aiThinkText: string;
  adaptiveRule: string;
  lastPlayerMoves: string[];
  logText: string;
  hitFlashTimer: number;
  aiPath: [number, number][];
  aiAccum: number;
  btActiveNode: string;
}

export function createArenaWorld(mode: ArenaMode, spec: WizardGameSpec | null = null): ArenaWorld {
  const difficulty: ArenaDifficulty =
    spec?.difficulty === 'Easy' ? 'Easy' : spec?.difficulty === 'Hard' ? 'Hard' : 'Normal';
  const enemies: ArenaEnemy[] = [];
  if (mode === 'vs') {
    enemies.push({
      id: 'kala',
      name: 'Boss Kala',
      x: 268,
      y: 120,
      hp: 160,
      maxHp: 160,
      isBoss: true,
      phase: 1,
      dead: false,
      hurtFlash: 0,
      telegraph: 0,
      cooldown: 1.2,
    });
  } else {
    const count = Math.min(5, Math.max(1, spec?.enemies ?? 3));
    for (let i = 0; i < count; i += 1) {
      enemies.push({
        id: `mob_${i}`,
        name: i === count - 1 ? 'Dark Wisp' : `Shadow Slime #${i + 1}`,
        x: 210 + (i % 3) * 44,
        y: 58 + i * 36,
        hp: 60,
        maxHp: 60,
        isBoss: false,
        phase: 1,
        dead: false,
        hurtFlash: 0,
        telegraph: 0,
        cooldown: 1.2 + i * 0.15,
      });
    }
  }

  const items: ArenaItem[] = [];
  const itemCount = Math.min(5, Math.max(2, spec?.items ?? 3));
  for (let i = 0; i < itemCount; i += 1) {
    items.push({
      id: `item_${i}`,
      kind: i === 0 ? 'potion' : 'coin',
      x: 130 + i * 48,
      y: i % 2 === 0 ? 64 : 182,
      collected: false,
    });
  }

  return {
    mode,
    difficulty,
    autoDifficulty: true,
    player: {
      x: 92,
      y: 130,
      hp: 100,
      maxHp: 100,
      fsm: 'idle',
      name: spec?.characterName?.trim() || 'Bowo',
      attackCd: 0,
      dashCd: 0,
      invuln: 0,
    },
    companion: {
      x: 62,
      y: 112,
      hp: 100,
      maxHp: 100,
      fsm: 'idle',
      name: 'Qolbu',
      attackCd: 0,
      dashCd: 0,
      invuln: 0,
    },
    companionReviveLeft: 1,
    enemies,
    items,
    score: 0,
    status: 'playing',
    aiThinkText: 'Scanning arena...',
    adaptiveRule: 'Balanced pattern',
    lastPlayerMoves: [],
    logText: 'Arena Qolbu aktif!',
    hitFlashTimer: 0,
    aiPath: [],
    aiAccum: 0,
    btActiveNode: 'BT::Selector->Init',
  };
}

export function triggerArenaAction(world: ArenaWorld, action: 'attack' | 'dash' | 'heal'): boolean {
  if (world.status !== 'playing') return false;
  const label = action.charAt(0).toUpperCase() + action.slice(1);
  world.lastPlayerMoves.push(label);
  if (world.lastPlayerMoves.length > 10) world.lastPlayerMoves.shift();

  if (action === 'attack') {
    if (world.player.attackCd > 0) return false;
    world.player.attackCd = 0.36;
    let hitAny = false;
    for (const e of world.enemies) {
      if (!e.dead && Math.hypot(e.x - world.player.x, e.y - world.player.y) < 48) {
        e.hp = Math.max(0, e.hp - 22);
        e.hurtFlash = 0.18;
        hitAny = true;
        if (e.hp === 0) {
          e.dead = true;
          world.score += e.isBoss ? 400 : 120;
        } else if (e.isBoss) {
          e.phase = e.hp <= e.maxHp * 0.34 ? 3 : e.hp <= e.maxHp * 0.67 ? 2 : 1;
        }
      }
    }
    world.logText = hitAny ? 'Serangan telak mengenai lawan!' : 'Ayunan pedang cahaya!';
    return true;
  }

  if (action === 'dash') {
    if (world.player.dashCd > 0) return false;
    world.player.dashCd = 0.7;
    world.player.invuln = 0.4;
    world.player.x = Math.min(336, Math.max(24, world.player.x + 36));
    world.logText = 'Dash invulnerable!';
    return true;
  }

  world.player.hp = Math.min(world.player.maxHp, world.player.hp + 25);
  world.logText = 'Lantern Heal (+25 HP)';
  return true;
}

export function stepArenaWorld(
  world: ArenaWorld,
  dt: number,
  moveX: number,
  moveY: number,
  coachDirective: ArenaCoachDirective,
  companionOrder: ArenaCompanionOrder,
  speedMul: number
): void {
  if (world.status !== 'playing') return;
  const stepDt = fastClampDt(dt) * Math.max(1, speedMul);
  world.hitFlashTimer = Math.max(0, world.hitFlashTimer - stepDt);
  world.player.attackCd = Math.max(0, world.player.attackCd - stepDt);
  world.player.dashCd = Math.max(0, world.player.dashCd - stepDt);
  world.player.invuln = Math.max(0, world.player.invuln - stepDt);

  let mx = moveX;
  let my = moveY;
  if (world.mode === 'solo') {
    const targetItem = world.items.find((i) => !i.collected);
    const targetEnemy = world.enemies.find((e) => !e.dead);
    const enemyDist = targetEnemy ? Math.hypot(targetEnemy.x - world.player.x, targetEnemy.y - world.player.y) : null;
    const itemDist = targetItem ? Math.hypot(targetItem.x - world.player.x, targetItem.y - world.player.y) : null;
    const bt = evaluateBehaviorTree({
      hpPct: world.player.hp / Math.max(1, world.player.maxHp),
      nearestEnemyDist: enemyDist,
      nearestItemDist: itemDist,
      directive: coachDirective,
    });
    world.btActiveNode = bt.activeNode;

    let gx = 180;
    let gy = 120;
    if (bt.intent === 'heal' && targetItem) {
      gx = targetItem.x;
      gy = targetItem.y;
    } else if (bt.intent === 'collect' && targetItem) {
      gx = targetItem.x;
      gy = targetItem.y;
    } else if (bt.intent === 'retreat' && targetEnemy) {
      gx = Math.min(336, Math.max(24, world.player.x - (targetEnemy.x - world.player.x)));
      gy = world.player.y;
    } else if (targetEnemy) {
      gx = targetEnemy.x;
      gy = targetEnemy.y;
    }
    const obstacles = world.enemies
      .filter((e) => !e.dead && targetEnemy && e.id !== targetEnemy.id)
      .map((e) => ({ x: e.x, y: e.y, r: 18 }));
    const astarPath = computeIncrementalAStar(world.player.x, world.player.y, gx, gy, obstacles);
    world.aiPath = astarPath;
    const nextWp = astarPath[1] ?? [gx, gy];
    const dx = nextWp[0] - world.player.x;
    const dy = nextWp[1] - world.player.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    mx = dist > 8 ? dx / dist : 0;
    my = dist > 8 ? dy / dist : 0;
    if (targetEnemy && Math.hypot(targetEnemy.x - world.player.x, targetEnemy.y - world.player.y) < 42 && world.player.attackCd <= 0) {
      triggerArenaAction(world, 'attack');
    }
  } else {
    world.aiPath = [];
    world.btActiveNode = world.mode === 'coplay' ? 'BT::Companion->CoOpAssist' : 'BT::Boss->PatternAdapter';
  }

  const speed = 118;
  const nextX = Math.min(336, Math.max(24, world.player.x + mx * speed * stepDt));
  const nextY = Math.min(216, Math.max(24, world.player.y + my * speed * stepDt));
  if (isValidMove(world.player.x, world.player.y, nextX, nextY)) {
    world.player.x = nextX;
    world.player.y = nextY;
  }
  world.player.fsm =
    world.player.attackCd > 0.15 ? 'attack' : Math.abs(mx) + Math.abs(my) > 0.1 ? 'walk' : 'idle';

  for (const it of world.items) {
    if (!it.collected && Math.hypot(it.x - world.player.x, it.y - world.player.y) < 20) {
      it.collected = true;
      if (it.kind === 'potion') {
        world.player.hp = Math.min(world.player.maxHp, world.player.hp + 25);
        world.logText = 'Potion diambil (+25 HP)';
      } else {
        world.score += 100;
        world.logText = 'Relic Coin (+100)';
      }
    }
  }

  world.aiAccum += stepDt;
  if (world.aiAccum >= 1 / 15) {
    world.aiAccum = 0;
    const aliveEnemy = world.enemies.find((e) => !e.dead);
    if (world.mode === 'coplay' && aliveEnemy) {
      let tx = world.player.x - 28;
      let ty = world.player.y - 16;
      if (companionOrder === 'Serang') {
        tx = aliveEnemy.x;
        ty = aliveEnemy.y;
        if (Math.hypot(tx - world.companion.x, ty - world.companion.y) < 34) {
          aliveEnemy.hp = Math.max(0, aliveEnemy.hp - 6);
          aliveEnemy.hurtFlash = 0.14;
          if (aliveEnemy.hp === 0) {
            aliveEnemy.dead = true;
            world.score += 150;
          }
        }
        world.aiThinkText = `Qolbu attacking ${aliveEnemy.name}`;
      } else if (companionOrder === 'Heal') {
        tx = world.player.x - 24;
        ty = world.player.y - 12;
        if (world.player.hp < world.player.maxHp) {
          world.player.hp = Math.min(world.player.maxHp, world.player.hp + 4);
          world.aiThinkText = 'Qolbu healing Bowo';
        } else {
          world.aiThinkText = 'Qolbu guarding Bowo';
        }
      } else {
        world.aiThinkText = `Qolbu formation: ${companionOrder}`;
      }
      const dx = tx - world.companion.x;
      const dy = ty - world.companion.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      world.companion.x = Math.min(338, Math.max(22, world.companion.x + (dx / d) * 14));
      world.companion.y = Math.min(218, Math.max(22, world.companion.y + (dy / d) * 14));
      if (world.player.hp < 40 && world.player.hp > 0) {
        world.player.hp = Math.min(world.player.maxHp, world.player.hp + 15);
        world.logText = 'Qolbu Auto-Heal darurat (+15 HP)!';
      }
    } else if (world.mode === 'solo') {
      world.aiThinkText = `Solo Utility AI [${coachDirective}]`;
    } else if (world.mode === 'vs') {
      const attackSpam = world.lastPlayerMoves.filter((m) => m === 'Attack').length;
      world.adaptiveRule =
        attackSpam >= 4
          ? 'Counter-Dash: Player sering Attack -> Boss Kala jaga jarak!'
          : world.autoDifficulty && world.player.hp > 80
          ? 'Adaptive Enrage: HP Bowo tinggi -> Boss cepat!'
          : `Reading 10 last player moves (${world.lastPlayerMoves.length}/10)`;
      world.aiThinkText = 'Boss Kala reading player pattern';
    }
  }

  for (const e of world.enemies) {
    if (e.dead) continue;
    e.hurtFlash = Math.max(0, e.hurtFlash - stepDt);
    e.cooldown -= stepDt;
    const dx = world.player.x - e.x;
    const dy = world.player.y - e.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const spd =
      (e.isBoss ? 56 : 42) *
      (world.difficulty === 'Easy' ? 0.8 : world.difficulty === 'Hard' ? 1.25 : 1);
    if (dist > 26) {
      e.x = Math.min(336, Math.max(24, e.x + (dx / dist) * spd * stepDt));
      e.y = Math.min(216, Math.max(24, e.y + (dy / dist) * spd * stepDt));
    }
    e.telegraph = e.cooldown < 0.45 && dist < 52 ? 1 : 0;
    if (e.cooldown <= 0) {
      e.cooldown = e.isBoss ? 1.3 : 1.7;
      if (dist < 42 && world.player.invuln <= 0) {
        const dmg = e.isBoss ? 16 : 10;
        world.player.hp = Math.max(0, world.player.hp - dmg);
        world.player.invuln = 0.65;
        world.hitFlashTimer = 0.14;
        world.logText = `${e.name} menyerang (-${dmg} HP)`;
        if (world.player.hp <= 0) {
          if (world.mode === 'coplay' && world.companionReviveLeft > 0) {
            world.companionReviveLeft -= 1;
            world.player.hp = 60;
            world.logText = 'Qolbu Revive aktif! HP dipulihkan ke 60.';
          } else {
            world.status = 'gameover';
            world.logText = 'Bowo tumbang di Arena.';
          }
        }
      }
    }
  }

  if (world.enemies.every((e) => e.dead)) {
    world.status = 'victory';
    world.score += 300;
    world.logText = 'Semua lawan Arena dikalahkan (+300)!';
  }
}
