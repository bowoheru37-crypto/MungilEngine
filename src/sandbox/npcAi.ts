import { backendFetch } from '../engine/backendConfig';
import type {
  NpcBehaviorState,
  NpcMemoryState,
  NpcState,
  NpcTimePhase,
  QuestProgressState,
  SandboxWorldState,
} from './types';
import { groundHeightAt } from './worldGen';

export interface NpcDialogueChoice {
  id: 'ask_regions' | 'ask_craft_build' | 'gift_berry' | 'progress_quest' | 'ask_local_ai';
  label: string;
  disabled?: boolean;
}

export interface NpcDialogueTurn {
  speaker: string;
  moodLabel: string;
  scheduleLabel: string;
  text: string;
  trust: number;
  choices: NpcDialogueChoice[];
  questCompletedNow?: boolean;
}

export interface LocalNpcAiAdapter {
  readonly modeName: string;
  generateDeterministicReply(world: SandboxWorldState, topic: string): string;
  enhanceAsync?(world: SandboxWorldState, question: string): Promise<{ text: string; source: 'offline-deterministic' | 'local-api' }>;
}

export function getTimePhase(worldTimeSec: number, dayCycleSec: number): NpcTimePhase {
  const norm = ((worldTimeSec % dayCycleSec) + dayCycleSec) % dayCycleSec / dayCycleSec;
  if (norm < 0.34) return 'morning';
  if (norm < 0.7) return 'day';
  return 'evening';
}

export function createInitialNpcState(seed: number): NpcState {
  const startX = 2.8;
  const startZ = 1.4;
  return {
    id: 'villager_kael',
    name: 'Kael',
    role: 'Village Artisan',
    x: startX,
    y: groundHeightAt(seed, startX, startZ),
    z: startZ,
    yaw: -0.6,
    targetX: startX,
    targetZ: startZ,
    phase: 'morning',
    behavior: 'tend_market',
    mood: 'friendly',
    needs: {
      energy: 86,
      sociability: 74,
      duty: 82,
    },
    memory: {
      interactions: 0,
      trust: 25,
      giftsGiven: 0,
      questIntroduced: false,
      questCompleted: false,
      lastTopic: 'none',
      rememberedEvents: [],
    },
  };
}

function pushMemoryEvent(memory: NpcMemoryState, eventText: string): void {
  if (memory.rememberedEvents[memory.rememberedEvents.length - 1] === eventText) return;
  memory.rememberedEvents.push(eventText);
  if (memory.rememberedEvents.length > 10) {
    memory.rememberedEvents.shift();
  }
}

/**
 * World Interface: Evaluates live island world state and updates Village Quest stages
 * regardless of order so player progress is never soft-locked.
 */
export function evaluateWorldQuestState(world: SandboxWorldState): QuestProgressState {
  const q = world.quest;
  const hasTool = world.inventory.stone_axe > 0 || world.inventory.stone_pickaxe > 0;
  const totalTools = world.inventory.stone_axe + world.inventory.stone_pickaxe;
  q.toolsCrafted = Math.max(q.toolsCrafted, totalTools);
  const playerBlocks = world.structures.filter((s) => s.placedByPlayer).length;
  q.blocksPlaced = Math.max(q.blocksPlaced, playerBlocks);

  if (q.completed) {
    q.stage = 'completed';
    return q;
  }

  const hasStarterResources =
    (world.inventory.wood >= 3 || q.woodGathered >= 3) &&
    (world.inventory.stone >= 2 || q.stoneGathered >= 2);

  if (hasTool && playerBlocks >= 2) {
    q.stage = 'report_kael';
  } else if (hasTool) {
    q.stage = 'build_shelter';
  } else if (world.npc.memory.questIntroduced || hasStarterResources) {
    q.stage = 'gather_and_craft';
  } else {
    q.stage = 'meet_kael';
  }
  return q;
}

/**
 * Deterministic NPC AI Controller + Behavior Engine (runs cleanly inside simulation fixed ticks, zero allocations).
 */
