import { ART_STYLES, getStyleSpec, type ArtStyleSpec } from './artStyles.ts';
import { encodeRgbaToCrispDataUrl } from './imageForge.ts';
import { clampByte, parseHexRgb } from './runtime/core.ts';
import type { ArtStyleId } from './types.ts';

export const ALL_ART_STYLE_IDS: readonly ArtStyleId[] = [
  'pixel',
  'retro',
  'anime',
  'clay',
  'cyberpunk',
  'dark',
  'flat',
  'vector',
  'watercolor',
  'isometric',
  'raycast',
  'realistis',
] as const;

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

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
] as const;

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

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
 * Applies a deterministic, low-CPU procedural art style filter matching each of the 12 ART_STYLES.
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
 * Generates real-time preview thumbnails for all 12 ART_STYLES from an RGBA buffer or scene canvas.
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
      dataUrl: encodeRgbaToCrispDataUrl(downsampled.width, downsampled.height, filtered),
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
