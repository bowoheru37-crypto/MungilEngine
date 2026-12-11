/**
 * Mungil Diagnostics & Observability Engine (MDOE).
 *
 * Portable, bounded diagnostics core. Platform adapters supply hardware/runtime
 * samples; this module never probes devices, uploads data, or captures user payloads.
 */

export type DiagnosticSeverity = 'debug' | 'info' | 'warning' | 'error' | 'fatal';
export type DiagnosticCategory =
  | 'runtime' | 'hardware' | 'performance' | 'memory' | 'network'
  | 'security' | 'storage' | 'compiler' | 'render' | 'audio' | 'asset'
  | 'lifecycle' | 'integration' | 'unknown';

export type DiagnosticValue = string | number | boolean | null;
export type DiagnosticFields = Readonly<Record<string, DiagnosticValue>>;

export interface DiagnosticEvent {
  readonly sequence: number;
  readonly timestamp: number;
  readonly severity: DiagnosticSeverity;
  readonly category: DiagnosticCategory;
  readonly code: string;
  readonly message: string;
  readonly durationMs?: number;
  readonly correlationId?: string;
  readonly fields: DiagnosticFields;
}

export interface HardwareCapabilities {
  readonly platform: string;
  readonly architecture?: string;
  readonly logicalCpuCount?: number;
  readonly deviceMemoryGiB?: number;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly pixelRatio?: number;
  readonly gpuRenderer?: string;
  readonly webglVersion?: string;
  readonly wasm?: boolean;
  readonly sharedArrayBuffer?: boolean;
  readonly lowMemoryHint?: boolean;
  readonly source: 'platform-adapter' | 'browser-hints' | 'unknown';
  readonly sampledAt: number;
}

export interface DiagnosticOptions {
  readonly capacity?: number;
  readonly maxMessageLength?: number;
  readonly maxFields?: number;
  readonly maxCounters?: number;
  readonly enabled?: boolean;
  readonly clock?: () => number;
  readonly onEvent?: (event: DiagnosticEvent) => void;
}

export interface DiagnosticQueryFilter {
  readonly severity?: DiagnosticSeverity | 'all';
  readonly category?: DiagnosticCategory | 'all';
  readonly search?: string;
  readonly limit?: number;
}

export type DiagnosticConflictKind =
  | 'repeated_error'
  | 'audio_contention'
  | 'asset_conflict'
  | 'performance_drop'
  | 'compiler_trap'
  | 'security_rejection';

export interface DiagnosticConflict {
  readonly id: string;
  readonly kind: DiagnosticConflictKind;
  readonly severity: DiagnosticSeverity;
  readonly category: DiagnosticCategory;
  readonly count: number;
  readonly title: string;
  readonly detail: string;
  readonly lastTimestamp: number;
}

export interface DiagnosticConflictReport {
  readonly totalAnalyzed: number;
  readonly errorAndFatalCount: number;
  readonly warningCount: number;
  readonly conflicts: readonly DiagnosticConflict[];
}

export interface DiagnosticSnapshot {
  readonly schemaVersion: 1;
  readonly enabled: boolean;
  readonly droppedEvents: number;
  readonly totalEvents: number;
  readonly events: readonly DiagnosticEvent[];
  readonly counters: Readonly<Record<string, number>>;
  readonly hardware?: HardwareCapabilities;
}

const SENSITIVE_KEY = /(?:authorization|cookie|password|passwd|secret|token|api.?key|credential|prompt|payload|email|phone|address|ssid|bssid|serial|android.?id|advertising.?id|user.?id)/i;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_.:-]{0,63}$/;
const CATEGORY_SET = new Set<DiagnosticCategory>([
  'runtime', 'hardware', 'performance', 'memory', 'network', 'security',
  'storage', 'compiler', 'render', 'audio', 'asset', 'lifecycle', 'integration', 'unknown',
]);
const SEVERITY_LIST: readonly DiagnosticSeverity[] = ['debug', 'info', 'warning', 'error', 'fatal'];

export function sanitizeDiagnosticText(raw: unknown, maxLength = 240): string {
  const limit = Math.max(16, Math.min(512, Math.floor(maxLength)));
  if (typeof raw !== 'string') return 'diagnostic.invalid_message'.slice(0, limit);
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted-url]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[redacted-key]');
  return cleaned.slice(0, limit);
}

function boundedNumber(value: number, min: number, max: number): number | undefined {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : undefined;
}

