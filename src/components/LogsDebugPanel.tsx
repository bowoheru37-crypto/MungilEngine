import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  RefreshCw,
  Search,
  Server,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  analyzeDiagnosticConflicts,
  filterDiagnosticEvents,
  type DiagnosticCategory,
  type DiagnosticSeverity,
} from '../engine/diagnostics/mungilDiagnostics';
import {
  fetchServerDiagnosticLogs,
  initializePersistentDiagnostics,
  mungilDiagnostics,
  persistentLogStore,
  serializeDiagnosticsJsonl,
  syncDiagnosticEventsToServer,
  type PersistedDiagnosticRecord,
} from '../engine/diagnostics/logStorage';

type LogSourceMode = 'browser' | 'server';

function formatEventTime(ts: number): string {
  try {
    return new Date(ts).toISOString().slice(11, 19);
  } catch {
    return '--:--:--';
  }
}

function downloadJsonl(content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/x-ndjson' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'mungil-diagnostics.jsonl';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function LogsDebugPanel() {
  const [sourceMode, setSourceMode] = useState<LogSourceMode>('browser');
  const [records, setRecords] = useState<PersistedDiagnosticRecord[]>([]);
  const [backendLabel, setBackendLabel] = useState<string>('initializing');
  const [severityFilter, setSeverityFilter] = useState<DiagnosticSeverity | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<DiagnosticCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const loadRecords = useCallback(async (mode: LogSourceMode = sourceMode) => {
    setBusy(true);
    setErrorMessage('');
    try {
      if (mode === 'browser') {
        await initializePersistentDiagnostics();
        const list = await persistentLogStore.list();
        setRecords(list);
        setBackendLabel(`Browser (${persistentLogStore.getBackendMode()})`);
      } else {
        const res = await fetchServerDiagnosticLogs({ limit: 250 });
        if (!res.ok) {
          setErrorMessage(res.error || 'Failed to read server diagnostic logs.');
          setRecords([]);
        } else {
          setRecords(res.events);
          setBackendLabel(res.logFileName ? `Server (${res.logFileName})` : 'Server (NDJSON)');
        }
      }
    } finally {
      setBusy(false);
    }
  }, [sourceMode]);

  useEffect(() => {
    void loadRecords(sourceMode);
  }, [sourceMode, loadRecords]);

  useEffect(() => {
    if (sourceMode !== 'browser') return;
    const unsubscribe = mungilDiagnostics.subscribe(() => {
      void persistentLogStore.flush().then(() => {
        setRecords(persistentLogStore.getCachedSnapshot());
      });
    });
    return unsubscribe;
  }, [sourceMode]);

  const filteredRecords = useMemo(() => {
    return filterDiagnosticEvents(records, {
      severity: severityFilter,
      category: categoryFilter,
      search: searchQuery,
      limit: 250,
    }) as PersistedDiagnosticRecord[];
  }, [records, severityFilter, categoryFilter, searchQuery]);

  const conflictReport = useMemo(() => analyzeDiagnosticConflicts(records), [records]);

  const counts = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    for (const ev of records) {
      if (ev.severity === 'error' || ev.severity === 'fatal') errors += 1;
      else if (ev.severity === 'warning') warnings += 1;
    }
    return {
      total: records.length,
      errors,
      warnings,
      conflicts: conflictReport.conflicts.length,
    };
  }, [records, conflictReport.conflicts.length]);

  const handleLogTestEvent = async () => {
    setErrorMessage('');
    mungilDiagnostics.record({
      category: 'runtime',
      severity: 'info',
      code: 'DIAG.MANUAL_CHECKPOINT',
      message: 'Developer diagnostic checkpoint recorded cleanly.',
      fields: {
        sourceMode,
        persistedBackend: persistentLogStore.getBackendMode(),
      },
    });
    await persistentLogStore.flush();
    if (sourceMode === 'browser') {
      setRecords(await persistentLogStore.list());
    }
    setStatusMessage('Diagnostic checkpoint recorded to persistent browser store.');
  };

  const handleSyncToServer = async () => {
    setBusy(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      await persistentLogStore.flush();
      const current = await persistentLogStore.list();
      if (current.length === 0) {
        setStatusMessage('No client diagnostic events queued to sync.');
        return;
      }
      const res = await syncDiagnosticEventsToServer(current);
      if (!res.ok) {
        setErrorMessage(res.error || 'Unable to sync diagnostics to server.');
      } else {
        setStatusMessage(`Synced ${res.accepted} diagnostic event(s) to server NDJSON log.`);
        if (sourceMode === 'server') {
          await loadRecords('server');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClearLogs = async () => {
    setBusy(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      if (sourceMode === 'browser') {
        mungilDiagnostics.clear();
        await persistentLogStore.clear();
        setRecords([]);
        setStatusMessage('Cleared persistent browser diagnostic logs.');
      } else {
        const res = await fetch('/api/diagnostics/logs', { method: 'DELETE' });
        if (!res.ok) {
          const body = await res.json().catch(() => ({} as { error?: string }));
          setErrorMessage(body.error || `HTTP ${res.status}`);
        } else {
          setRecords([]);
          setStatusMessage('Cleared server rotating NDJSON log file.');
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to clear logs.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportJsonl = () => {
    if (filteredRecords.length === 0) return;
    downloadJsonl(serializeDiagnosticsJsonl(filteredRecords));
    setStatusMessage(`Exported ${filteredRecords.length} event(s) as NDJSON.`);
  };

  return (
    <div className="flex flex-col gap-4" aria-label="Logs and diagnostics inspector">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
          <div className="text-[11px] font-medium text-slate-500">Retained Events</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {counts.total}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-500">{backendLabel}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
          <div className="text-[11px] font-medium text-slate-500">Errors &amp; Fatal</div>
          <div className={'mt-1 font-mono text-xl font-bold tabular-nums ' + (counts.errors > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white')}>
            {counts.errors}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Crash / budget traps</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
          <div className="text-[11px] font-medium text-slate-500">Warnings</div>
          <div className={'mt-1 font-mono text-xl font-bold tabular-nums ' + (counts.warnings > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white')}>
            {counts.warnings}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Drops / evictions</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
          <div className="text-[11px] font-medium text-slate-500">Active Conflicts</div>
          <div className={'mt-1 font-mono text-xl font-bold tabular-nums ' + (counts.conflicts > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400')}>
            {counts.conflicts}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Automated triage</div>
        </div>
      </section>

      {conflictReport.conflicts.length > 0 && (
        <section
          aria-label="Automated conflict analysis"
          className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25 p-3.5"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Detected Subsystem Conflicts &amp; Anomalies ({conflictReport.conflicts.length})</span>
          </div>
          <ul className="mt-2 space-y-2 text-xs">
            {conflictReport.conflicts.map((conflict) => (
              <li
                key={conflict.id}
                className="rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-white/80 dark:bg-[#0c121e] p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-900 dark:text-slate-100">
                  <span>{conflict.title}</span>
                  <span className="font-mono text-[11px] tabular-nums text-amber-700 dark:text-amber-300">
                    {conflict.count}x · {conflict.kind}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                  {conflict.detail}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSourceMode('browser')}
              aria-pressed={sourceMode === 'browser'}
              className={'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer ' +
                (sourceMode === 'browser'
                  ? 'border-amber-500 bg-amber-500 text-slate-950 font-bold'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800')}
            >
              <Database className="h-3.5 w-3.5" /> Browser Store
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('server')}
              aria-pressed={sourceMode === 'server'}
              className={'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer ' +
                (sourceMode === 'server'
                  ? 'border-amber-500 bg-amber-500 text-slate-950 font-bold'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800')}
            >
              <Server className="h-3.5 w-3.5" /> Server NDJSON
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { void handleLogTestEvent(); }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Log Test Event
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => { void handleSyncToServer(); }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer hover:bg-emerald-500"
            >
              <UploadCloud className="h-3.5 w-3.5" /> Sync to Server
            </button>
            <button
              type="button"
              disabled={filteredRecords.length === 0}
              onClick={handleExportJsonl}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-semibold disabled:opacity-40 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export JSONL
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => { void loadRecords(sourceMode); }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-semibold disabled:opacity-40 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={'h-3.5 w-3.5 ' + (busy ? 'animate-spin' : '')} /> Refresh
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => { void handleClearLogs(); }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-500/40 px-3 text-xs font-semibold text-rose-700 dark:text-rose-300 disabled:opacity-40 cursor-pointer hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-[160px_180px_minmax(0,1fr)]">
          <select
            aria-label="Filter log severity"
            value={severityFilter}
            onChange={(event) => setSeverityFilter(event.target.value as DiagnosticSeverity | 'all')}
            className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 text-xs"
          >
            <option value="all">All Severities</option>
            <option value="debug">debug</option>
            <option value="info">info</option>
            <option value="warning">warning</option>
            <option value="error">error</option>
            <option value="fatal">fatal</option>
          </select>

          <select
            aria-label="Filter log category"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value as DiagnosticCategory | 'all')}
            className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 text-xs"
          >
            <option value="all">All Categories</option>
            <option value="audio">audio</option>
            <option value="asset">asset</option>
            <option value="compiler">compiler</option>
            <option value="performance">performance</option>
            <option value="render">render</option>
            <option value="runtime">runtime</option>
            <option value="security">security</option>
            <option value="storage">storage</option>
          </select>

          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              aria-label="Search logs"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search code, message, or correlation ID..."
              className="min-h-[40px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] pl-8 pr-3 text-xs outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {(errorMessage || statusMessage) && (
          <div
            role={errorMessage ? 'alert' : 'status'}
            className={'rounded-lg border px-3 py-2 text-xs ' +
              (errorMessage
                ? 'border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : 'border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-200')}
          >
            {errorMessage || statusMessage}
          </div>
        )}

        <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-[#070b12]">
          {filteredRecords.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No diagnostic events match the current filter.
            </div>
          ) : (
            <table className="w-full border-collapse text-left font-mono text-[11px] text-slate-200">
              <thead className="sticky top-0 bg-[#0c1322] text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Severity</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {[...filteredRecords].reverse().map((ev, index) => {
                  const sevClass =
                    ev.severity === 'fatal' || ev.severity === 'error'
                      ? 'text-rose-300 font-bold'
                      : ev.severity === 'warning'
                      ? 'text-amber-300 font-semibold'
                      : ev.severity === 'info'
                      ? 'text-emerald-300'
                      : 'text-slate-400';
                  const fieldsSummary = Object.entries(ev.fields)
                    .map(([k, v]) => `${k}=${String(v)}`)
                    .join(' ');
                  return (
                    <tr key={`${ev.sequence}-${ev.timestamp}-${index}`} className="align-top hover:bg-slate-900/60">
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-400">
                        {formatEventTime(ev.timestamp)}
                      </td>
                      <td className={`whitespace-nowrap px-3 py-2 uppercase ${sevClass}`}>
                        {ev.severity}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-cyan-300">
                        {ev.category}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-100">
                        {ev.code}
                      </td>
                      <td className="min-w-[220px] px-3 py-2 text-slate-200">
                        <div>{ev.message}</div>
                        {fieldsSummary && (
                          <div className="mt-0.5 text-[10px] text-slate-400 break-all">
                            {fieldsSummary}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
