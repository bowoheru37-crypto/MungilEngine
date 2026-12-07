/**
 * Bounded Provenance-Aware Agent Memory + Consolidated 18-Archive Knowledge Base (Mungil Engine V7)
 * Stores architectural patterns absorbed from RPG Maker, MUGEN, Ren'Py, LOVE2D, Cocos, Godot, Unity, Unreal,
 * LowApp-AIDE, OmniDevStudio, SketchwarePro, WASM Engine v8, engine_core_stage1, and RUN14.
 */

export type KnowledgeKind = 'fact' | 'decision' | 'pattern' | 'pitfall' | 'reference' | 'skill-note';

export type KnowledgeEntry = Readonly<{
  id: string;
  kind: KnowledgeKind;
  title: string;
  content: string;
  tags: readonly string[];
  sourceUrl?: string;
  confidence: number;
  createdAt: number;
  updatedAt: number;
  hits: number;
}>;

export type KnowledgeLimits = Readonly<{
  maxEntries: number;
  maxBytes: number;
  maxEntryBytes: number;
  maxTags: number;
}>;

export type KnowledgeResult<T> = { ok: true; value: T } | { ok: false; error: string };

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const KINDS = new Set<KnowledgeKind>(['fact', 'decision', 'pattern', 'pitfall', 'reference', 'skill-note']);
const DEFAULTS: KnowledgeLimits = Object.freeze({
  maxEntries: 256,
  maxBytes: 256 * 1024,
  maxEntryBytes: 8192,
  maxTags: 16,
});

function safeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

function normalizedText(value: string, max: number): boolean {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  );
}

export class AgentKnowledgeBase {
  private readonly entries = new Map<string, KnowledgeEntry>();
  private readonly limits: KnowledgeLimits;

  constructor(limits: Partial<KnowledgeLimits> = {}) {
    this.limits = { ...DEFAULTS, ...limits };
    if (
      !Number.isInteger(this.limits.maxEntries) ||
      this.limits.maxEntries < 1 ||
      this.limits.maxEntries > 4096 ||
      !Number.isInteger(this.limits.maxBytes) ||
      this.limits.maxBytes < 1024 ||
      !Number.isInteger(this.limits.maxEntryBytes) ||
      this.limits.maxEntryBytes < 128 ||
      this.limits.maxEntryBytes > this.limits.maxBytes ||
      !Number.isInteger(this.limits.maxTags) ||
      this.limits.maxTags < 1 ||
      this.limits.maxTags > 64
    ) {
      throw new TypeError('INVALID_KNOWLEDGE_LIMITS');
    }
  }

  get size(): number {
    return this.entries.size;
  }

  get bytes(): number {
    let total = 0;
    for (const entry of this.entries.values()) total += this.entryBytes(entry);
    return total;
  }

  private entryBytes(entry: KnowledgeEntry): number {
    return JSON.stringify(entry).length * 2;
  }