function sanitizeFields(fields: DiagnosticFields | undefined, maxFields: number): DiagnosticFields {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return Object.freeze({});
  const clean: Record<string, DiagnosticValue> = Object.create(null) as Record<string, DiagnosticValue>;
  try {
    const prototype = Object.getPrototypeOf(fields);
    if (prototype !== Object.prototype && prototype !== null) return Object.freeze(clean);
    const descriptors = Object.getOwnPropertyDescriptors(fields);
    let count = 0;
    for (const rawKey of Reflect.ownKeys(descriptors)) {
      if (count >= maxFields) break;
      if (typeof rawKey !== 'string') continue;
      const descriptor = descriptors[rawKey];
      if (!descriptor?.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
      const key = rawKey.slice(0, 48);
      if (!key || SENSITIVE_KEY.test(key)) continue;
      const rawValue: unknown = descriptor.value;
      if (typeof rawValue === 'string') clean[key] = sanitizeDiagnosticText(rawValue, 160);
      else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) clean[key] = rawValue;
      else if (typeof rawValue === 'boolean' || rawValue === null) clean[key] = rawValue;
      else continue;
      count += 1;
    }
  } catch {
    return Object.freeze(Object.create(null) as Record<string, DiagnosticValue>);
  }
  return Object.freeze(clean);
}

export function normalizeDiagnosticEventInput(
  input: {
    sequence?: number;
    timestamp?: number;
    severity: DiagnosticSeverity;
    category: DiagnosticCategory;
    code: string;
    message: string;
    durationMs?: number;
    correlationId?: string;
    fields?: DiagnosticFields;
  },
  opts: { maxMessageLength?: number; maxFields?: number; fallbackTimestamp?: number } = {},
): DiagnosticEvent {
  const maxMsg = Math.floor(boundedNumber(opts.maxMessageLength ?? 240, 32, 512) ?? 240);
  const maxFields = Math.floor(boundedNumber(opts.maxFields ?? 16, 0, 32) ?? 16);
  const code = typeof input.code === 'string' && CODE_PATTERN.test(input.code) ? input.code : 'DIAG_INVALID_CODE';
  const category = CATEGORY_SET.has(input.category) ? input.category : 'unknown';
  const timestamp = boundedNumber(input.timestamp ?? opts.fallbackTimestamp ?? Date.now(), 0, Number.MAX_SAFE_INTEGER) ?? 0;
  const durationMs = input.durationMs === undefined ? undefined : boundedNumber(input.durationMs, 0, 86_400_000);
  const correlationId = typeof input.correlationId === 'string'
    ? input.correlationId.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 64)
    : undefined;
  const sequence = typeof input.sequence === 'number' && Number.isSafeInteger(input.sequence) && input.sequence >= 1
    ? input.sequence
    : 1;
  return Object.freeze({
    sequence,
    timestamp,
    severity: SEVERITY_LIST.includes(input.severity) ? input.severity : 'warning',
    category,
    code,
    message: sanitizeDiagnosticText(input.message, maxMsg),
    ...(durationMs === undefined ? {} : { durationMs }),
    ...(correlationId ? { correlationId } : {}),
    fields: sanitizeFields(input.fields, maxFields),
  });
}

export function filterDiagnosticEvents(
  events: readonly DiagnosticEvent[],
  filter: DiagnosticQueryFilter = {},
): DiagnosticEvent[] {
  const sev = filter.severity && filter.severity !== 'all' ? filter.severity : null;
  const cat = filter.category && filter.category !== 'all' ? filter.category : null;
  const needle = typeof filter.search === 'string' ? filter.search.trim().toLowerCase() : '';
  const limit = typeof filter.limit === 'number' && Number.isFinite(filter.limit)
    ? Math.max(1, Math.min(2048, Math.floor(filter.limit)))
    : events.length;

  const matched: DiagnosticEvent[] = [];
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i]!;
    if (sev && ev.severity !== sev) continue;
    if (cat && ev.category !== cat) continue;
    if (needle) {
      const hay = `${ev.code} ${ev.category} ${ev.severity} ${ev.message} ${JSON.stringify(ev.fields)}`.toLowerCase();
      if (!hay.includes(needle)) continue;
    }
    matched.push(ev);
  }
  return matched.length > limit ? matched.slice(matched.length - limit) : matched;
}

