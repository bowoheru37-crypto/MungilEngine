import test from "node:test";
import assert from "node:assert/strict";
import {
  compileSceneArtifact,
  compileSceneGlb,
  composeProceduralScene,
  createSceneMaterialMaps,
  exportSceneEnvironmentGlb,
} from "./sceneCompositor.ts";
import { preflightGltf } from "./gltfPreflight.ts";

test("scene compositor creates a multi-plane environment and playable tilemap", () => {
  const scene = composeProceduralScene({
    prompt:
      "ancient fantasy forest village with stone temple, glowing lanterns and a waterfall",
    seed: 731,
    width: 320,
    height: 180,
  });
  assert.equal(scene.rgba.length, 320 * 180 * 4);
  assert.ok(scene.objects.length >= 8);
  assert.ok(scene.objects.some((object) => object.kind === "tree"));
  assert.ok(scene.objects.some((object) => object.kind === "building"));
  assert.ok(scene.objects.some((object) => object.kind === "waterfall"));
  assert.equal(scene.layers.length, 6);
  assert.ok(scene.tilemap.layers.some((layer) => layer.collidable));
  assert.ok(scene.tilemap.layers.some((layer) => layer.hazard));
  assert.ok(
    scene.constructionMethods.some((method) => method.includes("Ching")),
  );
  assert.ok(scene.cameraBounds.maxX > scene.cameraBounds.minX);
});
test("scene composition is deterministic for the same prompt, seed and style", () => {
  const input = {
    prompt: "forest castle arena at night",
    seed: 991,
    width: 160,
    height: 96,
    artStyle: "anime_cel" as const,
  };
  const a = composeProceduralScene(input),
    b = composeProceduralScene(input);
  assert.deepEqual(a.rgba, b.rgba);
  assert.deepEqual(
    a.objects.map((item) => [item.kind, item.x, item.y, item.seed]),
    b.objects.map((item) => [item.kind, item.x, item.y, item.seed]),
  );
  assert.deepEqual(a.tilemap, b.tilemap);
});
test("style changes scene pixels without changing semantic environment layout", () => {
  const prompt = "forest temple with lanterns";
  const painterly = composeProceduralScene({
    prompt,
    seed: 42,
    width: 160,
    height: 96,
    artStyle: "anime_cel",
  });
  const pixel = composeProceduralScene({
    prompt,
    seed: 42,
    width: 160,
    height: 96,
    artStyle: "pixel_art",
  });
  assert.deepEqual(
    painterly.objects.map((item) => item.kind),
    pixel.objects.map((item) => item.kind),
  );
  assert.notDeepEqual(painterly.rgba, pixel.rgba);
});
test("material maps use canonical PBR factory and can be disposed", () => {
  const scene = composeProceduralScene({
    prompt: "stone temple with metal lanterns",
    seed: 5,
    width: 96,
    height: 96,
  });
  const maps = createSceneMaterialMaps(scene, 32);
  assert.ok(maps.length >= 1);
  assert.ok(maps.every((map) => map.size === 32));
  for (const map of maps) map.dispose();
});
test("invalid scene requests are rejected before allocation", () => {
  assert.throws(
    () => composeProceduralScene({ prompt: "", seed: 1 }),
    /SCENE_PROMPT_INVALID/,
  );
  assert.throws(
    () => composeProceduralScene({ prompt: "forest", seed: -1 }),
    /SCENE_SEED_INVALID/,
  );
  assert.throws(
    () => composeProceduralScene({ prompt: "forest", seed: 1, width: 4096 }),
    /SCENE_DIMENSIONS_OUT_OF_RANGE/,
  );
  assert.throws(
    () => composeProceduralScene({ prompt: "forest", seed: 1, tileSize: 3 }),
    /SCENE_TILE_SIZE_OUT_OF_RANGE/,
  );
});

