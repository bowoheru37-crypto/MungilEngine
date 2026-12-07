import React, { useMemo, useState } from 'react';
import {
  AudioLines, Box, CheckCircle2, Clock3, Folder, Gamepad2, Image,
  Layers3, Music2, Package, Plus, Search, Sparkles, Trash2, Wand2,
} from 'lucide-react';
import {
  createProjectDocument,
  validateAndMigrateProjectDocument,
  type MungilProjectDocument,
} from '../engine/runtime/projectDocument';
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
  onOpenAssets: () => void;
  onOpenProject: (doc: MungilProjectDocument) => void;
};

const PROJECT_INDEX_KEY = 'mungil_project_library_v1';
const MAX_PROJECTS = 32;
const assetGroups = [
  { label: '3D Models', detail: 'GLB, GLTF and meshes', icon: Box },
  { label: 'Images & Sprites', detail: 'Textures, sprites and UI', icon: Image },
  { label: 'Audio', detail: 'BGM, SFX and voice', icon: Music2 },
  { label: 'VFX & Particles', detail: 'Effects and shaders', icon: Sparkles },
  { label: 'Animations', detail: 'Rigged and humanoid motion', icon: AudioLines },
  { label: 'Prefabs & Packs', detail: 'Reusable game assets', icon: Package },
];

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
  if (!Number.isFinite(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function LibraryDashboardPanel({ view, onOpenAssets, onOpenProject }: LibraryDashboardPanelProps) {
  const [projects, setProjects] = useState<ProjectEntry[]>(readProjectIndex);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized ? projects.filter((project) => project.title.toLowerCase().includes(normalized) ||
      project.genreId.toLowerCase().includes(normalized)) : projects;
  }, [projects, query]);

  const createProject = () => {
    if (projects.length >= MAX_PROJECTS) {
      setNotice('Game Library mencapai batas 32 proyek. Hapus proyek lama sebelum membuat yang baru.');
      return;
    }
    const id = 'proj_' + Date.now().toString(36);
    const doc = createProjectDocument({ projectId: id, title: 'Untitled Game' });
    const savedDoc = safeJsonStorageWrite('mungil_project_' + id, doc);
    if (!savedDoc.ok) {
      setNotice('Project could not be saved. Check available browser storage.');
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
      try { window.localStorage.removeItem('mungil_project_' + id); } catch { /* Keep the storage error visible below. */ }
      setNotice('Project could not be added to the library index. The incomplete project was cleaned up when possible.');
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
      setNotice('Project could not be removed from the library index. No project data was deleted.');
      setConfirmDeleteId(null);
      return;
    }

    let documentRemoved = true;
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem('mungil_project_' + entry.projectId);
    } catch {
      documentRemoved = false;
    }
    setProjects(next);
    setConfirmDeleteId(null);
    setNotice(documentRemoved
      ? 'Project "' + entry.title + '" was removed from this device.'
      : 'Project was removed from the library index, but local document cleanup failed.');
  };

  const openProject = (entry: ProjectEntry) => {
    const doc = loadProject(entry);
    if (!doc) {
      setNotice('Project data is unavailable or invalid. The library entry was kept unchanged.');
      return;
    }
    onOpenProject(doc);
  };

  return (
    <section className="h-full min-h-0 overflow-y-auto bg-[#0a1020] px-4 py-5 text-slate-100 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-400">MungilEngine Studio</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {view === 'home' ? 'Workspace' : 'Game Library'}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {view === 'home' ? 'Your projects and game assets, in one place.' : 'Create, find and continue your game projects.'}
            </p>
          </div>
          <button type="button" onClick={createProject}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400">
            <Plus className="h-4 w-4" /> New Project
          </button>
        </header>

        {notice && <p role="status" className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">{notice}</p>}

        {view === 'home' && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-700/70 bg-[#111a2b] p-4">
                <div className="flex items-center justify-between text-slate-400"><span className="text-sm">Projects</span><Folder className="h-4 w-4" /></div>
                <p className="mt-3 text-2xl font-bold text-white tabular-nums">{projects.length}</p>
              </div>
              <div className="rounded-2xl border border-slate-700/70 bg-[#111a2b] p-4">
                <div className="flex items-center justify-between text-slate-400"><span className="text-sm">Asset workspace</span><Layers3 className="h-4 w-4" /></div>
                <p className="mt-3 text-sm font-semibold text-white">ZIP · 2D · 3D · Audio</p>
                <p className="mt-1 text-xs text-slate-500">Import and preview supported files</p>
              </div>
              <div className="rounded-2xl border border-slate-700/70 bg-[#111a2b] p-4">
                <div className="flex items-center justify-between text-slate-400"><span className="text-sm">Studio status</span><CheckCircle2 className="h-4 w-4 text-emerald-400" /></div>
                <p className="mt-3 text-sm font-semibold text-white">Ready to create</p>
                <p className="mt-1 text-xs text-slate-500">Local project workspace</p>
              </div>
            </div>

            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-white">Recent Projects</h2>
                <span className="text-xs text-slate-500">{projects.length} saved</span>
              </div>
              {projects.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 bg-[#101827] px-5 py-10 text-center">
                  <Gamepad2 className="mx-auto h-8 w-8 text-slate-500" />
                  <p className="mt-3 font-semibold text-slate-200">No projects yet</p>
                  <p className="mt-1 text-sm text-slate-500">Create a project to start building your game.</p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {projects.slice(0, 6).map((entry) => (
                    <div key={entry.projectId} className="group flex min-h-28 items-center gap-2 rounded-2xl border border-slate-700/70 bg-[#111a2b] p-3 transition hover:border-blue-500/70 hover:bg-[#152139]">
                      <button type="button" onClick={() => openProject(entry)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-300"><Gamepad2 className="h-6 w-6" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">{entry.title}</span>
                          <span className="mt-1 block text-xs text-slate-400">{entry.renderMode} · {entry.genreId}</span>
                          <span className="mt-1 flex items-center gap-1 text-[11px] text-slate-500"><Clock3 className="h-3 w-3" />{formatDate(entry.updatedAt)}</span>
                        </span>
                        <span className="text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-blue-300">›</span>
                      </button>
                      {confirmDeleteId === entry.projectId ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" onClick={() => deleteProject(entry)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400">
                            Confirm
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-600 px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => setConfirmDeleteId(entry.projectId)} aria-label={'Delete ' + entry.title} title="Delete project"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {view === 'projects' && (
          <section className="flex flex-col gap-4">
            <label className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 bg-[#111a2b] px-3 text-slate-400 focus-within:border-blue-500">
              <Search className="h-4 w-4 shrink-0" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects..."
                className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
            </label>
            {filteredProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700 px-5 py-10 text-center text-sm text-slate-400">
                {projects.length === 0 ? 'No saved projects. Create your first project.' : 'No projects match your search.'}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filteredProjects.map((entry) => (
                  <div key={entry.projectId} className="flex min-h-28 items-center gap-2 rounded-2xl border border-slate-700/70 bg-[#111a2b] p-3 transition hover:border-blue-500/70 hover:bg-[#152139]">
                    <button type="button" onClick={() => openProject(entry)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-300"><Gamepad2 className="h-6 w-6" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-white">{entry.title}</span>
                        <span className="mt-1 block text-xs text-slate-400">{entry.renderMode} · {entry.genreId}</span>
                        <span className="mt-1 block text-[11px] text-slate-500">{formatDate(entry.updatedAt)}</span>
                      </span>
                    </button>
                    {confirmDeleteId === entry.projectId ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => deleteProject(entry)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400">
                          Confirm
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-600 px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteId(entry.projectId)} aria-label={'Delete ' + entry.title} title="Delete project"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Assets Library</h2>
              <p className="mt-1 text-xs text-slate-500">Open the asset workspace to import, inspect and export files.</p>
            </div>
            <button type="button" onClick={onOpenAssets} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-200 hover:border-blue-500 hover:text-white">
              Open Library <Wand2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {assetGroups.map(({ label, detail, icon: Icon }) => (
              <button key={label} type="button" onClick={onOpenAssets}
                className="flex min-h-24 flex-col items-start rounded-xl border border-slate-700/70 bg-[#111a2b] p-3 text-left transition hover:border-blue-500/70 hover:bg-[#152139]">
                <Icon className="h-5 w-5 text-blue-300" />
                <span className="mt-3 text-xs font-semibold text-slate-100">{label}</span>
                <span className="mt-1 text-[10px] leading-4 text-slate-500">{detail}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}

export default LibraryDashboardPanel;
