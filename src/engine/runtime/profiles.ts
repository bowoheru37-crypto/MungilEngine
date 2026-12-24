/**
 * Hardware Compatibility Profiles, Renderer Capability Detection & Runtime Budget Resolution
 * Tuned for T0-T4 hardware tiers (with Itel A70 / low-end Android safety defaults).
 */

import { ART_STYLES } from '../artStyles';
import {
  CAPABILITY_TIERS_0_4,
  probeHardwareCapabilities,
  type CapabilityTierNumber,
  type RendererBackendId,
} from './lifecycle';
import type { ArtStyleId } from '../types';

export type CompatibilityTierId = 'T0' | 'T1' | 'T2' | 'T3' | 'T4';
export type ProjectionRequirement = '2D' | '2.5D' | 'Isometric' | 'Pseudo3D' | '3D';
export type SelectedRenderBackend = RendererBackendId;

export interface ArtDirectionProfile {
  styleId: ArtStyleId;
  label: string;
  lightType: string;
  lightColor: string;
  palette: readonly string[];
  shaderPipeline: 'DirectCanvas2D_ZeroPost' | 'ForwardMobile_LambertFog';
  recommendedProjection: ProjectionRequirement;
  outlinePx: number;
  maxDrawCalls: number;
}

export const ART_DIRECTION_PROFILES: Record<ArtStyleId, ArtDirectionProfile> = Object.fromEntries(
  (Object.keys(ART_STYLES) as ArtStyleId[]).map((styleId) => {
    const spec = ART_STYLES[styleId];
    const is3dStyle = styleId === 'realistis' || styleId === 'lowpoly' || styleId === 'isometric' || styleId === 'raycast';
    return [
      styleId,
      {
        styleId,
        label: spec.label,
        lightType: spec.lightType,
        lightColor: spec.lightColor,
        palette: spec.palette,
        shaderPipeline: is3dStyle ? 'ForwardMobile_LambertFog' : 'DirectCanvas2D_ZeroPost',
        recommendedProjection:
          styleId === 'isometric'
            ? 'Isometric'
            : styleId === 'raycast'
              ? 'Pseudo3D'
              : styleId === 'realistis' || styleId === 'lowpoly'
                ? '3D'
                : '2.5D',
        outlinePx: styleId === 'pixel' || styleId === 'retro' || styleId === 'anime' ? 1 : 0,
        maxDrawCalls: 35,
      } satisfies ArtDirectionProfile,
    ];
  })
) as unknown as Record<ArtStyleId, ArtDirectionProfile>;

export interface RendererCapabilityReport {
  tier: CompatibilityTierId;
  tierNumber: CapabilityTierNumber;
  backend: SelectedRenderBackend;
  webgl2Supported: boolean;
  maxTextureSize: number;
  supportsInstancing: boolean;
  supportsFloatTextures: boolean;
  targetFps: number;
  maxDrawCalls: number;
  maxEntities: number;
  maxMemoryMb: number;
  reason: string;
}

export interface ResolvedProjectBudget {
  tier: CompatibilityTierId;
  styleId: ArtStyleId;
  projection: ProjectionRequirement;
  backend: SelectedRenderBackend;
  targetFps: number;
  renderScale: number;
  maxDrawCalls: number;
  maxTrisFrame: number;
  maxEntities: number;
  maxMemoryMb: number;
  atlasMaxSize: 256 | 512 | 1024;
  profile: ArtDirectionProfile;
}

function tierIdToNumber(tier: CompatibilityTierId): CapabilityTierNumber {
  switch (tier) {
    case 'T0':
      return 0;
    case 'T1':
      return 1;
    case 'T2':
      return 2;
    case 'T3':
      return 3;
    case 'T4':
      return 4;
  }
}

export function detectCompatibilityTier(hints?: {
  deviceMemoryGb?: number;
  cpuCores?: number;
  webgl2Supported?: boolean;
}): CompatibilityTierId {
  if (hints) {
    const ram = hints.deviceMemoryGb ?? 3;
    const cores = hints.cpuCores ?? 4;
    if (hints.webgl2Supported === false || ram <= 1.5 || cores <= 2) return 'T0';
    if (ram <= 3.5 || cores <= 4) return 'T1';
    if (ram <= 6) return 'T2';
    if (ram <= 12) return 'T3';
    return 'T4';
  }
  const probe = probeHardwareCapabilities();
  return `T${probe.tier}` as CompatibilityTierId;
}

export function resolveRendererCapabilities(
  tier: CompatibilityTierId = detectCompatibilityTier()
): RendererCapabilityReport {
  const num = tierIdToNumber(tier);
  const hw = probeHardwareCapabilities(num);
  const spec = CAPABILITY_TIERS_0_4[num] ?? CAPABILITY_TIERS_0_4[1]!;
  return {
    tier,
    tierNumber: num,
    backend: hw.recommendedBackend,
    webgl2Supported: hw.webgl2Supported,
    maxTextureSize: hw.maxTextureSize,
    supportsInstancing: hw.supportsInstancing,
    supportsFloatTextures: hw.supportsFloatTextures,
    targetFps: spec.targetFps,
    maxDrawCalls: spec.maxDrawCalls,
    maxEntities: spec.maxEntities,
    maxMemoryMb: spec.maxMemoryMb,
    reason: hw.reason,
  };
}

export function resolveProjectRuntimeBudget(input: {
  tier?: CompatibilityTierId;
  styleId?: ArtStyleId;
  projection?: ProjectionRequirement;
} = {}): ResolvedProjectBudget {
  const tier = input.tier ?? detectCompatibilityTier();
  const caps = resolveRendererCapabilities(tier);
  const styleId: ArtStyleId = input.styleId && ART_DIRECTION_PROFILES[input.styleId] ? input.styleId : 'pixel';
  const profile = ART_DIRECTION_PROFILES[styleId];
  const projection: ProjectionRequirement = input.projection ?? profile.recommendedProjection;

  const num = caps.tierNumber;
  const renderScale = num === 0 ? 0.72 : num === 1 ? 0.85 : 1.0;
  const maxTrisFrame = num <= 1 ? 44_000 : num === 2 ? 90_000 : 180_000;
  const atlasMaxSize: 256 | 512 | 1024 = num === 0 ? 512 : 1024;
  const backend: SelectedRenderBackend =
    projection === '2D' && num <= 1 ? 'compatibility_canvas2d' : caps.backend;

  return {
    tier,
    styleId,
    projection,
    backend,
    targetFps: caps.targetFps,
    renderScale,
    maxDrawCalls: caps.maxDrawCalls,
    maxTrisFrame,
    maxEntities: caps.maxEntities,
    maxMemoryMb: caps.maxMemoryMb,
    atlasMaxSize,
    profile,
  };
}
