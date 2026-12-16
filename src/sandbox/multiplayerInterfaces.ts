import type { BiomeId, QuestStageId, StructureBlock } from './types';

/**
 * Future Expansion Contracts Only — NOT active runtime networking.
 * Reserved cleanly so offline single-player can later extend to LAN, Co-op,
 * or online authoritative servers without rewriting simulation state models.
 */
export type MultiplayerTransportKind = 'offline_singleplayer' | 'lan_reserved' | 'coop_reserved' | 'online_reserved';

export interface NetworkPeerState {
  peerId: string;
  displayName: string;
  role: 'host' | 'guest';
  x: number;
  y: number;
  z: number;
  yaw: number;
  biome: BiomeId;
  rttMs: number;
}

export interface WorldReplicationSnapshot {
  tick: number;
  seed: number;
  worldTimeSec: number;
  harvestedNodeIds: string[];
  structures: StructureBlock[];
  questStage: QuestStageId;
  peers: NetworkPeerState[];
}

export interface MultiplayerSessionAdapter {
  readonly kind: MultiplayerTransportKind;
  readonly isActiveNetworking: boolean;
  describeCapability(): string;
  serializeDelta(snapshot: WorldReplicationSnapshot): string;
}

export function createOfflineSingleplayerAdapter(): MultiplayerSessionAdapter {
  return {
    kind: 'offline_singleplayer',
    isActiveNetworking: false,
    describeCapability: () => 'Offline single-player active (LAN / Co-op / Online adapters reserved as future interfaces).',
    serializeDelta: (snapshot: WorldReplicationSnapshot) => JSON.stringify(snapshot),
  };
}