export function analyzeDiagnosticConflicts(events: readonly DiagnosticEvent[]): DiagnosticConflictReport {
  let errorAndFatalCount = 0;
  let warningCount = 0;
  const byCode = new Map<string, { count: number; severity: DiagnosticSeverity; category: DiagnosticCategory; lastTs: number; lastMsg: string }>();
  let audioDropCount = 0;
  let audioDropLastTs = 0;
  let assetConflictCount = 0;
  let assetConflictLastTs = 0;
  let perfDropCount = 0;
  let perfDropLastTs = 0;
  let compilerTrapCount = 0;
  let compilerTrapLastTs = 0;
  let securityRejectCount = 0;
  let securityRejectLastTs = 0;

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i]!;
    if (ev.severity === 'error' || ev.severity === 'fatal') errorAndFatalCount += 1;
    else if (ev.severity === 'warning') warningCount += 1;

    if (ev.severity === 'warning' || ev.severity === 'error' || ev.severity === 'fatal') {
      const prev = byCode.get(ev.code);
      if (prev) {
        prev.count += 1;
        prev.lastTs = Math.max(prev.lastTs, ev.timestamp);
        if (ev.severity === 'fatal' || (ev.severity === 'error' && prev.severity === 'warning')) {
          prev.severity = ev.severity;
        }
        prev.lastMsg = ev.message;
      } else {
        byCode.set(ev.code, {
          count: 1,
          severity: ev.severity,
          category: ev.category,
          lastTs: ev.timestamp,
          lastMsg: ev.message,
        });
      }
    }

    if (ev.category === 'audio' && (ev.code.includes('VOICE_DROP') || ev.code.includes('DECODE') || ev.severity === 'error')) {
      audioDropCount += 1;
      audioDropLastTs = Math.max(audioDropLastTs, ev.timestamp);
    }
    if (ev.category === 'asset' && (ev.code.includes('CONFLICT') || ev.code.includes('EVICT') || ev.code.includes('BUDGET') || ev.severity === 'error')) {
      assetConflictCount += 1;
      assetConflictLastTs = Math.max(assetConflictLastTs, ev.timestamp);
    }
    if ((ev.category === 'performance' || ev.category === 'render' || ev.category === 'memory') && (ev.severity === 'warning' || ev.severity === 'error' || ev.severity === 'fatal')) {
      perfDropCount += 1;
      perfDropLastTs = Math.max(perfDropLastTs, ev.timestamp);
    }
    if (ev.category === 'compiler' && (ev.code.includes('TRAP') || ev.code.includes('FAILED') || ev.severity === 'error')) {
      compilerTrapCount += 1;
      compilerTrapLastTs = Math.max(compilerTrapLastTs, ev.timestamp);
    }
    if (ev.category === 'security' && (ev.severity === 'warning' || ev.severity === 'error' || ev.severity === 'fatal')) {
      securityRejectCount += 1;
      securityRejectLastTs = Math.max(securityRejectLastTs, ev.timestamp);
    }
  }

  const conflicts: DiagnosticConflict[] = [];
  if (audioDropCount > 0) {
    conflicts.push({
      id: 'conflict_audio_contention',
      kind: 'audio_contention',
      severity: audioDropCount >= 3 ? 'error' : 'warning',
      category: 'audio',
      count: audioDropCount,
      title: 'Audio voice contention or decode issue',
      detail: `${audioDropCount} audio voice-drop/decode diagnostic event(s) recorded.`,
      lastTimestamp: audioDropLastTs,
    });
  }
  if (assetConflictCount > 0) {
    conflicts.push({
      id: 'conflict_asset_budget',
      kind: 'asset_conflict',
      severity: assetConflictCount >= 3 ? 'error' : 'warning',
      category: 'asset',
      count: assetConflictCount,
      title: 'Asset slot collision or tier budget pressure',
      detail: `${assetConflictCount} asset conflict/eviction/budget event(s) recorded.`,
      lastTimestamp: assetConflictLastTs,
    });
  }
  if (perfDropCount > 0) {
    conflicts.push({
      id: 'conflict_perf_budget',
      kind: 'performance_drop',
      severity: perfDropCount >= 4 ? 'error' : 'warning',
      category: 'performance',
      count: perfDropCount,
      title: 'Frame pacing or device budget pressure',
      detail: `${perfDropCount} render/performance/memory warning or error event(s) detected.`,
      lastTimestamp: perfDropLastTs,
    });
  }
  if (compilerTrapCount > 0) {
    conflicts.push({
      id: 'conflict_compiler_trap',
      kind: 'compiler_trap',
      severity: 'error',
      category: 'compiler',
      count: compilerTrapCount,
      title: 'Mungil compiler / VM trap',
      detail: `${compilerTrapCount} compiler or register VM trap failure(s) recorded.`,
      lastTimestamp: compilerTrapLastTs,
    });
  }
  if (securityRejectCount > 0) {
    conflicts.push({
      id: 'conflict_security_reject',
      kind: 'security_rejection',
      severity: securityRejectCount >= 3 ? 'error' : 'warning',
      category: 'security',
      count: securityRejectCount,
      title: 'Security / authorization rejection',
      detail: `${securityRejectCount} security validation/origin/token event(s) recorded.`,
      lastTimestamp: securityRejectLastTs,
    });
  }

  for (const [code, entry] of byCode) {
    if (entry.count >= 3) {
      conflicts.push({
        id: `conflict_repeat_${code}`,
        kind: 'repeated_error',
        severity: entry.severity,
        category: entry.category,
        count: entry.count,
        title: `Recurring ${code}`,
        detail: `${entry.count} occurrences: ${entry.lastMsg}`,
        lastTimestamp: entry.lastTs,
      });
    }
  }

  conflicts.sort((a, b) => b.count - a.count || b.lastTimestamp - a.lastTimestamp);
  return Object.freeze({
    totalAnalyzed: events.length,
    errorAndFatalCount,
    warningCount,
    conflicts: Object.freeze(conflicts),
  });
}

