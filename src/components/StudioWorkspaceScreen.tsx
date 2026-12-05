import React from 'react';
import { Home, Play } from 'lucide-react';
import { translate } from '../engine/i18n';
import { STUDIO_TABS, StudioTab } from '../engine/models';
import { soundEngine } from '../engine/soundEngine';
import { useEngineStore } from '../state/useEngineStore';
import { StudioAgentTab, StudioArenaAiTab } from './studio/AgentArenaTabs';
import { StudioArtTab, StudioControlsTab } from './studio/ControlsArtTabs';
import { StudioGeneratorsTab } from './studio/GeneratorsTab';
import { StudioLabTab, StudioSkillsTab } from './studio/LabSkillsTabs';
import { StudioAssetsTab, StudioPlayTab } from './studio/PlayAssetsTabs';
import { StudioSceneEditorTab } from './studio/SceneEditorTab';
import { StudioExportTab, StudioServicesTab } from './studio/ServicesExportTabs';

type EngineStore = ReturnType<typeof useEngineStore>;

export const StudioWorkspaceScreen: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const tr = translate(state.lang);

  const tabLabels: Record<StudioTab, string> = tr.tabs;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Studio Top Bar + 12-Tab Strip */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur">
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => store.backToLanding()}
              aria-label="Back to Home"
              className="min-h-10 min-w-10 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] hover:border-[var(--primary)] flex items-center justify-center"
            >
              <Home className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-sm sm:text-base truncate">{state.gameName}</h1>
              <p className="text-[11px] font-mono text-[var(--primary)] truncate">
                Studio · {state.deviceProfile.activeTier.toUpperCase()} · Lv.{state.activeLevel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => store.openTitleStage()}
              className="min-h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold hover:border-[var(--primary)]"
            >
              Title
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_click');
                store.startOrRestartLevel(state.activeLevel);
              }}
              className="min-h-10 px-3.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold flex items-center gap-1"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{tr.playGame}</span>
            </button>
          </div>
        </div>

        {/* 12 Studio Tabs */}
        <nav className="px-3 pb-2 flex gap-1.5 overflow-x-auto">
          {STUDIO_TABS.map((tab) => {
            const active = state.studioTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  store.openStudioTab(tab);
                }}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                    : 'bg-[var(--surface-variant)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]'
                }`}
              >
                {tabLabels[tab] ?? tab.toUpperCase()}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto p-4">
        {state.studioTab === 'play' && <StudioPlayTab store={store} />}
        {state.studioTab === 'scene' && <StudioSceneEditorTab store={store} />}
        {state.studioTab === 'agent' && <StudioAgentTab store={store} />}
        {state.studioTab === 'arena' && <StudioArenaAiTab store={store} />}
        {state.studioTab === 'assets' && <StudioAssetsTab store={store} />}
        {state.studioTab === 'generators' && <StudioGeneratorsTab store={store} />}
        {state.studioTab === 'controls' && <StudioControlsTab store={store} />}
        {state.studioTab === 'art' && <StudioArtTab store={store} />}
        {state.studioTab === 'lab' && <StudioLabTab store={store} />}
        {state.studioTab === 'skills' && <StudioSkillsTab store={store} />}
        {state.studioTab === 'services' && <StudioServicesTab store={store} />}
        {state.studioTab === 'export' && <StudioExportTab store={store} />}
      </main>
    </div>
  );
};
