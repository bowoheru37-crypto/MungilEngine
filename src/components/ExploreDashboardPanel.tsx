import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Compass,
  Cpu,
  Gamepad2,
  GitBranch,
  KeyRound,
  Mountain,
  RefreshCw,
  Search,
  Sparkles,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { backendFetch } from '../engine/backendConfig';
import {
  BUILT_IN_EXPERIENCES,
  QUICK_PROMPT_IDEAS,
  STARTER_BLUEPRINTS,
  buildGoogleAiStudioConnectorRows,
  filterStarterBlueprints,
  type ConnectorState,
  type ExploreDimension,
  type ExploreDimensionFilter,
  type GoogleAiStudioConnectorRow,
  type ProviderStatusPayload,
} from '../engine/exploreCatalog';
import { isFirebaseConfigured } from '../engine/firebaseClient';
import { useUserProviderKeys } from '../engine/useUserProviderKeys';

interface ExploreDashboardPanelProps {
  onCreate: () => void;
  onCreateWithPrompt?: (prompt: string, dimension: ExploreDimension) => void;
  onPlayStory: () => void;
  onPlaySandbox: () => void;
}

const DIMENSION_FILTERS: readonly { id: ExploreDimensionFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: '2D', label: '2D' },
  { id: '2.5D', label: '2.5D' },
  { id: '3D', label: '3D' },
];

const CONNECTOR_BADGE_STYLES: Record<ConnectorState, string> = {
  ready: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  'needs-config': 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  'offline-local': 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  'workspace-sync': 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
};

function renderConnectorIcon(row: GoogleAiStudioConnectorRow) {
  if (row.id === 'gemini-api') return <Sparkles className="h-4 w-4" />;
  if (row.id === 'firebase-auth') return <KeyRound className="h-4 w-4" />;
  if (row.id === 'firestore-cloud') return <Cloud className="h-4 w-4" />;
  if (row.id === 'mcp-server') return <Wrench className="h-4 w-4" />;
  if (row.id === 'github-sync') return <GitBranch className="h-4 w-4" />;
  return <Cpu className="h-4 w-4" />;
}

