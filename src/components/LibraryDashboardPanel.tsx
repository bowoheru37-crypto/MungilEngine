import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  FolderOpen,
  Gamepad2,
  Globe,
  Link2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { buildRemixProjectCopy } from '../engine/exploreCatalog';
import {
  exportProjectArchiveWithProgress,
  formatArchiveBytes,
  type ArchiveExportProgress,
} from '../engine/projectArchiveExport';
import { triggerBlobDownload } from '../engine/runtime/domUtils';
import {
  createProjectDocument,
  validateAndMigrateProjectDocument,
  type MungilProjectDocument,
} from '../engine/runtime/projectDocument';
import { safeJsonStorageRead, safeJsonStorageWrite } from '../engine/runtime/core';
import { buildPlayableHtml5Export } from '../engine/storage';
import { importExternalEngineProjectFile, type EngineImportResult } from '../engine/projectImporters';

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
  onOpenProject: (doc: MungilProjectDocument) => void;
  onRestoreProject?: (result: Extract<EngineImportResult, { ok: true }>, switchToPlay?: boolean) => void | Promise<void>;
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
  const [importingProject, setImportingProject] = useState(false);
  const projectImportInputRef = useRef<HTMLInputElement | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<ArchiveExportProgress | null>(null);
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
    onOpenProject(doc);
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
    onOpenProject(doc);
  };

  const importProjectFile = async (file: File | undefined) => {
    if (!file) return;
    if (!onRestoreProject) {
      setNotice('Project restore is unavailable in this workspace.');
      return;
    }
    setImportingProject(true);
    setNotice('');
    try {
      const result = await importExternalEngineProjectFile(file);
      if (!result.ok) {
        setNotice(`Project import failed: ${result.error}`);
        showExportToast({ status: 'error', title: 'Project import failed', detail: result.error });
        return;
      }
      await onRestoreProject(result, false);
      setProjects(readProjectIndex());
      showExportToast({
        status: 'success',
        title: 'Project imported',
        detail: `${result.projectDocument.title} · ${result.engineLabel} · ${result.conversionReport.fidelity}`,
        filename: file.name,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'PROJECT_IMPORT_FAILED';
      setNotice(`Project import failed: ${reason}`);
      showExportToast({ status: 'error', title: 'Project import failed', detail: reason });
    } finally {
      setImportingProject(false);
      if (projectImportInputRef.current) projectImportInputRef.current.value = '';
    }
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

  const remixProjectDoc = (sourceDoc: MungilProjectDocument) => {
    if (projects.length >= MAX_PROJECTS) {
      setNotice('Project limit (32) reached. Delete an older project before remixing.');
      return;
    }
    const remixed = buildRemixProjectCopy(sourceDoc);
    const savedDoc = safeJsonStorageWrite('mungil_project_' + remixed.projectId, remixed);
    if (!savedDoc.ok) {
      setNotice('Could not save remixed project. Check available browser storage.');
      return;
    }
    const entry: ProjectEntry = {
      projectId: remixed.projectId,
      title: remixed.title,
      genreId: remixed.genreId,
      renderMode: remixed.renderMode,
      updatedAt: remixed.updatedAt,
    };
    const next = [entry, ...projects.filter((item) => item.projectId !== remixed.projectId)].slice(0, MAX_PROJECTS);
    const savedIndex = safeJsonStorageWrite(PROJECT_INDEX_KEY, next);
    if (!savedIndex.ok) {
      try { window.localStorage.removeItem('mungil_project_' + remixed.projectId); } catch { /* Ignore cleanup failure. */ }
      setNotice('Could not update project index.');
      return;
    }
    setProjects(next);
    setNotice('');
    showExportToast({
      status: 'success',
      title: 'Project remixed locally',
      detail: `Created editable copy "${remixed.title}"`,
    });
    onOpenProject(remixed);
  };

  const exportPlayableHtml5 = (doc: MungilProjectDocument) => {
    const res = buildPlayableHtml5Export({
      title: doc.title || 'Mungil Playable Game',
      styleId: doc.styleId,
      tilemap: doc.tilemap,
      eco30Fps: true,
      embedSprites: true,
      nodes: doc.entities.slice(0, 120).map((entity) => ({
        id: entity.id,
        name: entity.name,
        kind: entity.kind,
        x: entity.x,
        y: entity.y,
      })),
    });
    if (!res.ok) {
      setNotice(`Playable HTML5 export failed: ${res.error}`);
      showExportToast({
        status: 'error',
        title: 'HTML5 export failed',
        detail: res.error,
      });
      return;
    }
    const safeSlug = (doc.title || 'mungil-game')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'mungil-game';
    const filename = `${safeSlug}.html`;
    triggerBlobDownload(filename, res.html, 'text/html;charset=utf-8');
    showExportToast({
      status: 'success',
      title: 'Playable HTML5 exported',
      detail: `${formatArchiveBytes(res.bytes)} · offline single-file game with strict CSP`,
      filename,
    });
  };

  const copyPlayLink = async () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/?autostart=1`;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
      } else {
        setNotice(`Play link: ${url}`);
        return;
      }
      showExportToast({
        status: 'success',
        title: 'Play link copied',
        detail: 'Opens the live built-in app preview directly. Local projects require HTML5/ZIP export to share.',
        filename: url,
      });
    } catch {
      setNotice(`Play link: ${url}`);
    }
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
              <span className="whitespace-nowrap">Include Vault Assets</span>
            </label>
            {onRestoreProject && (
              <>
                <input
                  ref={projectImportInputRef}
                  type="file"
                  accept=".zip,.json,.mpak7,.tscn,.godot,.unity,.prefab,.uproject,.t3d,.tmx,.tmj,.rpy,.lua,.c3proj,.yaml,.yml"
                  className="hidden"
                  aria-label="Import project file"
                  onChange={(event) => void importProjectFile(event.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={importingProject}
                  onClick={() => projectImportInputRef.current?.click()}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:bg-[#101725] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>{importingProject ? 'Importing…' : 'Import Project'}</span>
                </button>
              </>
            )}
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
                onClick={() => remixProjectDoc(currentProject)}
                aria-label={'Remix ' + currentProject.title}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Remix</span>
              </button>
              <button
                type="button"
                onClick={() => void copyPlayLink()}
                aria-label="Copy instant play link"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Play Link</span>
              </button>
              <button
                type="button"
                onClick={() => exportPlayableHtml5(currentProject)}
                aria-label={'Export playable HTML5 for ' + currentProject.title}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>HTML5 Game</span>
              </button>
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
              <span className="shrink-0 font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {exportProgress.percent}%
              </span>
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
                    <button
                      type="button"
                      onClick={() => {
                        const doc = loadProject(entry);
                        if (!doc) {
                          setNotice('Project data is invalid or unavailable to remix.');
                          return;
                        }
                        remixProjectDoc(doc);
                      }}
                      aria-label={'Remix ' + entry.title}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Remix</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const doc = loadProject(entry);
                        if (!doc) {
                          setNotice('Project data is invalid or unavailable for HTML5 export.');
                          return;
                        }
                        exportPlayableHtml5(doc);
                      }}
                      aria-label={'Export playable HTML5 for ' + entry.title}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300 whitespace-nowrap cursor-pointer"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      <span>HTML5</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => exportSavedProject(entry, 'json')}
                      aria-label={'Export JSON archive for ' + entry.title}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => exportSavedProject(entry, 'zip')}
                      aria-label={'Export ZIP archive for ' + entry.title}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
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
