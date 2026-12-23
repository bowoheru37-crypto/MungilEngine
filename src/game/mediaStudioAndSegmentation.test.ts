import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import {
  decodeBase64DataUrlToBytes,
  decodeImageBytesToRgba,
  composeDirectionalAnimationAtlasRgba,
  encodeRgbaToPngBytes,
  encodeRgbaToPngDataUrl,
  generateAutoCharacterSpriteSheet,
  removeImageBackgroundRgba,
  segmentImageObjects,
} from '../engine/browserMediaDecoder.ts';
import { cacheExternalGeneratedImage, createForgedImageFromPrompt, usesPhysicalAtelierShading } from '../engine/imageForge.ts';
import { liveAssetBridge } from '../engine/liveAssetBridge.ts';
import { MungilAssetManager } from '../engine/assetManager.ts';
import {
  persistCompiledBundleToAssetRegistry,
  registerCompiledImagePackage,
} from '../engine/unifiedAssetPipeline.ts';

test('PNG encode & native/browser decode round-trips exact RGBA dimensions and pixel bytes', async () => {
  const w = 16;
  const h = 16;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      rgba[i] = x * 16;
      rgba[i + 1] = y * 16;
      rgba[i + 2] = 180;
      rgba[i + 3] = x >= 4 && x <= 11 && y >= 4 && y <= 11 ? 255 : 0;
    }
  }
  const pngBytes = encodeRgbaToPngBytes(w, h, rgba);
  const dataUrl = encodeRgbaToPngDataUrl(w, h, rgba);
  const parsedUrl = decodeBase64DataUrlToBytes(dataUrl);
  assert.ok(parsedUrl && parsedUrl.mime === 'image/png');
  assert.deepEqual(parsedUrl.bytes, pngBytes);

  const decoded = await decodeImageBytesToRgba(pngBytes, { fileName: 'hero_test.png' });
  assert.equal(decoded.width, w);
  assert.equal(decoded.height, h);
  assert.equal(decoded.mime, 'image/png');
  assert.equal(decoded.decoder, 'png_native');
  assert.deepEqual(decoded.rgba, rgba);

  // Hooked WebP decoder path (exercises browser WebP abstraction cleanly in Node)
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 20, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const webpDecoded = await decodeImageBytesToRgba(webpBytes, {
    fileName: 'hero.webp',
    customDecoder: async (_bytes, mime) => {
      assert.equal(mime, 'image/webp');
      return { width: 4, height: 4, rgba: new Uint8ClampedArray(64).fill(200) };
    },
  });
  assert.equal(webpDecoded.width, 4);
  assert.equal(webpDecoded.decoder, 'custom_hook');
});

