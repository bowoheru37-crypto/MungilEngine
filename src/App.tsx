import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { GameShellScreen } from './components/GameShellScreen';
import { LandingScreen } from './components/LandingScreen';
import { StudioWorkspaceScreen } from './components/StudioWorkspaceScreen';
import { useEngineStore } from './state/useEngineStore';

export const App: React.FC = () => {
  const store = useEngineStore();
  const { state, clearBanner } = store;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-light', 'theme-hc');
    if (state.highContrast) root.classList.add('theme-hc');
    else if (!state.darkTheme) root.classList.add('theme-light');
  }, [state.darkTheme, state.highContrast]);

  useEffect(() => {
    if (!state.statusBanner) return;
    const id = window.setTimeout(() => clearBanner(), 3500);
    return () => window.clearTimeout(id);
  }, [state.statusBanner, clearBanner]);

  return (
    <div style={{ fontSize: state.fontSizePx }}>
      {state.shellState === 'LANDING' && (
        <LandingScreen
          state={state}
          onSelectLevel={(lvl) => store.updateSettings((s) => ({ ...s, activeLevel: lvl }))}
          onStartPlay={() => store.startOrRestartLevel(state.activeLevel)}
          onContinueSaved={() => {
            const latest = state.latestSave;
            if (!latest || !store.loadProgress(latest.id, true)) {
              store.showBanner('No saved progress found');
            }
          }}
          onOpenTitleStage={() => store.openTitleStage()}
          onOpenStudioTab={(tab) => store.openStudioTab(tab)}
          onChangeLanguage={(lang) => store.updateSettings((s) => ({ ...s, lang }))}
          onToggleTheme={() => store.updateSettings((s) => ({ ...s, darkTheme: !s.darkTheme }))}
          onToggleMute={() => store.updateSettings((s) => ({ ...s, muted: !s.muted }))}
        />
      )}

      {state.shellState === 'STUDIO' && <StudioWorkspaceScreen store={store} />}

      {state.shellState !== 'LANDING' && state.shellState !== 'STUDIO' && (
        <GameShellScreen store={store} />
      )}

      {state.statusBanner && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 border border-[var(--primary)] text-white text-xs font-semibold shadow-2xl flex items-center gap-3">
          <span>{state.statusBanner}</span>
          <button
            type="button"
            onClick={() => store.clearBanner()}
            aria-label="Close notification"
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
