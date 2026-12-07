import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createNatureWorld3D } from '../engine/natureWorld3d';
import { applyAnimatedWaterShader, applyPhotorealisticTerrainShader, createNatureShaderUniforms } from '../engine/natureShaders';

test('nature world creates bounded instanced scenery and deterministic object counts', () => {
  const world = createNatureWorld3D({ seed: 42, arenaRadius: 16, quality: 1 });
  assert.equal(world.group.name, 'mungil_nature_world');
  const trunks = world.group.getObjectByName('nature_tree_trunks') as THREE.InstancedMesh;
  const crowns = world.group.getObjectByName('nature_tree_canopies') as THREE.InstancedMesh;
  const grass = world.group.getObjectByName('nature_grass_instances') as THREE.InstancedMesh;
  const twin = createNatureWorld3D({ seed: 42, arenaRadius: 16, quality: 1 });
  const twinTrunks = twin.group.getObjectByName('nature_tree_trunks') as THREE.InstancedMesh;
  assert.ok(trunks && crowns && grass && twinTrunks);
  assert.deepEqual(Array.from(trunks.instanceMatrix.array), Array.from(twinTrunks.instanceMatrix.array));
  twin.dispose();
  assert.equal(trunks.count, 28);
  assert.equal(crowns.count, 28);
  assert.equal(grass.count, 112);
  assert.ok(world.group.children.length <= 5);
  world.step(1 / 60);
  assert.ok(world.uniforms.uTime.value > 0);
  world.step(Number.NaN);
  assert.ok(Number.isFinite(world.uniforms.uTime.value));
  world.dispose();
  world.dispose();
  assert.equal(world.group.children.length, 0);
});

test('nature world clamps unsafe quality-adjacent parameters and remains disposable', () => {
  const world = createNatureWorld3D({ seed: -1, arenaRadius: 1e9, quality: 0 });
  const trunks = world.group.getObjectByName('nature_tree_trunks') as THREE.InstancedMesh;
  assert.equal(trunks.count, 12);
  world.step(10);
  assert.ok(world.uniforms.uTime.value <= 0.05);
  world.dispose();
});

test('nature terrain and water shaders inject valid viewport hooks and stable cache keys', () => {
  const uniforms = createNatureShaderUniforms(19);
  const makeShader = () => ({
    uniforms: {} as Record<string, unknown>,
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>\n}',
  });

  const terrain = new THREE.MeshStandardMaterial();
  applyPhotorealisticTerrainShader(terrain, uniforms);
  const terrainShader = makeShader();
  terrain.onBeforeCompile(terrainShader as never, {} as never);
  assert.equal(terrain.customProgramCacheKey(), 'mungil-nature-terrain-v1');
  assert.match(terrainShader.vertexShader, /vNatureWorldPos/);
  assert.match(terrainShader.fragmentShader, /cliffFactor/);
  assert.match(terrainShader.fragmentShader, /shoreWetness/);
  assert.match(terrainShader.fragmentShader, /uniform float uIslandRadius/);
  assert.ok(terrainShader.uniforms.uIslandRadius);

  const water = new THREE.MeshStandardMaterial();
  applyAnimatedWaterShader(water, uniforms);
  const waterShader = makeShader();
  water.onBeforeCompile(waterShader as never, {} as never);
  assert.equal(water.customProgramCacheKey(), 'mungil-nature-water-v1');
  assert.match(waterShader.vertexShader, /transformed\.z \+=/);
  assert.match(waterShader.vertexShader, /vWaterWorldPos/);
  assert.match(waterShader.fragmentShader, /foamCrest/);
  assert.match(waterShader.fragmentShader, /fresnel/);
  assert.match(waterShader.fragmentShader, /uniform float uWaterRadius/);
  assert.ok(waterShader.uniforms.uWaterRadius);
  terrain.dispose();
  water.dispose();
});