test('directional animation atlas packs exact frame columns and direction rows with alpha-safe downsampling', async () => {
  const directionOrder = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left'] as const;
  const frames: Array<{
    direction: string;
    frameIndex: number;
    frameCount: number;
    width: number;
    height: number;
    bytes: Uint8Array;
  }> = [];
  for (let directionIndex = 0; directionIndex < directionOrder.length; directionIndex++) {
    for (let frameIndex = 0; frameIndex < 8; frameIndex++) {
      const rgba = new Uint8ClampedArray(32 * 32 * 4);
      for (let pixel = 0; pixel < 32 * 32; pixel++) {
        const offset = pixel * 4;
        rgba[offset] = directionIndex * 20;
        rgba[offset + 1] = frameIndex * 20;
        rgba[offset + 2] = 33;
        rgba[offset + 3] = directionIndex === 0 && frameIndex === 0 ? 0 : 255;
      }
      frames.push({
        direction: directionOrder[directionIndex]!,
        frameIndex,
        frameCount: 8,
        width: 32,
        height: 32,
        bytes: encodeRgbaToPngBytes(32, 32, rgba),
      });
    }
  }

  const atlas = await composeDirectionalAnimationAtlasRgba(frames, directionOrder, { outputFrameSize: 16 });
  assert.equal(atlas.layout, 'frame-columns-direction-rows');
  assert.equal(atlas.width, 128);
  assert.equal(atlas.height, 128);
  assert.equal(atlas.columns, 8);
  assert.equal(atlas.rows, 8);
  assert.deepEqual(atlas.directionOrder, directionOrder);
  const framePixel = (frameIndex: number, directionIndex: number) => {
    const offset = ((directionIndex * 16 + 4) * atlas.width + frameIndex * 16 + 4) * 4;
    return Array.from(atlas.rgba.subarray(offset, offset + 4));
  };
  assert.deepEqual(framePixel(6, 7), [140, 120, 33, 255]);
  assert.deepEqual(framePixel(2, 3), [60, 40, 33, 255]);
  assert.deepEqual(framePixel(0, 0), [0, 0, 0, 0], 'fully transparent input must not retain colored RGB halos');

  await assert.rejects(
    composeDirectionalAnimationAtlasRgba(frames.slice(1), directionOrder, { outputFrameSize: 16 }),
    { message: 'DIRECTIONAL_ATLAS_FRAME_SET_INCOMPLETE' },
  );
  const duplicateFrames = frames.slice();
  duplicateFrames[1] = { ...duplicateFrames[0]!, direction: directionOrder[0]!, frameIndex: 0 };
  await assert.rejects(
    composeDirectionalAnimationAtlasRgba(duplicateFrames, directionOrder, { outputFrameSize: 16 }),
    /DIRECTIONAL_ATLAS_DUPLICATE_FRAME/,
  );
  await assert.rejects(
    composeDirectionalAnimationAtlasRgba(frames, ['front', 'front', ...directionOrder.slice(2)], { outputFrameSize: 16 }),
    { message: 'DIRECTIONAL_ATLAS_DIRECTION_ORDER_INVALID' },
  );
  await assert.rejects(
    composeDirectionalAnimationAtlasRgba(frames, directionOrder, { outputFrameSize: 256 }),
    { message: 'DIRECTIONAL_ATLAS_BUDGET_INVALID' },
  );
});

test('directional atlas composer packs multiple action rows without cross-state frame collisions', async () => {
  const directionOrder = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left'] as const;
  const animationNames = ['Idle', 'Walk'] as const;
  const frames: Array<{
    direction: string;
    frameIndex: number;
    frameCount: number;
    width: number;
    height: number;
    bytes: Uint8Array;
    animationName: string;
  }> = [];
  for (let animationIndex = 0; animationIndex < animationNames.length; animationIndex++) {
    for (let directionIndex = 0; directionIndex < directionOrder.length; directionIndex++) {
      for (let frameIndex = 0; frameIndex < 2; frameIndex++) {
        const rgba = new Uint8ClampedArray(32 * 32 * 4);
        for (let pixel = 0; pixel < 32 * 32; pixel++) {
          const offset = pixel * 4;
          rgba[offset] = animationIndex * 80;
          rgba[offset + 1] = directionIndex * 20;
          rgba[offset + 2] = frameIndex * 100;
          rgba[offset + 3] = 255;
        }
        frames.push({
          direction: directionOrder[directionIndex]!,
          frameIndex,
          frameCount: 2,
          width: 32,
          height: 32,
          bytes: encodeRgbaToPngBytes(32, 32, rgba),
          animationName: animationNames[animationIndex]!,
        });
      }
    }
  }
  const atlas = await composeDirectionalAnimationAtlasRgba(frames, directionOrder, {
    outputFrameSize: 16,
    animationNames,
  });
  assert.equal(atlas.layout, 'animation-frame-columns-direction-rows');
  assert.equal(atlas.width, 32);
  assert.equal(atlas.height, 256);
  assert.equal(atlas.columns, 2);
  assert.equal(atlas.rows, 16);
  assert.deepEqual(atlas.animationNames, animationNames);
  const sample = (actionIndex: number, directionIndex: number, frameIndex: number) => {
    const offset = (((actionIndex * 8 + directionIndex) * 16 + 4) * atlas.width + frameIndex * 16 + 4) * 4;
    return Array.from(atlas.rgba.subarray(offset, offset + 4));
  };
  assert.deepEqual(sample(0, 7, 1), [0, 140, 100, 255]);
  assert.deepEqual(sample(1, 3, 0), [80, 60, 0, 255]);

  const duplicate = frames.slice();
  duplicate[duplicate.length - 1] = { ...duplicate[0]!, animationName: 'Idle', direction: 'front', frameIndex: 0 };
  await assert.rejects(
    composeDirectionalAnimationAtlasRgba(duplicate, directionOrder, { outputFrameSize: 16, animationNames }),
    /DIRECTIONAL_ATLAS_DUPLICATE_FRAME/,
  );
  await assert.rejects(
    composeDirectionalAnimationAtlasRgba(frames.slice(0, -1), directionOrder, { outputFrameSize: 16, animationNames }),
    { message: 'DIRECTIONAL_ATLAS_FRAME_SET_INCOMPLETE' },
  );
});

