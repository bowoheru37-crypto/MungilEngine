import { ART_STYLES, BAYER_4X4, getStyleSpec, type ArtStyleSpec } from './artStyles.ts';
import { encodeRgbaToCrispDataUrl } from './imageForge.ts';
import { clamp, clampByte, parseHexRgb, rec709Luma } from './runtime/core.ts';
import type { ArtStyleId } from './types.ts';

export const ALL_ART_STYLE_IDS: readonly ArtStyleId[] = Object.freeze(
  Object.keys(ART_STYLES) as ArtStyleId[],
);

export interface ArtStyleFilterPreview {
  styleId: ArtStyleId;
  label: string;
  lightType: string;
  lightColor: string;
  palette: ArtStyleSpec['palette'];
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  dataUrl: string;
}

const luma = rec709Luma;

function parsePaletteRgbs(palette: readonly string[]): Array<[number, number, number]> {
  return palette.map((hex) => parseHexRgb(hex));
}

function nearestPaletteColor(
  r: number,
  g: number,
  b: number,
  palette: readonly [number, number, number][]
): [number, number, number] {
  let best = palette[0] ?? [0, 0, 0];
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i]!;
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    const dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best;
}

/**
 * Resamples an RGBA buffer down to a bounded thumbnail dimension (zero extra allocations per pixel).
 */
export function resampleRgbaBuffer(
  srcWidth: number,
  srcHeight: number,
  srcRgba: Uint8ClampedArray,
  dstWidth: number,
  dstHeight: number,
  nearest = false
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const dw = Number.isFinite(dstWidth) ? Math.max(8, Math.min(256, Math.floor(dstWidth))) : 8;
  const dh = Number.isFinite(dstHeight) ? Math.max(8, Math.min(256, Math.floor(dstHeight))) : 8;
  const out = new Uint8ClampedArray(dw * dh * 4);
  if (
    !Number.isFinite(srcWidth) ||
    !Number.isFinite(srcHeight) ||
    srcWidth < 1 ||
    srcHeight < 1 ||
    srcWidth > 4096 ||
    srcHeight > 4096
  ) {
    return { width: dw, height: dh, rgba: out };
  }
  const sw = Math.floor(srcWidth);
  const sh = Math.floor(srcHeight);

  if (srcRgba.length < sw * sh * 4) {
    return { width: dw, height: dh, rgba: out };
  }

  if (nearest || sw <= dw) {
    for (let y = 0; y < dh; y++) {
      const sy = Math.min(sh - 1, Math.floor((y * sh) / dh));
      for (let x = 0; x < dw; x++) {
        const sx = Math.min(sw - 1, Math.floor((x * sw) / dw));
        const sIdx = (sy * sw + sx) * 4;
        const dIdx = (y * dw + x) * 4;
        out[dIdx] = srcRgba[sIdx]!;
        out[dIdx + 1] = srcRgba[sIdx + 1]!;
        out[dIdx + 2] = srcRgba[sIdx + 2]!;
        out[dIdx + 3] = srcRgba[sIdx + 3]!;
      }
    }
    return { width: dw, height: dh, rgba: out };
  }

  for (let y = 0; y < dh; y++) {
    const gy = ((y + 0.5) * sh) / dh - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(gy)));
    const y1 = Math.max(0, Math.min(sh - 1, y0 + 1));
    const fy = gy - y0;
    for (let x = 0; x < dw; x++) {
      const gx = ((x + 0.5) * sw) / dw - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(gx)));
      const x1 = Math.max(0, Math.min(sw - 1, x0 + 1));
      const fx = gx - x0;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const dIdx = (y * dw + x) * 4;

      for (let c = 0; c < 4; c++) {
        const top = srcRgba[i00 + c]! * (1 - fx) + srcRgba[i10 + c]! * fx;
        const bot = srcRgba[i01 + c]! * (1 - fx) + srcRgba[i11 + c]! * fx;
        out[dIdx + c] = clampByte(top * (1 - fy) + bot * fy);
      }
    }
  }

  return { width: dw, height: dh, rgba: out };
}

