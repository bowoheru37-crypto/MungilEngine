import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  BatterySaverUtility,
  DynamicResolutionScaler,
  computeDeviceResolutionBudget,
  detectLowEndHardwareHeuristic,
  type EffectTier,
  type HardwareProfileLike,
} from '../engine/powerScaler';

export interface ResolutionScaleState {
  width: number;
  height: number;
  cssWidth: number;
  cssHeight: number;
  pixelRatio: number;
  renderScale: number;
  devicePixelRatio: number;
  clampedDpr: number;
  effectTier: EffectTier;
  lowEndHardware: boolean;
}

export interface ResolutionScalerHandle {
  getCanvas: () => HTMLCanvasElement | null;
  getScaler: () => DynamicResolutionScaler;
  recordFrame: (frameWorkMs: number, observedFps?: number, maxScaleCap?: number) => ResolutionScaleState;
  syncCanvasSize: (maxScaleCap?: number) => ResolutionScaleState;
  getState: () => ResolutionScaleState;
}

export interface ResolutionScalerProps {
  /** Fixed logical canvas width (e.g., 800 for fixed 2D coordinate space). Omit to size dynamically from container. */
  logicalWidth?: number;
  /** Fixed logical canvas height (e.g., 450). Omit to size dynamically from container. */
  logicalHeight?: number;
  /** Target frame pacing (30 FPS for eco / Itel A70, 60 FPS for standard/high). */
  targetFps?: number;
  minScale?: number;
  maxScale?: number;
  initialScale?: number;
  /** Upper bound for effective devicePixelRatio (default 1.5; capped further on low-end mobile). */
  maxDpr?: number;
  /** Force low-end hardware DPR clamp; auto-detected from navigator when omitted. */
  lowEndHardware?: boolean;
  /** Cap DPR to 1.0 when running under software WebGL (e.g. SwiftShader). */
  isSoftwareGl?: boolean;
  /** Optional shared BatterySaverUtility used to cap scale in low-battery or idle states. */
  batterySaver?: BatterySaverUtility;
  /** Optional external performance metrics feed when parent drives the RAF loop. */
  metrics?: { workMs?: number; fps?: number; maxScaleCap?: number };
  /**
   * Optional standalone lightweight frame-delta observer when host does not call `recordFrame()`.
   * Keep false (default) when wrapping an existing game/render RAF loop to prevent competing schedulers.
   */
  selfSampleFps?: boolean;
  /** Optional pass-through ref to the underlying <canvas> element. */
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  className?: string;
  canvasClassName?: string;
  style?: React.CSSProperties;
  canvasStyle?: React.CSSProperties;
  id?: string;
  ariaLabel?: string;
  onScaleChange?: (state: ResolutionScaleState) => void;
  onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
  children?: React.ReactNode;
}

/**
 * ResolutionScaler — Canonical React canvas wrapper bound to DynamicResolutionScaler.
 * Dynamically adapts canvas backing dimensions from live window.devicePixelRatio (with matchMedia
 * DPR tracking), container ResizeObserver bounds, and frame performance metrics so entry-level
 * Android hardware (e.g. Itel A70) maintains steady 30–60 FPS without fill-rate stalls.
 */