  add(input: Omit<KnowledgeEntry, 'hits'> & { hits?: number }): KnowledgeResult<KnowledgeEntry> {
    if (
      !input ||
      typeof input !== 'object' ||
      (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)
    ) {
      return { ok: false, error: 'INVALID_KNOWLEDGE_ENTRY' };
    }
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const allowed = new Set([
      'id',
      'kind',
      'title',
      'content',
      'tags',
      'sourceUrl',
      'confidence',
      'createdAt',
      'updatedAt',
      'hits',
    ]);
    if (
      Object.keys(descriptors).some(
        (key) => !allowed.has(key) || !('value' in descriptors[key]!) || descriptors[key]!.get || descriptors[key]!.set
      )
    ) {
      return { ok: false, error: 'INVALID_KNOWLEDGE_ENTRY' };
    }
    if (
      !ID.test(input.id) ||
      !KINDS.has(input.kind) ||
      !normalizedText(input.title, 160) ||
      !normalizedText(input.content, 6000) ||
      !Array.isArray(input.tags) ||
      input.tags.length > this.limits.maxTags ||
      input.tags.some((tag) => !normalizedText(tag, 32)) ||
      new Set(input.tags).size !== input.tags.length ||
      !Number.isFinite(input.confidence) ||
      input.confidence < 0 ||
      input.confidence > 1 ||
      !Number.isFinite(input.createdAt) ||
      !Number.isFinite(input.updatedAt) ||
      input.updatedAt < input.createdAt ||
      (input.sourceUrl !== undefined && (typeof input.sourceUrl !== 'string' || !safeUrl(input.sourceUrl)))
    ) {
      return { ok: false, error: 'INVALID_KNOWLEDGE_ENTRY' };
    }
    const entry: KnowledgeEntry = Object.freeze({
      ...input,
      tags: Object.freeze([...input.tags]),
      hits: Number.isSafeInteger(input.hits ?? 0) && (input.hits ?? 0) >= 0 ? input.hits ?? 0 : 0,
    });
    if (this.entryBytes(entry) > this.limits.maxEntryBytes) {
      return { ok: false, error: 'KNOWLEDGE_ENTRY_TOO_LARGE' };
    }
    const previous = this.entries.get(entry.id);
    this.entries.delete(entry.id);
    this.entries.set(entry.id, entry);
    while (this.entries.size > this.limits.maxEntries || this.bytes > this.limits.maxBytes) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (!oldest || oldest === entry.id) {
        if (previous) this.entries.set(previous.id, previous);
        else this.entries.delete(entry.id);
        return { ok: false, error: 'KNOWLEDGE_BUDGET_EXCEEDED' };
      }
      this.entries.delete(oldest);
    }
    return { ok: true, value: entry };
  }

  search(query: string, tags: readonly string[] = [], limit = 8): readonly KnowledgeEntry[] {
    if (
      !normalizedText(query, 256) ||
      !Array.isArray(tags) ||
      tags.length > this.limits.maxTags ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 32
    ) {
      return [];
    }
    const terms = query.toLowerCase().split(/[^a-z0-9_+-]+/).filter(Boolean);
    const ranked = [...this.entries.values()]
      .map((entry) => {
        const haystack = `${entry.title} ${entry.content} ${entry.tags.join(' ')}`.toLowerCase();
        const tagHits = tags.filter((tag) => entry.tags.includes(tag)).length;
        const termHits = terms.reduce((score, term) => score + (haystack.includes(term) ? 1 : 0), 0);
        return { entry, score: termHits * 3 + tagHits * 5 + entry.confidence };
      })
      .filter((item) => item.score > 0 && (item.score - item.entry.confidence > 0))
      .sort((a, b) => b.score - a.score || b.entry.updatedAt - a.entry.updatedAt)
      .slice(0, limit);

    for (const item of ranked) {
      this.entries.delete(item.entry.id);
      this.entries.set(item.entry.id, Object.freeze({ ...item.entry, hits: item.entry.hits + 1 }));
    }
    return ranked.map((item) => this.entries.get(item.entry.id)!);
  }

  recordSkillOutcome(skillId: string, success: boolean, now = Date.now()): KnowledgeResult<KnowledgeEntry> {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(skillId) || typeof success !== 'boolean' || !Number.isFinite(now)) {
      return { ok: false, error: 'INVALID_SKILL_OUTCOME' };
    }
    const id = `skill-${skillId}`;
    const prior = this.entries.get(id);
    const priorScore = prior ? Number(prior.content.match(/score=([0-9.]+)/)?.[1] ?? 0.5) : 0.5;
    const score = Math.max(0, Math.min(1, priorScore * 0.8 + (success ? 1 : 0) * 0.2));
    const content = `score=${score.toFixed(4)}; observations=${(prior?.hits ?? 0) + 1}; last=${success ? 'success' : 'failure'}`;
    return this.add({
      id,
      kind: 'skill-note',
      title: `Skill outcome: ${skillId}`,
      content,
      tags: ['skill', skillId],
      confidence: 0.8,
      createdAt: prior?.createdAt ?? now,
      updatedAt: now,
      hits: (prior?.hits ?? 0) + 1,
    });
  }

  exportSnapshot(): string {
    return JSON.stringify({ schemaVersion: 1, entries: [...this.entries.values()] });
  }

  importSnapshot(raw: string): KnowledgeResult<number> {
    if (typeof raw !== 'string' || raw.length > this.limits.maxBytes * 2) {
      return { ok: false, error: 'KNOWLEDGE_SNAPSHOT_LIMIT' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'KNOWLEDGE_SNAPSHOT_INVALID_JSON' };
    }
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed as { schemaVersion?: unknown }).schemaVersion !== 1 ||
      !Array.isArray((parsed as { entries?: unknown }).entries) ||
      (parsed as { entries: unknown[] }).entries.length > this.limits.maxEntries
    ) {
      return { ok: false, error: 'KNOWLEDGE_SNAPSHOT_SCHEMA' };
    }
    const candidate = new AgentKnowledgeBase(this.limits);
    const seen = new Set<string>();
    for (const entry of (parsed as { entries: KnowledgeEntry[] }).entries) {
      if (!entry || typeof entry.id !== 'string' || seen.has(entry.id)) {
        return { ok: false, error: 'KNOWLEDGE_SNAPSHOT_DUPLICATE_ID' };
      }
      seen.add(entry.id);
      const res = candidate.add(entry);
      if (!res.ok) return { ok: false, error: `KNOWLEDGE_SNAPSHOT_ENTRY:${res.error}` };
    }
    this.entries.clear();
    for (const entry of candidate.entries.values()) this.entries.set(entry.id, entry);
    return { ok: true, value: this.entries.size };
  }

  clear(): void {
    this.entries.clear();
  }
}