/**
 * Applies a deterministic, low-CPU procedural art style filter matching each of the 13 ART_STYLES.
 */
export function applyProceduralArtStyleFilter(
  width: number,
  height: number,
  srcRgba: Uint8ClampedArray,
  styleId: ArtStyleId
): Uint8ClampedArray {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096
  ) {
    return new Uint8ClampedArray(0);
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  const totalPixels = w * h;
  const out = new Uint8ClampedArray(totalPixels * 4);
  if (srcRgba.length < totalPixels * 4) return out;

  const spec = getStyleSpec(styleId);
  const pal = parsePaletteRgbs(spec.palette);
  const accent = parseHexRgb(spec.lightColor);
  const bgColor = pal[0] ?? [10, 14, 24];

  const getPx = (px: number, py: number): [number, number, number, number] => {
    const cx = Math.max(0, Math.min(w - 1, px));
    const cy = Math.max(0, Math.min(h - 1, py));
    const idx = (cy * w + cx) * 4;
    return [srcRgba[idx]!, srcRgba[idx + 1]!, srcRgba[idx + 2]!, srcRgba[idx + 3]!];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      let r = srcRgba[idx]!;
      let g = srcRgba[idx + 1]!;
      let b = srcRgba[idx + 2]!;
      const a = srcRgba[idx + 3]!;

      // Transparent pixels receive a subtle styled studio card background so every filter card reads clearly
      if (a < 16) {
        const dy = y / Math.max(1, h - 1);
        out[idx] = clampByte(bgColor[0] * (1 - dy * 0.25) + (pal[1]?.[0] ?? bgColor[0]) * dy * 0.35);
        out[idx + 1] = clampByte(bgColor[1] * (1 - dy * 0.25) + (pal[1]?.[1] ?? bgColor[1]) * dy * 0.35);
        out[idx + 2] = clampByte(bgColor[2] * (1 - dy * 0.25) + (pal[1]?.[2] ?? bgColor[2]) * dy * 0.35);
        out[idx + 3] = 255;
        continue;
      }

      if (styleId === 'pixel') {
        const bx = (x >> 1) << 1;
        const by = (y >> 1) << 1;
        const [pr, pg, pb] = getPx(bx, by);
        const snap = nearestPaletteColor(pr, pg, pb, pal);
        r = clampByte(pr * 0.35 + snap[0] * 0.65);
        g = clampByte(pg * 0.35 + snap[1] * 0.65);
        b = clampByte(pb * 0.35 + snap[2] * 0.65);
      } else if (styleId === 'retro') {
        const bayer = (BAYER_4X4[(y & 3) * 4 + (x & 3)]! - 7.5) * 3.5;
        const snap = nearestPaletteColor(
          clampByte(r + bayer),
          clampByte(g + bayer),
          clampByte(b + bayer),
          pal
        );
        const scan = (y & 1) === 0 ? 1.0 : 0.84;
        r = clampByte(snap[0] * scan);
        g = clampByte(snap[1] * scan);
        b = clampByte(snap[2] * scan);
      } else if (styleId === 'anime' || styleId === 'vector') {
        const [nr, ng, nb, na] = getPx(x + 1, y);
        const [dr, dg, db, da] = getPx(x, y + 1);
        const edgeDelta =
          Math.abs(luma(r, g, b) - luma(nr, ng, nb)) +
          Math.abs(luma(r, g, b) - luma(dr, dg, db)) +
          Math.abs(a - na) +
          Math.abs(a - da);
        const edgeThreshold = styleId === 'vector' ? 54 : 68;
        if (edgeDelta > edgeThreshold) {
          r = pal[0]?.[0] ?? 18;
          g = pal[0]?.[1] ?? 18;
          b = pal[0]?.[2] ?? 28;
        } else {
          const bands = styleId === 'vector' ? 4 : 3;
          const qr = Math.round((r / 255) * bands) * (255 / bands);
          const qg = Math.round((g / 255) * bands) * (255 / bands);
          const qb = Math.round((b / 255) * bands) * (255 / bands);
          const snap = nearestPaletteColor(qr, qg, qb, pal);
          r = clampByte(qr * 0.55 + snap[0] * 0.45);
          g = clampByte(qg * 0.55 + snap[1] * 0.45);
          b = clampByte(qb * 0.55 + snap[2] * 0.45);
        }
      } else if (styleId === 'clay') {
        const [lR, lG, lB] = getPx(x - 1, y);
        const [rR, rG, rB] = getPx(x + 1, y);
        const [uR, uG, uB] = getPx(x, y - 1);
        const [dR, dG, dB] = getPx(x, y + 1);
        const avgR = (r * 2 + lR + rR + uR + dR) / 6;
        const avgG = (g * 2 + lG + rG + uG + dG) / 6;
        const avgB = (b * 2 + lB + rB + uB + dB) / 6;
        const snap = nearestPaletteColor(avgR, avgG, avgB, pal);
        r = clampByte(avgR * 0.48 + snap[0] * 0.34 + 245 * 0.18);
        g = clampByte(avgG * 0.48 + snap[1] * 0.34 + 225 * 0.18);
        b = clampByte(avgB * 0.48 + snap[2] * 0.34 + 215 * 0.18);
      } else if (styleId === 'cyberpunk') {
        const [cR] = getPx(x - 2, y);
        const [, , cB] = getPx(x + 2, y);
        const lum = luma(r, g, b);
        const neonCyan = lum > 130 ? 38 : 10;
        const neonMag = lum > 165 ? 45 : 8;
        r = clampByte(cR * 0.7 + neonMag + (lum < 55 ? 8 : 0));
        g = clampByte(g * 0.72 + neonCyan);
        b = clampByte(Math.min(255, cB * 0.85 + 48 + neonCyan));
      } else if (styleId === 'dark') {
        const lum = luma(r, g, b);
        const dx = (x / Math.max(1, w - 1) - 0.5) * 2;
        const dy = (y / Math.max(1, h - 1) - 0.5) * 2;
        const vignette = Math.max(0.32, 1 - (dx * dx + dy * dy) * 0.42);
        const ember = r > g * 1.25 && r > 120 ? 1.25 : 0.75;
        r = clampByte((lum * 0.48 + r * 0.52) * vignette * ember);
        g = clampByte((lum * 0.55 + g * 0.45) * vignette * 0.78);
        b = clampByte((lum * 0.62 + b * 0.38) * vignette * 0.92);
      } else if (styleId === 'flat') {
        const snap = nearestPaletteColor(r, g, b, pal);
        r = snap[0];
        g = snap[1];
        b = snap[2];
      } else if (styleId === 'watercolor') {
        const [lR, lG, lB] = getPx(x - 1, y);
        const [rR, rG, rB] = getPx(x + 1, y);
        const [uR, uG, uB] = getPx(x, y - 1);
        const [dR, dG, dB] = getPx(x, y + 1);
        const washR = (r + lR + rR + uR + dR) / 5;
        const washG = (g + lG + rG + uG + dG) / 5;
        const washB = (b + lB + rB + uB + dB) / 5;
        const paperGrain = ((x * 13 + y * 29) % 11) - 5;
        r = clampByte(washR * 0.78 + 247 * 0.22 + paperGrain);
        g = clampByte(washG * 0.78 + 237 * 0.22 + paperGrain);
        b = clampByte(washB * 0.78 + 226 * 0.22 + paperGrain);
      } else if (styleId === 'isometric') {
        const gridLine = (x + y) % 14 === 0 || (x - y + h) % 14 === 0;
        const sunLift = x * 0.5 + (h - y) * 0.5 > (w + h) * 0.28 ? 1.12 : 0.92;
        const snap = nearestPaletteColor(r * sunLift, g * sunLift, b * sunLift, pal);
        r = clampByte((r * 0.55 + snap[0] * 0.45) * (gridLine ? 0.86 : 1));
        g = clampByte((g * 0.55 + snap[1] * 0.45) * (gridLine ? 0.86 : 1));
        b = clampByte((b * 0.55 + snap[2] * 0.45) * (gridLine ? 0.9 : 1));
      } else if (styleId === 'raycast') {
        const distCenter = Math.abs(y / Math.max(1, h - 1) - 0.5) * 2;
        const fog = Math.max(0.28, 1 - (1 - distCenter) * 0.45);
        const vertBar = (x % 3 === 0 ? 0.9 : 1.04);
        const snap = nearestPaletteColor(r, g, b, pal);
        r = clampByte((r * 0.5 + snap[0] * 0.5) * fog * vertBar);
        g = clampByte((g * 0.5 + snap[1] * 0.5) * fog * vertBar + (1 - fog) * accent[1] * 0.25);
        b = clampByte((b * 0.5 + snap[2] * 0.5) * fog * vertBar + (1 - fog) * accent[2] * 0.22);
      } else if (styleId === 'lowpoly') {
        // Low-poly planar facet quantization with subtle triangular seam crease
        const cell = Math.max(6, Math.min(18, Math.floor(Math.min(w, h) / 24)));
        const gx = Math.floor(x / cell);
        const gy = Math.floor(y / cell);
        const lx = (x % cell) / cell;
        const ly = (y % cell) / cell;
        const upperTri = lx + ly < 1;
        const sx = Math.min(w - 1, gx * cell + Math.floor(cell * (upperTri ? 0.25 : 0.75)));
        const sy = Math.min(h - 1, gy * cell + Math.floor(cell * (upperTri ? 0.25 : 0.75)));
        const [fr, fg, fb] = getPx(sx, sy);
        const snap = nearestPaletteColor(fr, fg, fb, pal);
        const facetTilt = upperTri ? 1.08 : 0.91;
        const onDiag = Math.abs(lx + ly - 1) < 0.08 ? 0.88 : 1;
        r = clampByte((fr * 0.58 + snap[0] * 0.42) * facetTilt * onDiag);
        g = clampByte((fg * 0.58 + snap[1] * 0.42) * facetTilt * onDiag);
        b = clampByte((fb * 0.58 + snap[2] * 0.42) * facetTilt * onDiag);
      } else {
        // realistis (Mobile PBR-Lite filmic S-curve + warm ambient lift)
        const sCurve = (v: number): number => {
          const n = v / 255;
          const contrasted = n * n * (3 - 2 * n);
          return clampByte(contrasted * 255);
        };
        r = clampByte(sCurve(r) * 0.9 + accent[0] * 0.1);
        g = clampByte(sCurve(g) * 0.92 + accent[1] * 0.08);
        b = clampByte(sCurve(b) * 0.9 + 18 * 0.1);
      }

      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = a < 255 ? 255 : a;
    }
  }

  return out;
}

