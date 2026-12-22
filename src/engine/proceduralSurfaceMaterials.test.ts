import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createProceduralPbrSurfaceMaps } from './proceduralSurfaceMaterials.ts';

function pixels(texture: THREE.DataTexture): Uint8Array {
  return texture.image.data as Uint8Array;
}

test('procedural PBR maps are deterministic for a fixed seed and material profile', () => {
  const first = createProceduralPbrSurfaceMaps({ seed: 42, size: 64, profile: 'stone' });
  const replay = createProceduralPbrSurfaceMaps({ seed: 42, size: 64, profile: 'stone' });
  try {
    assert.equal(first.seed, 42);
    assert.equal(first.size, 64);
    assert.equal(first.profile, 'stone');
    for (const key of ['baseColorMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) {
      assert.deepEqual(pixels(first[key]), pixels(replay[key]), key + ' must replay byte-for-byte');
      assert.equal(first[key].image.width, 64);
      assert.equal(first[key].image.height, 64);
      assert.equal(pixels(first[key]).length, 64 * 64 * 4);
    }
  } finally {
    first.dispose();
    replay.dispose();
  }
});

test('material profiles and seeds produce distinct maps while retaining valid channel ranges', () => {
  const skin = createProceduralPbrSurfaceMaps({ seed: 7, size: 32, profile: 'skin' });
  const metal = createProceduralPbrSurfaceMaps({ seed: 7, size: 32, profile: 'metal' });
  const otherSeed = createProceduralPbrSurfaceMaps({ seed: 8, size: 32, profile: 'skin' });
  try {
    assert.notDeepEqual(pixels(skin.baseColorMap), pixels(otherSeed.baseColorMap));
    assert.notDeepEqual(pixels(skin.roughnessMap), pixels(metal.roughnessMap));
    for (const map of [skin, metal, otherSeed]) {
      for (const key of ['baseColorMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) {
        const data = pixels(map[key]);
        for (let i = 0; i < data.length; i += 4) {
          assert.equal(data[i + 3], 255, 'all generated texels must be opaque');
          assert.ok(data[i] >= 0 && data[i] <= 255);
        }
      }
      const normals = pixels(map.normalMap);
      for (let i = 0; i < normals.length; i += 4) {
        const nx = normals[i]! / 127.5 - 1;
        const ny = normals[i + 1]! / 127.5 - 1;
        const nz = normals[i + 2]! / 127.5 - 1;
        const length = Math.hypot(nx, ny, nz);
        assert.ok(length > 0.97 && length < 1.03, 'normal vectors must remain normalized after quantization');
      }
    }
  } finally {
    skin.dispose();
    metal.dispose();
    otherSeed.dispose();
  }
});

test('texture color spaces, wrapping, filtering and upload metadata match PBR channel semantics', () => {
  const maps = createProceduralPbrSurfaceMaps({ seed: 123, size: 32 });
  try {
    assert.equal(maps.baseColorMap.colorSpace, THREE.SRGBColorSpace);
    for (const texture of [maps.normalMap, maps.roughnessMap, maps.metalnessMap]) {
      assert.equal(texture.colorSpace, THREE.NoColorSpace);
    }
    for (const texture of [maps.baseColorMap, maps.normalMap, maps.roughnessMap, maps.metalnessMap]) {
      assert.equal(texture.wrapS, THREE.RepeatWrapping);
      assert.equal(texture.wrapT, THREE.RepeatWrapping);
      assert.equal(texture.magFilter, THREE.LinearFilter);
      assert.equal(texture.minFilter, THREE.LinearMipmapLinearFilter);
      assert.equal(texture.generateMipmaps, true);
      assert.equal(texture.flipY, false);
      assert.equal(texture.unpackAlignment, 1);
      assert.ok(texture.version > 0, 'texture upload version must be marked dirty');
    }
  } finally {
    maps.dispose();
  }
});

test('texture size and scalar controls are clamped to bounded runtime-safe ranges', () => {
  const small = createProceduralPbrSurfaceMaps({ size: 1, roughness: 5, metalness: -2, reliefStrength: 9 });
  const large = createProceduralPbrSurfaceMaps({ size: 999 });
  try {
    assert.equal(small.size, 32);
    assert.equal(large.size, 256);
    const roughness = pixels(small.roughnessMap);
    const metalness = pixels(small.metalnessMap);
    for (let i = 0; i < roughness.length; i += 4) {
      assert.ok(roughness[i]! >= 200 && roughness[i]! <= 255);
      assert.equal(roughness[i], roughness[i + 1]);
      assert.equal(roughness[i], roughness[i + 2]);
      assert.equal(roughness[i + 3], 255);
      assert.ok(metalness[i]! >= 0 && metalness[i]! <= 4);
      assert.equal(metalness[i], metalness[i + 1]);
      assert.equal(metalness[i], metalness[i + 2]);
      assert.equal(metalness[i + 3], 255);
    }
    assert.equal(pixels(large.baseColorMap).length, 256 * 256 * 4);
  } finally {
    small.dispose();
    large.dispose();
  }
});

test('unsafe seeds, non-finite controls and unsupported profiles fail before texture allocation', () => {
  assert.throws(() => createProceduralPbrSurfaceMaps({ seed: Number.NaN }), /PROCEDURAL_SURFACE_SEED_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ seed: Number.POSITIVE_INFINITY }), /PROCEDURAL_SURFACE_SEED_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ seed: Number.MAX_SAFE_INTEGER + 1 }), /PROCEDURAL_SURFACE_SEED_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ size: Number.NaN }), /PROCEDURAL_SURFACE_SIZE_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ roughness: Number.POSITIVE_INFINITY }), /PROCEDURAL_SURFACE_ROUGHNESS_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ metalness: Number.NaN }), /PROCEDURAL_SURFACE_METALNESS_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ reliefStrength: Number.NEGATIVE_INFINITY }), /PROCEDURAL_SURFACE_RELIEFSTRENGTH_MUST_BE_FINITE/);
  assert.throws(() => createProceduralPbrSurfaceMaps({ profile: 'glass' as never }), /PROCEDURAL_SURFACE_PROFILE_UNSUPPORTED/);
});