test('removeImageBackgroundRgba isolates subject cleanly and segmentImageObjects extracts separate object cutouts', () => {
  const w = 32;
  const h = 32;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Fill uniform slate backdrop
  for (let i = 0; i < w * h; i += 1) {
    rgba[i * 4] = 16;
    rgba[i * 4 + 1] = 24;
    rgba[i * 4 + 2] = 42;
    rgba[i * 4 + 3] = 255;
  }
  // Draw hero body block (x: 4..14, y: 6..24)
  for (let y = 6; y <= 24; y += 1) {
    for (let x = 4; x <= 14; x += 1) {
      const off = (y * w + x) * 4;
      rgba[off] = 245;
      rgba[off + 1] = 158;
      rgba[off + 2] = 11;
      rgba[off + 3] = 255;
    }
  }
  // Draw separated floating orb/prop (x: 20..27, y: 8..16)
  for (let y = 8; y <= 16; y += 1) {
    for (let x = 20; x <= 27; x += 1) {
      const off = (y * w + x) * 4;
      rgba[off] = 56;
      rgba[off + 1] = 189;
      rgba[off + 2] = 248;
      rgba[off + 3] = 255;
    }
  }

  const stripped = removeImageBackgroundRgba(w, h, rgba, { tolerance: 24, feather: 4 });
  assert.ok(stripped.removedPixelCount > 500);
  assert.equal(stripped.rgba[3], 0); // corner transparent
  assert.equal(stripped.rgba[(10 * w + 8) * 4 + 3], 255); // hero opaque

  const seg = segmentImageObjects(w, h, stripped.rgba, { minAreaPixels: 20 });
  assert.equal(seg.segments.length, 2);
  assert.equal(seg.segments[0]?.roleGuess, 'primary_subject');
  assert.equal(seg.segments[0]?.bbox.x, 4);
  assert.equal(seg.segments[0]?.bbox.width, 11);
  assert.equal(seg.segments[1]?.bbox.x, 20);
  assert.ok(seg.segments[0]!.rgba.byteLength === seg.segments[0]!.bbox.width * seg.segments[0]!.bbox.height * 4);
});

test('external image cache validates actual container bytes and dimensions before storing', () => {
  const width = 16;
  const height = 16;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(180);
  const pngBytes = encodeRgbaToPngBytes(width, height, rgba);
  const pngDataUrl = `data:image/png;base64,${Buffer.from(pngBytes).toString('base64')}`;
  const base = {
    prompt: 'provider generated test image',
    provider: 'test-provider',
    model: 'test-image-model',
    seed: 7,
    variationSalt: 19,
    width,
    height,
  };
  const key = cacheExternalGeneratedImage({ ...base, dataUrl: pngDataUrl });
  assert.match(key, /^forge\/ai_[a-f0-9]+\.mpak7$/);

  assert.throws(
    () => cacheExternalGeneratedImage({ ...base, dataUrl: pngDataUrl, width: 32 }),
    /dimensions do not match the encoded image bytes/,
  );
  assert.throws(
    () => cacheExternalGeneratedImage({ ...base, dataUrl: pngDataUrl, width: 16.5 }),
    /dimensions must be safe integers/,
  );

  const truncatedPng = Buffer.from(pngBytes.subarray(0, 7)).toString('base64');
  assert.throws(
    () => cacheExternalGeneratedImage({ ...base, dataUrl: `data:image/png;base64,${truncatedPng}` }),
    /signature or dimensions could not be verified/,
  );
  assert.throws(
    () => cacheExternalGeneratedImage({
      ...base,
      dataUrl: `data:image/webp;base64,${Buffer.from(pngBytes).toString('base64')}`,
    }),
    /signature or dimensions could not be verified/,
  );

  const jpegBytes = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x10, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xff, 0xd9,
  ]);
  const jpegDataUrl = `data:image/jpeg;base64,${Buffer.from(jpegBytes).toString('base64')}`;
  const jpegKey = cacheExternalGeneratedImage({ ...base, dataUrl: jpegDataUrl });
  assert.match(jpegKey, /^forge\/ai_[a-f0-9]+\.mpak7$/);
  assert.throws(
    () => cacheExternalGeneratedImage({ ...base, dataUrl: jpegDataUrl, width: 32 }),
    /dimensions do not match the encoded image bytes/,
  );
  assert.throws(
    () => cacheExternalGeneratedImage({ ...base, dataUrl: 'data:image/jpeg;base64,SGVsbG8=' }),
    /signature or dimensions could not be verified/,
  );
});

