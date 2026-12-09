import React, { useState } from 'react';
import {
  Backpack,
  CheckCircle2,
  Compass,
  Hammer,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trees,
  Upload,
} from 'lucide-react';
import {
  LIVE_GAMEPLAY_SLOTS,
  liveAssetBridge,
  type LiveGameplaySlotId,
  type LiveSlotBinding,
} from '../engine/liveAssetBridge';
import type { NpcDialogueChoice, NpcDialogueTurn } from '../sandbox/npcAi';
import { CRAFTING_RECIPES, canCraftRecipe } from '../sandbox/sandboxSim';
import type {
  ItemId,
  QualityPreset,
  QuestProgressState,
  SandboxPerformanceMetrics,
  SandboxWorldState,
} from '../sandbox/types';
import { QUALITY_PRESETS } from '../sandbox/worldGen';

export interface TitleOverlayProps {
  seedInput: string;
  onChangeSeedInput: (val: string) => void;
  onRandomizeSeed: () => void;
  qualityPreset: QualityPreset;
  onChangeQuality: (preset: QualityPreset) => void;
  hasSavedWorld: boolean;
  onStartNewWorld: () => void;
  onContinueSavedWorld: () => void;
  onOpenClassicModes: () => void;
}

export const SandboxTitleOverlay: React.FC<TitleOverlayProps> = ({
  seedInput,
  onChangeSeedInput,
  onRandomizeSeed,
  qualityPreset,
  onChangeQuality,
  hasSavedWorld,
  onStartNewWorld,
  onContinueSavedWorld,
  onOpenClassicModes,
}) => {
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto flex flex-col justify-center p-3 sm:p-5 [@media(orientation:landscape)_and_(max-height:480px)]:p-2 bg-gradient-to-r from-[#09131c]/90 via-[#09131c]/55 to-transparent pointer-events-auto">
      <div className="w-full max-w-md [@media(orientation:landscape)_and_(max-height:480px)]:max-w-xl my-auto rounded-2xl bg-[#0d1824]/95 border border-slate-700/80 p-3.5 sm:p-5 [@media(orientation:landscape)_and_(max-height:480px)]:p-3 shadow-2xl">
        {/* Custom inline SVG Island Crest */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <svg viewBox="0 0 48 48" className="w-9 h-9 [@media(orientation:landscape)_and_(max-height:480px)]:w-7 [@media(orientation:landscape)_and_(max-height:480px)]:h-7 shrink-0" aria-hidden="true">
            <circle cx="24" cy="24" r="22" fill="#132536" stroke="#f59e0b" strokeWidth="2.5" />
            <path d="M8 31 Q24 22 40 31 L37 36 Q24 39 11 36 Z" fill="#10b981" />
            <path d="M21 27 L27 14 L34 27 Z" fill="#64748b" />
            <path d="M12 28 L17 17 L22 28 Z" fill="#059669" />
            <circle cx="24" cy="11" r="3" fill="#fbbf24" />
          </svg>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl [@media(orientation:landscape)_and_(max-height:480px)]:text-base font-extrabold tracking-tight text-white">
              MUNGIL Sandbox
            </h1>
          </div>
        </div>

        <div className="mt-3 sm:mt-4 [@media(orientation:landscape)_and_(max-height:480px)]:mt-2 [@media(orientation:landscape)_and_(max-height:480px)]:grid [@media(orientation:landscape)_and_(max-height:480px)]:grid-cols-2 [@media(orientation:landscape)_and_(max-height:480px)]:gap-2.5 space-y-2.5 [@media(orientation:landscape)_and_(max-height:480px)]:space-y-0">
          <div>
            <label htmlFor="sandbox-seed-input" className="block text-xs font-semibold text-slate-300 mb-1">
              World Seed
            </label>
            <div className="flex gap-2">
              <input
                id="sandbox-seed-input"
                type="text"
                value={seedInput}
                onChange={(e) => onChangeSeedInput(e.target.value)}
                placeholder="4207"
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[#081018] border border-slate-600 text-sm font-mono text-white"
              />
              <button
                type="button"
                onClick={onRandomizeSeed}
                aria-label="Randomize Seed"
                className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-300 mb-1">
              Graphics Quality
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['low', 'medium', 'high'] as QualityPreset[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onChangeQuality(q)}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                    qualityPreset === q
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-[#081018] text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {q === 'low' ? 'Low' : q === 'medium' ? 'Medium' : 'High'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-3.5 sm:mt-4 [@media(orientation:landscape)_and_(max-height:480px)]:mt-2.5 flex flex-col [@media(orientation:landscape)_and_(max-height:480px)]:flex-row gap-2">
          <button
            type="button"
            data-start="true"
            onClick={onStartNewWorld}
            className="w-full [@media(orientation:landscape)_and_(max-height:480px)]:flex-1 min-h-[44px] sm:min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start New World</span>
          </button>

          {hasSavedWorld && (
            <button
              type="button"
              onClick={onContinueSavedWorld}
              className="w-full [@media(orientation:landscape)_and_(max-height:480px)]:flex-1 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Continue Saved World</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenClassicModes}
            className="w-full [@media(orientation:landscape)_and_(max-height:480px)]:flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs cursor-pointer"
          >
            Switch to 2D/3D Arena Modes
          </button>
        </div>
      </div>
    </div>
  );
};

export interface InventoryCraftingModalProps {
  world: SandboxWorldState;
  onCraft: (recipeId: ItemId) => void;
  onEat: (item: 'berry' | 'ration') => void;
  onSelectHotbar: (slot: SandboxWorldState['selectedHotbar']) => void;
  onClose: () => void;
}

export const InventoryCraftingModal: React.FC<InventoryCraftingModalProps> = ({
  world,
  onCraft,
  onEat,
  onSelectHotbar,
  onClose,
}) => {
  const inv = world.inventory;
  const itemRows: Array<{ id: ItemId; label: string; qty: number }> = [
    { id: 'wood', label: 'Timber Wood', qty: inv.wood },
    { id: 'stone', label: 'Highland Stone', qty: inv.stone },
    { id: 'ore', label: 'Sky Ore', qty: inv.ore },
    { id: 'berry', label: 'Forest Berry', qty: inv.berry },
    { id: 'ration', label: 'Campfire Ration', qty: inv.ration },
    { id: 'stone_axe', label: 'Stone Axe', qty: inv.stone_axe },
    { id: 'stone_pickaxe', label: 'Stone Pickaxe', qty: inv.stone_pickaxe },
    { id: 'timber_wall', label: 'Timber Wall', qty: inv.timber_wall },
    { id: 'timber_floor', label: 'Timber Floor', qty: inv.timber_floor },
    { id: 'stone_wall', label: 'Stone Block', qty: inv.stone_wall },
    { id: 'campfire', label: 'Campfire', qty: inv.campfire },
  ];

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060c14]/85 p-3 sm:p-6 pointer-events-auto">
      <div className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl bg-[#0d1824] border border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Backpack className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-extrabold text-white">Backpack & Crafting Bench</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Inventory Column */}
          <div>
            <h3 className="text-xs uppercase tracking-wider text-slate-400 font-bold mb-2">
              Carried Inventory
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {itemRows.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl bg-[#081018] border border-slate-700/80 px-3 py-2 flex items-center justify-between"
                >
                  <span className="text-xs text-slate-200 font-medium truncate">{row.label}</span>
                  <span className="font-mono text-xs font-bold text-amber-300 tabular-nums ml-2">
                    {row.qty}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={inv.berry <= 0}
                onClick={() => onEat('berry')}
                className="min-h-[44px] px-3 rounded-xl bg-rose-900/60 hover:bg-rose-800/70 disabled:opacity-40 border border-rose-500/40 text-xs font-bold text-rose-100 cursor-pointer"
              >
                Eat Berry ({inv.berry})
              </button>
              <button
                type="button"
                disabled={inv.ration <= 0}
                onClick={() => onEat('ration')}
                className="min-h-[44px] px-3 rounded-xl bg-amber-900/60 hover:bg-amber-800/70 disabled:opacity-40 border border-amber-500/40 text-xs font-bold text-amber-100 cursor-pointer"
              >
                Eat Ration ({inv.ration})
              </button>
            </div>
          </div>

          {/* Crafting Column */}
          <div>
            <h3 className="text-xs uppercase tracking-wider text-slate-400 font-bold mb-2">
              Craft Tools & Shelter Blocks
            </h3>
            <div className="space-y-2">
              {CRAFTING_RECIPES.map((rec) => {
                const craftable = canCraftRecipe(world, rec.id);
                const costText = Object.entries(rec.ingredients)
                  .map(([k, v]) => `${v} ${k}`)
                  .join(' + ');
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl bg-[#081018] border border-slate-700/80 p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Hammer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">{rec.name}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">{costText} · {rec.description}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(rec.id === 'timber_wall' ||
                        rec.id === 'timber_floor' ||
                        rec.id === 'stone_wall' ||
                        rec.id === 'campfire') &&
                        inv[rec.id] > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectHotbar(rec.id as SandboxWorldState['selectedHotbar']);
                              onClose();
                            }}
                            className="min-h-[44px] px-2.5 rounded-xl bg-cyan-900/70 hover:bg-cyan-800 text-cyan-100 text-[11px] font-bold cursor-pointer"
                          >
                            Equip
                          </button>
                        )}
                      <button
                        type="button"
                        disabled={!craftable}
                        onClick={() => onCraft(rec.id)}
                        className="min-h-[44px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold cursor-pointer"
                      >
                        Craft
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface QuestJournalModalProps {
  quest: QuestProgressState;
  inventory: SandboxWorldState['inventory'];
  onClose: () => void;
}

export const QuestJournalModal: React.FC<QuestJournalModalProps> = ({ quest, inventory, onClose }) => {
  const hasTool = inventory.stone_axe > 0 || inventory.stone_pickaxe > 0;
  const steps = [
    {
      label: 'Speak with Kael in the Village clearing',
      done: quest.stage !== 'meet_kael' || quest.completed,
    },
    {
      label: `Gather Wood (${Math.min(3, inventory.wood)}/3) & Stone (${Math.min(2, inventory.stone)}/2) and craft a Stone Axe or Pickaxe`,
      done: hasTool || quest.completed,
    },
    {
      label: `Build 2 shelter blocks (${Math.min(2, quest.blocksPlaced)}/2 placed)`,
      done: quest.blocksPlaced >= 2 || quest.completed,
    },
    {
      label: 'Return to Kael to finish the Village Homestead Quest',
      done: quest.completed,
    },
  ];

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060c14]/85 p-4 pointer-events-auto">
      <div className="w-full max-w-md rounded-2xl bg-[#0d1824] border border-slate-700 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-extrabold text-white">Island Journal · Village Homestead</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="space-y-2">
          {steps.map((st, idx) => (
            <div
              key={idx}
              className={`rounded-xl border px-3 py-2.5 flex items-start gap-2.5 text-xs ${
                st.done
                  ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-100'
                  : 'bg-[#081018] border-slate-700 text-slate-200'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 mt-0.5 ${st.done ? 'text-emerald-400' : 'text-slate-600'}`}
              />
              <span>{st.label}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 rounded-xl bg-[#081018] border border-slate-700/80 p-3 text-xs text-slate-300 space-y-1">
          <div className="font-bold text-amber-300 flex items-center gap-1.5">
            <Trees className="w-3.5 h-3.5" /> Island Regions
          </div>
          <p>Village: Central clearing with Hearth Checkpoint & Supply Stall.</p>
          <p>Forest (West & South): Timber trees & wild Forest Berries.</p>
          <p>Rocky Highlands (Northeast cliffs): Stone boulders & Sky Ore veins.</p>
        </div>
      </div>
    </div>
  );
};

export interface NpcDialogueModalProps {
  turn: NpcDialogueTurn;
  aiEnhancing: boolean;
  onSelectChoice: (choiceId: NpcDialogueChoice['id']) => void;
  onAskCustomQuestion: (q: string) => void;
  onClose: () => void;
}

export const NpcDialogueModal: React.FC<NpcDialogueModalProps> = ({
  turn,
  aiEnhancing,
  onSelectChoice,
  onAskCustomQuestion,
  onClose,
}) => {
  const [customQ, setCustomQ] = useState('');
  return (
    <div className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-[#060c14]/80 p-3 sm:p-6 pointer-events-auto">
      <div className="w-full max-w-lg rounded-2xl bg-[#0d1824] border border-amber-500/40 p-4 sm:p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-amber-300 flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              <span>{turn.speaker}</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {turn.scheduleLabel} · Mood: {turn.moodLabel} · Trust{' '}
              <span className="font-mono text-emerald-300 tabular-nums">{turn.trust}/100</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Leave
          </button>
        </div>

        <p className="mt-3 rounded-xl bg-[#081018] border border-slate-700 p-3.5 text-sm text-slate-100 leading-relaxed">
          {turn.text}
        </p>

        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {turn.choices.map((ch) => (
            <button
              key={ch.id}
              type="button"
              disabled={ch.disabled}
              onClick={() => onSelectChoice(ch.id)}
              className={`min-h-[44px] px-3 rounded-xl text-left text-xs font-bold border transition cursor-pointer ${
                ch.id === 'progress_quest'
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400'
                  : 'bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-slate-100 border-slate-600'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!customQ.trim() || aiEnhancing) return;
            onAskCustomQuestion(customQ.trim());
            setCustomQ('');
          }}
        >
          <input
            type="text"
            value={customQ}
            onChange={(e) => setCustomQ(e.target.value)}
            placeholder="Ask Kael anything (works offline)..."
            aria-label="Ask Kael"
            className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#081018] border border-slate-700 text-xs text-white"
          />
          <button
            type="submit"
            disabled={!customQ.trim() || aiEnhancing}
            className="min-h-[44px] px-3 rounded-xl bg-cyan-700 hover:bg-cyan-600 disabled:opacity-45 text-xs font-bold text-white cursor-pointer"
          >
            {aiEnhancing ? '...' : 'Ask'}
          </button>
        </form>
      </div>
    </div>
  );
};

export interface PauseSettingsModalProps {
  qualityPreset: QualityPreset;
  metrics: SandboxPerformanceMetrics;
  hasSaved: boolean;
  saveStatusText: string;
  onChangeQuality: (q: QualityPreset) => void;
  onSaveWorld: () => void;
  onLoadWorld: () => void;
  onResume: () => void;
  onReturnToTitle: () => void;
}

export const PauseSettingsModal: React.FC<PauseSettingsModalProps> = ({
  qualityPreset,
  metrics,
  hasSaved,
  saveStatusText,
  onChangeQuality,
  onSaveWorld,
  onLoadWorld,
  onResume,
  onReturnToTitle,
}) => {
  const presetInfo = QUALITY_PRESETS[qualityPreset];
  const [bindings, setBindings] = useState<Partial<Record<LiveGameplaySlotId, LiveSlotBinding>>>(() =>
    liveAssetBridge.getBindings()
  );
  const [targetSlot, setTargetSlot] = useState<LiveGameplaySlotId | 'auto'>('auto');
  const [assetStatus, setAssetStatus] = useState('');
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    setBindings(liveAssetBridge.getBindings());
    return liveAssetBridge.subscribe(() => {
      setBindings(liveAssetBridge.getBindings());
    });
  }, []);

  const sandboxSlots = LIVE_GAMEPLAY_SLOTS.filter((s) => s.category === '3d' || s.category === 'audio');

  const handleSandboxAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await liveAssetBridge.importAndBindFile(file, targetSlot);
    if (!res.ok) {
      setAssetStatus(`Rejected: ${res.error}`);
      return;
    }
    const slotLabel = res.slotApplied
      ? LIVE_GAMEPLAY_SLOTS.find((s) => s.id === res.slotApplied)?.label ?? res.slotApplied
      : 'Vault';
    setAssetStatus(
      `Applied ${res.asset.id} (${res.asset.mime}${res.triangleCount ? `, ${res.triangleCount} tris` : ''}) -> ${slotLabel}`
    );
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060c14]/85 p-3 sm:p-4 pointer-events-auto">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#0d1824] border border-slate-700 p-4 sm:p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            <Pause className="w-4 h-4 text-amber-400" />
            <span>Sandbox Paused & Settings</span>
          </h2>
        </div>

        <div className="mt-4">
          <span className="block text-xs font-bold text-slate-300 mb-1.5">
            Graphics Quality Preset ({presetInfo.label})
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(['low', 'medium', 'high'] as QualityPreset[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChangeQuality(q)}
                className={`min-h-[44px] rounded-xl text-xs font-bold border cursor-pointer ${
                  qualityPreset === q
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-[#081018] text-slate-300 border-slate-700'
                }`}
              >
                {q.toUpperCase()}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400 font-mono tabular-nums">
            Measured: {metrics.fps} FPS · {metrics.frameTimeMs.toFixed(1)} ms · Scale{' '}
            {Math.round((metrics.renderScale ?? 1) * 100)}% ({metrics.powerMode ?? 'active'}) ·{' '}
            {metrics.drawCalls} calls · RAM {metrics.ramMb !== null ? `${metrics.ramMb} MB` : 'N/A'}
          </p>
        </div>

        {/* Live Gameplay Custom Asset Hot-Swap */}
        <div className="mt-4 rounded-xl bg-[#081018] border border-slate-700/80 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-cyan-300">
              Live Custom Assets (GLB · PNG/SVG/WEBP · OGG/WEBM)
            </span>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <select
              aria-label="Target Sandbox Asset Slot"
              value={targetSlot}
              onChange={(e) => setTargetSlot(e.target.value as LiveGameplaySlotId | 'auto')}
              className="w-full sm:flex-1 min-w-0 max-w-full min-h-[40px] rounded-xl bg-[#0d1824] border border-slate-700 px-2.5 text-xs text-slate-100"
            >
              <option value="auto">Auto-Detect Slot</option>
              {sandboxSlots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.accepts})
                </option>
              ))}
            </select>
            <input
              ref={fileRef}
              type="file"
              accept=".png,.svg,.webp,.jpg,.jpeg,.glb,.gltf,.ogg,.webm,.wav,.mp3"
              onChange={(ev) => void handleSandboxAssetUpload(ev)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full sm:w-auto min-h-[40px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>
          </div>

          {assetStatus && (
            <p className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1">
              {assetStatus}
            </p>
          )}

          {sandboxSlots.some((s) => bindings[s.id]) && (
            <div className="space-y-1 pt-1">
              {sandboxSlots.map((s) => {
                const active = bindings[s.id];
                if (!active) return null;
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 text-[11px] bg-[#0d1824] border border-slate-800 rounded-lg px-2 py-1"
                  >
                    <span className="truncate text-slate-200">
                      <strong className="text-cyan-300">{s.label}:</strong> {active.assetId}
                    </span>
                    <button
                      type="button"
                      aria-label={`Clear ${s.label}`}
                      onClick={() => liveAssetBridge.clearSlot(s.id)}
                      className="text-rose-300 hover:text-rose-200 p-1 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {saveStatusText && (
          <p className="mt-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200">
            {saveStatusText}
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={onResume}
            className="min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
          >
            Resume Island
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onSaveWorld}
              className="min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Save World</span>
            </button>
            <button
              type="button"
              disabled={!hasSaved}
              onClick={onLoadWorld}
              className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 border border-slate-600 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Load Save</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="min-h-[44px] rounded-xl bg-transparent hover:bg-slate-800 text-slate-300 font-semibold text-xs cursor-pointer"
          >
            Return to Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};

export interface RespawnOverlayProps {
  secondsLeft: number;
  onConfirmRespawn: () => void;
}

export const RespawnOverlay: React.FC<RespawnOverlayProps> = ({ secondsLeft, onConfirmRespawn }) => (
  <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#18090c]/90 p-4 pointer-events-auto">
    <div className="w-full max-w-sm rounded-2xl bg-[#160b0f] border border-rose-500/50 p-6 text-center shadow-2xl">
      <ShieldAlert className="w-9 h-9 text-rose-400 mx-auto" />
      <h2 className="mt-2 text-xl font-extrabold text-white">You Collapsed</h2>
      <p className="mt-1.5 text-sm text-rose-200">
        Returning to the Village Hearth Checkpoint with your carried inventory intact.
      </p>
      <p className="mt-3 font-mono text-lg font-bold text-amber-300 tabular-nums">
        {secondsLeft.toFixed(1)}s
      </p>
      <button
        type="button"
        onClick={onConfirmRespawn}
        className="mt-4 w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
      >
        Respawn at Village
      </button>
    </div>
  </div>
);

export interface VictoryOverlayProps {
  seed: number;
  blocksBuilt: number;
  trust: number;
  onSaveAndContinue: () => void;
  onReturnToTitle: () => void;
}

export const VictoryOverlay: React.FC<VictoryOverlayProps> = ({
  seed,
  blocksBuilt,
  trust,
  onSaveAndContinue,
  onReturnToTitle,
}) => (
  <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060c14]/88 p-4 pointer-events-auto">
    <div className="w-full max-w-md rounded-2xl bg-[#0d1824] border border-emerald-500/50 p-6 text-center shadow-2xl">
      <Sparkles className="w-9 h-9 text-amber-400 mx-auto" />
      <h2 className="mt-2 text-2xl font-extrabold text-white">Village Homestead Complete</h2>
      <p className="mt-1.5 text-sm text-slate-300">
        You gathered resources across the island, forged a tool, built shelter, and earned Kael&apos;s trust.
      </p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-[#081018] border border-slate-700 p-2.5">
          <div className="text-[11px] text-slate-400">Seed</div>
          <div className="font-mono text-sm font-bold text-white tabular-nums">{seed}</div>
        </div>
        <div className="rounded-xl bg-[#081018] border border-slate-700 p-2.5">
          <div className="text-[11px] text-slate-400">Built</div>
          <div className="font-mono text-sm font-bold text-emerald-300 tabular-nums">{blocksBuilt}</div>
        </div>
        <div className="rounded-xl bg-[#081018] border border-slate-700 p-2.5">
          <div className="text-[11px] text-slate-400">Trust</div>
          <div className="font-mono text-sm font-bold text-amber-300 tabular-nums">{trust}</div>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          onClick={onSaveAndContinue}
          className="min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
        >
          Save World & Keep Exploring
        </button>
        <button
          type="button"
          onClick={onReturnToTitle}
          className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs cursor-pointer"
        >
          Return to Title Screen
        </button>
      </div>
    </div>
  </div>
);
