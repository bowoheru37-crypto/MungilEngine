/**
 * Fast, Zero-Paid-Key Text-to-Image Create & Edit Forge (Mungil Engine V7)
 * - Generates diversified 2D sprites, tiles, backgrounds, & 3D-projected emblems from text prompts + GenerationContext
 * - Applies non-destructive pixel/palette edits (palette_swap, recolor_tint, outline_boost, brightness_contrast, flip_x, invert, pixelate_crisp)
 * - Registers produced pixel buffers straight into MPAK7 Binary Asset Cache (<=300MB LRU)
 */

import { getStyleSpec } from './artStyles.ts';
import { assetManager } from './assetManager.ts';
import { computeBytesChecksumUint32, computeChecksum } from './bytecode.ts';
import { diversifyConceptPrompt } from './conceptDiversifier.ts';
import { allocateNonRepeatingEntropy } from './entropy.ts';
import { DEFAULT_GENERATION_CONTEXT, proceduralSpriteEngine } from './generators.ts';
import {
  renderPixelSpriteFromPrompt,
  renderPixelSpriteSheetFromPrompt,
  type RenderPixelSpriteOptions,
  type RenderPixelSpriteSheetOptions,
} from './pixelSpriteEngine.ts';
import { clamp, base64ToUint8, clampByte, clampFinite, isValidBase64, parseHexRgb, rgbToHex, utf8ToBase64 } from './runtime/core.ts';
import { inspectAssetBytes } from './storage.ts';
import type { ArtStyleId, GenerationContext } from './types.ts';

export type ImageForgeEditOp =
  | 'palette_swap'
  | 'recolor_tint'
  | 'outline_boost'
  | 'pixelate_crisp'
  | 'brightness_contrast'
  | 'flip_x'
  | 'invert';

export interface ForgedImageAsset {
  id: string;
  prompt: string;
  width: number;
  height: number;
  styleId: ArtStyleId;
  renderingMode: 'continuous' | 'pixel-grid';
  seed: number;
  salt: number;
  rgba: Uint8ClampedArray;
  dataUrl: string;
  mpak7Key: string;
  provider: 'local-fast-raster-forge' | 'gemini-4-hydrogen-assisted';
  editsApplied: ImageForgeEditOp[];
  paletteHex: string[];
  variantSignature?: string;
  creativeAngle?: string;
  silhouetteLabel?: string;
}

/** Physical skin/material shading is reserved for the PBR style, not painterly media. */
export function usesPhysicalAtelierShading(style: GenerationContext['ArtStyle']): boolean {
  return style === 'semi_realistic_pbr';
}

/**
 * Encodes an RGBA pixel buffer as a crisp SVG mosaic DataURL (works identically in Browser & Node SSR/tests
 * without needing external PNG encoders, and renders crisply on <img> or <canvas>).
 */
