/**
 * State Management Module — Runtime Kernel, Zero-GC Object Pooling, Memory Budgeted Cache,
 * Save Persistence, Live Asset Bridge & Battery-Saver Governor.
 */

export {
  BatterySaverUtility,
  type BatterySaverOptions,
  type BatterySaverSnapshot,
  type PowerModeState,
  type PowerProfile,
  type ThermalPressureLevel,
} from '../powerScaler';
export {
  FixedObjectPool,
  IdlePowerGovernor,
  MAX_OBJECT_POOL_CAPACITY,
  MAX_STORAGE_KEY_LEN,
  MAX_STORAGE_PAYLOAD_BYTES,
  ResourceScope,
  safeJsonStorageRead,
  safeJsonStorageWrite,
  sanitizeAssetPath,
  type PowerGovernorSnapshot,
} from '../runtime/core';
export {
  RuntimeKernel,
  type KernelContext,
  type KernelOptions,
  type KernelState,
  type KernelSystem,
} from '../kernel';
export {
  AssetVault,
  MPAK7_EVICT_THRESHOLD_BYTES,
  MPAK7_HARD_LIMIT_BYTES,
  Mpak7BinaryAssetCache,
  inspectAssetBytes,
  inspectAssetFile,
  localAssetVault,
  mpak7AssetCache,
  prePoolCoreEngineAssets,
  rleDecode,
  rleEncode,
  type Mpak7AssetKind,
} from '../storage';
export { assetManager } from '../assetManager';
export {
  LIVE_GAMEPLAY_SLOTS,
  isAssetCompatibleWithSlot,
  liveAssetBridge,
  suggestGameplaySlot,
  type LiveGameplaySlotId,
  type LiveSlotBinding,
} from '../liveAssetBridge';
export {
  BoundedMessageBus,
  engineMessageBus,
  type BusChannel,
  type BusMessage,
  type BusStats,
} from '../runtime/lifecycle';
export {
  ASM_PRESET_PROGRAMS,
  AsmOpcodes,
  MungilEngineApi,
  compileAssembly,
  computeChecksum,
  decodeBinaryProgramMBIN2,
  encodeBinaryProgramMBIN2,
  packRleBytes,
  runRegisterVm,
  unpackRleBytes,
  verifyAssemblyBytecode,
  type CompiledAssemblyProgram,
  type RegisterVmResult,
} from '../bytecode';