export const ResolutionScaler = forwardRef<ResolutionScalerHandle, ResolutionScalerProps>(
  function ResolutionScaler(
    {
      logicalWidth,
      logicalHeight,
      targetFps = 30,
      minScale = 0.55,
      maxScale = 1.0,
      initialScale = 0.85,
      maxDpr = 1.5,
      lowEndHardware,
      isSoftwareGl = false,
      batterySaver,
      metrics,
      selfSampleFps = false,
      canvasRef: externalCanvasRef,
      className = 'relative w-full h-full',
      canvasClassName = 'w-full h-full block',
      style,
      canvasStyle,
      id,
      ariaLabel,
      onScaleChange,
      onPointerDown,
      children,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const internalCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const onScaleChangeRef = useRef(onScaleChange);
    onScaleChangeRef.current = onScaleChange;

    const detectedLowEnd = useMemo(() => {
      if (typeof lowEndHardware === 'boolean') return lowEndHardware;
      if (typeof navigator === 'undefined') return false;
      return detectLowEndHardwareHeuristic(navigator as unknown as HardwareProfileLike);
    }, [lowEndHardware]);

    const scalerRef = useRef<DynamicResolutionScaler | null>(null);
    if (!scalerRef.current) {
      scalerRef.current = new DynamicResolutionScaler({
        targetFps,
        minScale,
        maxScale,
        initialScale,
        maxDpr,
        sampleCount: 36,
      });
    }

    const getCanvasEl = useCallback(
      (): HTMLCanvasElement | null => externalCanvasRef?.current ?? internalCanvasRef.current,
      [externalCanvasRef]
    );

    const setCanvasRefs = useCallback(
      (node: HTMLCanvasElement | null) => {
        internalCanvasRef.current = node;
        if (externalCanvasRef && 'current' in externalCanvasRef) {
          (externalCanvasRef as React.MutableRefObject<HTMLCanvasElement | null>).current = node;
        }
      },
      [externalCanvasRef]
    );

    const lastAppliedRef = useRef<ResolutionScaleState>({
      width: logicalWidth ?? 800,
      height: logicalHeight ?? 450,
      cssWidth: logicalWidth ?? 800,
      cssHeight: logicalHeight ?? 450,
      pixelRatio: initialScale,
      renderScale: initialScale,
      devicePixelRatio: 1,
      clampedDpr: 1,
      effectTier: 'balanced',
      lowEndHardware: detectedLowEnd,
    });

    const syncCanvasSize = useCallback(
      (maxScaleCapOverride?: number): ResolutionScaleState => {
        const scaler = scalerRef.current!;
        if (typeof maxScaleCapOverride === 'number' && Number.isFinite(maxScaleCapOverride)) {
          scaler.setMaxScaleCap(maxScaleCapOverride);
        } else if (batterySaver) {
          scaler.setMaxScaleCap(
            batterySaver.getRecommendedMaxScale(typeof performance !== 'undefined' ? performance.now() : 0)
          );
        }

        const container = containerRef.current;
        const canvas = getCanvasEl();
        const rawW =
          typeof logicalWidth === 'number' && Number.isFinite(logicalWidth)
            ? logicalWidth
            : container?.clientWidth || canvas?.clientWidth || 800;
        const rawH =
          typeof logicalHeight === 'number' && Number.isFinite(logicalHeight)
            ? logicalHeight
            : container?.clientHeight || canvas?.clientHeight || 450;
        const rawDpr =
          typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
            ? window.devicePixelRatio
            : 1;

        const budget = computeDeviceResolutionBudget({
          logicalWidth: rawW,
          logicalHeight: rawH,
          devicePixelRatio: rawDpr,
          maxDpr,
          renderScale: scaler.renderScale,
          maxScaleCap: scaler.maxScaleCap,
          minScale: scaler.minScale,
          lowEndHardware: detectedLowEnd,
          isSoftwareGl,
        });

        const nextState: ResolutionScaleState = {
          width: budget.backingWidth,
          height: budget.backingHeight,
          cssWidth: budget.cssWidth,
          cssHeight: budget.cssHeight,
          pixelRatio: budget.effectivePixelRatio,
          renderScale: budget.effectiveScale,
          devicePixelRatio: rawDpr,
          clampedDpr: budget.clampedDpr,
          effectTier: scaler.effectTier,
          lowEndHardware: detectedLowEnd,
        };

        const prev = lastAppliedRef.current;
        const changed =
          prev.width !== nextState.width ||
          prev.height !== nextState.height ||
          Math.abs(prev.pixelRatio - nextState.pixelRatio) > 0.005;

        if (canvas && (changed || canvas.width !== nextState.width || canvas.height !== nextState.height)) {
          canvas.width = nextState.width;
          canvas.height = nextState.height;
        }

        if (changed) {
          lastAppliedRef.current = nextState;
          onScaleChangeRef.current?.(nextState);
        } else {
          lastAppliedRef.current = nextState;
        }
        return nextState;
      },
      [batterySaver, detectedLowEnd, getCanvasEl, isSoftwareGl, logicalHeight, logicalWidth, maxDpr]
    );

    const recordFrame = useCallback(
      (frameWorkMs: number, observedFps?: number, maxScaleCap?: number): ResolutionScaleState => {
        const scaler = scalerRef.current!;
        batterySaver?.recordFrameWorkMs(frameWorkMs);
        if (typeof maxScaleCap === 'number' && Number.isFinite(maxScaleCap)) {
          scaler.setMaxScaleCap(maxScaleCap);
        }
        scaler.recordFrame(frameWorkMs, observedFps);
        return syncCanvasSize(maxScaleCap);
      },
      [batterySaver, syncCanvasSize]
    );

    useImperativeHandle(
      ref,
      () => ({
        getCanvas: getCanvasEl,
        getScaler: () => scalerRef.current!,
        recordFrame,
        syncCanvasSize,
        getState: () => lastAppliedRef.current,
      }),
      [getCanvasEl, recordFrame, syncCanvasSize]
    );

    // Sync targetFps changes cleanly without reconstructing scaler
    useEffect(() => {
      scalerRef.current?.setTargetFps(targetFps);
      syncCanvasSize();
    }, [targetFps, syncCanvasSize]);

    // Optional external metrics prop bridge
    useEffect(() => {
      if (!metrics) return;
      if (typeof metrics.workMs === 'number') {
        recordFrame(metrics.workMs, metrics.fps, metrics.maxScaleCap);
      } else if (typeof metrics.maxScaleCap === 'number') {
        syncCanvasSize(metrics.maxScaleCap);
      }
    }, [metrics, recordFrame, syncCanvasSize]);

    // Observe container size & live window.devicePixelRatio changes with clean teardown
    useEffect(() => {
      syncCanvasSize();
      const container = containerRef.current;

      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined' && container) {
        resizeObserver = new ResizeObserver(() => {
          syncCanvasSize();
        });
        resizeObserver.observe(container);
      }

      const onWinResize = () => syncCanvasSize();
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', onWinResize);
      }

      let activeMediaQuery: MediaQueryList | null = null;
      let removeMediaListener: (() => void) | null = null;

      const watchDpr = () => {
        removeMediaListener?.();
        removeMediaListener = null;
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const dpr = window.devicePixelRatio || 1;
        const mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
        const onChange = () => {
          syncCanvasSize();
          watchDpr();
        };
        if (typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', onChange);
          removeMediaListener = () => mq.removeEventListener('change', onChange);
        } else if (typeof mq.addListener === 'function') {
          mq.addListener(onChange);
          removeMediaListener = () => mq.removeListener(onChange);
        }
        activeMediaQuery = mq;
      };
      watchDpr();

      return () => {
        resizeObserver?.disconnect();
        if (typeof window !== 'undefined') {
          window.removeEventListener('resize', onWinResize);
        }
        removeMediaListener?.();
        activeMediaQuery = null;
        void activeMediaQuery;
      };
    }, [syncCanvasSize]);

    // Optional standalone frame-delta sampler when parent does not manage its own RAF loop
    useEffect(() => {
      if (!selfSampleFps || typeof requestAnimationFrame === 'undefined') return;
      let rafId = 0;
      let lastTs = performance.now();
      const loop = (now: number) => {
        rafId = requestAnimationFrame(loop);
        const dtMs = Math.min(100, Math.max(1, now - lastTs));
        lastTs = now;
        const estWorkMs = Math.max(1, dtMs * 0.65);
        const obsFps = 1000 / dtMs;
        recordFrame(estWorkMs, obsFps);
      };
      rafId = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(rafId);
    }, [recordFrame, selfSampleFps]);

    return (
      <div
        ref={containerRef}
        id={id}
        className={className}
        style={style}
        onPointerDown={onPointerDown}
      >
        <canvas
          ref={setCanvasRefs}
          width={logicalWidth ?? 800}
          height={logicalHeight ?? 450}
          aria-label={ariaLabel}
          className={canvasClassName}
          style={canvasStyle}
        />
        {children}
      </div>
    );
  }
);