export function stepNpcController(world: SandboxWorldState, dt: number): void {
  const npc = world.npc;
  const phase = getTimePhase(world.worldTimeSec, world.dayCycleSec);
  npc.phase = phase;

  const distToPlayer = Math.hypot(world.player.x - npc.x, world.player.z - npc.z);

  // Schedule waypoints across the 3 regions/Village spots
  let goalX = 4.2;
  let goalZ = 0.6;
  let nextBehavior: NpcBehaviorState = 'tend_market';

  if (phase === 'morning') {
    // Morning: inspects Forest outpost edge near timber logs
    goalX = -8.5;
    goalZ = 3.2;
    nextBehavior = 'gather_morning';
    npc.needs.duty = Math.min(100, npc.needs.duty + dt * 0.8);
    npc.needs.energy = Math.max(30, npc.needs.energy - dt * 0.25);
  } else if (phase === 'day') {
    // Day: runs the Village Supply Stall
    goalX = 3.8;
    goalZ = 0.4;
    nextBehavior = 'tend_market';
    npc.needs.sociability = Math.min(100, npc.needs.sociability + dt * 0.7);
  } else {
    // Evening: warms up beside the Village Checkpoint Hearth
    goalX = -1.6;
    goalZ = -3.4;
    nextBehavior = 'rest_hearth';
    npc.needs.energy = Math.min(100, npc.needs.energy + dt * 1.4);
  }

  // Stop & face player attentively when player stands nearby
  if (distToPlayer < 4.5 && world.status === 'playing') {
    npc.behavior = distToPlayer < 3.4 ? 'conversing' : 'observing';
    npc.yaw = Math.atan2(world.player.x - npc.x, world.player.z - npc.z);
    npc.mood = npc.memory.questCompleted
      ? 'pleased'
      : npc.memory.trust >= 45
        ? 'friendly'
        : 'calm';
    return;
  }

  npc.behavior = nextBehavior;
  npc.targetX = goalX;
  npc.targetZ = goalZ;

  const dx = goalX - npc.x;
  const dz = goalZ - npc.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.35) {
    const walkSpeed = 2.15;
    const step = Math.min(dist, walkSpeed * dt);
    npc.x += (dx / dist) * step;
    npc.z += (dz / dist) * step;
    npc.yaw = Math.atan2(dx, dz);
  } else {
    // Face center hearth or stall naturally
    npc.yaw = phase === 'evening' ? Math.atan2(-npc.x, -2 - npc.z) : 0.4;
  }
  npc.y = groundHeightAt(world.seed, npc.x, npc.z);
}

export const defaultOfflineNpcAdapter: LocalNpcAiAdapter = {
  modeName: 'Offline Deterministic FSM + Memory',
  generateDeterministicReply(world: SandboxWorldState, topic: string): string {
    const p = world.player;
    const q = evaluateWorldQuestState(world);
    const hasAxe = world.inventory.stone_axe > 0;
    const hasPick = world.inventory.stone_pickaxe > 0;
    const blocks = world.structures.filter((s) => s.placedByPlayer).length;

    if (topic === 'ask_regions') {
      return `The Village clearing holds our Hearth checkpoint. Head west into the Forest for Timber and Berries, or climb northeast up the Rocky Highlands trail for dense Stone and Highland Ore.`;
    }
    if (topic === 'ask_craft_build') {
      return `Gather Wood and Stone, open your Bag [Tab] to craft a Stone Axe or Timber Walls, then select a building block in your hotbar and click or press Build to raise a shelter.`;
    }
    if (topic === 'progress_quest') {
      if (q.completed) {
        return `Our settlement stands strong thanks to you! Feel free to keep shaping the island or save your progress anytime.`;
      }
      if (q.stage === 'report_kael') {
        return `Splendid work—tool forged (${hasAxe ? 'Stone Axe' : 'Stone Pickaxe'}) and ${blocks} structures raised! Our Village Homestead is secured.`;
      }
      const toolNote = hasAxe || hasPick ? 'Tool ready' : 'Craft a Stone Axe or Pickaxe';
      return `Right now we still need: ${toolNote}, and ${Math.max(0, 2 - blocks)} more shelter blocks built near the village.`;
    }
    return `You are currently in the ${p.biome} (${Math.round(p.health)} HP, ${Math.round(p.food)} Food). Watch your stamina when mining ore on the Highland cliffs, and rest near the Hearth if injured.`;
  },

  async enhanceAsync(world: SandboxWorldState, question: string) {
    const fallback = defaultOfflineNpcAdapter.generateDeterministicReply(world, 'ask_local_ai');
    if (typeof fetch !== 'function') {
      return { text: fallback, source: 'offline-deterministic' as const };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      const res = await backendFetch('/api/ai/guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: `In character as Kael the Village Artisan on a stylized 3D island (seed ${world.seed}, player biome ${world.player.biome}, quest stage ${world.quest.stage}, trust ${world.npc.memory.trust}), reply in 2 warm practical sentences to: ${question}`,
        }),
      });
      clearTimeout(timer);
      if (!res.ok) return { text: fallback, source: 'offline-deterministic' as const };
      const data = (await res.json()) as { answer?: string };
      if (typeof data.answer === 'string' && data.answer.trim()) {
        return { text: data.answer.trim(), source: 'local-api' as const };
      }
    } catch {
      // Offline / network disabled: fall back cleanly without blocking
    }
    return { text: fallback, source: 'offline-deterministic' as const };
  },
};

