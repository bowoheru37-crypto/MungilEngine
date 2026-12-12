/**
 * Confined Rotating Server NDJSON Log Store (Node.js runtime).
 * Persists server & authorized client diagnostic logs directly to disk under a confined directory,
 * strictly guarding against path traversal, secret leaks, and unbounded disk growth.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeDiagnosticConflicts,
  filterDiagnosticEvents,
  normalizeDiagnosticEventInput,
  type DiagnosticCategory,
  type DiagnosticConflictReport,
  type DiagnosticEvent,
  type DiagnosticFields,
  type DiagnosticQueryFilter,
  type DiagnosticSeverity,
} from './mungilDiagnostics.ts';

export const DEFAULT_SERVER_LOG_FILENAME = 'mungil-diagnostics.ndjson';
export const DEFAULT_SERVER_ROTATED_FILENAME = 'mungil-diagnostics.1.ndjson';
export const DEFAULT_SERVER_LOG_MAX_BYTES = 512 * 1024;
export const DEFAULT_SERVER_LOG_MAX_MEMORY_RECORDS = 512;

export interface ServerStoredDiagnosticRecord extends DiagnosticEvent {
  readonly source: 'client' | 'server';
  readonly storedAtIso: string;
}

export interface ServerDiagnosticQueryResult {
  readonly events: readonly ServerStoredDiagnosticRecord[];
  readonly totalRetained: number;
  readonly conflicts: DiagnosticConflictReport;
  readonly logFileName: string;
  readonly fileBytes: number;
}

export function resolveConfinedLogPath(baseDir: string, fileName: string): string {
  const resolvedBase = path.resolve(baseDir);
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName === '.' || fileName === '..') {
    throw new RangeError('INVALID_LOG_FILENAME');
  }
  const target = path.resolve(resolvedBase, fileName);
  const boundaryPrefix = resolvedBase.endsWith(path.sep) ? resolvedBase : `${resolvedBase}${path.sep}`;
  if (!target.startsWith(boundaryPrefix)) {
    throw new RangeError('LOG_PATH_ESCAPES_CONFINED_DIR');
  }
  return target;
}

export class ServerDiagnosticLogStore {
  readonly baseDir: string;
  readonly activeFilePath: string;
  readonly archiveFilePath: string;
  readonly maxFileBytes: number;
  readonly maxMemoryRecords: number;
  private records: ServerStoredDiagnosticRecord[] = [];
  private sequenceCounter = 0;

  constructor(options: {
    baseDir?: string;
    fileName?: string;
    maxFileBytes?: number;
    maxMemoryRecords?: number;
  } = {}) {
    this.baseDir = path.resolve(options.baseDir ?? path.join(process.cwd(), 'logs'));
    const safeName = options.fileName ?? DEFAULT_SERVER_LOG_FILENAME;
    const archiveName = safeName === DEFAULT_SERVER_LOG_FILENAME
      ? DEFAULT_SERVER_ROTATED_FILENAME
      : `${safeName}.1`;
    this.activeFilePath = resolveConfinedLogPath(this.baseDir, safeName);
    this.archiveFilePath = resolveConfinedLogPath(this.baseDir, archiveName);
    this.maxFileBytes = Math.max(4096, Math.min(8 * 1024 * 1024, Math.floor(options.maxFileBytes ?? DEFAULT_SERVER_LOG_MAX_BYTES)));
    this.maxMemoryRecords = Math.max(32, Math.min(4096, Math.floor(options.maxMemoryRecords ?? DEFAULT_SERVER_LOG_MAX_MEMORY_RECORDS)));
    this.loadExistingFromDisk();
  }

  private ensureConfinedDir(): void {
    fs.mkdirSync(this.baseDir, { recursive: true, mode: 0o750 });
  }

  private loadExistingFromDisk(): void {
    try {
      if (!fs.existsSync(this.activeFilePath)) return;
      const stat = fs.lstatSync(this.activeFilePath);
      if (stat.isSymbolicLink() || !stat.isFile()) return;
      const raw = fs.readFileSync(this.activeFilePath, 'utf8');
      const lines = raw.split(/\r?\n/);
      const tail = lines.slice(-this.maxMemoryRecords);
      for (const line of tail) {
        if (!line.trim() || line.length > 8192) continue;
        try {
          const obj = JSON.parse(line) as unknown;
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
          const row = obj as Record<string, unknown>;
          const incomingSeq = typeof row.sequence === 'number' && Number.isSafeInteger(row.sequence) && row.sequence > this.sequenceCounter
            ? row.sequence
            : this.sequenceCounter + 1;
          const ev = normalizeDiagnosticEventInput({
            sequence: incomingSeq,
            timestamp: typeof row.timestamp === 'number' ? row.timestamp : Date.now(),
            severity: (row.severity as DiagnosticSeverity) ?? 'info',
            category: (row.category as DiagnosticCategory) ?? 'unknown',
            code: typeof row.code === 'string' ? row.code : 'SERVER.LOG',
            message: typeof row.message === 'string' ? row.message : 'restored',
            durationMs: typeof row.durationMs === 'number' ? row.durationMs : undefined,
            correlationId: typeof row.correlationId === 'string' ? row.correlationId : undefined,
            fields: (row.fields as DiagnosticFields | undefined) ?? undefined,
          });
          this.sequenceCounter = Math.max(this.sequenceCounter, ev.sequence);
          this.records.push({
            ...ev,
            source: row.source === 'client' ? 'client' : 'server',
            storedAtIso: typeof row.storedAtIso === 'string' ? row.storedAtIso.slice(0, 40) : new Date(ev.timestamp).toISOString(),
          });
        } catch {
          // Ignore corrupted NDJSON line
        }
      }
    } catch {
      // Non-fatal if filesystem is read-only (e.g. serverless ephemeral read-only layer)
    }
  }

  private rotateIfNeeded(incomingBytes: number): void {
    try {
      if (!fs.existsSync(this.activeFilePath)) return;
      const stat = fs.lstatSync(this.activeFilePath);
      if (stat.isSymbolicLink() || !stat.isFile()) return;
      if (stat.size + incomingBytes <= this.maxFileBytes) return;
      if (fs.existsSync(this.archiveFilePath)) {
        fs.unlinkSync(this.archiveFilePath);
      }
      fs.renameSync(this.activeFilePath, this.archiveFilePath);
    } catch {
      // Non-fatal in read-only runtimes
    }
  }

  append(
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
    source: 'client' | 'server' = 'server',
  ): ServerStoredDiagnosticRecord {
    const normalizedSource = source === 'client' ? 'client' : 'server';
    const nextSequence = normalizedSource === 'client'
      ? ++this.sequenceCounter
      : (typeof input.sequence === 'number' && Number.isSafeInteger(input.sequence) && input.sequence > this.sequenceCounter
          ? input.sequence
          : ++this.sequenceCounter);
    const mergedFields = normalizedSource === 'client' && typeof input.sequence === 'number' && Number.isSafeInteger(input.sequence) && input.sequence > 0
      ? { ...(input.fields ?? {}), clientSequence: input.sequence }
      : input.fields;
    const ev = normalizeDiagnosticEventInput({
      ...input,
      fields: mergedFields,
      sequence: nextSequence,
    });
    this.sequenceCounter = Math.max(this.sequenceCounter, ev.sequence);
    const record: ServerStoredDiagnosticRecord = Object.freeze({
      ...ev,
      source: normalizedSource,
      storedAtIso: new Date().toISOString(),
    });

    this.records.push(record);
    if (this.records.length > this.maxMemoryRecords) {
      this.records.splice(0, this.records.length - this.maxMemoryRecords);
    }

    const line = `${JSON.stringify(record)}\n`;
    try {
      this.ensureConfinedDir();
      this.rotateIfNeeded(Buffer.byteLength(line, 'utf8'));
      if (fs.existsSync(this.activeFilePath)) {
        const stat = fs.lstatSync(this.activeFilePath);
        if (stat.isSymbolicLink()) return record;
      }
      fs.appendFileSync(this.activeFilePath, line, { encoding: 'utf8', mode: 0o640 });
    } catch {
      // Keep in-memory ring operational even on read-only serverless containers
    }
    return record;
  }

  appendBatch(
    inputs: ReadonlyArray<{
      sequence?: number;
      timestamp?: number;
      severity: DiagnosticSeverity;
      category: DiagnosticCategory;
      code: string;
      message: string;
      durationMs?: number;
      correlationId?: string;
      fields?: DiagnosticFields;
    }>,
    source: 'client' | 'server' = 'client',
    maxBatch = 32,
  ): ServerStoredDiagnosticRecord[] {
    const cap = Math.max(1, Math.min(64, Math.floor(maxBatch)));
    const accepted: ServerStoredDiagnosticRecord[] = [];
    for (let i = 0; i < inputs.length && i < cap; i += 1) {
      accepted.push(this.append(inputs[i]!, source));
    }
    return accepted;
  }

  query(filter: DiagnosticQueryFilter & { source?: 'all' | 'client' | 'server' } = {}): ServerDiagnosticQueryResult {
    const sourceFiltered = filter.source && filter.source !== 'all'
      ? this.records.filter((r) => r.source === filter.source)
      : this.records;
    const matched = filterDiagnosticEvents(sourceFiltered, filter) as ServerStoredDiagnosticRecord[];
    let fileBytes = 0;
    try {
      if (fs.existsSync(this.activeFilePath)) {
        const stat = fs.lstatSync(this.activeFilePath);
        if (stat.isFile()) fileBytes = stat.size;
      }
    } catch {
      fileBytes = 0;
    }
    return {
      events: matched,
      totalRetained: this.records.length,
      conflicts: analyzeDiagnosticConflicts(this.records),
      logFileName: path.basename(this.activeFilePath),
      fileBytes,
    };
  }

  clear(): void {
    this.records = [];
    this.sequenceCounter = 0;
    for (const target of [this.activeFilePath, this.archiveFilePath]) {
      try {
        if (fs.existsSync(target)) {
          const stat = fs.lstatSync(target);
          if (!stat.isSymbolicLink() && stat.isFile()) {
            fs.unlinkSync(target);
          }
        }
      } catch {
        // Ignore cleanup errors on read-only FS
      }
    }
  }
}
