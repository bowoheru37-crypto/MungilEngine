/**
 * Persistent Browser & Local-Fallback Diagnostic Log Storage.
 * Connects MungilDiagnostics directly to durable storage (IndexedDB -> localStorage -> bounded memory)
 * and optional authenticated backend NDJSON synchronization without blocking render frames.
 */

import {
  analyzeDiagnosticConflicts,
  detectBrowserCapabilities,
  filterDiagnosticEvents,
  MungilDiagnostics,
  normalizeDiagnosticEventInput,
  type DiagnosticCategory,
  type DiagnosticConflictReport,
  type DiagnosticEvent,
  type DiagnosticFields,
  type DiagnosticQueryFilter,
  type DiagnosticSeverity,
} from './mungilDiagnostics.ts';

export const DIAGNOSTICS_DB_NAME = 'mungil_diagnostics_logs';
export const DIAGNOSTICS_DB_VERSION = 1;
export const DIAGNOSTICS_STORE_NAME = 'events';
export const DIAGNOSTICS_LS_KEY = 'mungil_diagnostics_logs_v1';
export const MAX_PERSISTED_DIAGNOSTIC_EVENTS = 512;

export type PersistentLogBackendMode = 'indexeddb' | 'localstorage' | 'memory';

export interface PersistedDiagnosticRecord extends DiagnosticEvent {
  readonly source: 'client' | 'server';
  readonly storedAtIso: string;
}

export function serializeDiagnosticsJsonl(events: readonly DiagnosticEvent[]): string {
  return events.map((ev) => JSON.stringify(ev)).join('\n');
}

export function parseDiagnosticsJsonl(raw: string, maxLines = MAX_PERSISTED_DIAGNOSTIC_EVENTS): DiagnosticEvent[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const cap = Math.max(1, Math.min(2048, Math.floor(maxLines)));
  const lines = raw.split(/\r?\n/);
  const parsed: DiagnosticEvent[] = [];
  for (let i = 0; i < lines.length && parsed.length < cap; i += 1) {
    const line = lines[i]?.trim();
    if (!line || line.length > 8192) continue;
    try {
      const obj = JSON.parse(line) as unknown;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
      const proto = Object.getPrototypeOf(obj);
      if (proto !== Object.prototype && proto !== null) continue;
      const rawObj = obj as Record<string, unknown>;
      parsed.push(
        normalizeDiagnosticEventInput({
          sequence: typeof rawObj.sequence === 'number' ? rawObj.sequence : parsed.length + 1,
          timestamp: typeof rawObj.timestamp === 'number' ? rawObj.timestamp : Date.now(),
          severity: (rawObj.severity as DiagnosticSeverity) ?? 'info',
          category: (rawObj.category as DiagnosticCategory) ?? 'unknown',
          code: typeof rawObj.code === 'string' ? rawObj.code : 'LOG.RESTORED',
          message: typeof rawObj.message === 'string' ? rawObj.message : 'restored',
          durationMs: typeof rawObj.durationMs === 'number' ? rawObj.durationMs : undefined,
          correlationId: typeof rawObj.correlationId === 'string' ? rawObj.correlationId : undefined,
          fields: (rawObj.fields as DiagnosticFields | undefined) ?? undefined,
        }),
      );
    } catch {
      // Skip malformed line without failing entire log file
    }
  }
  return parsed;
}

function openLogsDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('INDEXEDDB_UNAVAILABLE'));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DIAGNOSTICS_DB_NAME, DIAGNOSTICS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DIAGNOSTICS_STORE_NAME)) {
        const store = db.createObjectStore(DIAGNOSTICS_STORE_NAME, { keyPath: 'storageId', autoIncrement: true });
        store.createIndex('timestamp', 'timestamp', { unique: false });
        store.createIndex('category', 'category', { unique: false });
        store.createIndex('severity', 'severity', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('DIAGNOSTICS_DB_OPEN_FAILED'));
    req.onblocked = () => reject(new Error('DIAGNOSTICS_DB_BLOCKED'));
  });
}

function readLocalStorageRecords(storageKey: string): PersistedDiagnosticRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const normalized: PersistedDiagnosticRecord[] = [];
    for (const item of arr.slice(-MAX_PERSISTED_DIAGNOSTIC_EVENTS)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const row = item as Record<string, unknown>;
      const ev = normalizeDiagnosticEventInput({
        sequence: typeof row.sequence === 'number' ? row.sequence : normalized.length + 1,
        timestamp: typeof row.timestamp === 'number' ? row.timestamp : Date.now(),
        severity: (row.severity as DiagnosticSeverity) ?? 'info',
        category: (row.category as DiagnosticCategory) ?? 'unknown',
        code: typeof row.code === 'string' ? row.code : 'LOG.RESTORED',
        message: typeof row.message === 'string' ? row.message : 'restored',
        durationMs: typeof row.durationMs === 'number' ? row.durationMs : undefined,
        correlationId: typeof row.correlationId === 'string' ? row.correlationId : undefined,
        fields: (row.fields as DiagnosticFields | undefined) ?? undefined,
      });
      normalized.push({
        ...ev,
        source: row.source === 'server' ? 'server' : 'client',
        storedAtIso: typeof row.storedAtIso === 'string' ? row.storedAtIso.slice(0, 40) : new Date(ev.timestamp).toISOString(),
      });
    }
    return normalized;
  } catch {
    return [];
  }
}