export function encodeRgbaToCrispDataUrl(
  width: number, height: number, rgba: Uint8ClampedArray, renderingMode: 'continuous' | 'pixel-grid' = 'continuous'
): string {
  // If browser Canvas2D is available, output native PNG dataURL for ultra-fast GPU texture upload
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
      ctx.putImageData(imgData, 0, 0);
      return canvas.toDataURL('image/png');
    }
  }

  // Deterministic Node/headless SVG RLE span fallback
  const rects: string[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3]!;
      if (a === 0) {
        x++;
        continue;
      }
      const r = rgba[idx]!;
      const g = rgba[idx + 1]!;
      const b = rgba[idx + 2]!;
      let run = 1;
      while (
        x + run < width &&
        rgba[(y * width + x + run) * 4] === r &&
        rgba[(y * width + x + run) * 4 + 1] === g &&
        rgba[(y * width + x + run) * 4 + 2] === b &&
        rgba[(y * width + x + run) * 4 + 3] === a
      ) {
        run++;
      }
      const opacityAttr = a < 255 ? ` fill-opacity="${(a / 255).toFixed(2)}"` : '';
      rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${rgbToHex(r, g, b)}"${opacityAttr}/>`);
      x += run;
    }
  }
  const shapeRendering = renderingMode === 'pixel-grid' ? 'crispEdges' : 'geometricPrecision';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="${shapeRendering}">${rects.join('')}</svg>`;
  const base64 = utf8ToBase64(svg);
  return `data:image/svg+xml;base64,${base64}`;
}

export function nextForgeSalt(): number {
  return allocateNonRepeatingEntropy('image-forge');
}

/** Stable, domain-separated asset identity; not a cryptographic integrity digest. */
function createStableImageFingerprint(identitySource: string): string {
  return computeChecksum(`mungil-image-id-v1:${identitySource}`) +
    computeChecksum(`mungil-image-id-v2:${identitySource}`);
}

/**
 * Generates a bounded deterministic game image/sprite buffer with zero external paid API dependency.
 */
export function createForgedImageFromPrompt(input: {
  prompt: string;
  context?: Partial<GenerationContext>;
  seed?: number;
  salt?: number;
  size?: 64 | 128 | 256;
  transparentBackground?: boolean;
}): ForgedImageAsset {
  const ctx: GenerationContext = { ...DEFAULT_GENERATION_CONTEXT, ...input.context };
  const salt = input.salt === undefined || !Number.isFinite(input.salt)
    ? nextForgeSalt()
    : (input.salt >>> 0);
  const baseSeed = Number.isFinite(input.seed) ? (input.seed! >>> 0) : 7001;
  const effectiveSeed = (baseSeed ^ Math.imul(salt >>> 0, 2654435761)) >>> 0;

  // The salt is the logical run identity: keep the complete local path stateless
  // for explicit (seed, salt) pairs so retries and replay produce identical bytes.
  // Fresh interactive runs already receive a unique salt from nextForgeSalt().
  const diversification = diversifyConceptPrompt({
    prompt: input.prompt,
    seed: baseSeed,
    variationSalt: salt,
    context: ctx,
    avoidRecentRepeat: false,
  });

  const isAtelierRealistic = usesPhysicalAtelierShading(ctx.ArtStyle);
  const loomis = proceduralSpriteEngine.generate(input.prompt, baseSeed, ctx, {
    diversification,
    variationSalt: salt,
    ...(isAtelierRealistic
      ? {
          size: 256,
          shadingModel: '5-value' as const,
          enableAmbientOcclusion: true,
          enableSubsurfaceScattering: true,
          enableSilhouetteCleanup: true,
          enableAA: true,
        }
      : {}),
  });
  const styleSpec = getStyleSpec(loomis.styleId);
  const sprite = loomis.sprite;

  const targetSize = input.size ?? (loomis.sprite.renderingMode === 'pixel-grid' ? 64 : 256);
  const rgba = new Uint8ClampedArray(targetSize * targetSize * 4);
  const srcW = sprite.width;
  const srcH = sprite.height;
  const keepTransparent = Boolean(input.transparentBackground);

  // Render diversified stylized backdrop modulated by environmentTwist / harmonic triad (unless cutout transparency is requested)
  const bgRgb = parseHexRgb(styleSpec.palette[0] ?? '#0d1424');
  const bgAltRgb = parseHexRgb(styleSpec.palette[2] ?? styleSpec.palette[1] ?? '#1a2744');
  const accentRgb = parseHexRgb(diversification.harmonicTriad.glowHex || styleSpec.palette[5] || '#ff9e2c');
  const backdropMode = salt === 0 ? 0 : (effectiveSeed >>> 3) % 5; // 0: radial aura, 1: diagonal dusk, 2: horizon band, 3: architectural grid sheen, 4: starfield bokeh
  const paintBackdrop = (dstIdx: number, x: number, y: number) => {
    const nx = x / Math.max(1, targetSize - 1);
    const ny = y / Math.max(1, targetSize - 1);
    let mix = 0;
    let rBase = bgRgb[0];
    let gBase = bgRgb[1];
    let bBase = bgRgb[2];
    if (backdropMode === 1) {
      const diag = clamp(nx * 0.55 + ny * 0.65, 0, 1);
      rBase = bgRgb[0] * (1 - diag) + bgAltRgb[0] * diag;
      gBase = bgRgb[1] * (1 - diag) + bgAltRgb[1] * diag;
      bBase = bgRgb[2] * (1 - diag) + bgAltRgb[2] * diag;
      mix = Math.pow(diag, 2.2) * 0.34;
    } else if (backdropMode === 2) {
      const band = Math.exp(-Math.pow((ny - 0.72) / 0.22, 2));
      mix = band * 0.36;
    } else if (backdropMode === 3) {
      const grid = ((x % 16 === 0) || (y % 16 === 0)) && ny > 0.45 ? 0.16 : 0;
      const glow = Math.max(0, 1 - Math.hypot(nx - 0.5, ny - 0.55) * 1.4) * 0.22;
      mix = Math.min(0.45, grid + glow);
    } else if (backdropMode === 4) {
      const h = Math.imul((x + 1) * 374761393 + (y + 1) * 668265263 + effectiveSeed, 1274126177) >>> 0;
      const star = (h & 255) === 0 && ny < 0.7 ? 0.65 : 0;
      mix = Math.max(star, (1 - ny) * 0.14);
    } else {
      const dx = (x - targetSize * 0.5) / (targetSize * 0.5);
      const dy = (y - targetSize * 0.5) / (targetSize * 0.5);
      mix = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy)) * 0.28;
    }
    rgba[dstIdx] = clampByte(rBase * (1 - mix) + accentRgb[0] * mix);
    rgba[dstIdx + 1] = clampByte(gBase * (1 - mix) + accentRgb[1] * mix);
    rgba[dstIdx + 2] = clampByte(bBase * (1 - mix) + accentRgb[2] * mix);
    rgba[dstIdx + 3] = 255;
  };
  for (let y = 0; y < targetSize; y++) {
    for (let x = 0; x < targetSize; x++) {
      const dstIdx = (y * targetSize + x) * 4;
      if (loomis.sprite.renderingMode === 'pixel-grid') {
        const sx = Math.min(srcW - 1, Math.floor((x / targetSize) * srcW));
        const sy = Math.min(srcH - 1, Math.floor((y / targetSize) * srcH));
        const srcIdx = (sy * srcW + sx) * 4;
        const a = sprite.rgba[srcIdx + 3] ?? 0;
        if (a > 12) {
          rgba[dstIdx] = sprite.rgba[srcIdx]!;
          rgba[dstIdx + 1] = sprite.rgba[srcIdx + 1]!;
          rgba[dstIdx + 2] = sprite.rgba[srcIdx + 2]!;
          rgba[dstIdx + 3] = a;
        } else if (!keepTransparent) {
          paintBackdrop(dstIdx, x, y);
        }
        continue;
      }
      const gx = ((x + 0.5) * srcW) / targetSize - 0.5;
      const gy = ((y + 0.5) * srcH) / targetSize - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(gx)));
      const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(gy)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
      const fx = clamp(gx - x0, 0, 1);
      const fy = clamp(gy - y0, 0, 1);
      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const a00 = (sprite.rgba[i00 + 3] ?? 0) / 255;
      const a10 = (sprite.rgba[i10 + 3] ?? 0) / 255;
      const a01 = (sprite.rgba[i01 + 3] ?? 0) / 255;
      const a11 = (sprite.rgba[i11 + 3] ?? 0) / 255;
      const wa00 = w00 * a00;
      const wa10 = w10 * a10;
      const wa01 = w01 * a01;
      const wa11 = w11 * a11;
      const alpha = wa00 + wa10 + wa01 + wa11;
      const red = (sprite.rgba[i00]! * wa00) + (sprite.rgba[i10]! * wa10) + (sprite.rgba[i01]! * wa01) + (sprite.rgba[i11]! * wa11);
      const green = (sprite.rgba[i00 + 1]! * wa00) + (sprite.rgba[i10 + 1]! * wa10) + (sprite.rgba[i01 + 1]! * wa01) + (sprite.rgba[i11 + 1]! * wa11);
      const blue = (sprite.rgba[i00 + 2]! * wa00) + (sprite.rgba[i10 + 2]! * wa10) + (sprite.rgba[i01 + 2]! * wa01) + (sprite.rgba[i11 + 2]! * wa11);
      const a = clampByte(alpha * 255);
      // Keep clean feathered alpha cutout when requested; otherwise paint diversified stylized backdrop.
      const threshold = keepTransparent ? 0.02 : 0.047;
      if (alpha > threshold) {
        rgba[dstIdx] = clampByte(red / alpha);
        rgba[dstIdx + 1] = clampByte(green / alpha);
        rgba[dstIdx + 2] = clampByte(blue / alpha);
        rgba[dstIdx + 3] = a;
      } else if (!keepTransparent) {
        paintBackdrop(dstIdx, x, y);
      }
    }
  }

  // One content fingerprint owns both the public asset identity and its cache key.
  // Including semantic prompt/style/variation prevents cross-prompt ID collisions
  // when callers intentionally reuse a pinned seed and salt.
  const assetIdentitySource = JSON.stringify([
    input.prompt,
    effectiveSeed,
    diversification.variantSignature,
    ctx.ArtStyle,
    targetSize,
    sprite.renderingMode,
    keepTransparent,
    ctx.CameraPerspective,
    ctx.CameraAngle,
    ctx.LightingBias,
    ctx.BrushTechnique,
    ctx.ColorMood,
    ctx.DressStyle,
    ctx.HairStyle,
    ctx.DimensionMode,
  ]);
  // This stable fingerprint is an asset/cache identity, never a security digest.
  const assetFingerprint = createStableImageFingerprint(assetIdentitySource);
  const mpak7Key = `forge/img_${assetFingerprint}.mpak7`;
  assetManager.putBinaryAsset(mpak7Key, 'sprite', new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength), targetSize, targetSize);

  return {
    id: `img_${assetFingerprint}`,
    prompt: input.prompt,
    width: targetSize,
    height: targetSize,
    styleId: loomis.styleId,
    renderingMode: sprite.renderingMode,
    seed: effectiveSeed,
    salt,
    rgba,
    dataUrl: encodeRgbaToCrispDataUrl(targetSize, targetSize, rgba, sprite.renderingMode),
    mpak7Key,
    provider: 'local-fast-raster-forge',
    editsApplied: [],
    paletteHex: [
      ...styleSpec.palette.slice(0, 4),
      diversification.harmonicTriad.accentHex,
      diversification.harmonicTriad.glowHex,
    ],
    variantSignature: diversification.variantSignature,
    creativeAngle: diversification.creativeAngle,
    silhouetteLabel: diversification.silhouette.label,
  };
}

/**
 * Cache a provider-rendered PNG/JPEG/WebP as a binary MPAK7 texture asset.
 * The source bytes are preserved; decoding/re-encoding is deliberately avoided.
 */
export function cacheExternalGeneratedImage(input: {
  dataUrl: string;
  prompt: string;
  provider: string;
  model: string;
  seed: number;
  variationSalt: number;
  width: number;
  height: number;
}): string {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl);
  if (!match || !isValidBase64(match[2]!)) throw new Error('External image data URL is invalid.');
  const bytes = base64ToUint8(match[2]!);
  if (!bytes.byteLength || bytes.byteLength > 12 * 1024 * 1024) {
    throw new Error('External image exceeds the MPAK7 image cache limit.');
  }
  if (!Number.isSafeInteger(input.width) || !Number.isSafeInteger(input.height)) {
    throw new Error('External image dimensions must be safe integers.');
  }
  const width = input.width;
  const height = input.height;
  if (width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 67_108_864) {
    throw new Error('External image dimensions exceed the MPAK7 cache limit.');
  }

  // Verify the declared MIME and dimensions against the encoded image header.
  // Provider adapters perform their own bounded container validation before caching.
  const mime = match[1]!;
  const extension = mime === 'image/jpeg' ? 'jpg' : mime.slice('image/'.length);
  const inspected = inspectAssetBytes(bytes, `provider-image.${extension}`, {
    maxSingleBytes: 12 * 1024 * 1024,
    maxImageDimension: 8192,
  });
  if (!inspected.ok || inspected.asset.kind !== 'image' || inspected.asset.mime !== mime ||
      !inspected.asset.width || !inspected.asset.height) {
    throw new Error('External image signature or dimensions could not be verified.');
  }
  const actualWidth = inspected.asset.width;
  const actualHeight = inspected.asset.height;
  if (actualWidth !== width || actualHeight !== height) {
    throw new Error('External image dimensions do not match the encoded image bytes.');
  }

  const key = `forge/ai_${computeChecksum([input.provider, input.model, input.seed, input.variationSalt, input.dataUrl].join(':')).slice(0, 16)}.mpak7`;
  assetManager.putBinaryAsset(key, 'texture', new Uint8Array(bytes), actualWidth, actualHeight);
  return key;
}

/**
 * Applies fast pixel/palette edits to an existing ForgedImageAsset without heavy CPU overhead.
 */
export function editForgedImage(
  source: ForgedImageAsset,
  op: ImageForgeEditOp,
  options: { tintHex?: string; amount?: number } = {}
): ForgedImageAsset {
  const { width, height } = source;
  const next = new Uint8ClampedArray(source.rgba);

  if (op === 'flip_x') {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const srcIdx = (y * width + (width - 1 - x)) * 4;
        const dstIdx = (y * width + x) * 4;
        next[dstIdx] = source.rgba[srcIdx]!;
        next[dstIdx + 1] = source.rgba[srcIdx + 1]!;
        next[dstIdx + 2] = source.rgba[srcIdx + 2]!;
        next[dstIdx + 3] = source.rgba[srcIdx + 3]!;
      }
    }
  } else if (op === 'invert') {
    for (let i = 0; i < next.length; i += 4) {
      next[i] = 255 - next[i]!;
      next[i + 1] = 255 - next[i + 1]!;
      next[i + 2] = 255 - next[i + 2]!;
    }
  } else if (op === 'brightness_contrast') {
    const boost = clampFinite(options.amount, 0.2, 3.0, 1.18);
    for (let i = 0; i < next.length; i += 4) {
      next[i] = clampByte((next[i]! - 128) * boost + 136);
      next[i + 1] = clampByte((next[i + 1]! - 128) * boost + 136);
      next[i + 2] = clampByte((next[i + 2]! - 128) * boost + 136);
    }
  } else if (op === 'recolor_tint') {
    const tint = parseHexRgb(options.tintHex ?? '#38bdf8');
    const alpha = clampFinite(options.amount, 0.15, 0.65, 0.34);
    for (let i = 0; i < next.length; i += 4) {
      next[i] = clampByte(next[i]! * (1 - alpha) + tint[0] * alpha);
      next[i + 1] = clampByte(next[i + 1]! * (1 - alpha) + tint[1] * alpha);
      next[i + 2] = clampByte(next[i + 2]! * (1 - alpha) + tint[2] * alpha);
    }
  } else if (op === 'palette_swap') {
    // Rotate RGB channels + golden warmth shift cleanly
    for (let i = 0; i < next.length; i += 4) {
      const r = next[i]!;
      const g = next[i + 1]!;
      const b = next[i + 2]!;
      next[i] = clampByte(g * 0.72 + b * 0.28);
      next[i + 1] = clampByte(b * 0.68 + r * 0.32);
      next[i + 2] = clampByte(r * 0.8 + g * 0.2);
    }
  } else if (op === 'pixelate_crisp') {
    const block = 2;
    for (let y = 0; y < height; y += block) {
      for (let x = 0; x < width; x += block) {
        const sIdx = (y * width + x) * 4;
        const r = source.rgba[sIdx]!;
        const g = source.rgba[sIdx + 1]!;
        const b = source.rgba[sIdx + 2]!;
        const a = source.rgba[sIdx + 3]!;
        for (let dy = 0; dy < block && y + dy < height; dy++) {
          for (let dx = 0; dx < block && x + dx < width; dx++) {
            const dIdx = ((y + dy) * width + (x + dx)) * 4;
            next[dIdx] = r;
            next[dIdx + 1] = g;
            next[dIdx + 2] = b;
            next[dIdx + 3] = a;
          }
        }
      }
    }
  } else if (op === 'outline_boost') {
    // Detect luma edges and crisp-darken rim pixels for sharp silhouette readability
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        const rightIdx = (y * width + (x + 1)) * 4;
        const downIdx = ((y + 1) * width + x) * 4;
        const lumC = source.rgba[idx]! + source.rgba[idx + 1]! + source.rgba[idx + 2]!;
        const lumR = source.rgba[rightIdx]! + source.rgba[rightIdx + 1]! + source.rgba[rightIdx + 2]!;
        const lumD = source.rgba[downIdx]! + source.rgba[downIdx + 1]! + source.rgba[downIdx + 2]!;
        if (Math.abs(lumC - lumR) > 150 || Math.abs(lumC - lumD) > 150) {
          next[idx] = clampByte(next[idx]! * 0.55);
          next[idx + 1] = clampByte(next[idx + 1]! * 0.55);
          next[idx + 2] = clampByte(next[idx + 2]! * 0.55);
        }
      }
    }
  }

  const mpak7Key = `forge/img_edit_${computeChecksum(`${source.id}:${op}:${source.editsApplied.length}`).slice(0, 10)}.mpak7`;
  assetManager.putBinaryAsset(mpak7Key, 'sprite', new Uint8Array(next.buffer, next.byteOffset, next.byteLength), width, height);

  return {
    ...source,
    rgba: next,
    dataUrl: encodeRgbaToCrispDataUrl(width, height, next, source.renderingMode),
    mpak7Key,
    editsApplied: [...source.editsApplied, op],
  };
}

/**
 * Generates a bounded procedural prop/terrain preview card for rapid studio reuse.
 */
export function renderPromptPreviewTile(
  prompt: string,
  style: ArtStyleId,
  seed: number,
  opts?: RenderPixelSpriteOptions
): ForgedImageAsset {
  const sprite = renderPixelSpriteFromPrompt(seed, prompt, style, opts);
  const rgba = new Uint8ClampedArray(sprite.rgba);
  return {
    id: `tile_${(seed >>> 0).toString(36)}`,
    prompt,
    width: sprite.width,
    height: sprite.height,
    styleId: style,
    renderingMode: sprite.renderingMode,
    seed,
    salt: 0,
    rgba,
    dataUrl: encodeRgbaToCrispDataUrl(sprite.width, sprite.height, rgba, sprite.renderingMode),
    mpak7Key: `forge/tile_${(seed >>> 0).toString(36)}.mpak7`,
    provider: 'local-fast-raster-forge',
    editsApplied: [],
    paletteHex: getStyleSpec(style).palette.slice(0, 6),
  };
}

export interface ForgedSpriteSheetAsset extends ForgedImageAsset {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  poses: string[];
}

/**
 * Generates a V8 multi-frame / multi-pose sprite sheet with a fresh run salt by default.
 * Explicit prompt/seed/salt tuples replay deterministically; salt 0 pins the baseline.
 */
export function createForgedSpriteSheetFromPrompt(input: {
  prompt: string;
  styleId: ArtStyleId;
  seed?: number;
  variationSalt?: number;
  sheetOptions?: RenderPixelSpriteSheetOptions;
}): ForgedSpriteSheetAsset {
  const baseSeed = Number.isFinite(input.seed) ? (input.seed! >>> 0) : 7001;
  // Every new interactive sprite-sheet request gets a fresh run identity.
  // Pass variationSalt: 0 explicitly when a reproducible baseline is required.
  const salt = input.variationSalt !== undefined && Number.isFinite(input.variationSalt)
    ? (input.variationSalt >>> 0)
    : nextForgeSalt();
  const effectiveSeed = salt === 0 ? baseSeed : ((baseSeed ^ Math.imul(salt, 2654435761)) >>> 0);
  const diversification = salt === 0
    ? undefined
    : diversifyConceptPrompt({
        prompt: input.prompt,
        seed: baseSeed,
        variationSalt: salt,
        // Explicit run identity must replay independently of process history.
        // New interactive runs already receive a fresh variationSalt upstream.
        avoidRecentRepeat: false,
      });
  const effectivePrompt = diversification ? diversification.enrichedPrompt : input.prompt;
  const sheet = renderPixelSpriteSheetFromPrompt(effectiveSeed, effectivePrompt, input.styleId, input.sheetOptions);
  const rgba = new Uint8ClampedArray(sheet.rgba);
  const rgbaBytes = new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const sheetIdentitySource = JSON.stringify([
    'image-forge-sheet-v2',
    input.prompt,
    effectiveSeed,
    salt,
    input.styleId,
    sheet.width,
    sheet.height,
    sheet.frameWidth,
    sheet.frameHeight,
    sheet.frameCount,
    sheet.poses,
    sheet.frames[0]?.renderingMode ?? 'continuous',
    input.sheetOptions ?? null,
    computeBytesChecksumUint32(rgbaBytes),
  ]);
  const fingerprint = createStableImageFingerprint(sheetIdentitySource);
  const mpak7Key = `forge/sheet_${fingerprint}.mpak7`;
  assetManager.putBinaryAsset(mpak7Key, 'sprite', rgbaBytes, sheet.width, sheet.height);

  return {
    id: `sheet_${fingerprint}`,
    prompt: input.prompt,
    width: sheet.width,
    height: sheet.height,
    frameWidth: sheet.frameWidth,
    frameHeight: sheet.frameHeight,
    frameCount: sheet.frameCount,
    poses: [...sheet.poses],
    styleId: input.styleId,
    renderingMode: sheet.frames[0]?.renderingMode ?? 'continuous',
    seed: effectiveSeed,
    salt,
    rgba,
    dataUrl: encodeRgbaToCrispDataUrl(sheet.width, sheet.height, rgba, sheet.frames[0]?.renderingMode ?? 'continuous'),
    mpak7Key,
    provider: 'local-fast-raster-forge',
    editsApplied: [],
    paletteHex: diversification
      ? [...sheet.palette.slice(0, 4), diversification.harmonicTriad.accentHex, diversification.harmonicTriad.glowHex]
      : sheet.palette.slice(0, 6),
    ...(diversification ? {
      variantSignature: diversification.variantSignature,
      creativeAngle: diversification.creativeAngle,
      silhouetteLabel: diversification.silhouette.label,
    } : {}),
  };
}