export class MungilDiagnostics {
  private readonly ring: Array<DiagnosticEvent | undefined>;
  private readonly capacity: number;
  private readonly maxMessageLength: number;
  private readonly maxFields: number;
  private readonly maxCounters: number;
  private readonly clock: () => number;
  private readonly listeners = new Set<(event: DiagnosticEvent) => void>();
  private writeIndex = 0;
  private count = 0;
  private sequence = 0;
  private droppedEvents = 0;
  private totalEvents = 0;
  private enabled: boolean;
  private hardware?: HardwareCapabilities;
  private readonly counters = new Map<string, number>();

  constructor(options: DiagnosticOptions = {}) {
    this.capacity = Math.floor(boundedNumber(options.capacity ?? 256, 16, 4096) ?? 256);
    this.maxMessageLength = Math.floor(boundedNumber(options.maxMessageLength ?? 240, 32, 512) ?? 240);
    this.maxFields = Math.floor(boundedNumber(options.maxFields ?? 16, 0, 32) ?? 16);
    this.maxCounters = Math.floor(boundedNumber(options.maxCounters ?? 128, 0, 1024) ?? 128);
    this.clock = options.clock ?? (() => Date.now());
    this.enabled = options.enabled ?? true;
    this.ring = new Array(this.capacity);
    if (options.onEvent) this.listeners.add(options.onEvent);
  }

  setEnabled(enabled: boolean): void { this.enabled = enabled; }

  subscribe(listener: (event: DiagnosticEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  record(input: {
    severity: DiagnosticSeverity;
    category: DiagnosticCategory;
    code: string;
    message: string;
    durationMs?: number;
    correlationId?: string;
    fields?: DiagnosticFields;
  }): DiagnosticEvent | undefined {
    if (!this.enabled) return undefined;
    const event = normalizeDiagnosticEventInput(
      {
        ...input,
        sequence: ++this.sequence,
        timestamp: this.clock(),
      },
      { maxMessageLength: this.maxMessageLength, maxFields: this.maxFields },
    );
    if (this.count === this.capacity) this.droppedEvents += 1;
    else this.count += 1;
    this.ring[this.writeIndex] = event;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    this.totalEvents += 1;
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Diagnostics listeners must never break caller execution
      }
    }
    return event;
  }

  increment(name: string, amount = 1): void {
    if (!this.enabled || !/^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$/.test(name)) return;
    const existing = this.counters.get(name);
    if (existing === undefined && this.counters.size >= this.maxCounters) return;
    const safeAmount = boundedNumber(amount, 0, 1_000_000);
    if (safeAmount === undefined) return;
    this.counters.set(name, Math.min(Number.MAX_SAFE_INTEGER, (existing ?? 0) + safeAmount));
  }

  async measure<T>(
    category: DiagnosticCategory,
    code: string,
    operation: () => T | Promise<T>,
    correlationId?: string,
  ): Promise<T> {
    const started = this.clock();
    try {
      const result = await operation();
      this.record({ severity: 'debug', category, code, message: 'operation.completed', durationMs: this.clock() - started, correlationId });
      this.increment(category + '.success');
      return result;
    } catch (error) {
      this.record({
        severity: 'error', category, code: code + '.FAILED',
        message: error instanceof Error ? error.name : 'UnknownError',
        durationMs: this.clock() - started, correlationId,
      });
      this.increment(category + '.failure');
      throw error;
    }
  }