function writeLocalStorageRecords(storageKey: string, records: readonly PersistedDiagnosticRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const trimmed = records.slice(-MAX_PERSISTED_DIAGNOSTIC_EVENTS);
    localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // QuotaExceededError or private mode must not throw during telemetry writes
  }
}

export class PersistentBrowserLogStore {
  readonly maxEntries: number;
  readonly storageKey: string;
  private memoryBuffer: PersistedDiagnosticRecord[] = [];
  private backendMode: PersistentLogBackendMode = 'memory';
  private initialized = false;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(options: { maxEntries?: number; storageKey?: string } = {}) {
    this.maxEntries = Math.max(16, Math.min(2048, Math.floor(options.maxEntries ?? MAX_PERSISTED_DIAGNOSTIC_EVENTS)));
    this.storageKey = options.storageKey || DIAGNOSTICS_LS_KEY;
  }

  getBackendMode(): PersistentLogBackendMode {
    return this.backendMode;
  }

  async init(): Promise<PersistedDiagnosticRecord[]> {
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await openLogsDb();
        try {
          const records = await new Promise<PersistedDiagnosticRecord[]>((resolve, reject) => {
            const tx = db.transaction(DIAGNOSTICS_STORE_NAME, 'readonly');
            const req = tx.objectStore(DIAGNOSTICS_STORE_NAME).getAll();
            req.onsuccess = () => {
              const rows = Array.isArray(req.result) ? (req.result as PersistedDiagnosticRecord[]) : [];
              resolve(rows.slice(-this.maxEntries));
            };
            req.onerror = () => reject(req.error ?? new Error('DIAGNOSTICS_READ_FAILED'));
          });
          this.memoryBuffer = records.map((r) => ({
            ...normalizeDiagnosticEventInput(r),
            source: r.source === 'server' ? 'server' : 'client',
            storedAtIso: typeof r.storedAtIso === 'string' ? r.storedAtIso : new Date(r.timestamp).toISOString(),
          }));
          this.backendMode = 'indexeddb';
          this.initialized = true;
          return [...this.memoryBuffer];
        } finally {
          db.close();
        }
      } catch {
        // Fall through to localStorage fallback
      }
    }

    if (typeof localStorage !== 'undefined') {
      this.memoryBuffer = readLocalStorageRecords(this.storageKey).slice(-this.maxEntries);
      this.backendMode = 'localstorage';
      this.initialized = true;
      return [...this.memoryBuffer];
    }

    this.backendMode = 'memory';
    this.initialized = true;
    return [...this.memoryBuffer];
  }

  append(event: DiagnosticEvent, source: 'client' | 'server' = 'client'): Promise<void> {
    const normalized = normalizeDiagnosticEventInput(event);
    const record: PersistedDiagnosticRecord = {
      ...normalized,
      source,
      storedAtIso: new Date(normalized.timestamp).toISOString(),
    };

    this.memoryBuffer.push(record);
    if (this.memoryBuffer.length > this.maxEntries) {
      this.memoryBuffer.splice(0, this.memoryBuffer.length - this.maxEntries);
    }

    this.writeChain = this.writeChain.then(async () => {
      if (!this.initialized) {
        if (typeof indexedDB !== 'undefined') this.backendMode = 'indexeddb';
        else if (typeof localStorage !== 'undefined') this.backendMode = 'localstorage';
        this.initialized = true;
      }
      if (this.backendMode === 'indexeddb' && typeof indexedDB !== 'undefined') {
        try {
          const db = await openLogsDb();
          try {
            await new Promise<void>((resolve, reject) => {
              const tx = db.transaction(DIAGNOSTICS_STORE_NAME, 'readwrite');
              const store = tx.objectStore(DIAGNOSTICS_STORE_NAME);
              store.add(record);
              const countReq = store.count();
              countReq.onsuccess = () => {
                const excess = (countReq.result ?? 0) - this.maxEntries;
                if (excess > 0) {
                  let remaining = excess;
                  const cursorReq = store.openCursor();
                  cursorReq.onsuccess = () => {
                    const cursor = cursorReq.result;
                    if (!cursor || remaining <= 0) return;
                    cursor.delete();
                    remaining -= 1;
                    cursor.continue();
                  };
                }
              };
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error ?? new Error('DIAGNOSTICS_WRITE_FAILED'));
              tx.onabort = () => reject(tx.error ?? new Error('DIAGNOSTICS_WRITE_ABORTED'));
            });
            return;
          } finally {
            db.close();
          }
        } catch {
          // Degrade to localStorage fallback if IndexedDB rejects mid-session
          this.backendMode = typeof localStorage !== 'undefined' ? 'localstorage' : 'memory';
        }
      }

      if (this.backendMode === 'localstorage') {
        writeLocalStorageRecords(this.storageKey, this.memoryBuffer);
      }
    });

    return this.writeChain;
  }

  async list(filter?: DiagnosticQueryFilter): Promise<PersistedDiagnosticRecord[]> {
    await this.writeChain;
    if (!this.initialized) {
      await this.init();
    }
    const filtered = filterDiagnosticEvents(this.memoryBuffer, filter);
    return filtered as PersistedDiagnosticRecord[];
  }

  getCachedSnapshot(filter?: DiagnosticQueryFilter): PersistedDiagnosticRecord[] {
    return filterDiagnosticEvents(this.memoryBuffer, filter) as PersistedDiagnosticRecord[];
  }

  async flush(): Promise<void> {
    await this.writeChain;
  }

  async clear(): Promise<void> {
    this.memoryBuffer = [];
    this.writeChain = this.writeChain.then(async () => {
      if (this.backendMode === 'indexeddb' && typeof indexedDB !== 'undefined') {
        try {
          const db = await openLogsDb();
          try {
            await new Promise<void>((resolve, reject) => {
              const tx = db.transaction(DIAGNOSTICS_STORE_NAME, 'readwrite');
              tx.objectStore(DIAGNOSTICS_STORE_NAME).clear();
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error ?? new Error('DIAGNOSTICS_CLEAR_FAILED'));
            });
          } finally {
            db.close();
          }
        } catch {
          // ignore
        }
      }
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.removeItem(this.storageKey);
        } catch {
          // ignore
        }
      }
    });
    return this.writeChain;
  }
}