export const ExploreDashboardPanel: React.FC<ExploreDashboardPanelProps> = ({
  onCreate,
  onCreateWithPrompt,
  onPlayStory,
  onPlaySandbox,
}) => {
  const vaultSnap = useUserProviderKeys();
  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickDimension, setQuickDimension] = useState<ExploreDimension>('2.5D');
  const [dimensionFilter, setDimensionFilter] = useState<ExploreDimensionFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [promptError, setPromptError] = useState('');
  const [providerPayload, setProviderPayload] = useState<ProviderStatusPayload | null>(null);
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeEpoch, setProbeEpoch] = useState(0);

  const [serverReachable, setServerReachable] = useState<boolean | null>(null);

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const firebaseConfigured = useMemo(() => isFirebaseConfigured(), []);

  useEffect(() => {
    if (!isOnline) {
      setProviderPayload(null);
      setServerReachable(false);
      setProbeBusy(false);
      return;
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    setProbeBusy(true);

    // Avoid firing an unauthenticated 401 request to /api/ai/providers before Google Sign-In.
    const endpoint = vaultSnap.user ? '/api/ai/providers' : '/api/health';

    void backendFetch(endpoint, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return { reachable: false, json: null };
        const json = await res.json().catch(() => null);
        return { reachable: true, json };
      })
      .then(({ reachable, json }) => {
        if (controller.signal.aborted) return;
        setServerReachable(reachable);
        setProviderPayload(vaultSnap.user ? (json as ProviderStatusPayload | null) : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServerReachable(false);
          setProviderPayload(null);
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        if (!controller.signal.aborted) {
          setProbeBusy(false);
        }
      });

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [isOnline, probeEpoch, vaultSnap.user]);

  const connectorRows = useMemo(
    () =>
      buildGoogleAiStudioConnectorRows({
        payload:
          providerPayload ??
          (serverReachable ? { ok: true } : null),
        firebaseConfigValid: firebaseConfigured,
        userSignedIn: Boolean(vaultSnap.user),
        userGeminiKeyPresent: Boolean(vaultSnap.keys.geminiApiKey?.trim()),
        online: isOnline,
      }),
    [providerPayload, serverReachable, firebaseConfigured, vaultSnap.user, vaultSnap.keys.geminiApiKey, isOnline],
  );

  const filteredBlueprints = useMemo(
    () => filterStarterBlueprints(STARTER_BLUEPRINTS, dimensionFilter, searchQuery),
    [dimensionFilter, searchQuery],
  );

  const launchPrompt = (promptText: string, dimension: ExploreDimension) => {
    const cleaned = promptText.trim();
    if (!cleaned) {
      setPromptError('Describe your game idea first, or pick a starter blueprint below.');
      return;
    }
    setPromptError('');
    if (onCreateWithPrompt) {
      onCreateWithPrompt(cleaned.slice(0, 600), dimension);
    } else {
      onCreate();
    }
  };

  const handleQuickSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    launchPrompt(quickPrompt, quickDimension);
  };

  const readyCount = connectorRows.filter((row) => row.state === 'ready').length;

  return (
    <section
      className="h-full min-h-0 overflow-y-auto bg-slate-50 px-4 py-6 dark:bg-[#090d16] sm:px-6 sm:py-8"
      aria-labelledby="explore-heading"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
        {/* Hero Prompt-to-Game Launcher */}
        <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#101725] sm:p-7">
          <div className="flex flex-col gap-5">
            <div className="max-w-3xl">
              <div className="mb-2 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-amber-600 dark:text-amber-400">
                <Compass className="h-4 w-4" />
                MungilEngine Explore
              </div>
              <h1
                id="explore-heading"
                className="text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white sm:text-3xl"
              >
                Describe, generate, play, and remix games
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Start from a plain-language prompt or remix a built-in engine blueprint. Built-in demos run immediately in your browser with no account required.
              </p>
            </div>

            <form onSubmit={handleQuickSubmit} className="flex flex-col gap-3">
              <label htmlFor="explore-prompt-input" className="sr-only">
                Describe the game you want to create
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="explore-prompt-input"
                  value={quickPrompt}
                  onChange={(event) => {
                    setQuickPrompt(event.target.value);
                    if (promptError) setPromptError('');
                  }}
                  placeholder="Describe your game world, hero, combat, or puzzle idea..."
                  maxLength={600}
                  className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm text-slate-950 outline-none transition focus:border-amber-500 focus:bg-white dark:border-slate-700 dark:bg-[#090d16] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-amber-400"
                />
                <div className="flex items-center gap-2">
                  <div
                    role="group"
                    aria-label="Target game dimension"
                    className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-[#090d16]"
                  >
                    {(['2D', '2.5D', '3D'] as const).map((dim) => {
                      const active = quickDimension === dim;
                      return (
                        <button
                          key={dim}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setQuickDimension(dim)}
                          className={`min-h-9 rounded-lg px-2.5 text-xs font-bold transition cursor-pointer ${
                            active
                              ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-800 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          {dim}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Generate Game</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {promptError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {promptError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Try an idea:
                </span>
                {QUICK_PROMPT_IDEAS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => {
                      setQuickPrompt(idea);
                      setPromptError('');
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] font-medium text-slate-700 transition hover:border-amber-500/60 hover:text-slate-950 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-300 dark:hover:border-amber-400/60 dark:hover:text-white cursor-pointer"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </form>
          </div>
        </header>

        {/* Built-in Playable Experiences */}
        <section aria-labelledby="built-in-worlds-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 id="built-in-worlds-heading" className="text-lg font-extrabold tracking-tight text-slate-950 dark:text-white">
                Built-in playable worlds
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Local engine demos — play immediately or remix their prompt inside Create Studio.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {BUILT_IN_EXPERIENCES.map((exp) => {
              const isStory = exp.id === 'story';
              return (
                <article
                  key={exp.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#101725]"
                >
                  <div
                    className={`relative flex h-36 items-end overflow-hidden p-5 sm:h-44 ${
                      isStory
                        ? 'bg-gradient-to-br from-indigo-950 via-violet-900 to-amber-700'
                        : 'bg-gradient-to-br from-emerald-950 via-teal-800 to-sky-700'
                    }`}
                  >
                    <div className="absolute -right-4 -top-8 h-44 w-44 rounded-full border border-white/15 bg-white/5" />
                    <div className="relative flex items-center gap-3 text-white">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-white/10">
                        {isStory ? <Gamepad2 className="h-5 w-5" /> : <Mountain className="h-5 w-5" />}
                      </div>
                      <div>
                        <span className="text-[10px] font-bold tracking-[0.18em] text-white/85">
                          {exp.eyebrow}
                        </span>
                        <h3 className="text-lg font-extrabold">{exp.title}</h3>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-3 text-[11px]">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {exp.tag}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">{exp.modeLabel}</span>
                    </div>
                    <p className="flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {exp.description}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={isStory ? onPlayStory : onPlaySandbox}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 whitespace-nowrap cursor-pointer"
                      >
                        {isStory ? <Gamepad2 className="h-4 w-4" /> : <Mountain className="h-4 w-4" />}
                        <span>Play now</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => launchPrompt(exp.remixPrompt, exp.dimension)}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 dark:hover:border-amber-400 whitespace-nowrap cursor-pointer"
                      >
                        <Sparkles className="h-4 w-4" />
                        <span>Remix</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Remixable Starter Blueprints */}
        <section aria-labelledby="starter-blueprints-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="starter-blueprints-heading" className="text-lg font-extrabold tracking-tight text-slate-950 dark:text-white">
                Starter blueprints
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Curated built-in templates ready to customize in Create Studio. Not community-published listings.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter blueprints by dimension"
                className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#101725]"
              >
                {DIMENSION_FILTERS.map((filter) => {
                  const active = dimensionFilter === filter.id;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDimensionFilter(filter.id)}
                      className={`min-h-8 rounded-lg px-2.5 text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {filter.label}
                    </button>
                  );
                })}
              </div>

              <label className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 focus-within:border-amber-500 dark:border-slate-800 dark:bg-[#101725]">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Filter templates..."
                  aria-label="Filter starter blueprints"
                  className="w-36 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500 sm:w-44"
                />
              </label>
            </div>
          </div>

          {filteredBlueprints.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-[#101725]/60 dark:text-slate-400">
              No starter blueprints match your filter. Try clearing the search or switching dimension.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredBlueprints.map((bp) => (
                <article
                  key={bp.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-amber-500/60 dark:border-slate-800 dark:bg-[#101725]"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="text-amber-600 dark:text-amber-400">
                        {bp.dimension} · {bp.genreLabel}
                      </span>
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        {bp.styleHint}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">{bp.title}</h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {bp.summary}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      Built-in blueprint
                    </span>
                    <button
                      type="button"
                      onClick={() => launchPrompt(bp.prompt, bp.dimension)}
                      aria-label={`Remix ${bp.title} in Create Studio`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-500 hover:text-slate-950 dark:text-amber-300 dark:hover:text-slate-950 whitespace-nowrap cursor-pointer"
                    >
                      <span>Remix</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Live Free Google AI Studio & Engine Connectors */}
        <section
          aria-labelledby="connectors-heading"
          className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725] sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800/80">
            <div>
              <h2 id="connectors-heading" className="text-sm font-extrabold text-slate-950 dark:text-white">
                Google AI Studio &amp; Free Connectors
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Live readiness reported by this browser and server endpoint ({readyCount}/{connectorRows.length} ready).
              </p>
            </div>
            <button
              type="button"
              disabled={probeBusy || !isOnline}
              onClick={() => setProbeEpoch((n) => n + 1)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:border-amber-500 disabled:opacity-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
            >
              {isOnline ? (
                <RefreshCw className={`h-3.5 w-3.5 ${probeBusy ? 'animate-spin' : ''}`} />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span>{!isOnline ? 'Offline' : probeBusy ? 'Checking…' : 'Refresh'}</span>
            </button>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {connectorRows.map((row) => (
              <div
                key={row.id}
                className="flex flex-col gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#090d16]/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <span className="shrink-0 text-amber-600 dark:text-amber-400">
                      {renderConnectorIcon(row)}
                    </span>
                    <span className="truncate">{row.label}</span>
                  </div>
                  {row.state === 'ready' && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                </div>
                <div>
                  <span
                    className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${CONNECTOR_BADGE_STYLES[row.state]}`}
                  >
                    {row.stateLabel}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {row.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
};

export default ExploreDashboardPanel;
