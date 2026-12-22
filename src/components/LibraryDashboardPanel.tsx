import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock3,
  CloudDownload,
  CloudUpload,
  Download,
  FolderOpen,
  Gamepad2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  exportProjectArchiveWithProgress,
  formatArchiveBytes,
  type ArchiveExportProgress,
} from '../engine/projectArchiveExport';
import {
  createProjectDocument,
  validateAndMigrateProjectDocument,
  type MungilProjectDocument,
} from '../engine/runtime/projectDocument';
import {
  createCurrentFirebaseProjectArchiveTransport,
  subscribeFirebaseAccount,
  type FirebaseAccountSummary,
} from '../engine/firebaseClient';
import { MAX_PRIVATE_PROJECT_ARCHIVE_BYTES, type PrivateProjectArchiveMetadata } from '../engine/firebaseProjectArchive';
import { importExternalEngineProjectBytesAsync, type EngineImportResult } from '../engine/projectImporters';
import { safeJsonStorageRead, safeJsonStorageWrite } from '../engine/runtime/core';

type ProjectEntry = {
  projectId: string;
  title: string;
  genreId: string;
  renderMode: string;
  updatedAt: string;
};

type LibraryDashboardPanelProps = {
  view: 'home' | 'projects';
  currentProject?: MungilProjectDocument | null;
  onOpenAssets: () => void;
  onOpenProject: (doc: MungilProjectDocument) => void | Promise<void>;
  onRestoreProject: (result: Extract<EngineImportResult, { ok: true }>) => Promise<void>;
};

const PROJECT_INDEX_KEY = 'mungil_project_library_v1';
const MAX_PROJECTS = 32;

function readProjectIndex(): ProjectEntry[] {
  const raw = safeJsonStorageRead<unknown>(PROJECT_INDEX_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_PROJECTS).filter((entry): entry is ProjectEntry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const value = entry as Record<string, unknown>;
    return typeof value.projectId === 'string' && /^proj_[a-zA-Z0-9_-]{1,56}$/.test(value.projectId) &&
      typeof value.title === 'string' && typeof value.updatedAt === 'string';
  }).map((entry) => ({
    projectId: entry.projectId,
    title: entry.title.slice(0, 64),
    genreId: typeof entry.genreId === 'string' ? entry.genreId.slice(0, 40) : 'action-rpg',
    renderMode: typeof entry.renderMode === 'string' ? entry.renderMode.slice(0, 16) : '2.5D',
    updatedAt: entry.updatedAt,
  }));
}