/**
 * Generates real-time preview thumbnails for all 13 ART_STYLES from an RGBA buffer or scene canvas.
 */
export function buildAllArtStyleFilterPreviews(input: {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  previewWidth?: number;
  previewHeight?: number;
}): ArtStyleFilterPreview[] {
  const pw = Math.max(24, Math.min(128, Math.floor(input.previewWidth ?? 72)));
  const ph = Math.max(24, Math.min(128, Math.floor(input.previewHeight ?? 54)));
  const downsampled = resampleRgbaBuffer(input.width, input.height, input.rgba, pw, ph, false);

  return ALL_ART_STYLE_IDS.map((styleId) => {
    const spec = ART_STYLES[styleId];
    const filtered = applyProceduralArtStyleFilter(
      downsampled.width,
      downsampled.height,
      downsampled.rgba,
      styleId
    );
    return {
      styleId,
      label: spec.label,
      lightType: spec.lightType,
      lightColor: spec.lightColor,
      palette: spec.palette,
      width: downsampled.width,
      height: downsampled.height,
      rgba: filtered,
      dataUrl: encodeRgbaToCrispDataUrl(downsampled.width, downsampled.height, filtered, styleId === 'pixel' || styleId === 'retro' || styleId === 'raycast' ? 'pixel-grid' : 'continuous'),
    };
  });
}