test('texture disposal is idempotent and releases each generated resource exactly once', () => {
  const maps = createProceduralPbrSurfaceMaps({ seed: 99, size: 32 });
  const textures = [maps.baseColorMap, maps.normalMap, maps.roughnessMap, maps.metalnessMap, maps.aoMap];
  const disposed = [0, 0, 0, 0, 0];
  textures.forEach((texture, index) => texture.addEventListener('dispose', () => { disposed[index] += 1; }));
  maps.dispose();
  maps.dispose();
  assert.deepEqual(disposed, [1, 1, 1, 1, 1]);
});

test('procedural PBR surface maps include deterministic linear cavity aoMap in valid occlusion range', () => {
  const first = createProceduralPbrSurfaceMaps({ seed: 77, size: 64, profile: 'stone' });
  const replay = createProceduralPbrSurfaceMaps({ seed: 77, size: 64, profile: 'stone' });
  try {
    assert.equal(first.aoMap.colorSpace, THREE.NoColorSpace);
    assert.equal(first.aoMap.image.width, 64);
    assert.equal(first.aoMap.image.height, 64);
    const data = pixels(first.aoMap);
    assert.deepEqual(data, pixels(replay.aoMap), 'aoMap must replay byte-for-byte');
    let minAo = 255;
    let maxAo = 0;
    for (let i = 0; i < data.length; i += 4) {
      assert.equal(data[i], data[i + 1]);
      assert.equal(data[i], data[i + 2]);
      assert.equal(data[i + 3], 255);
      if (data[i]! < minAo) minAo = data[i]!;
      if (data[i]! > maxAo) maxAo = data[i]!;
    }
    assert.ok(minAo >= 88 && maxAo <= 255, `Expected bounded AO values [88..255], got [${minAo}..${maxAo}]`);
    assert.ok(maxAo > minAo, 'AO cavity map must exhibit non-flat crevice contrast');
  } finally {
    first.dispose();
    replay.dispose();
  }
});


test('skin and organic material albedo maps retain deterministic low-amplitude chromatic response', () => {
  const skin = createProceduralPbrSurfaceMaps({ seed: 20261223, size: 64, profile: 'skin' });
  const skinReplay = createProceduralPbrSurfaceMaps({ seed: 20261223, size: 64, profile: 'skin' });
  const cloth = createProceduralPbrSurfaceMaps({ seed: 20261223, size: 64, profile: 'cloth' });
  try {
    const skinPixels = pixels(skin.baseColorMap);
    const replayPixels = pixels(skinReplay.baseColorMap);
    const clothPixels = pixels(cloth.baseColorMap);
    assert.deepEqual(skinPixels, replayPixels, 'chromatic skin response must be seed deterministic');
    let redGreenDifference = 0;
    let greenBlueDifference = 0;
    let clothRedBlueDifference = 0;
    for (let i = 0; i < skinPixels.length; i += 4) {
      redGreenDifference += Math.abs(skinPixels[i]! - skinPixels[i + 1]!);
      greenBlueDifference += Math.abs(skinPixels[i + 1]! - skinPixels[i + 2]!);
      clothRedBlueDifference += Math.abs(clothPixels[i]! - clothPixels[i + 2]!);
      assert.equal(skinPixels[i + 3], 255);
      assert.equal(clothPixels[i + 3], 255);
    }
    const texelCount = skinPixels.length / 4;
    assert.ok(redGreenDifference / texelCount > 1.5, 'skin map should retain a restrained warm channel bias');
    assert.ok(greenBlueDifference / texelCount > 2.5, 'skin map should retain a restrained red-to-blue response');
    assert.ok(clothRedBlueDifference / texelCount < 8, 'cloth modulation should remain near-neutral over authored swatches');
  } finally {
    skin.dispose();
    skinReplay.dispose();
    cloth.dispose();
  }
});