export function openNpcDialogue(
  world: SandboxWorldState,
  choiceId?: NpcDialogueChoice['id']
): NpcDialogueTurn {
  const npc = world.npc;
  const q = evaluateWorldQuestState(world);
  npc.memory.interactions += 1;

  if (!npc.memory.questIntroduced) {
    npc.memory.questIntroduced = true;
    npc.memory.trust = Math.min(100, npc.memory.trust + 5);
    pushMemoryEvent(npc.memory, 'Met Kael at the Village clearing');
  }

  let text = '';
  let questCompletedNow = false;

  if (choiceId === 'ask_regions') {
    npc.memory.lastTopic = 'regions';
    text = defaultOfflineNpcAdapter.generateDeterministicReply(world, 'ask_regions');
  } else if (choiceId === 'ask_craft_build') {
    npc.memory.lastTopic = 'craft_build';
    text = defaultOfflineNpcAdapter.generateDeterministicReply(world, 'ask_craft_build');
  } else if (choiceId === 'gift_berry') {
    if (world.inventory.berry > 0) {
      world.inventory.berry -= 1;
      npc.memory.giftsGiven += 1;
      npc.memory.trust = Math.min(100, npc.memory.trust + 15);
      npc.memory.lastTopic = 'gift';
      npc.mood = 'pleased';
      pushMemoryEvent(npc.memory, `Shared wild berries (Trust ${npc.memory.trust})`);
      text = `Fresh forest berries—thank you, traveler! Here is a tip: Highland Ore glints blue-gold along the northeast cliffs. (+15 Trust)`;
    } else {
      text = `You do not have any berries right now, though I appreciate the thought. Look for berry bushes along the Forest edge.`;
    }
  } else if (choiceId === 'progress_quest') {
    npc.memory.lastTopic = 'quest';
    if (!q.completed && q.stage === 'report_kael') {
      q.completed = true;
      q.stage = 'completed';
      q.rewardClaimed = true;
      npc.memory.questCompleted = true;
      npc.memory.trust = Math.min(100, npc.memory.trust + 25);
      world.inventory.ration += 2;
      world.inventory.stone_wall += 2;
      pushMemoryEvent(npc.memory, 'Completed Village Homestead Quest');
      questCompletedNow = true;
      text = `You did it! You forged a proper tool and raised shelter structures for our settlement. Take these 2 Campfire Rations and Stone Blocks—your Homestead milestone is complete!`;
    } else {
      text = defaultOfflineNpcAdapter.generateDeterministicReply(world, 'progress_quest');
    }
  } else if (choiceId === 'ask_local_ai') {
    npc.memory.lastTopic = 'advice';
    text = defaultOfflineNpcAdapter.generateDeterministicReply(world, 'ask_local_ai');
  } else {
    // Initial greeting reflects NPC memory + schedule + live quest progress
    if (q.completed) {
      text = `Welcome back, friend! Since you completed our Homestead shelter, the Village feels alive again. Trust: ${npc.memory.trust}/100.`;
    } else if (q.stage === 'report_kael') {
      text = `You forged your tool and built shelter blocks! Choose "Complete Homestead Quest" below to finish our village milestone.`;
    } else if (npc.memory.interactions > 1) {
      const remembered = npc.memory.rememberedEvents[npc.memory.rememberedEvents.length - 1] || 'our earlier talk';
      text = `Good to see you again! I remember ${remembered.toLowerCase()}. Gather 3 Wood & 2 Stone, craft a Stone Axe/Pickaxe, and place 2 shelter blocks.`;
    } else {
      text = `Welcome to MUNGIL Island! I'm Kael. Gather Wood in the Forest west of here and Stone up in the Highlands, craft a Stone Axe, and build 2 shelter blocks to help secure the village.`;
    }
  }

  const scheduleLabels: Record<NpcBehaviorState, string> = {
    gather_morning: 'Morning Lumber Patrol',
    tend_market: 'Daytime Supply Stall',
    rest_hearth: 'Evening Hearth Rest',
    conversing: 'Talking with You',
    observing: 'Watching Nearby',
  };

  return {
    speaker: `${npc.name} (${npc.role})`,
    moodLabel: npc.mood,
    scheduleLabel: scheduleLabels[npc.behavior],
    text,
    trust: npc.memory.trust,
    questCompletedNow,
    choices: [
      {
        id: 'progress_quest',
        label: q.stage === 'report_kael' ? 'Complete Homestead Quest' : 'Check Quest Progress',
      },
      { id: 'ask_regions', label: 'Ask About Island Regions' },
      { id: 'ask_craft_build', label: 'How to Craft & Build' },
      {
        id: 'gift_berry',
        label: `Share Berry (${world.inventory.berry} owned)`,
        disabled: world.inventory.berry <= 0,
      },
      { id: 'ask_local_ai', label: 'Ask Survival Advice' },
    ],
  };
}