/**
 * Renders a deterministic procedural snapshot of the active game scene when a DOM canvas capture is unavailable
 * (e.g. headless Node tests, initial studio load, or cross-tab switching).
 */
export function synthesizeSceneThumbnailRgba(
  styleId: ArtStyleId,
  width = 72,
  height = 54
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const w = Math.max(16, width);
  const h = Math.max(16, height);
  const rgba = new Uint8ClampedArray(w * h * 4);
  const spec = getStyleSpec(styleId);
  const skyTop = parseHexRgb(spec.palette[1] ?? '#162038');
  const skyBot = parseHexRgb(spec.palette[2] ?? '#253559');
  const ground = parseHexRgb(spec.palette[3] ?? '#3b5280');
  const hero = parseHexRgb(spec.palette[4] ?? '#f59e0b');
  const glow = parseHexRgb(spec.palette[5] ?? '#fbbf24');
  const enemy = parseHexRgb(spec.palette[7] ?? '#ef4444');
  const accent = parseHexRgb(spec.palette[8] ?? '#22d3ee');

  for (let y = 0; y < h; y++) {
    const ty = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const horizon = h * 0.58 + Math.sin(x * 0.12) * 3;
      if (y < horizon) {
        const f = y / Math.max(1, horizon);
        rgba[idx] = clampByte(skyTop[0] * (1 - f) + skyBot[0] * f);
        rgba[idx + 1] = clampByte(skyTop[1] * (1 - f) + skyBot[1] * f);
        rgba[idx + 2] = clampByte(skyTop[2] * (1 - f) + skyBot[2] * f);
      } else {
        const checker = ((x >> 3) + (y >> 3)) & 1;
        rgba[idx] = clampByte(ground[0] * (checker ? 0.92 : 1.06));
        rgba[idx + 1] = clampByte(ground[1] * (checker ? 0.92 : 1.06));
        rgba[idx + 2] = clampByte(ground[2] * (checker ? 0.92 : 1.06));
      }
      rgba[idx + 3] = 255;

      // Lantern orb glow
      const distSun = Math.hypot(x - w * 0.72, y - h * 0.28);
      if (distSun < 8) {
        const m = 1 - distSun / 8;
        rgba[idx] = clampByte(rgba[idx]! * (1 - m) + glow[0] * m);
        rgba[idx + 1] = clampByte(rgba[idx + 1]! * (1 - m) + glow[1] * m);
        rgba[idx + 2] = clampByte(rgba[idx + 2]! * (1 - m) + glow[2] * m);
      }

      // Hero silhouette on left
      if (Math.hypot(x - w * 0.34, y - h * 0.56) < 7) {
        rgba[idx] = hero[0];
        rgba[idx + 1] = hero[1];
        rgba[idx + 2] = hero[2];
      }
      // Enemy crystal sentinel on right
      if (Math.hypot(x - w * 0.68, y - h * 0.62) < 6) {
        rgba[idx] = enemy[0];
        rgba[idx + 1] = enemy[1];
        rgba[idx + 2] = enemy[2];
      }
      // Companion spark
      if (Math.hypot(x - w * 0.22, y - h * 0.42) < 3) {
        rgba[idx] = accent[0];
        rgba[idx + 1] = accent[1];
        rgba[idx + 2] = accent[2];
      }
    }
  }
  return { width: w, height: h, rgba };
}


