export {
  SoAWorld,
  SOA_WORLD_MAX_CAPACITY,
  SOA_WORLD_MAX_CAPACITY as ZERO_GC_ECS_MAX_CAPACITY,
} from './soaWorld';

export {
  RegisterVmBuffers,
  prepareRegisterProgram,
  executePreparedRegisterProgram,
  PREPARED_VM_MAX_SPAWNED,
  PREPARED_VM_MAX_SPAWNED as ZERO_GC_VM_MAX_SPAWNED,
  VM_STATUS_HALTED,
  VM_STATUS_GAS_LIMIT,
  VM_STATUS_INVALID,
  VM_STATUS_TRAP,
} from './preparedRegisterVm';

export type {
  PreparedRegisterProgram,
  PreparedVmExecOptions,
} from './preparedRegisterVm';