export const persistentLogStore = new PersistentBrowserLogStore();

export const mungilDiagnostics = new MungilDiagnostics({
  capacity: 512,
  onEvent: (event) => {
    void persistentLogStore.append(event, 'client');
  },
});

let browserInitStarted = false;

export async function initializePersistentDiagnostics(): Promise<PersistedDiagnosticRecord[]> {
  if (!browserInitStarted && typeof window !== 'undefined') {
    browserInitStarted = true;
    try {
      mungilDiagnostics.updateHardwareCapabilities(detectBrowserCapabilities());
    } catch {
      // ignore hardware probe failure
    }
  }
  return persistentLogStore.init();
}

export function getPersistentDiagnosticSummary(records: readonly DiagnosticEvent[]): DiagnosticConflictReport {
  return analyzeDiagnosticConflicts(records);
}

export async function syncDiagnosticEventsToServer(
  events: readonly DiagnosticEvent[],
  endpoint = '/api/diagnostics/logs',
): Promise<{ ok: boolean; accepted: number; error?: string }> {
  if (events.length === 0) return { ok: true, accepted: 0 };
  const payload = events.slice(-32).map((ev) => ({
    sequence: ev.sequence,
    timestamp: ev.timestamp,
    severity: ev.severity,
    category: ev.category,
    code: ev.code,
    message: ev.message,
    ...(ev.durationMs !== undefined ? { durationMs: ev.durationMs } : {}),
    ...(ev.correlationId ? { correlationId: ev.correlationId } : {}),
    fields: ev.fields,
  }));
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: payload }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({} as { error?: string }));
      return { ok: false, accepted: 0, error: errBody.error || `HTTP ${res.status}` };
    }
    const data = await res.json() as { accepted?: number };
    return { ok: true, accepted: typeof data.accepted === 'number' ? data.accepted : payload.length };
  } catch (err) {
    return { ok: false, accepted: 0, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function fetchServerDiagnosticLogs(
  filter: DiagnosticQueryFilter = {},
  endpoint = '/api/diagnostics/logs',
): Promise<{
  ok: boolean;
  events: PersistedDiagnosticRecord[];
  conflicts?: DiagnosticConflictReport;
  logFileName?: string;
  error?: string;
}> {
  try {
    const params = new URLSearchParams();
    if (filter.severity && filter.severity !== 'all') params.set('severity', filter.severity);
    if (filter.category && filter.category !== 'all') params.set('category', filter.category);
    if (filter.search?.trim()) params.set('search', filter.search.trim().slice(0, 64));
    if (filter.limit) params.set('limit', String(Math.max(1, Math.min(500, Math.floor(filter.limit)))));
    const qs = params.toString();
    const res = await fetch(qs ? `${endpoint}?${qs}` : endpoint, { method: 'GET' });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({} as { error?: string }));
      return { ok: false, events: [], error: errBody.error || `HTTP ${res.status}` };
    }
    const data = await res.json() as {
      events?: PersistedDiagnosticRecord[];
      conflicts?: DiagnosticConflictReport;
      logFileName?: string;
    };
    return {
      ok: true,
      events: Array.isArray(data.events) ? data.events : [],
      conflicts: data.conflicts,
      logFileName: data.logFileName,
    };
  } catch (err) {
    return { ok: false, events: [], error: err instanceof Error ? err.message : 'Network error' };
  }
}