function loadProject(entry: ProjectEntry): MungilProjectDocument | null {
  const raw = safeJsonStorageRead<unknown>('mungil_project_' + entry.projectId);
  const result = validateAndMigrateProjectDocument(raw);
  return result.ok && result.doc && result.doc.projectId === entry.projectId ? result.doc : null;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function LibraryDashboardPanel({
  currentProject = null,
  onOpenAssets,
  onOpenProject,
  onRestoreProject,
}: LibraryDashboardPanelProps) {
  const [projects, setProjects] = useState<ProjectEntry[]>(readProjectIndex);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [includeVaultAssets, setIncludeVaultAssets] = useState(true);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<ArchiveExportProgress | null>(null);
  const [firebaseAccount, setFirebaseAccount] = useState<FirebaseAccountSummary | null>(null);
  const [cloudArchives, setCloudArchives] = useState<PrivateProjectArchiveMetadata[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudRefreshing, setCloudRefreshing] = useState(false);
  const cloudAbortControllerRef = useRef<AbortController | null>(null);
  const [exportToast, setExportToast] = useState<{
    id: number;
    status: 'success' | 'error';
    title: string;
    detail: string;
    filename?: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => subscribeFirebaseAccount(setFirebaseAccount), []);

  const firebaseUid = firebaseAccount?.uid ?? null;

  useEffect(() => {
    let active = true;
    if (!firebaseUid) {
      setCloudArchives([]);
      setCloudLoading(false);
      return () => {
        active = false;
      };
    }
    setCloudLoading(true);
    void createCurrentFirebaseProjectArchiveTransport().listArchives()
      .then((archives) => {
        if (active) setCloudArchives(archives);
      })
      .catch((error: unknown) => {
        if (active) {
          const reason = error instanceof Error ? error.message : 'Unable to load private cloud backups.';
          setNotice('Cloud backup list unavailable: ' + reason);
        }
      })
      .finally(() => {
        if (active) setCloudLoading(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUid]);

  useEffect(() => () => {
    cloudAbortControllerRef.current?.abort();
  }, []);

  const showExportToast = (toast: {
    status: 'success' | 'error';
    title: string;
    detail: string;
    filename?: string;
  }) => {
    if (toastTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const id = Date.now();
    setExportToast({ id, ...toast });
    if (typeof window !== 'undefined') {
      toastTimerRef.current = window.setTimeout(() => {
        setExportToast((prev) => (prev?.id === id ? null : prev));
        toastTimerRef.current = null;
      }, 6500);
    }
  };

  const refreshCloudArchives = async () => {
    if (!firebaseAccount) return;
    setCloudRefreshing(true);
    try {
      const archives = await createCurrentFirebaseProjectArchiveTransport().listArchives();
      setCloudArchives(archives);
      setNotice('');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unable to refresh private cloud backups.';
      setNotice('Cloud backup refresh failed: ' + reason);
    } finally {
      setCloudRefreshing(false);
    }
  };

  const cancelCloudTransfer = () => {
    cloudAbortControllerRef.current?.abort();
  };

  const backupSavedProject = async (entry: ProjectEntry) => {
    if (!firebaseAccount) {
      setNotice('Sign in with a verified account to enable private cloud backups.');
      return;
    }
    if (!includeVaultAssets) {
      setNotice('Enable Include Vault Assets before backing up. Cloud backups must include the asset bundle for recovery.');
      return;
    }
    const doc = loadProject(entry);
    if (!doc) {
      setNotice('Project data is invalid or unavailable for cloud backup.');
      return;
    }

    const jobKey = entry.projectId + ':cloud';
    const controller = new AbortController();
    cloudAbortControllerRef.current = controller;
    setExportingKey(jobKey);
    setNotice('');
    setExportProgress({
      phase: 'preparing',
      percent: 10,
      processedItems: 0,
      totalItems: 1,
      processedBytes: 0,
      message: 'Preparing private cloud backup…',
    });

    try {
      let archiveBytes: Uint8Array | null = null;
      const summary = await exportProjectArchiveWithProgress({
        doc,
        format: 'zip',
        includeVaultAssets: true,
        signal: controller.signal,
        onProgress: setExportProgress,
        downloadFn: (_filename, data) => {
          if (!(data instanceof Uint8Array)) return false;
          archiveBytes = data;
          return true;
        },
      });
      if (!archiveBytes) throw new Error('PROJECT_ARCHIVE_BYTES_UNAVAILABLE');
      if (summary.skippedCount > 0) {
        throw new Error('CLOUD_BACKUP_INCOMPLETE_ASSETS_' + summary.skippedCount);
      }
      if (summary.byteLength > MAX_PRIVATE_PROJECT_ARCHIVE_BYTES) {
        throw new Error('CLOUD_BACKUP_EXCEEDS_64MB_LIMIT');
      }
      const transport = createCurrentFirebaseProjectArchiveTransport();
      const existing = await transport.getArchive(doc.projectId);
      const metadata = await transport.uploadArchive({
        projectId: doc.projectId,
        title: doc.title,
        schemaVersion: doc.schemaVersion,
        assetCount: summary.assetCount,
        archiveBytes,
        expectedRevision: existing?.revision ?? 0,
        signal: controller.signal,
        onProgress: (transferredBytes, totalBytes) => {
          const percent = totalBytes > 0 ? Math.round((transferredBytes / totalBytes) * 100) : 0;
          setExportProgress({
            phase: 'downloading',
            percent,
            processedItems: transferredBytes,
            totalItems: totalBytes,
            processedBytes: transferredBytes,
            message: 'Uploading verified private backup…',
          });
        },
      });
      setCloudArchives((current) => [
        metadata,
        ...current.filter((item) => item.projectId !== metadata.projectId),
      ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 32));
      showExportToast({
        status: 'success',
        title: 'Private cloud backup saved',
        detail: 'Revision ' + metadata.revision + ' · ' + formatArchiveBytes(metadata.archiveBytes) + ' · ' + metadata.assetCount + ' assets',
      });
    } catch (error) {
      const reason = controller.signal.aborted
        ? 'Cloud backup cancelled.'
        : error instanceof Error ? error.message : 'Unable to back up this project.';
      setNotice('Cloud backup failed: ' + reason);
      showExportToast({ status: 'error', title: 'Cloud backup failed', detail: reason });
      if (reason.includes('PROJECT_REVISION_CONFLICT')) {
        void refreshCloudArchives();
      }
    } finally {
      cloudAbortControllerRef.current = null;
      setExportingKey((current) => current === jobKey ? null : current);
      setExportProgress(null);
    }
  };

  const restoreCloudArchive = async (metadata: PrivateProjectArchiveMetadata) => {
    if (!firebaseAccount) {
      setNotice('Sign in with a verified account to restore private cloud backups.');
      return;
    }
    const jobKey = metadata.projectId + ':restore';
    const controller = new AbortController();
    cloudAbortControllerRef.current = controller;
    setExportingKey(jobKey);
    setNotice('');
    setExportProgress({
      phase: 'preparing',
      percent: 10,
      processedItems: 0,
      totalItems: 1,
      processedBytes: 0,
      message: 'Downloading verified project backup…',
    });
    try {
      const bytes = await createCurrentFirebaseProjectArchiveTransport().downloadArchive(metadata);
      if (controller.signal.aborted) throw new Error('PROJECT_ARCHIVE_RESTORE_ABORTED');
      setExportProgress({
        phase: 'packaging_zip',
        percent: 70,
        processedItems: bytes.byteLength,
        totalItems: bytes.byteLength,
        processedBytes: bytes.byteLength,
        message: 'Validating archive manifest, CRCs and project schema…',
      });
      const result = await importExternalEngineProjectBytesAsync(bytes, metadata.projectId + '.zip');
      if (!result.ok) throw new Error(result.error || 'PROJECT_ARCHIVE_IMPORT_FAILED');
      if (
        result.projectDocument.projectId !== metadata.projectId ||
        (result.importedArchiveAssets?.length ?? 0) !== metadata.assetCount
      ) {
        throw new Error('PROJECT_ARCHIVE_METADATA_MISMATCH');
      }
      await onRestoreProject(result);
      setProjects(readProjectIndex());
      showExportToast({
        status: 'success',
        title: 'Project restored from private cloud',
        detail: metadata.title + ' · ' + metadata.assetCount + ' assets · revision ' + metadata.revision,
      });
    } catch (error) {
      const reason = controller.signal.aborted
        ? 'Restore cancelled.'
        : error instanceof Error ? error.message : 'Unable to restore project archive.';
      setNotice('Cloud restore failed: ' + reason);
      showExportToast({ status: 'error', title: 'Cloud restore failed', detail: reason });
    } finally {
      cloudAbortControllerRef.current = null;
      setExportingKey((current) => current === jobKey ? null : current);
      setExportProgress(null);
    }
  };

  const filteredProjects = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized
      ? projects.filter((project) =>
          project.title.toLowerCase().includes(normalized) || project.genreId.toLowerCase().includes(normalized)
        )
      : projects;
  }, [projects, query]);

  const createProject = () => {
    if (projects.length >= MAX_PROJECTS) {
      setNotice('Project limit (32) reached. Delete an older project first.');
      return;
    }
    const id = 'proj_' + Date.now().toString(36);
    const doc = createProjectDocument({ projectId: id, title: 'Untitled Game' });
    const savedDoc = safeJsonStorageWrite('mungil_project_' + id, doc);
    if (!savedDoc.ok) {
      setNotice('Could not save project. Check available browser storage.');
      return;
    }
    const entry: ProjectEntry = {
      projectId: doc.projectId,
      title: doc.title,
      genreId: doc.genreId,
      renderMode: doc.renderMode,
      updatedAt: doc.updatedAt,
    };
    const next = [entry, ...projects.filter((item) => item.projectId !== id)].slice(0, MAX_PROJECTS);
    const savedIndex = safeJsonStorageWrite(PROJECT_INDEX_KEY, next);
    if (!savedIndex.ok) {
      try { window.localStorage.removeItem('mungil_project_' + id); } catch { /* Storage unavailable. */ }
      setNotice('Could not update project index.');
      return;
    }
    setProjects(next);
    setNotice('');
    void onOpenProject(doc);
  };

  const deleteProject = (entry: ProjectEntry) => {
    const next = projects.filter((item) => item.projectId !== entry.projectId);
    const savedIndex = safeJsonStorageWrite(PROJECT_INDEX_KEY, next);
    if (!savedIndex.ok) {
      setNotice('Could not update project index.');
      setConfirmDeleteId(null);
      return;
    }
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem('mungil_project_' + entry.projectId);
    } catch { /* Ignore cleanup failure. */ }
    setProjects(next);
    setConfirmDeleteId(null);
    setNotice('');
  };

  const openProject = (entry: ProjectEntry) => {
    const doc = loadProject(entry);
    if (!doc) {
      setNotice('Project data is invalid or unavailable.');
      return;
    }
    void onOpenProject(doc);
  };

  const exportProjectArchive = async (doc: MungilProjectDocument, format: 'json' | 'zip') => {
    const jobKey = `${doc.projectId}:${format}`;
    setExportingKey(jobKey);
    setNotice('');
    setExportProgress({
      phase: 'preparing',
      percent: 10,
      processedItems: 0,
      totalItems: 1,
      processedBytes: 0,
      message: `Validating ${doc.title || 'project'} document…`,
    });
    try {
      const summary = await exportProjectArchiveWithProgress({
        doc,
        format,
        includeVaultAssets,
        onProgress: (progress) => {
          setExportProgress(progress);
        },
      });

      if (summary.format === 'json') {
        showExportToast({
          status: 'success',
          title: 'Project JSON exported',
          detail: `${formatArchiveBytes(summary.byteLength)} · CRC ${summary.crc32Hex}`,
          filename: summary.filename,
        });
      } else {
        const assetSummary =
          summary.assetCount > 0
            ? `${summary.assetCount} asset${summary.assetCount === 1 ? '' : 's'}`
            : 'metadata only';
        const skippedSummary =
          summary.skippedCount > 0 ? ` · ${summary.skippedCount} skipped` : '';
        showExportToast({
          status: 'success',
          title: 'Project ZIP bundle exported',
          detail: `${summary.entryCount} entries · ${assetSummary} · ${formatArchiveBytes(summary.byteLength)}${skippedSummary}`,
          filename: summary.filename,
        });
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unable to export project archive.';
      setNotice(`Archive export failed: ${reason}`);
      showExportToast({
        status: 'error',
        title: 'Archive export failed',
        detail: reason,
      });
    } finally {
      setExportingKey((prev) => (prev === jobKey ? null : prev));
      setExportProgress(null);
    }
  };

  const exportSavedProject = (entry: ProjectEntry, format: 'json' | 'zip') => {
    const doc = loadProject(entry);
    if (!doc) {
      setNotice('Project data is invalid or unavailable for export.');
      return;
    }
    void exportProjectArchive(doc, format);
  };

  return (
    <section className="h-full min-h-0 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Projects</h1>
            <span className="font-mono text-xs text-slate-500 tabular-nums">{projects.length}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-[#101725] dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeVaultAssets}
                onChange={(event) => setIncludeVaultAssets(event.target.checked)}
                aria-label="Include Vault assets in ZIP export"
                className="h-4 w-4 accent-amber-500 cursor-pointer"
              />
              <span className="whitespace-nowrap" title="Includes the full Asset Vault. Project-specific asset ownership is not yet tracked.">Include Vault Assets</span>
            </label>
            <button
              type="button"
              onClick={onOpenAssets}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-[#101725] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="h-4 w-4" />
              <span>Assets</span>
            </button>
            <button
              type="button"
              onClick={createProject}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New Project</span>
            </button>
          </div>
        </div>

        <section
          data-testid="private-cloud-backups"
          className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Private Cloud Backups</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {firebaseAccount
                  ? 'Signed in as ' + (firebaseAccount.email || 'verified account') + '. Requires deployed owner-only Firebase rules; backup includes the current Asset Vault bundle.'
                  : 'Sign in with a verified account to back up and restore projects across devices.'}
              </p>
            </div>
            {firebaseAccount && (
              <button
                type="button"
                onClick={() => void refreshCloudArchives()}
                disabled={cloudRefreshing || cloudLoading || exportingKey !== null}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className={'h-3.5 w-3.5 ' + (cloudRefreshing ? 'animate-spin' : '')} />
                Refresh
              </button>
            )}
          </div>
          {firebaseAccount && (
            <div className="mt-3">
              {cloudLoading ? (
                <p className="text-xs text-slate-500 dark:text-slate-400" role="status">Loading private backups…</p>
              ) : cloudArchives.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No cloud backups yet. Use Back up on a saved project to create the first private recovery point.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {cloudArchives.map((archive) => (
                    <div key={archive.projectId} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3 dark:border-slate-700/80">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">{archive.title}</div>
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Revision {archive.revision} · {formatArchiveBytes(archive.archiveBytes)} · {archive.assetCount} assets
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">{formatDate(archive.updatedAt)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void restoreCloudArchive(archive)}
                        disabled={exportingKey !== null || cloudLoading}
                        aria-label={'Restore ' + archive.title + ' from private cloud'}
                        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                      >
                        <CloudDownload className="h-3.5 w-3.5" />
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {currentProject && (
          <div
            data-testid="active-workspace-archive"
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#101725]"
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Workspace Bundle
              </div>
              <div className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                {currentProject.title}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {currentProject.renderMode} · {currentProject.genreId} · {currentProject.entities.length} entities
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={exportingKey !== null}
                onClick={() => void exportProjectArchive(currentProject, 'json')}
                aria-label={'Export JSON for ' + currentProject.title}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportingKey === `${currentProject.projectId}:json` ? 'Exporting…' : 'Export JSON'}</span>
              </button>
              <button
                type="button"
                disabled={exportingKey !== null}
                onClick={() => void exportProjectArchive(currentProject, 'zip')}
                aria-label={'Export ZIP for ' + currentProject.title}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>{exportingKey === `${currentProject.projectId}:zip` ? 'Packaging…' : 'Export ZIP'}</span>
              </button>
            </div>
          </div>
        )}

        {projects.length > 0 && (
          <label className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 focus-within:border-amber-500 dark:border-slate-800 dark:bg-[#101725]">
            <Search className="h-4 w-4 shrink-0" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search projects..."
              aria-label="Search projects"
              className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
            />
          </label>
        )}

        {exportingKey !== null && exportProgress && (
          <div
            data-testid="archive-export-progress"
            className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#101725]"
          >
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-100">
                {exportProgress.message}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {exportProgress.percent}%
                </span>
                {cloudAbortControllerRef.current && (
                  <button
                    type="button"
                    onClick={cancelCloudTransfer}
                    className="min-h-8 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
            <div
              role="progressbar"
              aria-label="Project archive export progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={exportProgress.percent}
              className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            >
              <div
                className="h-full rounded-full bg-amber-500 transition-transform duration-150 ease-out origin-left"
                style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, exportProgress.percent / 100))})` }}
              />
            </div>
            {exportProgress.currentPath && (
              <div className="mt-1.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {exportProgress.currentPath} · {formatArchiveBytes(exportProgress.processedBytes)}
              </div>
            )}
          </div>
        )}

        {notice && (
          <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-200">
            {notice}
          </p>
        )}

        {filteredProjects.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-800 dark:bg-[#101725]/60">
            <Gamepad2 className="h-8 w-8 text-slate-400 dark:text-slate-500" />
            <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
              {projects.length === 0 ? 'No saved projects yet' : 'No matching projects'}
            </p>
            {projects.length === 0 && (
              <button
                type="button"
                onClick={createProject}
                className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Create Project</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((entry) => (
              <div
                key={entry.projectId}
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-amber-500/60 dark:border-slate-800 dark:bg-[#101725]"
              >
                <button
                  type="button"
                  onClick={() => openProject(entry)}
                  className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    <Gamepad2 className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{entry.title}</span>
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                      {entry.renderMode} · {entry.genreId}
                    </span>
                    <span className="mt-1 flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                      <Clock3 className="h-3 w-3" />
                      {formatDate(entry.updatedAt)}
                    </span>
                  </span>
                </button>

                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {firebaseAccount && (
                      <button
                        type="button"
                        disabled={exportingKey !== null || cloudLoading || !includeVaultAssets}
                        onClick={() => void backupSavedProject(entry)}
                        aria-label={'Back up ' + entry.title + ' to private cloud'}
                        title={cloudArchives.some((item) => item.projectId === entry.projectId) ? 'Update private cloud backup' : 'Create private cloud backup'}
                        className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/10 disabled:opacity-50 dark:text-amber-300 whitespace-nowrap cursor-pointer"
                      >
                        <CloudUpload className="h-3.5 w-3.5" />
                        <span>{cloudArchives.some((item) => item.projectId === entry.projectId) ? 'Update' : 'Back up'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => exportSavedProject(entry, 'json')}
                      aria-label={'Export JSON archive for ' + entry.title}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => exportSavedProject(entry, 'zip')}
                      aria-label={'Export ZIP archive for ' + entry.title}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>ZIP</span>
                    </button>
                  </div>

                  {confirmDeleteId === entry.projectId ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => deleteProject(entry)}
                        className="min-h-10 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-10 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(entry.projectId)}
                      aria-label={'Delete ' + entry.title}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {exportToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="archive-export-toast"
          className="fixed right-4 bottom-20 sm:bottom-5 z-40 flex w-[calc(100vw-2rem)] sm:w-96 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-[#101725]"
        >
          <span
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              exportToast.status === 'success'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            }`}
          >
            {exportToast.status === 'success' ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {exportToast.title}
            </div>
            {exportToast.filename && (
              <div className="mt-0.5 truncate font-mono text-[11px] text-slate-700 dark:text-slate-200">
                {exportToast.filename}
              </div>
            )}
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {exportToast.detail}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExportToast(null)}
            aria-label="Dismiss export notification"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </section>
  );
}

export default LibraryDashboardPanel;
