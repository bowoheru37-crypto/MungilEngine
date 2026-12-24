import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SoAWorld as LegacySoAWorld,
  ZERO_GC_ECS_MAX_CAPACITY,
  RegisterVmBuffers as LegacyRegisterVmBuffers,
  prepareRegisterProgram as legacyPrepareRegisterProgram,
  executePreparedRegisterProgram as legacyExecutePreparedRegisterProgram,
  ZERO_GC_VM_MAX_SPAWNED,
} from '../engine/runtime/zeroGc';
import { SoAWorld, SOA_WORLD_MAX_CAPACITY } from '../engine/runtime/soaWorld';
import {
  RegisterVmBuffers,
  PREPARED_VM_MAX_SPAWNED,
  prepareRegisterProgram,
  executePreparedRegisterProgram,
} from '../engine/runtime/preparedRegisterVm';

test('legacy zero-GC entry point re-exports the canonical SoA and prepared VM owners', () => {
  assert.equal(LegacySoAWorld, SoAWorld);
  assert.equal(ZERO_GC_ECS_MAX_CAPACITY, SOA_WORLD_MAX_CAPACITY);
  assert.equal(LegacyRegisterVmBuffers, RegisterVmBuffers);
  assert.equal(legacyPrepareRegisterProgram, prepareRegisterProgram);
  assert.equal(legacyExecutePreparedRegisterProgram, executePreparedRegisterProgram);
  assert.equal(ZERO_GC_VM_MAX_SPAWNED, PREPARED_VM_MAX_SPAWNED);
});