  updateHardwareCapabilities(capabilities: HardwareCapabilities): void {
    const cpu = boundedNumber(capabilities.logicalCpuCount ?? NaN, 1, 1024);
    const memory = boundedNumber(capabilities.deviceMemoryGiB ?? NaN, 0.25, 4096);
    this.hardware = Object.freeze({
      platform: String(capabilities.platform || 'unknown').slice(0, 48),
      ...(capabilities.architecture ? { architecture: capabilities.architecture.slice(0, 48) } : {}),
      ...(cpu === undefined ? {} : { logicalCpuCount: Math.floor(cpu) }),
      ...(memory === undefined ? {} : { deviceMemoryGiB: memory }),
      ...(boundedNumber(capabilities.screenWidth ?? NaN, 1, 100_000) === undefined ? {} : { screenWidth: Math.floor(capabilities.screenWidth!) }),
      ...(boundedNumber(capabilities.screenHeight ?? NaN, 1, 100_000) === undefined ? {} : { screenHeight: Math.floor(capabilities.screenHeight!) }),
      ...(boundedNumber(capabilities.pixelRatio ?? NaN, 0.1, 16) === undefined ? {} : { pixelRatio: capabilities.pixelRatio }),
      ...(capabilities.gpuRenderer ? { gpuRenderer: capabilities.gpuRenderer.slice(0, 80) } : {}),
      ...(capabilities.webglVersion ? { webglVersion: capabilities.webglVersion.slice(0, 24) } : {}),
      ...(capabilities.wasm === undefined ? {} : { wasm: capabilities.wasm }),
      ...(capabilities.sharedArrayBuffer === undefined ? {} : { sharedArrayBuffer: capabilities.sharedArrayBuffer }),
      ...(capabilities.lowMemoryHint === undefined ? {} : { lowMemoryHint: capabilities.lowMemoryHint }),
      source: capabilities.source,
      sampledAt: boundedNumber(capabilities.sampledAt, 0, Number.MAX_SAFE_INTEGER) ?? this.clock(),
    });
  }

  snapshot(): DiagnosticSnapshot {
    const events: DiagnosticEvent[] = [];
    const start = (this.writeIndex - this.count + this.capacity) % this.capacity;
    for (let i = 0; i < this.count; i += 1) {
      const event = this.ring[(start + i) % this.capacity];
      if (event) events.push(event);
    }
    return Object.freeze({
      schemaVersion: 1 as const,
      enabled: this.enabled,
      droppedEvents: this.droppedEvents,
      totalEvents: this.totalEvents,
      events: Object.freeze(events),
      counters: Object.freeze(Object.fromEntries(this.counters)),
      ...(this.hardware ? { hardware: this.hardware } : {}),
    });
  }

  getEvents(filter?: DiagnosticQueryFilter): readonly DiagnosticEvent[] {
    return filterDiagnosticEvents(this.snapshot().events, filter);
  }

  analyzeConflicts(): DiagnosticConflictReport {
    return analyzeDiagnosticConflicts(this.snapshot().events);
  }

  exportJson(): string { return JSON.stringify(this.snapshot()); }

  clear(): void {
    this.ring.fill(undefined);
    this.writeIndex = 0;
    this.count = 0;
    this.droppedEvents = 0;
    this.totalEvents = 0;
    this.counters.clear();
    this.hardware = undefined;
  }
}

/** Browser-only coarse capability hints; native adapters should provide richer verified data. */
export function detectBrowserCapabilities(): HardwareCapabilities {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const screenInfo = typeof screen === 'undefined' ? undefined : screen;
  const deviceMemory = nav && 'deviceMemory' in nav ? Number((nav as Navigator & { deviceMemory?: number }).deviceMemory) : undefined;
  return {
    platform: nav?.platform || 'unknown',
    ...(nav?.hardwareConcurrency ? { logicalCpuCount: nav.hardwareConcurrency } : {}),
    ...(deviceMemory && Number.isFinite(deviceMemory) ? { deviceMemoryGiB: deviceMemory } : {}),
    ...(screenInfo ? { screenWidth: screenInfo.width, screenHeight: screenInfo.height } : {}),
    ...(typeof devicePixelRatio === 'number' ? { pixelRatio: devicePixelRatio } : {}),
    wasm: typeof WebAssembly !== 'undefined',
    sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    source: nav ? 'browser-hints' : 'unknown',
    sampledAt: Date.now(),
  };
}
