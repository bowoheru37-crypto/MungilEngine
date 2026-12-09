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
      if (typeof rawValue === 'string') clean[key] = rawValue.slice(0, 160);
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

export class MungilDiagnostics {
  private readonly ring: Array<DiagnosticEvent | undefined>;
  private readonly capacity: number;
  private readonly maxMessageLength: number;
  private readonly maxFields: number;
  private readonly maxCounters: number;
  private readonly clock: () => number;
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
  }

  setEnabled(enabled: boolean): void { this.enabled = enabled; }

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
    const code = typeof input.code === 'string' && CODE_PATTERN.test(input.code) ? input.code : 'DIAG_INVALID_CODE';
    const category = CATEGORY_SET.has(input.category) ? input.category : 'unknown';
    const timestamp = boundedNumber(this.clock(), 0, Number.MAX_SAFE_INTEGER) ?? 0;
    const durationMs = input.durationMs === undefined ? undefined : boundedNumber(input.durationMs, 0, 86_400_000);
    const correlationId = input.correlationId?.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 64);
    const event: DiagnosticEvent = Object.freeze({
      sequence: ++this.sequence,
      timestamp,
      severity: (['debug', 'info', 'warning', 'error', 'fatal'] as const).includes(input.severity) ? input.severity : 'warning',
      category,
      code,
      message: (typeof input.message === 'string' ? input.message : 'diagnostic.invalid_message').slice(0, this.maxMessageLength),
      ...(durationMs === undefined ? {} : { durationMs }),
      ...(correlationId ? { correlationId } : {}),
      fields: sanitizeFields(input.fields, this.maxFields),
    });
    if (this.count === this.capacity) this.droppedEvents += 1;
    else this.count += 1;
    this.ring[this.writeIndex] = event;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    this.totalEvents += 1;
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
