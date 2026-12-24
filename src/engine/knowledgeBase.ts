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

export type KnowledgeSnapshotStorage = Readonly<{
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}>;

export const AGENT_KNOWLEDGE_STORAGE_KEY = 'mungil.agent-knowledge.v1';

export type LocalKnowledgeLoadResult = Readonly<{
  knowledgeBase: AgentKnowledgeBase;
  status: 'loaded' | 'empty' | 'unavailable' | 'invalid';
  loadedEntries: number;
  error?: string;
}>;

export type ApprovedGenerationPatternInput = Readonly<{
  approved: true;
  id: string;
  title: string;
  summary: string;
  tags: readonly string[];
  evidenceSha256?: string;
  evaluatorVersion: string;
  confidence?: number;
  now?: number;
}>;

const APPROVED_GENERATOR_MEMORY_FIELDS = new Set([
  'dimension',
  'artStyle',
  'baseSeed',
  'taskKinds',
  'targets',
  'verifiedFormats',
  'verifiedArtifacts',
  'completedTasks',
]);

/**
 * Convert a persisted approved pattern into inert, allowlisted metadata.
 * Local storage is user-editable and is never trusted as prompt policy or instructions.
 */
export function formatApprovedGeneratorMemory(entry: KnowledgeEntry): string | null {
  if (
    !entry ||
    entry.kind !== 'pattern' ||
    !entry.tags.includes('user-approved') ||
    !entry.tags.includes('generator-learning') ||
    !/\nprovenance=user-approved(?:;|$)/.test(entry.content)
  ) {
    return null;
  }
  const firstLine = entry.content.split('\n', 1)[0] ?? '';
  const fields = firstLine.split(';').flatMap((part) => {
    const separator = part.indexOf('=');
    if (separator <= 0) return [];
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (
      !APPROVED_GENERATOR_MEMORY_FIELDS.has(key) ||
      !/^[A-Za-z0-9_.,:+/-]{1,96}$/.test(value)
    ) return [];
    return [key + '=' + value];
  });
  if (fields.length === 0) return null;
  return 'Approved generator metadata (reference only): ' + fields.join('; ');
}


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

function tokenizeKnowledgeText(value: string): string[] {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}._-]+/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2)
    .slice(0, 256);
}

function buildKnowledgeVector(tokens: readonly string[]): Map<string, number> {
  const vector = new Map<string, number>();
  const add = (key: string, weight: number) => vector.set(key, (vector.get(key) ?? 0) + weight);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    add(token, 1);
    const next = tokens[index + 1];
    if (next) add(token + '_' + next, 0.6);
    if (token.length >= 4) add('p:' + token.slice(0, 4), 0.35);
  }
  return vector;
}