export const CONSOLIDATED_ARCHIVE_KNOWLEDGE: ReadonlyArray<{
  id: string;
  kind: KnowledgeKind;
  title: string;
  content: string;
  tags: readonly string[];
  sourceUrl?: string;
}> = [
  {
    id: 'arch-itel-a70-budget',
    kind: 'decision',
    title: 'Itel A70 Mobile Hardware Envelope',
    content: 'Lock sim/render budget <=35 draw calls, <=44K tris/frame, <=300MB MPAK7 LRU cache, dynamic 0.72x-1.0x resolution scaler, and idle/low-battery throttle.',
    tags: ['itel-a70', 'budget', 'mobile'],
  },
  {
    id: 'arch-fixed-loop-stage1',
    kind: 'pattern',
    title: 'Bounded FixedStepClock & IdlePowerGovernor',
    content: 'Single accumulator owner clamps delta <=0.1s, caps maxSubsteps <=3, drops excess pause backlog safely, and throttles idle FPS to preserve mobile battery.',
    tags: ['runtime', 'loop', 'battery'],
  },
  {
    id: 'arch-mesh-decimation-lod',
    kind: 'pattern',
    title: 'Mobile 3D Decimation & glTF Preflight',
    content: 'Validate glTF 2.0 chunks and node graphs offline; decimate OBJ/mesh assets into LOD0 (<=1800 chars/<=600 props), LOD1, and LOD2 via spatial vertex clustering.',
    tags: ['3d', 'gltf', 'lod', 'obj'],
  },
  {
    id: 'arch-audio-adpcm-midi',
    kind: 'pattern',
    title: 'IMA-ADPCM & MIDI Bytecode Audio Pipeline',
    content: 'Compress raw PCM WAV into 4-bit IMA-ADPCM + RLE MPAK7 packets and distill SMF .mid tracks into compact deterministic Note-IR bytecode for zero-GC WebAudio playback.',
    tags: ['audio', 'adpcm', 'midi'],
  },
  {
    id: 'arch-atlas-loomis',
    kind: 'pattern',
    title: 'Shelf Atlas Packing & 5-Stage Loomis Sprite Synthesis',
    content: 'Generate diversified 2D/2.5D sprites through Gesture -> Volume -> Siluet -> Loomis Wajah -> Detail, pack into <=1024px edge-extruded shelves, and pre-pool at boot.',
    tags: ['2d', 'sprites', 'atlas', 'loomis'],
  },
  {
    id: 'qolbu-l0-foundation',
    kind: 'fact',
    title: 'Foundation and fixed-step runtime',
    content: 'The runtime owns one bounded fixed-step simulation clock. Rendering consumes snapshots and must not advance gameplay. SoA typed arrays and fixed pools reduce allocation pressure, but zero garbage collection is a measured hot-path property, not a blanket JavaScript guarantee.',
    tags: ['runtime', 'zero-gc', 'soa', 'fixed-step', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/engineCore.ts',
  },
  {
    id: 'qolbu-l1-mpak7',
    kind: 'fact',
    title: 'MPAK7 binary asset pipeline',
    content: 'The current MPAK7 encoder is a packet-framing layer, not a compressor: it copies opaque payload bytes after a 16-byte header containing magic, kind, format version, width, height and payload length. The cache defaults to a 280 MiB eviction threshold and 300 MiB hard limit, and rejects entries that exceed its configured hard budget. The current entry checksum covers key, declared size and kind metadata, not payload bytes; do not describe it as payload integrity verification.',
    tags: ['mpak7', 'binary', 'asset', 'cache', 'lru', 'checksum', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/storage.ts',
  },
  {
    id: 'qolbu-l2-world',
    kind: 'fact',
    title: 'World simulation and quests',
    content: 'World simulation combines bounded entity state, spatial indexing, chunk-oriented world organization and quest/event state. Simulation ownership stays separate from rendering and editor presentation. Validate entity counts, coordinates and update budgets at subsystem boundaries.',
    tags: ['world', 'simulation', 'quests', 'spatial', 'grid', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/worldScale.ts',
  },
  {
    id: 'qolbu-l3-render',
    kind: 'fact',
    title: 'Forward mobile rendering',
    content: 'The rendering layer prioritizes bounded draw submissions, batching, culling and quality scaling. A target such as 35 draw calls is a design budget until captured on named devices and scenes; it is not a universal measured result.',
    tags: ['rendering', 'mobile', 'draw', 'calls', 'batching', 'culling', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/engineFusion.ts',
  },
  {
    id: 'qolbu-l4-character',
    kind: 'fact',
    title: 'Character and Loomis sprite pipeline',
    content: 'Character generation is a staged art workflow that separates gesture, volume, silhouette, face construction and detail. Sprite output should be palette- and atlas-aware and should retain provenance from the source prompt and generation settings.',
    tags: ['character', 'sprite', 'loomis', 'atlas', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/pixelSpriteEngine.ts',
  },
  {
    id: 'qolbu-l5-ai',
    kind: 'fact',
    title: 'Adaptive AI decision layer',
    content: 'AI decisions should run at a bounded cadence independent of render frequency. A 15 Hz decision target is a scheduling policy, not evidence of AI quality or latency. Measure decision time, queue depth, determinism and behavior under load.',
    tags: ['adaptive', 'ai', 'npc', '15hz', 'decision', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/enemyAiSystem.ts',
  },
  {
    id: 'qolbu-l6-audio',
    kind: 'fact',
    title: 'Procedural audio and voice pooling',
    content: 'Audio synthesis and playback must use bounded voice ownership, explicit release, input-size limits and cancellation. Zero-byte or zero-kilobyte labels describe an implementation goal only when the actual encoded payload and runtime allocations have been measured.',
    tags: ['audio', 'webaudio', 'foley', 'voice', 'pool', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/audio.ts',
  },
  {
    id: 'qolbu-l7-gameplay',
    kind: 'fact',
    title: 'Gameplay rules and physics',
    content: 'Gameplay rules are validated commands and state transitions. Physics presets configure entities but do not replace collision correctness tests, finite-number validation, deterministic simulation and authority boundaries.',
    tags: ['gameplay', 'physics', 'rules', 'event', 'sheet', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/engineCore.ts',
  },
  {
    id: 'qolbu-l8-persistence',
    kind: 'fact',
    title: 'Networking and persistence',
    content: 'Persistence must validate schema versions, bound payload size, reject non-finite values and verify integrity over the serialized content. FNV-1a is a non-cryptographic checksum and must not be used as an authenticity or tamper-resistance mechanism.',
    tags: ['persistence', 'fnv', 'checksum', 'save', 'load', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/storage.ts',
  },
  {
    id: 'qolbu-l9-inspector',
    kind: 'fact',
    title: 'Scene and physics inspector',
    content: 'The inspector is an authoring and diagnostic surface. It submits validated changes to canonical scene and physics services; it must not become a second owner of scene state or bypass runtime contracts.',
    tags: ['scene', 'inspector', 'physics', 'collider', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/components/InspectorSavePanel.tsx',
  },
  {
    id: 'qolbu-l10-accessibility',
    kind: 'fact',
    title: 'Accessibility and eco scaling',
    content: 'Accessibility includes reachable touch targets, readable states and input alternatives. Eco scaling should adapt frame rate, resolution and background work to device capability without changing authoritative simulation outcomes.',
    tags: ['accessibility', 'eco', 'scaling', 'touch', 'performance', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/qolbuCore.ts',
  },
  {
    id: 'qolbu-l11-ecosystem',
    kind: 'fact',
    title: 'Ecosystem fusion and MCP bridge',
    content: 'Engine fusion adopts selected patterns through explicit adapters; it does not embed or merge third-party engine runtimes. MCP is a protocol boundary for discoverable tools and resources, not an AI model. Validate every tool call server-side and expose only bounded capabilities.',
    tags: ['ecosystem', 'fusion', 'mcp', 'connector', 'adapters', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/mcpRouter.ts',
  },
  {
    id: 'qolbu-zero-gc-caveat',
    kind: 'fact',
    title: 'Zero-GC claim validation',
    content: 'Object pools and typed arrays can reduce allocation pressure, but wrapper objects, closures, iterators, string formatting and temporary arrays can still allocate. Profile allocation rate and GC pauses in representative hot paths before claiming allocation-free behavior.',
    tags: ['zero-gc', 'memory', 'allocation', 'garbage', 'collection', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/engineCore.ts',
  },
  {
    id: 'qolbu-mpak7-integrity',
    kind: 'fact',
    title: 'MPAK7 integrity and format limits',
    content: 'The current MPAK7 format needs explicit version compatibility, payload checksum/hash, maximum packet dimensions and lengths, truncation/trailing-byte policy, and pinned-entry pressure tests. A packet parser must reject malformed lengths before exposing payload views.',
    tags: ['mpak7', 'binary', 'integrity', 'format', 'parser', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/storage.ts',
  },
  {
    id: 'qolbu-engine-fusion',
    kind: 'fact',
    title: 'Eight-engine pattern fusion',
    content: 'The inspected fusion matrix lists RPG Maker, M.U.G.E.N, the visual-novel engine, LÖVE2D, Cocos, Godot, Unity and Unreal. It documents adopted design patterns and local modules, not binary compatibility or source-code integration with those engines.',
    tags: ['engine', 'fusion', 'rpg', 'maker', 'mugen', 'renpy', 'love2d', 'cocos', 'godot', 'unity', 'unreal', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/src/engine/engineFusion.ts',
  },
  {
    id: 'qolbu-evidence-policy',
    kind: 'fact',
    title: 'Evidence and learning quality policy',
    content: 'Teach each capability using four labels: implemented, tested, target and not implemented. Link repository claims to source/tests and external standards to primary documentation. Never convert a target number into a benchmark result or infer production readiness from a passing unit test alone.',
    tags: ['evidence', 'research', 'benchmark', 'documentation', 'learning', 'qolbu'],
    sourceUrl: 'https://github.com/bowoheru37-crypto/MungilEngine/blob/main/docs/QOLBU_AI_ACADEMY.md',
  },
];

export function createSeededAgentKnowledgeBase(): AgentKnowledgeBase {
  const kb = new AgentKnowledgeBase();
  const ts = 1764800000000;
  for (const item of CONSOLIDATED_ARCHIVE_KNOWLEDGE) {
    kb.add({
      id: item.id,
      kind: item.kind,
      title: item.title,
      content: item.content,
      tags: item.tags,
      sourceUrl: item.sourceUrl,
      confidence: 0.96,
      createdAt: ts,
      updatedAt: ts,
    });
  }
  return kb;
}
