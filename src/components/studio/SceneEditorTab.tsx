import React, { useEffect, useRef, useState } from 'react';
import { Layers, Plus } from 'lucide-react';
import { drawSceneEditorCanvas } from '../../canvas/gameRenderer';
import { ColliderShapeKind, PhysicsPresetId, createUniqueId } from '../../engine/models';
import {
  PHYSICS_PRESETS,
  applyPhysicsPreset,
  detectEntityOverlaps,
  groupEntitiesIntoContainer,
  toggleEntityTrigger,
  ungroupContainer,
  updateEntityCollider,
  updateEntityTransform,
} from '../../engine/sceneHierarchy';
import { soundEngine } from '../../engine/soundEngine';
import { useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

export const StudioSceneEditorTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;
  const entities = state.sceneEntities;
  const [selectedId, setSelectedId] = useState(entities[0]?.id ?? 'ent_bowo');
  const [selectedMultiIds, setSelectedMultiIds] = useState<string[]>(['ent_bowo', 'ent_luma']);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const selected = entities.find((e) => e.id === selectedId) ?? entities[0];
  const overlaps = detectEntityOverlaps(entities);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawSceneEditorCanvas(ctx, c.width, c.height, entities, selectedId, selectedMultiIds);
  }, [entities, selectedId, selectedMultiIds]);

  const toSceneCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return { sx: 180, sy: 120 };
    const rect = c.getBoundingClientRect();
    return {
      sx: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 360,
      sy: ((e.clientY - rect.top) / Math.max(1, rect.height)) * 240,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const { sx, sy } = toSceneCoords(e);
    let bestId = selectedId;
    let bestDist = Infinity;
    for (const node of entities) {
      if (!node.visible) continue;
      const d = Math.hypot(node.x - sx, node.y - sy);
      if (d < bestDist) {
        bestDist = d;
        bestId = node.id;
      }
    }
    if (bestDist < 42) {
      setSelectedId(bestId);
      draggingRef.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current || !selected) return;
    const { sx, sy } = toSceneCoords(e);
    store.updateSettings((s) => ({
      ...s,
      sceneEntities: updateEntityTransform(s.sceneEntities, selected.id, { x: sx, y: sy }),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base">Interactive Scene &amp; Collision Editor</h3>
            <p className="text-xs text-[var(--text-muted)]">Drag entitas di kanvas · Keep-World Container Math · Overlap Detector</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => store.executeLocalMcpTool('spawn_entity')}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/40 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Spawn Slime
            </button>
            <button
              type="button"
              onClick={() => {
                const { entities: grouped, containerId } = groupEntitiesIntoContainer(entities, selectedMultiIds, 'Squad Alpha');
                if (containerId) {
                  soundEngine.playSfx('switch');
                  store.updateSettings((s) => ({ ...s, sceneEntities: grouped }));
                  setSelectedId(containerId);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--surface-variant)] border border-[var(--border)] flex items-center gap-1"
            >
              <Layers className="w-3.5 h-3.5" /> Group ({selectedMultiIds.length})
            </button>
            {selected?.kind === 'container' && (
              <button
                type="button"
                onClick={() => {
                  const ungrouped = ungroupContainer(entities, selected.id);
                  store.updateSettings((s) => ({ ...s, sceneEntities: ungrouped }));
                  setSelectedId(ungrouped[0]?.id ?? createUniqueId('ent'));
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--danger)]/15 text-[var(--danger)] border border-[var(--danger)]/40"
              >
                Ungroup
              </button>
            )}
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={540}
          height={360}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          className="w-full h-60 rounded-xl border border-[var(--border)] touch-none cursor-grab active:cursor-grabbing"
        />

        {/* Overlap Status */}
        <div className="rounded-xl bg-[var(--surface-variant)]/70 p-2.5 text-xs space-y-1">
          <p className="font-semibold text-[var(--primary)]">
            Collision Status: {overlaps.length === 0 ? 'Aman (No Overlap)' : `${overlaps.length} Pair Detected`}
          </p>
          {overlaps.map((o, idx) => (
            <p key={idx} className={o.near ? 'text-[var(--tertiary)]' : 'text-[var(--danger)]'}>
              {o.aName} ↔ {o.bName}: {o.near ? 'Dekat (<8px)' : `Overlap ${o.penetrationPx.toFixed(1)}px`}
              {o.isTriggerOverlap ? ' [Trigger]' : ''}
            </p>
          ))}
        </div>
      </div>

      {/* Hierarchy List */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
        <h4 className="font-display font-bold text-sm">Hierarchy ({entities.length} nodes)</h4>
        <div className="space-y-1.5 max-h-48 overflow-y-auto">
          {entities.map((node) => {
            const isSel = node.id === selectedId;
            const checked = selectedMultiIds.includes(node.id);
            return (
              <div
                key={node.id}
                className={`flex items-center justify-between rounded-xl px-3 py-1.5 border text-xs ${
                  isSel ? 'border-[var(--primary)] bg-[var(--primary)]/15' : 'border-[var(--border)] bg-[var(--surface-variant)]/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(node.id)}
                  className="flex-1 text-left font-semibold truncate"
                >
                  {node.parentId ? '↳ ' : ''}
                  {node.name} <span className="font-mono text-[10px] text-[var(--text-muted)]">[{node.kind}]</span>
                </button>
                {node.kind !== 'container' && (
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setSelectedMultiIds((prev) =>
                        e.target.checked ? [...prev, node.id] : prev.filter((id) => id !== node.id)
                      );
                    }}
                    className="w-4 h-4 accent-[var(--primary)]"
                    title="Select for Group Container"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Inspector */}
      {selected && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-display font-bold text-sm">Inspector · {selected.name}</h4>
            <span className="text-xs font-mono text-[var(--text-muted)]">
              ({Math.round(selected.x)}, {Math.round(selected.y)}) · {selected.physics.presetId.toUpperCase()}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <label className="space-y-1">
              <span>X ({Math.round(selected.x)})</span>
              <input
                type="range"
                min={10}
                max={350}
                value={selected.x}
                onChange={(e) =>
                  store.updateSettings((s) => ({
                    ...s,
                    sceneEntities: updateEntityTransform(s.sceneEntities, selected.id, { x: Number(e.target.value) }),
                  }))
                }
                className="w-full accent-[var(--primary)]"
              />
            </label>
            <label className="space-y-1">
              <span>Y ({Math.round(selected.y)})</span>
              <input
                type="range"
                min={10}
                max={230}
                value={selected.y}
                onChange={(e) =>
                  store.updateSettings((s) => ({
                    ...s,
                    sceneEntities: updateEntityTransform(s.sceneEntities, selected.id, { y: Number(e.target.value) }),
                  }))
                }
                className="w-full accent-[var(--primary)]"
              />
            </label>
            <label className="space-y-1">
              <span>Scale ({selected.scaleX.toFixed(2)}x)</span>
              <input
                type="range"
                min={0.5}
                max={2.2}
                step={0.05}
                value={selected.scaleX}
                onChange={(e) => {
                  const sc = Number(e.target.value);
                  store.updateSettings((s) => ({
                    ...s,
                    sceneEntities: updateEntityTransform(s.sceneEntities, selected.id, { scaleX: sc, scaleY: sc }),
                  }));
                }}
                className="w-full accent-[var(--primary)]"
              />
            </label>
            <label className="space-y-1">
              <span>Rot ({Math.round(selected.rotationDeg)}°)</span>
              <input
                type="range"
                min={-180}
                max={180}
                value={selected.rotationDeg}
                onChange={(e) =>
                  store.updateSettings((s) => ({
                    ...s,
                    sceneEntities: updateEntityTransform(s.sceneEntities, selected.id, { rotationDeg: Number(e.target.value) }),
                  }))
                }
                className="w-full accent-[var(--primary)]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs text-[var(--text-muted)]">6 One-Tap Physics Presets</p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {(Object.keys(PHYSICS_PRESETS) as PhysicsPresetId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('ui_toggle');
                    store.updateSettings((s) => ({
                      ...s,
                      sceneEntities: applyPhysicsPreset(s.sceneEntities, selected.id, pid),
                    }));
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                    selected.physics.presetId === pid
                      ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                      : 'bg-[var(--surface-variant)] border-[var(--border)]'
                  }`}
                >
                  {PHYSICS_PRESETS[pid].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex gap-1.5">
              {(['box', 'circle', 'polygon'] as ColliderShapeKind[]).map((ck) => (
                <button
                  key={ck}
                  type="button"
                  onClick={() =>
                    store.updateSettings((s) => ({
                      ...s,
                      sceneEntities: updateEntityCollider(s.sceneEntities, selected.id, { kind: ck }),
                    }))
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                    selected.collider.kind === ck
                      ? 'bg-[var(--secondary)] text-[var(--on-secondary)] border-[var(--secondary)]'
                      : 'bg-[var(--surface-variant)] border-[var(--border)]'
                  }`}
                >
                  {ck.toUpperCase()}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={selected.physics.isTrigger}
                onChange={() =>
                  store.updateSettings((s) => ({
                    ...s,
                    sceneEntities: toggleEntityTrigger(s.sceneEntities, selected.id),
                  }))
                }
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Sensor Trigger</span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
