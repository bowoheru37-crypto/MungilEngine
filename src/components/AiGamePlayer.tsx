import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Gamepad2,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import { requestAiGeneratedGame, type AiGameStreamProgress } from '../engine/aiGameClient';
import type { AiGeneratedGamePackage } from '../engine/aiGameGenerator';
import { sanitizeDownloadFileName, saveAiGameToLibrary } from '../engine/aiGameLibrary';
import { triggerBlobDownload } from '../engine/runtime/domUtils';

export interface AiGamePlayerProps {
  game: AiGeneratedGamePackage;
  onGameUpdated: (nextGame: AiGeneratedGamePackage) => void;
  onBackToCreate: () => void;
}

const QUICK_REFINES = [
  'Add more enemies and a dramatic boss wave',
  'Upgrade visual effects, glow trails & screen shake',
  'Add power-ups and combo multiplier scoring',
  'Make mobile touch controls bigger and smoother',
] as const;

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const AiGamePlayer: React.FC<AiGamePlayerProps> = ({
  game,
  onGameUpdated,
  onBackToCreate,
}) => {
  const [iframeKey, setIframeKey] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [refinePrompt, setRefinePrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<AiGameStreamProgress | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      setFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      abortRef.current?.abort();
    };
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      setFullscreen((f) => !f);
    }
  };

  const handleDownload = () => {
    const filename = sanitizeDownloadFileName(game.title);
    triggerBlobDownload(filename, game.html, 'text/html;charset=utf-8');
    setFeedback({ tone: 'ok', text: `Downloaded ${filename}` });
  };

  const handleRefine = async (customText?: string) => {
    const text = (customText ?? refinePrompt).trim();
    if (!text || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setFeedback(null);
    setProgress({
      phase: 'refining',
      message: 'Applying your updates to the live game…',
      chars: 0,
      bytes: 0,
      elapsedMs: 0,
    });

    try {
      const updated = await requestAiGeneratedGame({
        prompt: game.prompt,
        dimension: game.dimension,
        artStyle: game.artStyle,
        existingGame: game,
        refinementPrompt: text,
        signal: controller.signal,
        onProgress: setProgress,
      });
      saveAiGameToLibrary(updated);
      onGameUpdated(updated);
      setRefinePrompt('');
      setIframeKey((k) => k + 1);
      setFeedback({ tone: 'ok', text: `Updated to v${updated.version} (${formatKb(updated.byteLength)}).` });
    } catch (err) {
      if (controller.signal.aborted) {
        setFeedback({ tone: 'err', text: 'Update cancelled.' });
      } else {
        setFeedback({
          tone: 'err',
          text: err instanceof Error ? err.message : 'Could not update game.',
        });
      }
    } finally {
      setBusy(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  return (
    <div
      ref={stageRef}
      className={`flex h-full min-h-0 flex-col bg-slate-950 text-white ${fullscreen ? 'fixed inset-0 z-50' : ''}`}
    >
      {/* Compact player header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/95 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToCreate}
            aria-label="Back to Create"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-500 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Create</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold text-white">{game.title}</h1>
              <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                {game.dimension}
              </span>
              <span className="hidden shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 sm:inline">
                v{game.version}
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-400">
              {game.genre} · {formatKb(game.byteLength)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowControls((s) => !s)}
            aria-expanded={showControls}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-500 cursor-pointer"
          >
            <Gamepad2 className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden sm:inline">Controls</span>
          </button>
          <button
            type="button"
            onClick={() => setIframeKey((k) => k + 1)}
            aria-label="Restart game"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-500 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            aria-label="Download standalone HTML5 game"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-500 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">HTML</span>
          </button>
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 hover:border-amber-500 cursor-pointer"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {showControls && (
        <div className="border-b border-slate-800 bg-slate-900/90 px-4 py-2 text-xs text-slate-300">
          <span className="font-semibold text-amber-300">Controls:</span> {game.controls}
        </div>
      )}

      {/* Strictly sandboxed live HTML5 game stage (opaque origin, no parent access, no network) */}
      <div className="relative min-h-[380px] flex-1 bg-black">
        <iframe
          key={`${game.id}:${game.version}:${iframeKey}`}
          data-testid="ai-game-iframe"
          title={game.title}
          srcDoc={game.html}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          className="h-full w-full border-0 bg-black"
        />

        {busy && (
          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-slate-950/90 px-3 py-2 text-xs text-amber-200 shadow-lg backdrop-blur">
            <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
            <span className="truncate font-medium">
              {progress?.message || 'Updating game…'}
              {progress && progress.bytes > 0 ? ` · ${formatKb(progress.bytes)}` : ''}
            </span>
          </div>
        )}
      </div>

      {/* Live prompt-to-modify bar */}
      <footer className="border-t border-slate-800 bg-slate-950 px-3 py-2.5 sm:px-4">
        <div className="mx-auto max-w-5xl space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REFINES.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={busy}
                onClick={() => void handleRefine(chip)}
                className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-50 cursor-pointer"
              >
                + {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRefine();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-amber-400" />
              <input
                type="text"
                value={refinePrompt}
                onChange={(e) => setRefinePrompt(e.target.value)}
                disabled={busy}
                placeholder="Modify this game with AI (e.g. add double jump, faster boss, sunset neon palette)…"
                aria-label="Modify game with AI"
                className="min-h-10 w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 text-xs text-white placeholder-slate-400 focus:border-amber-500 focus:outline-none disabled:opacity-60"
              />
            </div>
            {busy ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Cancel</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!refinePrompt.trim()}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Update</span>
              </button>
            )}
          </form>

          {feedback && (
            <p
              role={feedback.tone === 'err' ? 'alert' : 'status'}
              className={`text-[11px] ${feedback.tone === 'err' ? 'text-rose-300' : 'text-emerald-300'}`}
            >
              {feedback.text}
            </p>
          )}
        </div>
      </footer>
    </div>
  );
};

export default AiGamePlayer;