test("scene artifact compiler hashes and structurally verifies exported scene bytes", async () => {
  const scene = composeProceduralScene({
    prompt: "photorealistic mountain village with stone towers",
    seed: 101,
    width: 96,
    height: 64,
  });
  const artifact = await compileSceneArtifact(scene);
  assert.ok(artifact.byteLength > 0);
  assert.match(artifact.sha256, /^[a-f0-9]{64}$/);
  assert.equal(artifact.verificationStatus, "artifact-validated");
  assert.equal(artifact.width, 96);
  assert.equal(artifact.height, 64);
  assert.ok(artifact.format === "png" || artifact.format === "svg");
});

test("exportSceneEnvironmentGlb exports preflight-validated binary GLB across 2d, 2.5d, and 3d modes", async () => {
  const scene = composeProceduralScene({
    prompt: "forest temple courtyard with stone buildings, lanterns, waterfall and crystal rocks",
    seed: 404,
    width: 160,
    height: 96,
  });

  for (const mode of ["2d", "2.5d", "3d"] as const) {
    const glb = await exportSceneEnvironmentGlb(scene, {
      dimensionMode: mode,
      terrainResolution: 12,
    });
    assert.equal(glb.format, "glb");
    assert.equal(glb.dimensionMode, mode);
    assert.equal(glb.verificationStatus, "artifact-validated");
    assert.ok(glb.byteLength > 0);
    assert.equal(glb.bytes.byteLength, glb.byteLength);
    assert.match(glb.sha256, /^[a-f0-9]{64}$/);
    assert.ok(glb.triangleCount > 0);
    assert.ok(glb.objectCount >= 1);
    const check = preflightGltf(glb.bytes);
    assert.equal(check.ok, true, JSON.stringify(check));
  }

  const repeatA = await exportSceneEnvironmentGlb(scene, { dimensionMode: "2.5d", terrainResolution: 10 });
  const repeatB = await exportSceneEnvironmentGlb(scene, { dimensionMode: "2.5d", terrainResolution: 10 });
  assert.equal(repeatA.byteLength, repeatB.byteLength);
  assert.equal(repeatA.triangleCount, repeatB.triangleCount);
});

test("scene GLB exports terrain, semantic props and validated PBR materials", async () => {
  const scene = composeProceduralScene({
    prompt:
      "photoreal mountain fortress with pine forest, crystal cave and waterfall",
    seed: 8821,
    width: 160,
    height: 96,
  });
  const artifact = await compileSceneGlb(scene);
  assert.equal(artifact.format, "glb");
  assert.ok(artifact.byteLength > 256);
  assert.match(artifact.sha256, /^[a-f0-9]{64}$/);
  assert.ok(artifact.meshCount >= scene.objects.length);
  assert.ok(artifact.materialCount >= 1);
  assert.equal(artifact.verificationStatus, "artifact-validated");
  const glbView = new DataView(artifact.bytes.buffer, artifact.bytes.byteOffset, artifact.bytes.byteLength);
  const jsonLength = glbView.getUint32(12, true);
  assert.equal(glbView.getUint32(16, true), 0x4e4f534a);
  const gltf = JSON.parse(new TextDecoder().decode(artifact.bytes.subarray(20, 20 + jsonLength))) as {
    nodes?: Array<{ name?: string }>;
    materials?: Array<{ name?: string }>;
  };
  const nodeNames = new Set((gltf.nodes ?? []).map((node) => node.name));
  const materialNames = new Set((gltf.materials ?? []).map((material) => material.name));
  // compileSceneGlb is a compatibility adapter over the canonical environment exporter.
  assert.ok(nodeNames.has("MUNGIL_SceneEnvironment"));
  assert.ok(nodeNames.has("terrain_ground"));
  assert.ok(scene.objects.every((object) => nodeNames.has(`${object.kind}_${object.id}`)));
  assert.ok(materialNames.has("terrain_material"));
  assert.ok(materialNames.size >= 2);
  assert.equal(
    glbView.getUint32(
      0,
      true,
    ),
    0x46546c67,
  );
});