/** A content description independent from the renderer used to depict it. */
export interface ProceduralSceneSpec {
  readonly subject: 'landscape' | 'mountain' | 'forest' | 'beach' | 'abstract';
  readonly seed: number;
  readonly mood?: 'warm' | 'cool' | 'neutral' | 'dramatic';
  readonly horizon?: number;
}

/** A renderer choice; pixel is deliberately one option, not the shared scene representation. */
export type ProceduralStyleProfile =
  | 'vector'
  | 'painterly'
  | 'watercolor'
  | 'realistic-nature'
  | 'pixel';

export interface ProceduralSceneRenderOptions {
  readonly width?: number;
  readonly height?: number;
  readonly scene: ProceduralSceneSpec;
  readonly style: ProceduralStyleProfile;
}

export interface ProceduralSceneRenderResult {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  readonly style: ProceduralStyleProfile;
  readonly sceneSeed: number;
  readonly colorField: 'continuous-v1';
}

const SCENE_MAX_DIMENSION = 768;
const SCENE_MAX_PIXELS = 589_824;

function sceneMix(a: number, b: number, amount: number): number {
  const t = clamp(amount, 0, 1);
  return a + (b - a) * t;
}

function sceneHash(x: number, y: number, seed: number): number {
  let value = Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(y | 0, 0x5f356495) ^ (seed | 0);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value ^= value >>> 16;
  return (value >>> 0) / 0x1_0000_0000;
}

function sceneValueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = sceneHash(ix, iy, seed);
  const b = sceneHash(ix + 1, iy, seed);
  const c = sceneHash(ix, iy + 1, seed);
  const d = sceneHash(ix + 1, iy + 1, seed);
  return sceneMix(sceneMix(a, b, sx), sceneMix(c, d, sx), sy);
}

function sceneFbm(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += sceneValueNoise(x * frequency, y * frequency, seed + octave * 1013) * amplitude;
    normalizer += amplitude;
    frequency *= 2.03;
    amplitude *= 0.5;
  }
  return normalizer > 0 ? sum / normalizer : 0;
}

function landscapeColorField(u: number, v: number, scene: ProceduralSceneSpec): [number, number, number] {
  const seed = scene.seed | 0;
  const horizon = clamp(scene.horizon ?? 0.58, 0, 1);
  const warm = scene.mood === 'warm' ? 1 : scene.mood === 'cool' ? -1 : scene.mood === 'dramatic' ? 0.35 : 0;
  const skyTop: [number, number, number] = warm > 0 ? [57, 91, 143] : warm < 0 ? [35, 75, 124] : [48, 96, 151];
  const skyBottom: [number, number, number] = warm > 0 ? [250, 174, 120] : warm < 0 ? [112, 151, 190] : [191, 202, 211];
  const skyT = clamp(v / Math.max(0.08, horizon), 0, 1);
  let r = sceneMix(skyTop[0], skyBottom[0], skyT);
  let g = sceneMix(skyTop[1], skyBottom[1], skyT);
  let b = sceneMix(skyTop[2], skyBottom[2], skyT);

  const sunU = 0.73;
  const sunV = horizon * 0.48;
  const sunDistance = Math.hypot(u - sunU, (v - sunV) * 1.25);
  const glow = Math.pow(clamp(1 - sunDistance * 2.5, 0, 1), 2);
  r = sceneMix(r, 255, glow * 0.58);
  g = sceneMix(g, warm < 0 ? 218 : 225, glow * 0.52);
  b = sceneMix(b, warm < 0 ? 230 : 178, glow * 0.4);

  const farRidge = horizon - 0.09 + (sceneFbm(u * 3.2, 0.7, seed + 11, 4) - 0.5) * 0.19;
  const nearRidge = horizon + 0.055 + (sceneFbm(u * 4.8, 2.3, seed + 29, 4) - 0.5) * 0.22;
  if (v >= farRidge) {
    const shade = clamp((v - farRidge) * 2.2, 0, 1);
    const snow = clamp((sceneFbm(u * 15, v * 12, seed + 37, 3) - 0.67) * 3, 0, 1);
    r = sceneMix(93, 48, shade);
    g = sceneMix(111, 69, shade);
    b = sceneMix(132, 98, shade);
    r = sceneMix(r, 231, snow * 0.55);
    g = sceneMix(g, 238, snow * 0.55);
    b = sceneMix(b, 245, snow * 0.55);
  }
  if (v >= nearRidge) {
    const detail = sceneFbm(u * 26, v * 23, seed + 53, 4);
    const variation = sceneFbm(u * 7, v * 9, seed + 67, 3);
    r = sceneMix(27, 112, detail * 0.75 + variation * 0.25);
    g = sceneMix(62, 139, detail * 0.75 + variation * 0.25);
    b = sceneMix(43, 76, detail * 0.75 + variation * 0.25);
    const light = clamp((u - 0.35) * 0.5 + (horizon - v) * 0.6, 0, 1);
    r *= 0.78 + light * 0.32;
    g *= 0.78 + light * 0.32;
    b *= 0.78 + light * 0.32;
  }
  if (v < farRidge) {
    const cloud = sceneFbm(u * 5.4 + seed * 0.0001, v * 10.5, seed + 83, 4);
    const cloudMask = clamp((cloud - 0.57) * 3.8, 0, 1);
    r = sceneMix(r, 249, cloudMask * 0.62);
    g = sceneMix(g, 249, cloudMask * 0.62);
    b = sceneMix(b, 247, cloudMask * 0.62);
  }
  if (scene.subject === 'forest' && v > horizon) {
    const canopy = sceneFbm(u * 38, v * 28, seed + 97, 3);
    const forestMask = clamp((canopy - 0.38) * 2.1, 0, 1);
    r = sceneMix(r, 20 + canopy * 40, forestMask * 0.8);
    g = sceneMix(g, 54 + canopy * 65, forestMask * 0.8);
    b = sceneMix(b, 34 + canopy * 22, forestMask * 0.8);
  } else if (scene.subject === 'beach' && v > horizon) {
    const wave = Math.sin(u * 36 + sceneFbm(u * 8, v * 9, seed + 109, 3) * 5);
    const shore = clamp((wave - 0.25) * 0.7, 0, 1);
    r = sceneMix(43, 211, shore);
    g = sceneMix(112, 190, shore);
    b = sceneMix(142, 139, shore);
  } else if (scene.subject === 'abstract') {
    const flow = sceneFbm(u * 5 + v * 2, v * 5 - u, seed + 127, 5);
    r = sceneMix(r, 211, flow * 0.35);
    g = sceneMix(g, 91, flow * 0.3);
    b = sceneMix(b, 177, flow * 0.45);
  }
  return [clamp(r / 255, 0, 1) * 255, clamp(g / 255, 0, 1) * 255, clamp(b / 255, 0, 1) * 255];
}