test('physical atelier shading is restricted to the semi-realistic PBR art style', () => {
  assert.equal(usesPhysicalAtelierShading('semi_realistic_pbr'), true);
  assert.equal(usesPhysicalAtelierShading('watercolor_hand'), false);
  assert.equal(usesPhysicalAtelierShading('anime_cel'), false);
  assert.equal(usesPhysicalAtelierShading('pixel_art'), false);
});

test('local image forge preserves continuous non-pixel output and explicit pixel-grid mode', () => {
  const continuous = createForgedImageFromPrompt({
    prompt: 'Photographic-style tropical forest guardian with layered linen, weathered leather and natural skin tones',
    seed: 1337,
    salt: 91,
    size: 128,
  });
  assert.equal(continuous.renderingMode, 'continuous');
  assert.equal(continuous.width, 128);
  assert.equal(continuous.height, 128);
  assert.equal(continuous.rgba.byteLength, 128 * 128 * 4);
  assert.ok(continuous.rgba.some((value) => value !== 0));
  const continuousData = decodeBase64DataUrlToBytes(continuous.dataUrl);
  assert.ok(continuousData && continuousData.mime === 'image/svg+xml');
  const continuousSvg = new TextDecoder().decode(continuousData.bytes);
  assert.match(continuousSvg, /shape-rendering="geometricPrecision"/);
  assert.doesNotMatch(continuousSvg, /shape-rendering="crispEdges"/);

  const pixel = createForgedImageFromPrompt({
    prompt: '8-bit pixel art forest knight sprite',
    context: { ArtStyle: 'pixel_art' },
    seed: 1337,
    salt: 91,
    size: 64,
  });
  assert.equal(pixel.renderingMode, 'pixel-grid');
  const pixelData = decodeBase64DataUrlToBytes(pixel.dataUrl);
  assert.ok(pixelData && pixelData.mime === 'image/svg+xml');
  assert.match(new TextDecoder().decode(pixelData.bytes), /shape-rendering="crispEdges"/);
});

