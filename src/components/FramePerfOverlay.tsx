import React, { useEffect, useRef, useState } from 'react';

export const PERF_RING_CAPACITY = 60;

export interface FramePerfBuffers {
  frameMs: Float32Array;
  workMs: Float32Array;
  head: number;
  count: number;
  scratch: Float32Array;
}

export function createFramePerfBuffers(capacity = PERF_RING_CAPACITY): FramePerfBuffers {
  return {
    frameMs: new Float32Array(capacity),
    workMs: new Float32Array(capacity),
    head: 0,
    count: 0,
    scratch: new Float32Array(capacity),
  };
}

export function pushFramePerfSample(
  buffers: FramePerfBuffers,
  frameDeltaMs: number,
  jsWorkMs: number,
): void {
  const cap = buffers.frameMs.length;
  buffers.frameMs[buffers.head] = frameDeltaMs;
  buffers.workMs[buffers.head] = jsWorkMs;
  buffers.head = (buffers.head + 1) % cap;
  if (buffers.count < cap) {
    buffers.count += 1;
  }
}

interface FramePerfStats {
  fps: number;
  avgMs: number;
  p95Ms: number;
  workMs: number;
}

interface FramePerfOverlayProps {
  buffersRef: React.MutableRefObject<FramePerfBuffers>;
  targetFps: number;
  renderScale: number;
}

function computeStatsInto(buffers: FramePerfBuffers): FramePerfStats {
  const count = buffers.count;
  if (count === 0) {
    return { fps: 0, avgMs: 0, p95Ms: 0, workMs: 0 };
  }
  const cap = buffers.frameMs.length;
  const start = (buffers.head - count + cap) % cap;
  let sumFrame = 0;
  let sumWork = 0;
  const sorted = buffers.scratch;

  for (let i = 0; i < count; i += 1) {
    const idx = (start + i) % cap;
    const f = buffers.frameMs[idx];
    sumFrame += f;
    sumWork += buffers.workMs[idx];
    sorted[i] = f;
  }

  // Insertion sort on pre-allocated scratch slice (<= 60 items, zero heap allocations).
  for (let i = 1; i < count; i += 1) {
    const val = sorted[i];
    let j = i - 1;
    while (j >= 0 && sorted[j] > val) {
      sorted[j + 1] = sorted[j];
      j -= 1;
    }
    sorted[j + 1] = val;
  }

  const avgMs = sumFrame / count;
  const p95Idx = Math.min(count - 1, Math.floor(count * 0.95));
  const p95Ms = sorted[p95Idx];
  const avgWorkMs = sumWork / count;
  const fps = avgMs > 0 ? Math.min(120, Math.max(1, Math.round(1000 / avgMs))) : 0;
  return { fps, avgMs, p95Ms, workMs: avgWorkMs };
}

export const FramePerfOverlay: React.FC<FramePerfOverlayProps> = ({
  buffersRef,
  targetFps,
  renderScale,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stats, setStats] = useState<FramePerfStats>(() => computeStatsInto(buffersRef.current));
  const targetMs = 1000 / Math.max(1, targetFps);

  useEffect(() => {
    const drawGraph = () => {
      const canvas = canvasRef.current;
      const buffers = buffersRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = 180;
      const height = 40;
      const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const maxScaleMs = Math.max(targetMs * 2, 50);
      const count = buffers.count;
      const cap = buffers.frameMs.length;
      const barStep = width / cap;
      const barW = Math.max(1.5, barStep - 1);
      const startOffset = cap - count;
      const ringStart = (buffers.head - count + cap) % cap;

      for (let i = 0; i < count; i += 1) {
        const idx = (ringStart + i) % cap;
        const ms = buffers.frameMs[idx];
        const norm = Math.min(1, ms / maxScaleMs);
        const h = Math.max(2, Math.round(norm * (height - 2)));
        const x = (startOffset + i) * barStep;
        if (ms <= targetMs * 1.08) {
          ctx.fillStyle = '#34d399';
        } else if (ms <= targetMs * 1.45) {
          ctx.fillStyle = '#fbbf24';
        } else {
          ctx.fillStyle = '#f87171';
        }
        ctx.fillRect(x, height - h, barW, h);
      }

      // Dashed target frame budget line (33.3ms for 30 FPS eco, 16.7ms for 60 FPS).
      const budgetY = Math.max(1, Math.min(height - 1, Math.round(height - (targetMs / maxScaleMs) * (height - 2))));
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, budgetY + 0.5);
      ctx.lineTo(width, budgetY + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    drawGraph();
    const timer = window.setInterval(() => {
      setStats(computeStatsInto(buffersRef.current));
      drawGraph();
    }, 250);
    return () => window.clearInterval(timer);
  }, [buffersRef, targetMs]);

  return (
    <div
      className="pointer-events-none self-end bg-[#0f1623]/92 border border-slate-700/70 rounded-xl px-2.5 py-2 flex flex-col gap-1.5 shadow-lg"
      role="status"
      aria-live="off"
      aria-label="Real-time frame performance graph"
    >
      <div className="flex items-baseline justify-between gap-3 text-[10px] font-mono tabular-nums text-slate-300">
        <span>
          <strong className={stats.avgMs <= targetMs * 1.08 ? 'text-emerald-400' : stats.avgMs <= targetMs * 1.45 ? 'text-amber-300' : 'text-rose-400'}>
            {stats.fps} FPS
          </strong>
          <span className="text-slate-500"> / {targetFps}</span>
        </span>
        <span className="text-slate-400">{Math.round(renderScale * 100)}% res</span>
      </div>
      <canvas
        ref={canvasRef}
        className="block w-[180px] h-[40px] rounded bg-slate-950/80 border border-slate-800/80"
      />
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-400">
        <span>Avg {stats.avgMs.toFixed(1)}ms</span>
        <span>P95 {stats.p95Ms.toFixed(1)}ms</span>
        <span>JS {stats.workMs.toFixed(1)}ms</span>
      </div>
    </div>
  );
};