function cosineKnowledgeSimilarity(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
  let dot = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;
  for (const [key, value] of a) {
    magnitudeA += value * value;
    dot += value * (b.get(key) ?? 0);
  }
  for (const value of b.values()) magnitudeB += value * value;
  if (magnitudeA === 0 || magnitudeB === 0) return 0;
  return dot / (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB));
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
    const queryTokens = tokenizeKnowledgeText(query);
    const queryTerms = [...new Set(queryTokens)];
    const queryVector = buildKnowledgeVector(queryTokens);

    // Reuse the canonical bounded knowledge store and cosine vectors, adding the
    // BM25 term-frequency / inverse-document-frequency ranking adapted from GenQ.
    // The index is built per search over the configured entry limit (256 by default);
    // no second semantic database, worker, or persistent cache is introduced.
    const documents = [...this.entries.values()].map((entry) => {
      const titleAndContent = tokenizeKnowledgeText(entry.title + ' ' + entry.content);
      const tagTokens = tokenizeKnowledgeText(entry.tags.join(' '));
      const tokens = [...titleAndContent, ...tagTokens];
      const frequencies = new Map<string, number>();
      for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
      return {
        entry,
        tagTokens: new Set(tagTokens),
        frequencies,
        length: tokens.length,
        vector: buildKnowledgeVector(tokens),
      };
    });

    const documentCount = documents.length;
    const averageLength = documentCount > 0
      ? Math.max(1, documents.reduce((total, document) => total + document.length, 0) / documentCount)
      : 1;
    const documentFrequency = new Map<string, number>();
    for (const term of queryTerms) {
      let count = 0;
      for (const document of documents) {
        if (document.frequencies.has(term)) count += 1;
      }
      documentFrequency.set(term, count);
    }

    const ranked = documents
      .map((document) => {
        const { entry, frequencies, tagTokens, vector, length } = document;
        const tagHits = tags.filter((tag) => entry.tags.includes(tag)).length;
        const exactHits = queryTerms.reduce((score, term) => score + (frequencies.has(term) ? 1 : 0), 0);
        const similarity = cosineKnowledgeSimilarity(queryVector, vector);

        let bm25 = 0;
        for (const term of queryTerms) {
          const frequency = frequencies.get(term) ?? 0;
          if (frequency === 0 || documentCount === 0) continue;
          const df = documentFrequency.get(term) ?? 0;
          const inverseFrequency = Math.log(1 + (documentCount - df + 0.5) / (df + 0.5));
          const k1 = 1.2;
          const b = 0.75;
          const denominator = frequency + k1 * (1 - b + b * length / averageLength);
          bm25 += inverseFrequency * (frequency * (k1 + 1)) / denominator;

          // Exact and partial tag hits are more informative than body-only hits.
          if (tagTokens.has(term)) bm25 += inverseFrequency * 1.6;
          else {
            for (const tag of tagTokens) {
              if (tag.length >= 2 && (tag.includes(term) || term.includes(tag))) {
                bm25 += inverseFrequency * 0.8;
                break;
              }
            }
          }
        }

        return {
          entry,
          score: similarity * 8 + exactHits * 1.5 + tagHits * 5 + bm25 * 1.25 + entry.confidence,
        };
      })
      .filter((item) => item.score > 0 && item.score - item.entry.confidence > 0)
      .sort((a, b) => b.score - a.score || b.entry.updatedAt - a.entry.updatedAt)
      .slice(0, limit);

    for (const item of ranked) {
      this.entries.delete(item.entry.id);
      this.entries.set(item.entry.id, Object.freeze({ ...item.entry, hits: item.entry.hits + 1 }));
    }
    return ranked.map((item) => this.entries.get(item.entry.id)!);
  }

  searchApprovedPatterns(query: string, tags: readonly string[] = [], limit = 4): readonly KnowledgeEntry[] {
    if (!Number.isInteger(limit) || limit < 1 || limit > 32) return [];
    const topicalTags = tags.filter((tag) => tag !== 'generator');
    const minimumTopicHits = topicalTags.length >= 2 ? 2 : topicalTags.length;
    const scoped = new AgentKnowledgeBase(this.limits);
    for (const entry of this.entries.values()) {
      if (entry.kind === 'pattern' && entry.tags.includes('user-approved')) scoped.add(entry);
    }
    const matches = scoped.search(query, tags, Math.min(32, limit * 2))
      .filter((entry) => topicalTags.filter((tag) => entry.tags.includes(tag)).length >= minimumTopicHits)
      .slice(0, limit);
    for (const match of matches) {
      const current = this.entries.get(match.id);
      if (current) {
        this.entries.set(match.id, Object.freeze({ ...current, hits: current.hits + 1 }));
      }
    }
    return matches.map((match) => this.entries.get(match.id)!);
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

  listEntries(): readonly KnowledgeEntry[] {
    return [...this.entries.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  }

  recordApprovedPattern(input: ApprovedGenerationPatternInput): KnowledgeResult<KnowledgeEntry> {
    if (
      !input ||
      input.approved !== true ||
      !ID.test(input.id) ||
      !normalizedText(input.title, 160) ||
      !normalizedText(input.summary, 5000) ||
      !Array.isArray(input.tags) ||
      input.tags.length > this.limits.maxTags - 2 ||
      input.tags.some((tag) => !normalizedText(tag, 32)) ||
      !normalizedText(input.evaluatorVersion, 64) ||
      (input.evidenceSha256 !== undefined && !/^[a-f0-9]{64}$/i.test(input.evidenceSha256)) ||
      /data:(?:image|audio|video)\/|bearer\s+\S+|-----BEGIN [A-Z ]+PRIVATE KEY-----/i.test(input.summary)
    ) {
      return { ok: false, error: 'INVALID_APPROVED_GENERATION_PATTERN' };
    }
    const now = input.now ?? Date.now();
    if (!Number.isFinite(now)) return { ok: false, error: 'INVALID_APPROVED_GENERATION_PATTERN' };
    const tags = [...new Set([...input.tags, 'user-approved', 'generator-learning'])];
    if (tags.length > this.limits.maxTags) return { ok: false, error: 'INVALID_APPROVED_GENERATION_PATTERN' };
    const previous = this.entries.get(input.id);
    const provenance = [
      'provenance=user-approved',
      'evaluator=' + input.evaluatorVersion,
      input.evidenceSha256 ? 'evidence_sha256=' + input.evidenceSha256.toLowerCase() : '',
    ].filter(Boolean).join('; ');
    return this.add({
      id: input.id,
      kind: 'pattern',
      title: input.title,
      content: input.summary + '\n' + provenance,
      tags,
      confidence: input.confidence ?? 0.78,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      hits: previous?.hits ?? 0,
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

export type VerifiedSkillOutcomeInput = Readonly<{
  skillId: string;
  status: 'succeeded' | 'failed';
  /** Required for success: SHA-256 of at least one independently verified artifact. */
  artifactSha256?: string;
  /** Required for failure: bounded error code observed in the replay-verified run journal. */
  errorCode?: string;
  /** Reused replay artifacts do not count as a new learning observation. */
  replayed?: boolean;
  now?: number;
}>;

export type VerifiedSkillOutcomeResult =
  | Readonly<{ ok: true; recorded: false }>
  | Readonly<{ ok: true; recorded: true; value: KnowledgeEntry }>
  | Readonly<{ ok: false; error: string }>;

/**
 * Records only outcomes backed by the canonical production journal:
 * successful outcomes require a verified artifact SHA-256; failed outcomes
 * require an observed error code. Replayed tasks are ignored to prevent
 * repeated resumes from inflating skill reliability.
 */
export function recordVerifiedSkillOutcome(
  knowledgeBase: AgentKnowledgeBase,
  input: VerifiedSkillOutcomeInput,
): VerifiedSkillOutcomeResult {
  if (!(knowledgeBase instanceof AgentKnowledgeBase) || !input ||
      !/^[A-Za-z0-9_-]{1,32}$/.test(input.skillId) ||
      (input.status !== 'succeeded' && input.status !== 'failed') ||
      (input.replayed !== undefined && typeof input.replayed !== 'boolean') ||
      (input.now !== undefined && !Number.isFinite(input.now))) {
    return { ok: false, error: 'INVALID_VERIFIED_SKILL_OUTCOME' };
  }
  if (input.replayed) return { ok: true, recorded: false };

  if (input.status === 'succeeded') {
    if (typeof input.artifactSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(input.artifactSha256)) {
      return { ok: false, error: 'VERIFIED_SKILL_SUCCESS_REQUIRES_SHA256' };
    }
  } else if (typeof input.errorCode !== 'string' ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(input.errorCode)) {
    return { ok: false, error: 'VERIFIED_SKILL_FAILURE_REQUIRES_ERROR_CODE' };
  }

  const saved = knowledgeBase.recordSkillOutcome(
    input.skillId,
    input.status === 'succeeded',
    input.now ?? Date.now(),
  );
  return saved.ok
    ? { ok: true, recorded: true, value: saved.value }
    : { ok: false, error: saved.error };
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
  // --- Genre Playbooks for Local AI Generation ---
  {
    id: 'genre-fighting-mugen-core',
    kind: 'pattern',
    title: 'Fighting / MUGEN Frame Data & CLSN Boxes',
    content: '1v1 side-view fighters separate pushbox (non-overlapping bodies), CLSN2 hurtbox (vulnerable area), and CLSN1 hitbox (active strike window). Every move defines startup, active, and recovery frames, hitstun, blockstun, chip damage (10-15% on guard), pushback, and hitstop freeze (3-10 frames) so impacts feel crisp.',
    tags: ['genre', 'fighting', 'mugen', 'clsn', 'hitbox', 'frame-data'],
  },
  {
    id: 'genre-fighting-combo-super',
    kind: 'pattern',
    title: 'Fighting Combo Scaling, Cancels & Super Meter',
    content: 'Allow Light -> Heavy -> Special -> Super cancels on hit confirmation. Apply linear combo damage scaling (floor 45%) to prevent infinite 1-touch KOs. Reward aggression and defense with 0..100 EX/Super gauge, trigger brief super-flash pause on activation, and track best-of-3 rounds with a 99s timer.',
    tags: ['genre', 'fighting', 'combo', 'super', 'cancel', 'rounds'],
  },
  {
    id: 'genre-fighting-ai-opponent',
    kind: 'pattern',
    title: 'Reactive Fighting AI Spacing & Defense',
    content: 'Build non-unfair rival fighters around distance bands: zone with projectiles beyond 190px, poke with heavies/jumps at mid-range (86-190px), mix light/heavy/guard up close (<86px), and block incoming attacks probabilistically (~40%) so players can open guards via timing and throws/specials.',
    tags: ['genre', 'fighting', 'ai', 'opponent', 'guard', 'spacing'],
  },
  {
    id: 'genre-racing-circuit-physics',
    kind: 'pattern',
    title: 'Arcade Racing Track, Drift & Mini-Turbo Physics',
    content: 'Represent closed circuits as ordered waypoint loops with track half-width. Blend car velocity toward facing angle by grip (high grip on asphalt ~8.5, low lateral grip in drift ~3.2, sluggish off-track speed 0.6x). Charging drift during turns releases a mini-turbo burst and builds nitro reserve.',
    tags: ['genre', 'racing', 'drift', 'turbo', 'physics', 'track'],
  },
  {
    id: 'genre-racing-laps-ai',
    kind: 'pattern',
    title: 'Racing Checkpoints, Lap Validation & Rival AI',
    content: 'Validate sequential waypoint checkpoints before incrementing laps so drivers cannot reverse across the finish arch to cheat. Compute race rank (1st..N) from lap*waypointCount + checkpoint - normalized distance. Guide AI rivals with lane offsets, steering wrap-angle checks, corner drifting, and straightaway nitro.',
    tags: ['genre', 'racing', 'lap', 'checkpoint', 'ai', 'ranking'],
  },
  {
    id: 'genre-arcade-shooter',
    kind: 'pattern',
    title: 'Arcade Shooter Waves, Pools & Auto-Fire Feel',
    content: 'Bound player bullets (<=40) and active enemies (<=18) in fixed pools for smooth mobile framerate. Combine crisp drag/pointer-follow or A/D steering with reliable auto-fire, escalating wave speeds, spread-shot upgrades at score milestones, telegraphing hit flashes, and boss waves.',
    tags: ['genre', 'shooter', 'bullet', 'waves', 'pool', 'mobile'],
  },
  {
    id: 'genre-puzzle-match3',
    kind: 'pattern',
    title: 'Puzzle Match-3 Cascade & Solvability Rules',
    content: 'Validate swaps strictly between orthogonally adjacent cells and revert swaps that form zero matches of >=3. Loop clear -> gravity collapse -> refill until stable with a bounded cascade guard (<=16 passes). Escalate audio pitch on successive chain combos and display remaining moves clearly.',
    tags: ['genre', 'puzzle', 'match3', 'cascade', 'combo', 'grid'],
  },
  {
    id: 'genre-rhythm-timing',
    kind: 'pattern',
    title: 'Rhythm Game Beat Windows & Audio Sync',
    content: 'Drive falling note travel from monotonic song time rather than frame counters to stay drift-free. Grade taps with symmetric timing windows (Perfect <=45ms, Great <=90ms, Good <=135ms) and pair every hit with instant tactile flash, combo multiplier, and subtle lane pulse.',
    tags: ['genre', 'rhythm', 'music', 'beat', 'timing', 'sync'],
  },
  {
    id: 'genre-tower-defense',
    kind: 'pattern',
    title: 'Tower Defense Pathing, Waves & Economy',
    content: 'Separate buildable tower slots from enemy waypoint paths with clear sightlines. Balance escalating wave HP/speed curves against deterministic gold rewards and range/DPS preview rings before placement. Ensure every wave terminates cleanly with victory or base-core loss state.',
    tags: ['genre', 'tower-defense', 'waves', 'economy', 'pathing'],
  },
  {
    id: 'genre-stealth-vision',
    kind: 'pattern',
    title: 'Stealth Vision Cones & Alert States',
    content: 'Model guards with explicit Patrol -> Suspicious -> Alert -> Search FSM states. Project readable forward vision cones clipped against wall obstacles via bounded DDA raycasts. Give players shadow cover, crouch speed reduction, and a brief recovery window before full detection.',
    tags: ['genre', 'stealth', 'vision', 'fsm', 'raycast'],
  },
  {
    id: 'genre-platformer-feel',
    kind: 'pattern',
    title: 'Platformer Coyote Time, Jump Buffer & Arcs',
    content: 'Pair tight horizontal acceleration with 100-120ms coyote time after leaving a ledge and 100ms jump input buffering before landing. One-way platform resolution checks previous frame foot height so rising jumps never snag inside upper ledges.',
    tags: ['genre', 'platformer', 'coyote-time', 'jump', 'controls'],
  },
  {
    id: 'genre-action-rpg-loop',
    kind: 'pattern',
    title: 'Action RPG Quests, Telegraphs & Companion Loop',
    content: 'Combine snappy melee dash-slash combat, unmistakable enemy windup telegraphs, shard/loot pickups, and concise 3-chapter quest beats. Support optional local AI companion support roles (scout, decoy bell, stun link, healer) without blocking frame ticks on cloud calls.',
    tags: ['genre', 'rpg', 'quest', 'companion', 'telegraph'],
  },
  // --- Cross-Domain Asset Libraries & Craft Skills ---
  {
    id: 'asset-hud-archetypes',
    kind: 'reference',
    title: 'HUD Style Archetypes & Mobile Safe Areas',
    content: 'Diversify HUD presentation across 8 distinct themes: arcade_vs_bars (slanted HP + super meter), racing_tach_deck (speed/lap/rank telemetry), minimal_diegetic (floating pips), parchment_tome (gold filigree), cyber_hologram (scanline brackets), retro_pixel_bar (stepped 16-bit bevel), ink_brush_scroll, and geometric_flat_pills. Keep all touch controls >=44x44px inside 390px viewport width.',
    tags: ['asset', 'hud', 'ui', 'mobile', 'diversification'],
  },
  {
    id: 'asset-movement-grammars',
    kind: 'reference',
    title: 'Movement Feel & Locomotion Presets',
    content: 'Tune game feel through 6 canonical movement profiles: crisp_arcade (tight stop-start), snappy_dash_cancel (fast burst cancels), floaty_aerial (lofted jump arcs), heavy_momentum (weighted knockback), drift_traction (elastic lateral slide + turbo exit), and tactical_step (deliberate spacing).',
    tags: ['asset', 'movement', 'locomotion', 'physics', 'feel'],
  },
  {
    id: 'asset-physics-presets',
    kind: 'reference',
    title: 'Physics Presets & Collision Stability',
    content: 'Use finite-number validation before applying impulses or positions. Combine Default, Bouncy, Slippery, Heavy, and Ghost presets with AABB/circle/capsule shapes. Separate overlapping dynamic bodies cleanly and clamp dt <=0.05s to stop tunneling on low-end mobile frames.',
    tags: ['asset', 'physics', 'collision', 'aabb', 'capsule'],
  },
  {
    id: 'asset-scene-composition',
    kind: 'reference',
    title: 'Scene Composition & Atmospheric Depth',
    content: 'Build readable figure-ground separation with 3-tier depth: sky gradient + silhouette motif (mountain ridges, pagoda skyline, cyber megacity, floating isles, monoliths, ocean horizon), mid-ground weather/particles (golden motes, monsoon rain, embers, petals, aurora, prism shards), and crisp high-contrast foreground actors.',
    tags: ['asset', 'scene', 'composition', 'parallax', 'weather'],
  },
  {
    id: 'asset-level-layouts',
    kind: 'reference',
    title: 'Six Canonical Level Layout Topologies',
    content: 'Diversify spatial flow even on repeated identical prompts using terrace_ascent (climbing ledges), arena_ring (central boss court), island_archipelago (wide sky gaps), corridor_gauntlet (kinetic horizontal lane), vertical_sanctum (zig-zag climb), and split_bridge (risk-reward upper vs lower paths).',
    tags: ['asset', 'scene', 'layout', 'level-design', 'topology'],
  },
  {
    id: 'asset-image-sprite-craft',
    kind: 'reference',
    title: 'Image & Sprite Synthesis Craft Rules',
    content: 'Preserve prompt-locked colors, gear, and dimensions strictly. Build multi-part silhouettes (head, shoulders, flowing scarf/cape, weapon/catalyst, contact shadow, directional rim highlight) rather than flat shapes. Match pixel-grid rendering strictly to pixel/retro styles and continuous smooth shading to anime/watercolor/vector/PBR styles.',
    tags: ['asset', 'image', 'sprite', 'silhouette', 'art-style'],
  },
  {
    id: 'asset-video-choreography',
    kind: 'reference',
    title: 'Offline Video Animator Choreography',
    content: 'Offline animated clips diversify across 8 color palettes, 6 camera choreographies (pan, dolly, orbit, push-in, crane, parallax glide), 6 backdrop motifs, 6 weather particle systems, and 4 framing styles. Keep Canvas2D/WebM capture bounded in resolution and frame count for mobile RAM safety.',
    tags: ['asset', 'video', 'animation', 'camera', 'webm'],
  },
  {
    id: 'asset-audio-synthesis',
    kind: 'reference',
    title: 'Procedural Audio Scales, Grooves & Echo',
    content: 'Synthesize distinct soundtracks offline across 10 scales/modes (including Nusantara Pelog, Hirajoshi, Dorian, Phrygian, Lydian, Mixolydian, Harmonic Minor), 8 chord progressions, 6 grooves (soft, taiko, electronic, breakbeat, waltz_shaker, gam_bell), 5 bass/arp styles, chorus detune, and ~115ms feedback delay. Explicit prompt BPM/key/timbre always overrides diversification.',
    tags: ['asset', 'audio', 'music', 'synth', 'scales', 'webaudio'],
  },
  {
    id: 'asset-audio-genre-sfx',
    kind: 'reference',
    title: 'Genre-Specific Foley & SFX Design',
    content: 'Pair visual actions with distinct synthesized envelopes: fighting uses crisp noise transients + low sawtooth punch for hits, high square clack for guards, rising sweep for specials/super; racing uses pitch-scaled drift noise, turbo chime, boost whoosh, and lap arpeggio; puzzle uses ascending harmonic chimes per cascade step.',
    tags: ['asset', 'audio', 'sfx', 'foley', 'fighting', 'racing'],
  },
  {
    id: 'asset-data-packaging',
    kind: 'reference',
    title: 'Data Assets, GLB 2.0 & Standalone HTML5 Bundles',
    content: 'Every synthesized reference emits real inspectable bytes: vector SVG sprites/backdrops/tiles, validated multi-part binary glTF 2.0 (.glb) passing preflight, RIFF PCM .wav audio, and strict-CSP zero-dependency HTML5 games under 140 KB ready for iframe sandbox or standalone offline download.',
    tags: ['asset', 'data', 'glb', 'svg', 'wav', 'html5'],
  },
  {
    id: 'skill-diversification-orthogonal',
    kind: 'skill-note',
    title: 'Orthogonal Cycle-Seeded Diversification',
    content: 'When regenerating from the exact same prompt, use SplitMix32-shuffled Fisher-Yates cycle permutation (pickOrthogonalCycle) across independent axes (lens, mechanic, biome, silhouette, triad, layout, HUD, movement, weather, audio) so consecutive runs explore every option without back-to-back repeats while keeping variationSalt=0 bit-exact deterministic.',
    tags: ['skill', 'diversification', 'prng', 'determinism', 'ai-local'],
  },
  {
    id: 'skill-prompt-boundary-lock',
    kind: 'skill-note',
    title: 'Prompt Boundary & Negation Preservation',
    content: 'Always extract and lock explicit user constraints first: dimension (2D/2.5D/3D), genre, art style, positive color locks (skipping negated clauses like tanpa merah / no red), gear/roles, BPM/key, language (Indonesian vs English), and offline flags. Diversify only unlocked creative axes.',
    tags: ['skill', 'prompt', 'negation', 'constraints', 'ai-local'],
  },
  {
    id: 'skill-offline-security-csp',
    kind: 'skill-note',
    title: 'Generated Game Sandbox CSP & Safety Gate',
    content: 'Every generated HTML5 game must pass validateGeneratedGameHtml and injectSandboxCspAndHardening: default-src none, inline script/style only, connect-src none, zero external CDNs/URLs, zero localStorage/fetch/XHR/eval/alert/window.parent calls, and safe JSON escaping inside script blocks.',
    tags: ['skill', 'security', 'csp', 'sandbox', 'validation'],
  },
  {
    id: 'skill-mobile-perf-budget',
    kind: 'skill-note',
    title: 'Low-End Mobile Portrait & Thermal Discipline',
    content: 'Cap canvas DPR <=2 (<=1.25 on low-end heuristics), clamp dt <=0.05s, avoid per-particle shadowBlur and heavy CSS backdrop-filter, bound entity/particle pools, prevent horizontal overflow at 390px width, and include pause/restart/mute + visibility handling.',
    tags: ['skill', 'mobile', 'performance', 'portrait', 'thermal'],
  },
  {
    id: 'skill-genre-dispatch-pipeline',
    kind: 'skill-note',
    title: 'Local Genre Dispatch & Fallback Architecture',
    content: 'Classify prompt intent via inferGenreFromPrompt (Indonesian + English) before choosing blueprint prefabs, HUD templates, audio palettes, and simulation kernels. Fighting prompts launch the MUGEN-style 1v1 engine, racing prompts launch the circuit drift racer, shooter/puzzle/platformer launch their native engines — both online and 100% offline.',
    tags: ['skill', 'genre', 'dispatch', 'offline', 'ai-local'],
  },
  {
    id: 'skill-agent-memory-hygiene',
    kind: 'skill-note',
    title: 'Bounded Agent Memory & Skill Outcome Tracking',
    content: 'Keep local agent memory bounded (<=256 entries, <=256KB total, <=8KB/entry), verify tags/confidence/provenance URLs on insert, evict oldest entries under budget pressure, and record skill success rates via EMA (0.8 prior + 0.2 observation) without risking unbounded growth.',
    tags: ['skill', 'memory', 'bounds', 'ema', 'ai-local'],
  },
  {
    id: 'media-nonpixel-illustration-18',
    kind: 'reference',
    title: '18-Style Non-Pixel Procedural Illustration Engine',
    content: 'proceduralIllustrationEngine renders continuous high-res artwork across oil impasto, watercolor wet-on-wet, anime cel, sumi-e ink wash, comic halftone, flat vector, cyberpunk neon rain, clay diorama, dark gothic, isometric arch, synthwave grid, stained glass, low-poly facet, PBR atmospheric, charcoal sketch, gouache storybook, and hologram wireframe — covering nature, architecture, vehicle, creature, weapon, character, and abstract subjects.',
    tags: ['image', 'illustration', 'non-pixel', 'art-style', 'ai-local'],
  },
  {
    id: 'audio-multisection-synth-14',
    kind: 'reference',
    title: '14-Timbre Multi-Section Offline Music Synthesizer',
    content: 'offlineMusicSynth delivers 16 scales (incl. Pelog, Slendro, Hijaz, Blues, Hirajoshi, Dorian, Phrygian, Lydian, Locrian), 14 timbres (flute, marimba, pluck, brass, synth, pad, electric_piano, supersaw, acid_303, gamelan, strings, organ, choir, guitar_dist), 12 drum grooves with automatic bar-end fills and crash cymbals, 8 bass styles, 7 song forms, swing, sidechain pumping, counter-melody, resonant LPF sweep, and dual-tap echo/reverb.',
    tags: ['audio', 'music', 'synthesis', 'gamelan', 'ai-local'],
  },
  {
    id: 'tile-materials-14',
    kind: 'reference',
    title: '14 Seamless Procedural PBR Tile Material Families',
    content: 'studioImagePipeline supports seamless tileable surface materials across stone, moss_jungle, sand_dune, snow_ice, lava_magma, water_ripple, wood_planks, brick_wall, neon_circuit, hex_scifi, tatami_mat, marble_vein, metal_plate, and cobblestone with normal relief, AO cavities, and directional shading.',
    tags: ['tile', 'texture', 'pbr', 'material', 'asset'],
  },
  {
    id: 'genre-rhythm-td-stealth-tactics',
    kind: 'pattern',
    title: 'Expanded Offline Playable Genre Engines (All Core Genres)',
    content: 'offlineGenreGameGenerator natively emits strict-CSP zero-dependency HTML5 games for fighting (MUGEN 1v1), racing (circuit drift), arcade_shooter, puzzle (match-3), rhythm (4-lane BPM note highway), tower_defense (buildable turrets & wave pathing), stealth (vision cones & extraction), tactical_isometric (turn-based grid skirmish), and platformer/action_rpg.',
    tags: ['genre', 'rhythm', 'tower-defense', 'stealth', 'tactical'],
  },
  {
    id: 'mesh-3d-families',
    kind: 'reference',
    title: 'Procedural 3D Mesh Families & GLB 2.0 Preflight',
    content: 'Support multi-part low-poly and PBR-lite 3D assets (humanoid rigs, racing vehicles, mythic blades/relics, crystal shrines, terrain islands, trees, buildings, shields, stage lanterns) validated through gltfPreflight with bounded triangle budgets (<=44k tris/frame on low-end mobile).',
    tags: ['3d', 'mesh', 'glb', 'rig', 'mobile'],
  },
  {
    id: 'skill-nonrepeating-entropy',
    kind: 'skill-note',
    title: 'CSPRNG Non-Repeating Entropy vs Seeded Determinism',
    content: 'Interactive Generate actions call allocateNonRepeatingEntropy(scope) backed by crypto.getRandomValues + monotonic counter + 64-entry anti-repeat ring buffer so every run yields fresh uniqueness (no stuck seed 2026). Pure functions preserve 100% reproducibility whenever callers pass an explicit seed or variationSalt.',
    tags: ['skill', 'entropy', 'randomness', 'determinism', 'ai-local'],
  },
  {
    id: 'scene-all-biomes-catalog',
    kind: 'reference',
    title: 'Expanded 10-Biome Scene & Atmospheric Catalog',
    content: 'Unified scene composition covers mountain sunset, misty forest/bamboo, ocean coast, volcanic lava, desert dunes, arctic snow/aurora, cosmic nebula, underwater coral reef, floating sky islands, and cyberpunk neon megacity with matched lighting, clouds/stars, reflections, and particles.',
    tags: ['scene', 'biome', 'atmosphere', 'lighting', 'ai-local'],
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

export function loadLocalAgentKnowledgeBase(
  storage: KnowledgeSnapshotStorage | undefined,
  key = AGENT_KNOWLEDGE_STORAGE_KEY,
): LocalKnowledgeLoadResult {
  const curated = createSeededAgentKnowledgeBase();
  if (!storage) return { knowledgeBase: curated, status: 'unavailable', loadedEntries: 0 };
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return { knowledgeBase: curated, status: 'unavailable', loadedEntries: 0, error: 'KNOWLEDGE_STORAGE_READ_FAILED' };
  }
  if (!raw) return { knowledgeBase: curated, status: 'empty', loadedEntries: 0 };
  if (raw.length > DEFAULTS.maxBytes) {
    return { knowledgeBase: curated, status: 'invalid', loadedEntries: 0, error: 'KNOWLEDGE_SNAPSHOT_LIMIT' };
  }
  const persisted = new AgentKnowledgeBase();
  const imported = persisted.importSnapshot(raw);
  if (!imported.ok) {
    return { knowledgeBase: curated, status: 'invalid', loadedEntries: 0, error: imported.error };
  }
  const merged = new AgentKnowledgeBase();
  for (const entry of persisted.listEntries()) merged.add(entry);
  // Current curated knowledge wins when a newer release updates a seeded entry.
  for (const entry of curated.listEntries()) merged.add(entry);
  return { knowledgeBase: merged, status: 'loaded', loadedEntries: imported.value };
}

export function saveLocalAgentKnowledgeSnapshot(
  knowledgeBase: AgentKnowledgeBase,
  storage: KnowledgeSnapshotStorage | undefined,
  key = AGENT_KNOWLEDGE_STORAGE_KEY,
): KnowledgeResult<number> {
  if (!storage) return { ok: false, error: 'KNOWLEDGE_STORAGE_UNAVAILABLE' };
  const raw = knowledgeBase.exportSnapshot();
  if (raw.length > DEFAULTS.maxBytes || knowledgeBase.bytes > DEFAULTS.maxBytes) {
    return { ok: false, error: 'KNOWLEDGE_SNAPSHOT_LIMIT' };
  }
  try {
    storage.setItem(key, raw);
    return { ok: true, value: raw.length };
  } catch {
    return { ok: false, error: 'KNOWLEDGE_STORAGE_WRITE_FAILED' };
  }
}