test('generateAutoCharacterSpriteSheet builds multi-state PNG sprite sheet and integrates with MungilImageCompiler + AssetRegistry', async () => {
  const forged = createForgedImageFromPrompt({
    prompt: 'sundanese forest knight warrior',
    seed: 1337,
    salt: 91,
    size: 64,
  });

  const sheet = generateAutoCharacterSpriteSheet({
    sourceWidth: forged.width,
    sourceHeight: forged.height,
    sourceRgba: forged.rgba,
    fileName: 'forest_knight_sheet.png',
    role: 'character',
    frameSize: 32,
    framesPerState: 4,
    states: ['idle', 'walk', 'attack_light_1', 'dodge_roll'],
    tier: 1,
  });

  assert.equal(sheet.columns, 4);
  assert.equal(sheet.rows, 4);
  assert.equal(sheet.width, 128);
  assert.equal(sheet.height, 128);
  assert.ok(sheet.compiledPackage && sheet.compiledPackage.ok);
  assert.equal(sheet.compiledPackage.movementAnimations.length, 4);
  assert.equal(sheet.compiledPackage.sliceGrid.frameWidth, 32);

  // Check AssetManager + AssetRegistry persistence contract
  const manager = new MungilAssetManager(1);
  const reg = registerCompiledImagePackage(sheet.compiledPackage, {
    assetManager: manager,
    materializeImmediately: true,
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  let persistedRecords = 0;
  const savedSummary = await persistCompiledBundleToAssetRegistry(reg.bundle, {
    saveFn: async (records) => {
      persistedRecords += records.length;
      return { saved: records.length, totalBytes: records.reduce((s, r) => s + r.size, 0) };
    },
  });
  assert.equal(persistedRecords, 1);
  assert.equal(savedSummary.savedToRegistry, true);
  assert.ok(savedSummary.path.endsWith('.png'));

  // Bridge PNG bytes directly into liveAssetBridge 2D hero slot
  const bridged = await liveAssetBridge.importBytesAndBind({
    bytes: sheet.pngBytes,
    fileName: 'forest_knight_sheet.png',
    targetSlot: '2d_hero',
  });
  assert.equal(bridged.ok, true);
  if (bridged.ok) {
    assert.equal(bridged.slotApplied, '2d_hero');
    assert.equal(bridged.asset.mime, 'image/png');
    const savedBindings = liveAssetBridge.getBindings();
    liveAssetBridge.clearSlot('2d_hero');
    const restoredBindings = await liveAssetBridge.restoreBindings(savedBindings);
    assert.equal(restoredBindings.ok, true, restoredBindings.error);
    assert.equal(liveAssetBridge.getBinding('2d_hero')?.checksum, bridged.asset.checksum);

    const beforeRejectedRestore = liveAssetBridge.getBindings();
    const forgedBindings = {
      ...savedBindings,
      '2d_hero': { ...savedBindings['2d_hero']!, checksum: 'forged-checksum' },
    };
    const rejectedRestore = await liveAssetBridge.restoreBindings(forgedBindings);
    assert.equal(rejectedRestore.ok, false);
    assert.deepEqual(liveAssetBridge.getBindings(), beforeRejectedRestore);
  }
  liveAssetBridge.clearSlot('2d_hero');
});

test('image optimization bounds respect mobile tiers, power-of-two textures, crisp pixel sprites, and extract HUD/VFX accents', async () => {
  const {
    SAFE_SLOT_MIMES,
    computeOptimalSlotImageBounds,
    extractAccentPaletteFromRgba,
  } = await import('../engine/liveAssetBridge.ts');

  for (const mime of ['image/png', 'image/webp', 'image/jpeg', 'image/svg+xml', 'image/avif', 'image/gif', 'audio/ogg', 'audio/midi', 'audio/wav', 'audio/mpeg', 'audio/webm', 'audio/aac', 'audio/mp4', 'audio/flac']) {
    assert.equal(SAFE_SLOT_MIMES.has(mime), true, `missing slot mime ${mime}`);
  }

  const backdropLow = computeOptimalSlotImageBounds('2d_backdrop', 1920, 1080, 0);
  assert.equal(backdropLow.shouldResize, true);
  assert.equal(backdropLow.width, 640);
  assert.equal(backdropLow.height, 360);

  const texLow = computeOptimalSlotImageBounds('3d_texture', 700, 700, 0);
  assert.equal(texLow.powerOfTwo, true);
  assert.equal(texLow.width, 256);
  assert.equal(texLow.height, 256);

  const texMid = computeOptimalSlotImageBounds('3d_texture', 600, 300, 1);
  assert.equal(texMid.width, 512);
  assert.equal(texMid.height, 256);

  const pixelHero = computeOptimalSlotImageBounds('2d_hero', 64, 64, 0);
  assert.equal(pixelHero.shouldResize, false);
  assert.equal(pixelHero.preserveCrispPixels, true);

  // 4x4 RGBA sprite: transparent corners, amber primary, cyan secondary.
  const rgba = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i += 1) {
    const o = i * 4;
    if (i < 4) {
      rgba[o + 3] = 0; // transparent
    } else if (i < 12) {
      rgba[o] = 245; rgba[o + 1] = 158; rgba[o + 2] = 11; rgba[o + 3] = 255;
    } else {
      rgba[o] = 34; rgba[o + 1] = 211; rgba[o + 2] = 238; rgba[o + 3] = 255;
    }
  }
  const palette = extractAccentPaletteFromRgba(rgba, 4, 4);
  assert.ok(palette);
  assert.match(palette.primaryHex, /^#[0-9a-f]{6}$/);
  assert.match(palette.secondaryHex, /^#[0-9a-f]{6}$/);
  assert.notEqual(palette.primaryHex, palette.secondaryHex);
});