/**
 * Renders a continuous procedural scene field through independent style samplers.
 * Non-pixel profiles never quantize to the ART_STYLES palette or use nearest-neighbor enlargement.
 * This bounded CPU renderer is intended for still-image generation and previews, not a diffusion replacement.
 */
export function renderProceduralScene(input: ProceduralSceneRenderOptions): ProceduralSceneRenderResult {
  if (!input || !input.scene || !Number.isSafeInteger(input.scene.seed)) {
    throw new TypeError('PROCEDURAL_SCENE_REQUIRES_SAFE_INTEGER_SEED');
  }
  if (!['landscape', 'mountain', 'forest', 'beach', 'abstract'].includes(input.scene.subject)) {
    throw new RangeError('PROCEDURAL_SCENE_SUBJECT_UNSUPPORTED');
  }
  if (!['vector', 'painterly', 'watercolor', 'realistic-nature', 'pixel'].includes(input.style)) {
    throw new RangeError('PROCEDURAL_STYLE_UNSUPPORTED');
  }
  const width = input.width ?? 512;
  const height = input.height ?? 512;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 16 || height < 16 || width > SCENE_MAX_DIMENSION || height > SCENE_MAX_DIMENSION ||
      width * height > SCENE_MAX_PIXELS) {
    throw new RangeError('PROCEDURAL_SCENE_DIMENSIONS_OUT_OF_RANGE');
  }
  if (input.scene.horizon !== undefined &&
      (!Number.isFinite(input.scene.horizon) || input.scene.horizon < 0.25 || input.scene.horizon > 0.82)) {
    throw new RangeError('PROCEDURAL_SCENE_HORIZON_OUT_OF_RANGE');
  }
  if (input.scene.mood !== undefined && !['warm', 'cool', 'neutral', 'dramatic'].includes(input.scene.mood)) {
    throw new RangeError('PROCEDURAL_SCENE_MOOD_UNSUPPORTED');
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  const seed = input.scene.seed | 0;
  const pixelStep = input.style === 'pixel' ? 3 : 1;
  const pixelPalette = input.style === 'pixel' ? parsePaletteRgbs(getStyleSpec('pixel').palette) : undefined;
  const sample = (u: number, v: number): [number, number, number] => {
    if (input.style === 'painterly') {
      const warp = sceneFbm(u * 9, v * 9, seed + 151, 3) - 0.5;
      return landscapeColorField(clamp(u + warp * 0.018, 0, 1), clamp(v - warp * 0.014, 0, 1), input.scene);
    }
    if (input.style === 'watercolor') {
      const warp = sceneFbm(u * 13, v * 13, seed + 173, 3) - 0.5;
      const base = landscapeColorField(clamp(u + warp * 0.025, 0, 1), clamp(v + warp * 0.02, 0, 1), input.scene);
      const wash = sceneFbm(u * 31, v * 31, seed + 191, 2);
      return [sceneMix(base[0], 248, 0.12 + wash * 0.08), sceneMix(base[1], 241, 0.12 + wash * 0.08), sceneMix(base[2], 230, 0.12 + wash * 0.08)];
    }
    return landscapeColorField(u, v, input.scene);
  };

  for (let y = 0; y < height; y += pixelStep) {
    for (let x = 0; x < width; x += pixelStep) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const base = sample(u, v);
      const detail = input.style === 'realistic-nature' ? sceneFbm(u * 48, v * 48, seed + 211, 3) : 0.5;
      const grain = input.style === 'realistic-nature' ? (sceneHash(x, y, seed + 223) - 0.5) * 5 : 0;
      const stroke = input.style === 'painterly' ? sceneFbm(u * 19, v * 19, seed + 239, 2) : 0.5;
      const watercolorEdge = input.style === 'watercolor' ? Math.abs(sceneFbm(u * 22, v * 22, seed + 251, 2) - 0.5) : 0;
      let r = base[0];
      let g = base[1];
      let b = base[2];
      if (input.style === 'realistic-nature') {
        const lighting = 0.91 + detail * 0.2;
        r = r * lighting + grain;
        g = g * lighting + grain;
        b = b * lighting + grain;
      } else if (input.style === 'painterly') {
        const variation = (stroke - 0.5) * 18;
        r += variation;
        g += variation * 0.82;
        b += variation * 0.64;
      } else if (input.style === 'watercolor') {
        const edgePigment = watercolorEdge * 15;
        r -= edgePigment;
        g -= edgePigment * 0.8;
        b -= edgePigment * 0.5;
      } else if (input.style === 'vector') {
        const edge = sceneFbm(u * 10, v * 10, seed + 263, 2);
        const flatShade = edge > 0.58 ? 0.94 : edge < 0.32 ? 1.035 : 1;
        r *= flatShade;
        g *= flatShade;
        b *= flatShade;
      } else {
        const quantized = nearestPaletteColor(r, g, b, pixelPalette!);
        r = quantized[0];
        g = quantized[1];
        b = quantized[2];
      }
      const value = [clampByte(r), clampByte(g), clampByte(b), 255] as const;
      for (let dy = 0; dy < pixelStep && y + dy < height; dy += 1) {
        for (let dx = 0; dx < pixelStep && x + dx < width; dx += 1) {
          const index = ((y + dy) * width + x + dx) * 4;
          rgba[index] = value[0];
          rgba[index + 1] = value[1];
          rgba[index + 2] = value[2];
          rgba[index + 3] = 255;
        }
      }
    }
  }
  return { width, height, rgba, style: input.style, sceneSeed: input.scene.seed, colorField: 'continuous-v1' };
}
