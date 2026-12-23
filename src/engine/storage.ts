import { getStyleSpec } from './artStyles.ts';
import { isAdtsAacBytes, isMidiBytes } from './audio.ts';
import { computeChecksum } from './bytecode.ts';
import { parseObjMesh } from './gltfPreflight.ts';
import { renderPixelSpriteFromPrompt } from './pixelSpriteEngine.ts';
import { readAscii, readU32BE, safeJsonStorageRead, safeJsonStorageWrite, sanitizeAssetPath } from './runtime/core.ts';
import { compileTilemapToRuntimeZones } from './runtime/levelEditor.ts';
import type { Tilemap2D } from './runtime/tilemap2d.ts';
import type { ArtStyleId } from './types.ts';

export const MPAK7_MAGIC = 'MPAK7\x00';
export const MPAK7_HARD_LIMIT_BYTES = 300 * 1024 * 1024; // 300 MB hard cap (Itel A70)
export const MPAK7_EVICT_THRESHOLD_BYTES = 280 * 1024 * 1024; // Evict LRU above 280 MB

export type Mpak7AssetKind = 'texture' | 'ui_button' | 'ui_progress' | 'sprite' | 'audio_pcm' | 'blueprint';

export interface Mpak7BinaryEntry {
  key: string;
  kind: Mpak7AssetKind;
  width: number;
  height: number;
  bytes: Uint8Array;
  byteLength: number;
  declaredSizeBytes: number;
  checksum: string;
  lastAccessTick: number;
  pinned: boolean;
}

export interface Mpak7PackStats {
  totalCount: number;
  usedBytes: number;
  budgetBytes: number;
  evictThresholdBytes: number;
  evictedCount: number;
  pinnedCount: number;
}

export interface GameSaveSlotRecord {
  slotId: string;
  title: string;
  level: number;
  score: number;
  hp: number;
  maxHp: number;
  shards: number;
  styleId: string;
  savedAt: string;
  checksum: string;
  payload: Record<string, unknown>;
}

const SAVE_SLOT_PREFIX = 'mungil_save_slot_';

/**
 * MPAK7 Binary Asset Cache (LRU 280MB/300MB)
 * Stores compact binary packets with FNV-1a checksums and deterministic LRU eviction.
 */
export class Mpak7BinaryAssetCache {
  readonly hardLimitBytes: number;
  readonly evictThresholdBytes: number;
  private readonly entries = new Map<string, Mpak7BinaryEntry>();
  private accessTick = 0;
  private totalUsedBytes = 0;
  private evictedCount = 0;

  constructor(
    hardLimitBytes = MPAK7_HARD_LIMIT_BYTES,
    evictThresholdBytes = MPAK7_EVICT_THRESHOLD_BYTES
  ) {
    if (!Number.isSafeInteger(hardLimitBytes) || hardLimitBytes < 1024 * 1024) {
      throw new RangeError('MPAK7 hard limit must be a safe integer of at least 1 MiB.');
    }
    if (!Number.isSafeInteger(evictThresholdBytes) || evictThresholdBytes < 512 * 1024) {
      throw new RangeError('MPAK7 eviction threshold must be a safe integer of at least 512 KiB.');
    }
    this.hardLimitBytes = hardLimitBytes;
    this.evictThresholdBytes = Math.min(this.hardLimitBytes, evictThresholdBytes);
  }

  static encodePacket(kind: Mpak7AssetKind, width: number, height: number, payload: Uint8Array): Uint8Array {
    const headerLen = 16;
    const kindCode: Record<Mpak7AssetKind, number> = {
      texture: 1,
      ui_button: 2,
      ui_progress: 3,
      sprite: 4,
      audio_pcm: 5,
      blueprint: 6,
    };
    if (!Object.prototype.hasOwnProperty.call(kindCode, kind)) {
      throw new TypeError('Unsupported MPAK7 asset kind.');
    }
    if (!(payload instanceof Uint8Array) || payload.byteLength > 0xffffffff - headerLen) {
      throw new RangeError('MPAK7 payload must be a Uint8Array within the format length limit.');
    }
    if (!Number.isFinite(width) || !Number.isFinite(height)) {
      throw new RangeError('MPAK7 dimensions must be finite numbers.');
    }

    const out = new Uint8Array(headerLen + payload.byteLength);
    // Magic M P A K 7 0
    out[0] = 0x4d;
    out[1] = 0x50;
    out[2] = 0x41;
    out[3] = 0x4b;
    out[4] = 0x37;
    out[5] = 0x00;
    out[6] = kindCode[kind];
    out[7] = 1; // format version
    const view = new DataView(out.buffer);
    view.setUint16(8, Math.max(0, Math.min(65535, Math.trunc(width))), true);
    view.setUint16(10, Math.max(0, Math.min(65535, Math.trunc(height))), true);
    view.setUint32(12, payload.byteLength, true);
    out.set(payload, headerLen);
    return out;
  }

  static decodePacket(packet: Uint8Array): { valid: boolean; width: number; height: number; payload: Uint8Array } {
    if (
      packet.byteLength < 16 ||
      packet[0] !== 0x4d ||
      packet[1] !== 0x50 ||
      packet[2] !== 0x41 ||
      packet[3] !== 0x4b ||
      packet[4] !== 0x37
    ) {
      return { valid: false, width: 0, height: 0, payload: new Uint8Array(0) };
    }
    const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
    const kindCode = packet[6];
    const version = packet[7];
    const width = view.getUint16(8, true);
    const height = view.getUint16(10, true);
    const len = view.getUint32(12, true);
    if (packet[5] !== 0 || kindCode < 1 || kindCode > 6 || version !== 1 || 16 + len !== packet.byteLength) {
      return { valid: false, width: 0, height: 0, payload: new Uint8Array(0) };
    }
    return {
      valid: true,
      width,
      height,
      payload: packet.subarray(16, 16 + len),
    };
  }

  private static normalizeKey(rawKey: string): string {
    const pathCheck = sanitizeAssetPath(rawKey.replace(/^\/+/, ''));
    return pathCheck.valid ? pathCheck.normalized : `asset_${computeChecksum(rawKey)}`;
  }

  put(
    rawKey: string,
    kind: Mpak7AssetKind,
    payload: Uint8Array,
    opts: { width?: number; height?: number; pinned?: boolean; declaredSizeBytes?: number } = {}
  ): Mpak7BinaryEntry {
    if (typeof rawKey !== 'string' || !rawKey.trim()) {
      throw new TypeError('MPAK7 asset key must be a non-empty string.');
    }
    if (!(payload instanceof Uint8Array)) {
      throw new TypeError('MPAK7 payload must be a Uint8Array.');
    }
    if (payload.byteLength > this.hardLimitBytes - 16) {
      throw new RangeError('MPAK7 payload exceeds the configured hard limit.');
    }
    const width = opts.width ?? 64;
    const height = opts.height ?? 64;
    if (!Number.isFinite(width) || !Number.isFinite(height)) {
      throw new RangeError('MPAK7 dimensions must be finite numbers.');
    }
    const normalizedWidth = Math.max(0, Math.min(65535, Math.trunc(width)));
    const normalizedHeight = Math.max(0, Math.min(65535, Math.trunc(height)));
    const packet = Mpak7BinaryAssetCache.encodePacket(kind, normalizedWidth, normalizedHeight, payload);
    const declaredSizeBytes = opts.declaredSizeBytes ?? packet.byteLength;
    if (!Number.isSafeInteger(declaredSizeBytes) || declaredSizeBytes < 0) {
      throw new RangeError('MPAK7 declared size must be a non-negative safe integer.');
    }
    const sizeBytes = Math.max(packet.byteLength, declaredSizeBytes);
    if (sizeBytes > this.hardLimitBytes) {
      throw new RangeError('MPAK7 entry exceeds the configured hard limit.');
    }
    const key = Mpak7BinaryAssetCache.normalizeKey(rawKey);

    if (this.entries.has(key)) {
      const prev = this.entries.get(key)!;
      this.totalUsedBytes = Math.max(0, this.totalUsedBytes - prev.declaredSizeBytes);
      this.entries.delete(key);
    }

    this.evictIfNeeded(sizeBytes);

    this.accessTick += 1;
    const entry: Mpak7BinaryEntry = {
      key,
      kind,
      width: normalizedWidth,
      height: normalizedHeight,
      bytes: packet,
      byteLength: payload.byteLength,
      declaredSizeBytes: sizeBytes,
      checksum: computeChecksum(`${key}:${sizeBytes}:${packet[6]}`),
      lastAccessTick: this.accessTick,
      pinned: Boolean(opts.pinned),
    };

    this.entries.set(key, entry);
    this.totalUsedBytes += sizeBytes;
    return entry;
  }

  get(rawKey: string): Mpak7BinaryEntry | null {
    const key = Mpak7BinaryAssetCache.normalizeKey(rawKey);
    const entry = this.entries.get(key);
    if (!entry) return null;
    // Refresh LRU order in Map
    this.entries.delete(key);
    this.accessTick += 1;
    entry.lastAccessTick = this.accessTick;
    this.entries.set(key, entry);
    return entry;
  }

  has(rawKey: string): boolean {
    return this.entries.has(Mpak7BinaryAssetCache.normalizeKey(rawKey));
  }

  keys(): string[] {
    return [...this.entries.keys()];
  }

  peek(rawKey: string): Mpak7BinaryEntry | null {
    const key = Mpak7BinaryAssetCache.normalizeKey(rawKey);
    return this.entries.get(key) ?? null;
  }

  delete(rawKey: string): boolean {
    const key = Mpak7BinaryAssetCache.normalizeKey(rawKey);
    const existing = this.entries.get(key);
    if (!existing) return false;
    this.entries.delete(key);
    this.totalUsedBytes = Math.max(0, this.totalUsedBytes - existing.declaredSizeBytes);
    return true;
  }

  private evictIfNeeded(incomingBytes: number): void {
    if (this.totalUsedBytes + incomingBytes <= this.evictThresholdBytes) {
      return;
    }
    const targetBytes = Math.max(0, this.evictThresholdBytes - incomingBytes);
    for (const [key, entry] of this.entries) {
      if (this.totalUsedBytes <= targetBytes && this.totalUsedBytes + incomingBytes <= this.hardLimitBytes) {
        break;
      }
      if (entry.pinned) continue;
      this.entries.delete(key);
      this.totalUsedBytes = Math.max(0, this.totalUsedBytes - entry.declaredSizeBytes);
      this.evictedCount += 1;
    }

    // If still above hard limit due to pinned assets, evict oldest pinned too
    if (this.totalUsedBytes + incomingBytes > this.hardLimitBytes) {
      for (const [key, entry] of this.entries) {
        if (this.totalUsedBytes + incomingBytes <= this.hardLimitBytes) break;
        this.entries.delete(key);
        this.totalUsedBytes = Math.max(0, this.totalUsedBytes - entry.declaredSizeBytes);
        this.evictedCount += 1;
      }
    }
    if (this.totalUsedBytes + incomingBytes > this.hardLimitBytes) {
      throw new RangeError('MPAK7 cache cannot satisfy the configured hard limit.');
    }
  }

  clear(): void {
    this.entries.clear();
    this.totalUsedBytes = 0;
  }

  getStats(): Mpak7PackStats {
    let pinnedCount = 0;
    for (const entry of this.entries.values()) {
      if (entry.pinned) pinnedCount++;
    }
    return {
      totalCount: this.entries.size,
      usedBytes: this.totalUsedBytes,
      budgetBytes: this.hardLimitBytes,
      evictThresholdBytes: this.evictThresholdBytes,
      evictedCount: this.evictedCount,
      pinnedCount,
    };
  }
}

export const mpak7AssetCache = new Mpak7BinaryAssetCache();

/**
 * Static Pre-Pooling Utility: runs during splash/startup to allocate core textures and UI primitives
 * (buttons, progress bars, floor tile) once, preventing GC allocation spikes on Itel A70.
 */
export function prePoolCoreEngineAssets(cache: Mpak7BinaryAssetCache = mpak7AssetCache): Mpak7PackStats {
  const coreAssets: Array<{ key: string; kind: Mpak7AssetKind; w: number; h: number }> = [
    { key: 'ui/button_primary.mpak7', kind: 'ui_button', w: 128, h: 48 },
    { key: 'ui/button_action_round.mpak7', kind: 'ui_button', w: 64, h: 64 },
    { key: 'ui/progress_bar_hp.mpak7', kind: 'ui_progress', w: 192, h: 16 },
    { key: 'ui/progress_bar_xp.mpak7', kind: 'ui_progress', w: 192, h: 12 },
    { key: 'textures/floor_stone_64.mpak7', kind: 'texture', w: 64, h: 64 },
    { key: 'sprites/bowo_core_64.mpak7', kind: 'sprite', w: 64, h: 64 },
  ];

  for (const item of coreAssets) {
    if (cache.has(item.key)) continue;
    // Compact 4bpp indexed binary buffer (zero external PNG fetch latency)
    const bufLen = Math.max(64, Math.floor((item.w * item.h) / 4));
    const buf = new Uint8Array(bufLen);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = (i * 37 + item.w) & 0xff;
    }
    cache.put(item.key, item.kind, buf, { width: item.w, height: item.h, pinned: true });
  }
  return cache.getStats();
}

export function saveGameSlot(
  slotId: string,
  input: {
    title: string;
    level: number;
    score: number;
    hp: number;
    maxHp: number;
    shards: number;
    styleId: string;
    payload: Record<string, unknown>;
  }
): { ok: boolean; record?: GameSaveSlotRecord; reason?: string } {
  const cleanId = slotId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'slot_1';
  const base = {
    slotId: cleanId,
    title: input.title.slice(0, 64),
    level: Math.max(1, Math.round(input.level)),
    score: Math.max(0, Math.round(input.score)),
    hp: Math.max(0, Math.round(input.hp)),
    maxHp: Math.max(1, Math.round(input.maxHp)),
    shards: Math.max(0, Math.round(input.shards)),
    styleId: input.styleId || 'pixel',
    savedAt: new Date().toISOString(),
    payload: input.payload,
  };
  const record: GameSaveSlotRecord = {
    ...base,
    checksum: computeChecksum(JSON.stringify(base)),
  };
  const res = safeJsonStorageWrite(`${SAVE_SLOT_PREFIX}${cleanId}`, record);
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, record };
}

export function loadGameSlot(slotId: string): GameSaveSlotRecord | null {
  const cleanId = slotId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'slot_1';
  const raw = safeJsonStorageRead<GameSaveSlotRecord>(`${SAVE_SLOT_PREFIX}${cleanId}`);
  if (!raw || typeof raw !== 'object' || typeof raw.checksum !== 'string') return null;
  const { checksum, ...rest } = raw;
  if (computeChecksum(JSON.stringify(rest)) !== checksum) {
    return null;
  }
  return raw;
}

export function deleteGameSlot(slotId: string): void {
  const cleanId = slotId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'slot_1';
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`${SAVE_SLOT_PREFIX}${cleanId}`);
    }
  } catch {
    // ignore
  }
}

export function listGameSlots(slotIds = ['slot_1', 'slot_2', 'slot_3']): Array<GameSaveSlotRecord | null> {
  return slotIds.map((id) => loadGameSlot(id));
}

/**
 * RLE Binary Codec matching C99 mungil_core and Java Rle.java:
 * Pairs of (run: 1..255, value: 0..255). Returns null on malformed/oversized data.
 */
export function rleEncode(src: Uint8Array): Uint8Array {
  if (!(src instanceof Uint8Array) || src.length === 0) return new Uint8Array(0);
  const out = new Uint8Array(src.length * 2);
  let outLen = 0;
  let i = 0;
  while (i < src.length) {
    const val = src[i];
    let run = 1;
    while (i + run < src.length && src[i + run] === val && run < 255) {
      run += 1;
    }
    out[outLen++] = run;
    out[outLen++] = val;
    i += run;
  }
  return out.subarray(0, outLen);
}

export function rleDecode(src: Uint8Array, maxOutBytes = 16 * 1024 * 1024): Uint8Array | null {
  if (!(src instanceof Uint8Array) || src.length % 2 !== 0) return null;
  let total = 0;
  for (let i = 0; i < src.length; i += 2) {
    const run = src[i];
    if (run === 0) return null;
    total += run;
    if (total > maxOutBytes) return null;
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (let i = 0; i < src.length; i += 2) {
    const run = src[i];
    const val = src[i + 1];
    out.fill(val, pos, pos + run);
    pos += run;
  }
  return out;
}

export interface InspectedAssetMeta {
  id: string;
  path: string;
  kind: 'image' | 'texture' | 'audio' | 'model' | 'font' | 'data';
  mime: string;
  bytes: number;
  checksum: string;
  width?: number;
  height?: number;
}


function decodeBasicNumericEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
      const cp = parseInt(hex, 16);
      return Number.isSafeInteger(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#([0-9]+);?/g, (_, dec: string) => {
      const cp = parseInt(dec, 10);
      return Number.isSafeInteger(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    });
}

export function parseSvgDimsAndCheckSafe(svgText: string): {
  safe: boolean;
  reason?: string;
  width?: number;
  height?: number;
} {
  if (typeof svgText !== 'string' || svgText.length > 2 * 1024 * 1024) {
    return { safe: false, reason: 'SVG_SIZE_OR_TYPE_INVALID' };
  }
  const normalizedProbe = decodeBasicNumericEntities(svgText).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  if (
    /<!(?:DOCTYPE|ENTITY)/i.test(svgText) ||
    /<script\b/i.test(normalizedProbe) ||
    /<foreignObject\b/i.test(normalizedProbe) ||
    /<(?:iframe|object|embed|applet|base|meta|link|form|audio|video)\b/i.test(normalizedProbe) ||
    /<(?:animate|set)\b[^>]*\battributeName\s*=\s*["']?\s*(?:href|xlink:href|on[a-z]+)/i.test(normalizedProbe) ||
    /(?:\s|\/)on[a-z]+\s*=/i.test(normalizedProbe) ||
    /(?:javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*application)/i.test(normalizedProbe) ||
    /expression\s*\(|@import\b|url\s*\(\s*["']?\s*(?:https?:|\/\/|javascript:|data:text\/html)/i.test(normalizedProbe) ||
    /<(?:use|image)\b[^>]*(?:href|xlink:href)\s*=\s*["']\s*(?:https?:|\/\/)/i.test(normalizedProbe)
  ) {
    return { safe: false, reason: 'SVG_UNSAFE_CONTENT' };
  }
  const svgTagMatch = svgText.match(/<svg\b([^>]*)>/i);
  if (!svgTagMatch) {
    return { safe: false, reason: 'INVALID_SVG_ROOT' };
  }
  const attrs = svgTagMatch[1] ?? '';
  let width: number | undefined;
  let height: number | undefined;

  const wMatch = attrs.match(/\bwidth\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*["']/i);
  const hMatch = attrs.match(/\bheight\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*["']/i);
  if (wMatch) width = Math.round(Number(wMatch[1]));
  if (hMatch) height = Math.round(Number(hMatch[1]));

  if ((!width || !height) && /\bviewBox\s*=/i.test(attrs)) {
    const vbMatch = attrs.match(
      /\bviewBox\s*=\s*["']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s*["']/i
    );
    if (vbMatch) {
      width = width || Math.round(Number(vbMatch[1]));
      height = height || Math.round(Number(vbMatch[2]));
    }
  }
  return {
    safe: true,
    ...(width && Number.isFinite(width) && width > 0 ? { width } : {}),
    ...(height && Number.isFinite(height) && height > 0 ? { height } : {}),
  };
}

function parseJpegDims(bytes: Uint8Array): { width?: number; height?: number } {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return {};
  let offset = 2;
  let segments = 0;
  while (offset + 4 <= bytes.byteLength && segments++ < 2048) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.byteLength && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.byteLength) return {};
    const marker = bytes[offset++]!;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (offset + 2 > bytes.byteLength) return {};
    const segmentLength = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (segmentLength < 2 || segmentLength > bytes.byteLength - offset) return {};
    const isStartOfFrame =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isStartOfFrame) {
      if (segmentLength < 7) return {};
      const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
      const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
      return width > 0 && height > 0 ? { width, height } : {};
    }
    offset += segmentLength;
  }
  return {};
}

function parseImageDims(bytes: Uint8Array, mime: string): { width?: number; height?: number } {
  if (mime === 'image/png' && bytes.length >= 24 && readAscii(bytes, 12, 4) === 'IHDR') {
    return { width: readU32BE(bytes, 16), height: readU32BE(bytes, 20) };
  }
  if (mime === 'image/jpeg') return parseJpegDims(bytes);
  if (mime === 'image/gif' && bytes.length >= 10) {
    return {
      width: (bytes[6] ?? 0) | ((bytes[7] ?? 0) << 8),
      height: (bytes[8] ?? 0) | ((bytes[9] ?? 0) << 8),
    };
  }
  if (mime === 'image/webp' && bytes.length >= 16) {
    const fourCc = readAscii(bytes, 12, 4);
    if (fourCc === 'VP8X' && bytes.length >= 30) {
      return {
        width: 1 + (bytes[24] ?? 0) + ((bytes[25] ?? 0) << 8) + ((bytes[26] ?? 0) << 16),
        height: 1 + (bytes[27] ?? 0) + ((bytes[28] ?? 0) << 8) + ((bytes[29] ?? 0) << 16),
      };
    }
    if (fourCc === 'VP8 ' && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return {
        width: ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff,
        height: ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff,
      };
    }
    if (fourCc === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
      const b0 = bytes[21] ?? 0;
      const b1 = bytes[22] ?? 0;
      const b2 = bytes[23] ?? 0;
      const b3 = bytes[24] ?? 0;
      const bits = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
  }
  if (mime === 'image/jpeg' && bytes.length >= 4) {
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1] ?? 0;
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const len = ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
      if (len < 2 || offset + len > bytes.length) return {};
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (len >= 7) {
          return {
            height: ((bytes[offset + 3] ?? 0) << 8) | (bytes[offset + 4] ?? 0),
            width: ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0),
          };
        }
      }
      offset += len;
    }
  }
  return {};
}

/** Magic-byte file signature inspector (never trusts client MIME strings). */
export function inspectAssetBytes(
  bytes: Uint8Array,
  rawName: string,
  limits: { maxSingleBytes?: number; maxImageDimension?: number } = {}
): { ok: true; asset: InspectedAssetMeta } | { ok: false; error: string } {
  const maxSingle = limits.maxSingleBytes ?? 16 * 1024 * 1024;
  const maxDim = limits.maxImageDimension ?? 4096;
  if (!rawName || rawName.length > 180 || /[\\/\u0000-\u001f]/.test(rawName)) {
    return { ok: false, error: 'INVALID_ASSET_FILENAME' };
  }
  if (bytes.byteLength < 1 || bytes.byteLength > maxSingle) {
    return { ok: false, error: 'ASSET_SIZE_OUT_OF_RANGE' };
  }

  let kind: InspectedAssetMeta['kind'] | null = null;
  let mime = '';
  let dims: { width?: number; height?: number } = {};

  if (bytes.length >= 8 && bytes[0] === 0x89 && readAscii(bytes, 1, 7) === 'PNG\r\n\x1a\n') {
    kind = 'image';
    mime = 'image/png';
    dims = parseImageDims(bytes, mime);
  } else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    kind = 'image';
    mime = 'image/jpeg';
    dims = parseImageDims(bytes, mime);
  } else if (bytes.length >= 12 && readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WEBP') {
    kind = 'image';
    mime = 'image/webp';
    dims = parseImageDims(bytes, mime);
  } else if (bytes.length >= 10 && (readAscii(bytes, 0, 6) === 'GIF87a' || readAscii(bytes, 0, 6) === 'GIF89a')) {
    kind = 'image';
    mime = 'image/gif';
    dims = parseImageDims(bytes, mime);
  } else if (
    bytes.length >= 12 &&
    readAscii(bytes, 4, 4) === 'ftyp' &&
    (readAscii(bytes, 8, 4) === 'avif' || readAscii(bytes, 8, 4) === 'avis' || readAscii(bytes, 8, 4) === 'mif1')
  ) {
    kind = 'image';
    mime = 'image/avif';
  } else if (bytes.length >= 12 && bytes[0] === 0xab && readAscii(bytes, 1, 6) === 'KTX 20') {
    kind = 'texture';
    mime = 'image/ktx2';
  } else if (bytes.length >= 12 && readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WAVE') {
    kind = 'audio';
    mime = 'audio/wav';
  } else if (bytes.length >= 4 && readAscii(bytes, 0, 4) === 'OggS') {
    kind = 'audio';
    mime = 'audio/ogg';
  } else if (isMidiBytes(bytes)) {
    kind = 'audio';
    mime = 'audio/midi';
  } else if (bytes.length >= 42 && readAscii(bytes, 0, 4) === 'fLaC') {
    kind = 'audio';
    mime = 'audio/flac';
  } else if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    kind = 'audio';
    mime = 'audio/webm';
  } else if (isAdtsAacBytes(bytes)) {
    kind = 'audio';
    mime = 'audio/aac';
  } else if (
    bytes.length >= 12 &&
    readAscii(bytes, 4, 4) === 'ftyp' &&
    (rawName.toLowerCase().endsWith('.m4a') ||
      rawName.toLowerCase().endsWith('.aac') ||
      readAscii(bytes, 8, 4) === 'M4A ' ||
      readAscii(bytes, 8, 4) === 'M4B ')
  ) {
    kind = 'audio';
    mime = 'audio/mp4';
  } else if (bytes.length >= 3 && (readAscii(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))) {
    kind = 'audio';
    mime = 'audio/mpeg';
  } else if (bytes.length >= 20 && readAscii(bytes, 0, 4) === 'glTF' && bytes[4] === 2) {
    kind = 'model';
    mime = 'model/gltf-binary';
  } else if (rawName.toLowerCase().endsWith('.obj')) {
    try {
      const objText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const mesh = parseObjMesh(objText);
      if (mesh.vertexCount < 3 || mesh.triangleCount < 1) return { ok: false, error: 'OBJ_GEOMETRY_MISSING' };
      if (mesh.vertexCount > 200_000 || mesh.triangleCount > 400_000) return { ok: false, error: 'OBJ_COMPLEXITY_LIMIT' };
      kind = 'model';
      mime = 'model/obj';
    } catch {
      return { ok: false, error: 'INVALID_OBJ_PAYLOAD' };
    }
  } else if (rawName.toLowerCase().endsWith('.svg')) {
    let svgText = '';
    try {
      svgText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return { ok: false, error: 'INVALID_SVG_ENCODING' };
    }
    const svgCheck = parseSvgDimsAndCheckSafe(svgText);
    if (!svgCheck.safe) {
      return { ok: false, error: svgCheck.reason || 'SVG_UNSAFE_CONTENT' };
    }
    kind = 'image';
    mime = 'image/svg+xml';
    dims = { width: svgCheck.width ?? 128, height: svgCheck.height ?? 128 };
  } else if (rawName.toLowerCase().endsWith('.json') || rawName.toLowerCase().endsWith('.gltf')) {
    try {
      const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (parsed && typeof parsed === 'object') {
        kind = 'asset' in parsed ? 'model' : 'data';
        mime = kind === 'model' ? 'model/gltf+json' : 'application/json';
      }
    } catch {
      return { ok: false, error: 'INVALID_JSON_PAYLOAD' };
    }
  }

  if (!kind) {
    return { ok: false, error: 'UNSUPPORTED_FILE_SIGNATURE' };
  }
  if (kind === 'image' && dims.width && dims.height && (dims.width > maxDim || dims.height > maxDim)) {
    return { ok: false, error: 'IMAGE_DIMENSION_EXCEEDED' };
  }

  const slug =
    rawName
      .replace(/\.[^.]+$/, '')
      .replace(/[^A-Za-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'asset';
  const extMatch = rawName.match(/\.[^.]+$/);
  const ext = extMatch ? extMatch[0].toLowerCase() : '';
  const sampleHex = Array.from(bytes.subarray(0, Math.min(64, bytes.length)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    ok: true,
    asset: {
      id: slug,
      path: `assets/${slug}${ext}`,
      kind,
      mime,
      bytes: bytes.byteLength,
      checksum: computeChecksum(`${slug}:${bytes.byteLength}:${sampleHex}`),
      ...(dims.width ? { width: dims.width } : {}),
      ...(dims.height ? { height: dims.height } : {}),
    },
  };
}

export async function inspectAssetFile(file: File): Promise<{ ok: true; asset: InspectedAssetMeta; bytes: Uint8Array } | { ok: false; error: string }> {
  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const res = inspectAssetBytes(bytes, file.name);
    if (!res.ok) return res;
    return { ok: true, asset: res.asset, bytes };
  } catch {
    return { ok: false, error: 'FILE_READ_FAILED' };
  }
}

export interface StoredVaultEntry extends InspectedAssetMeta {
  lastAccessedAt: number;
  pinned: boolean;
  bytesData: Uint8Array;
}

export interface VaultLruPlanEntry {
  id: string;
  byteLength: number;
  lastAccessedAt: number;
  pinned: boolean;
}

/**
 * Pure deterministic LRU eviction planner for `AssetVault`.
 * Excludes the incoming/replaced `incomingId`, evicts oldest unpinned entries first,
 * and evicts oldest pinned entries only if required to honor `maxBytes`.
 */
export function planVaultLruEvictions(
  existing: readonly VaultLruPlanEntry[],
  incomingId: string,
  incomingBytes: number,
  maxBytes: number
): { ok: boolean; evictIds: string[]; projectedTotalBytes: number } {
  const safeMax = Math.max(1024 * 1024, Math.floor(maxBytes));
  if (!Number.isFinite(incomingBytes) || incomingBytes < 0 || incomingBytes > safeMax) {
    return { ok: false, evictIds: [], projectedTotalBytes: 0 };
  }
  const remaining = existing.filter((e) => e.id !== incomingId);
  let total = remaining.reduce((acc, e) => acc + Math.max(0, e.byteLength), 0);
  if (total + incomingBytes <= safeMax) {
    return { ok: true, evictIds: [], projectedTotalBytes: total + incomingBytes };
  }
  const unpinned = remaining
    .filter((e) => !e.pinned)
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
  const pinned = remaining
    .filter((e) => e.pinned)
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  const evictIds: string[] = [];
  for (const item of unpinned) {
    if (total + incomingBytes <= safeMax) break;
    evictIds.push(item.id);
    total = Math.max(0, total - Math.max(0, item.byteLength));
  }
  for (const item of pinned) {
    if (total + incomingBytes <= safeMax) break;
    evictIds.push(item.id);
    total = Math.max(0, total - Math.max(0, item.byteLength));
  }
  return {
    ok: total + incomingBytes <= safeMax,
    evictIds,
    projectedTotalBytes: total + incomingBytes,
  };
}

/**
 * Offline IndexedDB binary asset vault with bounded capacity (gracefully no-ops outside browser).
 */
export class AssetVault {
  private readonly dbName = 'mungil-asset-vault';
  private readonly storeName = 'assets';
  private readonly maxBytes: number;
  private db: IDBDatabase | null = null;

  constructor(maxBytes = 48 * 1024 * 1024) {
    this.maxBytes = Math.max(1024 * 1024, maxBytes);
  }

  private async openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return null;
    if (this.db) return this.db;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => {
          this.db = req.result;
          resolve(this.db);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async put(meta: InspectedAssetMeta, bytesData: Uint8Array, pinned = false): Promise<{ ok: boolean; error?: string; evictedCount?: number }> {
    if (bytesData.byteLength > this.maxBytes) return { ok: false, error: 'ASSET_EXCEEDS_VAULT_LIMIT' };
    const db = await this.openDb();
    if (!db) return { ok: false, error: 'INDEXEDDB_UNAVAILABLE' };
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const listReq = store.getAll();
        let evictedCount = 0;

        listReq.onsuccess = () => {
          try {
            const rows = Array.isArray(listReq.result) ? (listReq.result as StoredVaultEntry[]) : [];
            const plan = planVaultLruEvictions(
              rows.map((r) => ({
                id: r.id,
                byteLength: r.bytesData instanceof Uint8Array ? r.bytesData.byteLength : Math.max(0, r.bytes || 0),
                lastAccessedAt: typeof r.lastAccessedAt === 'number' ? r.lastAccessedAt : 0,
                pinned: Boolean(r.pinned),
              })),
              meta.id,
              bytesData.byteLength,
              this.maxBytes
            );
            if (!plan.ok) {
              tx.abort();
              resolve({ ok: false, error: 'ASSET_EXCEEDS_VAULT_LIMIT' });
              return;
            }
            for (const victimId of plan.evictIds) {
              store.delete(victimId);
              evictedCount += 1;
            }
            const entry: StoredVaultEntry = {
              ...meta,
              lastAccessedAt: Date.now(),
              pinned,
              bytesData,
            };
            store.put(entry);
          } catch {
            resolve({ ok: false, error: 'VAULT_WRITE_FAILED' });
          }
        };
        listReq.onerror = () => resolve({ ok: false, error: 'VAULT_WRITE_FAILED' });
        tx.oncomplete = () => resolve({ ok: true, evictedCount });
        tx.onerror = () => resolve({ ok: false, error: 'VAULT_WRITE_FAILED' });
      } catch {
        resolve({ ok: false, error: 'VAULT_WRITE_FAILED' });
      }
    });
  }

  async listMeta(): Promise<InspectedAssetMeta[]> {
    const db = await this.openDb();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? (req.result as StoredVaultEntry[]) : [];
          resolve(
            rows.map((r) => ({
              id: r.id,
              path: r.path,
              kind: r.kind,
              mime: r.mime,
              bytes: r.bytes,
              checksum: r.checksum,
              width: r.width,
              height: r.height,
            }))
          );
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  async getEntry(id: string): Promise<StoredVaultEntry | null> {
    const db = await this.openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).get(id);
        req.onsuccess = () => {
          const entry = req.result as StoredVaultEntry | undefined;
          resolve(entry ?? null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async delete(id: string): Promise<boolean> {
    const db = await this.openDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }
}

export const localAssetVault = new AssetVault();

export interface PlayableExportNodeInput {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  color?: string;
}

export const MAX_PLAYABLE_HTML5_BYTES = 128 * 1024;

function encodeSpriteToCompactSvgDataUrl(width: number, height: number, rgba: Uint8ClampedArray): string {
  const rects: string[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3]!;
      if (a === 0) {
        x += 1;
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
        run += 1;
      }
      const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
      rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${hex}"/>`);
      x += run;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
  const encoded =
    typeof Buffer !== 'undefined'
      ? Buffer.from(svg, 'utf8').toString('base64')
      : typeof btoa === 'function'
        ? btoa(unescape(encodeURIComponent(svg)))
        : '';
  return encoded ? `data:image/svg+xml;base64,${encoded}` : '';
}

/**
 * Produces an offline, strict-CSP, eco-30FPS keyboard + touch playable single-file HTML5 game export
 * with optional embedded V8 pixel sprites and compiled Tilemap2D collision zones.
 */
export function buildPlayableHtml5Export(input: {
  title: string;
  styleId?: ArtStyleId;
  styleBg?: string;
  playerColor?: string;
  seed?: number;
  heroPrompt?: string;
  enemyPrompt?: string;
  eco30Fps?: boolean;
  embedSprites?: boolean;
  tilemap?: Tilemap2D;
  nodes: PlayableExportNodeInput[];
}): { ok: true; html: string; bytes: number } | { ok: false; error: string } {
  const safeTitle = (input.title || 'Mungil Playable Prototype').slice(0, 64);
  if (input.nodes.length > 160) {
    return { ok: false, error: 'EXPORT_NODE_LIMIT' };
  }
  const styleId: ArtStyleId = input.styleId ?? 'pixel';
  const styleSpec = getStyleSpec(styleId);
  const seed = Number.isFinite(input.seed) ? (input.seed! >>> 0) : 101;
  const eco30Fps = input.eco30Fps ?? true;

  const entities = input.nodes
    .filter((n) => n.kind !== 'player')
    .map((n) => ({
      id: n.id,
      name: n.name.slice(0, 32),
      kind: n.kind === 'enemy' ? 'enemy' : n.kind === 'platform' ? 'platform' : 'coin',
      x: Math.round(Number.isFinite(n.x) ? n.x : 120),
      y: Math.round(Number.isFinite(n.y) ? n.y : 240),
      w: Math.max(16, Math.min(320, Math.round(n.width ?? 36))),
      h: Math.max(16, Math.min(240, Math.round(n.height ?? 36))),
      color: n.kind === 'enemy' ? '#ef4444' : n.kind === 'platform' ? '#38bdf8' : '#fbbf24',
    }));

  if (input.tilemap) {
    const compiled = compileTilemapToRuntimeZones(input.tilemap);
    for (const z of compiled.boundZones) {
      if (entities.length >= 160) break;
      const isHazard = z.physics.preset === 'Bouncy';
      entities.push({
        id: z.id,
        name: z.name.slice(0, 32),
        kind: isHazard ? 'hazard' : 'platform',
        x: Math.round(z.x),
        y: Math.round(z.y),
        w: Math.max(16, Math.min(480, Math.round(z.w))),
        h: Math.max(16, Math.min(240, Math.round(z.h))),
        color: isHazard ? '#f43f5e' : z.physics.preset === 'Slippery' ? '#38bdf8' : '#10b981',
      });
    }
  }

  let heroSpriteUrl = '';
  let enemySpriteUrl = '';
  if (input.embedSprites) {
    const heroSprite = renderPixelSpriteFromPrompt(
      seed,
      input.heroPrompt ?? 'Bowo Lantern Guardian Ksatria Jubah Merah',
      styleId,
      { size: 24, lowFpsMode: eco30Fps, paletteLimit: 8 }
    );
    const enemySprite = renderPixelSpriteFromPrompt(
      seed + 106,
      input.enemyPrompt ?? 'Shadow Guard Armored Sentinel Marah Fierce',
      styleId === 'dark' ? 'cyberpunk' : 'dark',
      { size: 24, lowFpsMode: eco30Fps, paletteLimit: 8 }
    );
    heroSpriteUrl = encodeSpriteToCompactSvgDataUrl(heroSprite.width, heroSprite.height, heroSprite.rgba);
    enemySpriteUrl = encodeSpriteToCompactSvgDataUrl(enemySprite.width, enemySprite.height, enemySprite.rgba);
  }

  const defaultBg = /^#[0-9a-fA-F]{6}$/.test(styleSpec.palette[0] || '') ? styleSpec.palette[0] : '#0b1020';
  const defaultPlayer = /^#[0-9a-fA-F]{6}$/.test(styleSpec.palette[5] || '') ? styleSpec.palette[5] : '#f59e0b';
  const payloadJson = JSON.stringify({
    title: safeTitle,
    bg: /^#[0-9a-fA-F]{6}$/.test(input.styleBg || '') ? input.styleBg : defaultBg,
    playerColor: /^#[0-9a-fA-F]{6}$/.test(input.playerColor || '') ? input.playerColor : defaultPlayer,
    eco30Fps,
    heroSprite: heroSpriteUrl,
    enemySprite: enemySpriteUrl,
    entities,
  }).replace(/</g, '\\u003c');

  const escapedTitle = safeTitle.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c)
  );
  const csp = input.embedSprites
    ? "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
    : "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<title>${escapedTitle}</title>
<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:#080c14;color:#eef2ff;font:14px system-ui,sans-serif;overflow:hidden;touch-action:none}main{height:100dvh;display:grid;grid-template-rows:auto 1fr auto;gap:8px;padding:10px}header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}canvas{width:100%;height:100%;max-height:100%;object-fit:contain;border-radius:12px;border:1px solid #334155;background:#0b1020;image-rendering:pixelated}.pad{display:flex;gap:6px;justify-content:space-between;flex-wrap:wrap}.grp{display:flex;gap:6px}button{min-width:48px;min-height:44px;padding:0 12px;border-radius:12px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:700}</style>
</head>
<body>
<main>
<header><strong id="t"></strong><span id="hud">HP 100 · Score 0</span><button id="rst" type="button">Restart</button></header>
<canvas id="c" width="960" height="540"></canvas>
<footer class="pad"><div class="grp"><button data-k="left">◀</button><button data-k="up">▲</button><button data-k="down">▼</button><button data-k="right">▶</button></div><div class="grp"><button data-k="atk">ATK</button><button data-k="dash">DASH</button></div></footer>
</main>
<script>
'use strict';
(()=>{const D=${payloadJson};const cv=document.getElementById('c');const ctx=cv.getContext('2d');if(!ctx)return;
document.getElementById('t').textContent=D.title;
const loadImg=u=>{if(!u)return null;const im=new Image();im.src=u;return im;};
const heroIm=loadImg(D.heroSprite),enemyIm=loadImg(D.enemySprite);
const keys=new Set();let px=110,py=270,facing=1,hp=100,score=0,slash=0,dashCd=0,inv=0,items=[];
const hud=document.getElementById('hud');
function syncHud(){hud.textContent='HP '+Math.max(0,Math.round(hp))+' · Score '+score+(D.eco30Fps?' · 30Hz Eco':'');}
function reset(){px=110;py=270;facing=1;hp=100;score=0;slash=0;dashCd=0;inv=0;items=D.entities.map((e,i)=>({...e,ox:e.x,oy:e.y,dir:i%2===0?1:-1,alive:true}));syncHud();}
function hitsBox(nx,ny,b){return Math.abs(nx-b.x)<b.w/2+14&&Math.abs(ny-b.y)<b.h/2+14;}
function step(dt){if(hp<=0)return;const vx=(keys.has('right')?1:0)-(keys.has('left')?1:0);const vy=(keys.has('down')?1:0)-(keys.has('up')?1:0);
if(vx!==0)facing=vx>0?1:-1;
let spd=230;if(dashCd>0)dashCd=Math.max(0,dashCd-dt);if(inv>0)inv=Math.max(0,inv-dt);if(slash>0)slash=Math.max(0,slash-dt);
if(keys.has('dash')&&dashCd<=0){spd=560;dashCd=0.8;}
if(keys.has('atk')&&slash<=0){slash=0.22;}
const nx=Math.max(24,Math.min(936,px+vx*spd*dt)),ny=Math.max(24,Math.min(516,py+vy*spd*dt));
let bx=false,by=false;for(const e of items){if(!e.alive||e.kind!=='platform')continue;if(hitsBox(nx,py,e))bx=true;if(hitsBox(px,ny,e))by=true;}
if(!bx)px=nx;if(!by)py=ny;
for(const e of items){if(!e.alive)continue;
if(e.kind==='enemy'){e.x+=e.dir*65*dt;if(Math.abs(e.x-e.ox)>70)e.dir*=-1;}
const d=Math.hypot(e.x-px,e.y-py);
if(e.kind==='enemy'&&slash>0&&d<56){e.alive=false;score+=50;syncHud();continue;}
if(e.kind==='coin'&&d<30){e.alive=false;score+=25;syncHud();}
else if((e.kind==='enemy'||e.kind==='hazard')&&d<28&&inv<=0){hp=Math.max(0,hp-15);inv=0.7;syncHud();}}}
function draw(){ctx.fillStyle=D.bg;ctx.fillRect(0,0,960,540);ctx.imageSmoothingEnabled=false;
for(const e of items){if(!e.alive)continue;
if(e.kind==='enemy'&&enemyIm&&enemyIm.complete){ctx.drawImage(enemyIm,e.x-20,e.y-20,40,40);}
else{ctx.fillStyle=e.color;ctx.fillRect(e.x-e.w/2,e.y-e.h/2,e.w,e.h);}}
if(slash>0){ctx.strokeStyle='#fef08a';ctx.lineWidth=5;ctx.beginPath();ctx.arc(px,py,42,facing>0?-0.9:Math.PI-0.9,facing>0?0.9:Math.PI+0.9);ctx.stroke();}
ctx.save();ctx.translate(px,py);ctx.scale(facing,1);
if(heroIm&&heroIm.complete){ctx.drawImage(heroIm,-22,-22,44,44);}
else{ctx.fillStyle=D.playerColor;ctx.beginPath();ctx.arc(0,0,16,0,Math.PI*2);ctx.fill();}
ctx.restore();
if(hp<=0){ctx.fillStyle='rgba(0,0,0,0.6)';ctx.fillRect(0,0,960,540);ctx.fillStyle='#fff';ctx.font='bold 28px system-ui';ctx.textAlign='center';ctx.fillText('GAME OVER - Tap Restart',480,270);}}
const stepMs=D.eco30Fps?1000/30:1000/60;let last=performance.now(),acc=0;
function loop(now){const d=Math.min(100,now-last);last=now;acc+=d;let stepped=false;let g=0;while(acc>=stepMs&&g<3){step(stepMs/1000);acc-=stepMs;stepped=true;g++;}if(stepped||!D.eco30Fps)draw();requestAnimationFrame(loop);}
const map={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',Space:'atk',KeyJ:'atk',ShiftLeft:'dash',ShiftRight:'dash',KeyK:'dash'};
window.addEventListener('keydown',e=>{const k=map[e.code];if(k){keys.add(k);e.preventDefault();}});
window.addEventListener('keyup',e=>{const k=map[e.code];if(k)keys.delete(k);});
document.querySelectorAll('[data-k]').forEach(b=>{const k=b.dataset.k;b.addEventListener('pointerdown',()=>keys.add(k));b.addEventListener('pointerup',()=>keys.delete(k));b.addEventListener('pointerleave',()=>keys.delete(k));b.addEventListener('pointercancel',()=>keys.delete(k));});
document.getElementById('rst').addEventListener('click',reset);reset();draw();requestAnimationFrame(loop);})();
</script>
</body>
</html>`;

  const bytes = new TextEncoder().encode(html).byteLength;
  if (bytes > MAX_PLAYABLE_HTML5_BYTES) {
    return { ok: false, error: 'EXPORT_SIZE_LIMIT' };
  }
  return { ok: true, html, bytes };
}

// ---------------------------------------------------------------------------
// RUN53 — Hardened Binary Save Format v2 (Magic: MNG1, IEEE CRC32 + v1 Compat)
// ---------------------------------------------------------------------------

export const MNG1_MAGIC = 0x4d4e4731; // 'MNG1' big-endian
export const MNG1_MAX_ENTITIES = 256;
export const MNG1_RECORD_BYTES = 24;
export const MNG1_V1_HEADER_BYTES = 16;
export const MNG1_V2_HEADER_BYTES = 24;

export interface Mng1EntityRecord {
  slot: number;
  generation: number;
  kind: number;
  flags: number;
  xQ16: number;
  yQ16: number;
  vxQ16: number;
  vyQ16: number;
  hp: number;
  reserved: number;
}

export interface Mng1SaveSnapshot {
  version: 1 | 2;
  tick: number;
  records: Mng1EntityRecord[];
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** Standard IEEE 802.3 CRC32 (matches C99 portable-core RUN53 save integrity spec). */
export function computeCrc32(bytes: Uint8Array, start = 0, end = bytes.byteLength): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Serializes world entities into the hardened 24-byte-header MNG1 v2 binary save format:
 * [0..3] Magic 'MNG1', [4..5] ver=2, [6..7] count, [8..11] payloadLen,
 * [12..15] tick, [16..19] payloadCRC32, [20..23] headerCRC32(bytes 0..19).
 */
export function encodeSaveFormatV2(
  snapshot: { tick: number; records: Mng1EntityRecord[] },
  capacity = MNG1_MAX_ENTITIES
): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  const count = snapshot.records.length;
  if (count > capacity || capacity > MNG1_MAX_ENTITIES) {
    return { ok: false, error: 'SAVE_CAPACITY_EXCEEDED' };
  }
  if (!Number.isInteger(snapshot.tick) || snapshot.tick < 0 || snapshot.tick > 0xffffffff) {
    return { ok: false, error: 'INVALID_SAVE_TICK' };
  }

  const seenSlots = new Set<number>();
  for (const rec of snapshot.records) {
    if (!Number.isInteger(rec.slot) || rec.slot < 0 || rec.slot >= capacity || seenSlots.has(rec.slot)) {
      return { ok: false, error: 'INVALID_OR_DUPLICATE_SLOT' };
    }
    if (!Number.isInteger(rec.generation) || rec.generation <= 0 || rec.generation > 0xffff) {
      return { ok: false, error: 'INVALID_ENTITY_GENERATION' };
    }
    if (rec.reserved !== 0) {
      return { ok: false, error: 'NONZERO_RESERVED_FIELD' };
    }
    seenSlots.add(rec.slot);
  }

  const payloadLen = count * MNG1_RECORD_BYTES;
  const out = new Uint8Array(MNG1_V2_HEADER_BYTES + payloadLen);
  const view = new DataView(out.buffer);

  // Write payload first so payload CRC32 can be stamped in header
  for (let i = 0; i < count; i++) {
    const r = snapshot.records[i]!;
    const off = MNG1_V2_HEADER_BYTES + i * MNG1_RECORD_BYTES;
    view.setUint16(off + 0, r.slot & 0xffff, true);
    view.setUint16(off + 2, r.generation & 0xffff, true);
    view.setUint8(off + 4, r.kind & 0xff);
    view.setUint8(off + 5, r.flags & 0xff);
    view.setUint16(off + 6, r.reserved & 0xffff, true);
    view.setInt32(off + 8, r.xQ16 | 0, true);
    view.setInt32(off + 12, r.yQ16 | 0, true);
    view.setInt16(off + 16, Math.max(-32768, Math.min(32767, r.vxQ16 | 0)), true);
    view.setInt16(off + 18, Math.max(-32768, Math.min(32767, r.vyQ16 | 0)), true);
    view.setInt32(off + 20, r.hp | 0, true);
  }

  const payloadCrc = computeCrc32(out, MNG1_V2_HEADER_BYTES, MNG1_V2_HEADER_BYTES + payloadLen);

  view.setUint32(0, MNG1_MAGIC, false);
  view.setUint16(4, 2, true);
  view.setUint16(6, count, true);
  view.setUint32(8, payloadLen >>> 0, true);
  view.setUint32(12, snapshot.tick >>> 0, true);
  view.setUint32(16, payloadCrc >>> 0, true);

  const headerCrc = computeCrc32(out, 0, 20);
  view.setUint32(20, headerCrc >>> 0, true);

  return { ok: true, bytes: out };
}

/** Encodes legacy 16-byte MNG1 v1 header save for golden fixture & migration testing. */
export function encodeSaveFormatV1Fixture(snapshot: {
  tick: number;
  records: Mng1EntityRecord[];
}): Uint8Array {
  const count = snapshot.records.length;
  const payloadLen = count * MNG1_RECORD_BYTES;
  const out = new Uint8Array(MNG1_V1_HEADER_BYTES + payloadLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, MNG1_MAGIC, false);
  view.setUint16(4, 1, true);
  view.setUint16(6, count, true);
  view.setUint32(8, payloadLen >>> 0, true);
  view.setUint32(12, snapshot.tick >>> 0, true);

  for (let i = 0; i < count; i++) {
    const r = snapshot.records[i]!;
    const off = MNG1_V1_HEADER_BYTES + i * MNG1_RECORD_BYTES;
    view.setUint16(off + 0, r.slot & 0xffff, true);
    view.setUint16(off + 2, r.generation & 0xffff, true);
    view.setUint8(off + 4, r.kind & 0xff);
    view.setUint8(off + 5, r.flags & 0xff);
    view.setUint16(off + 6, r.reserved & 0xffff, true);
    view.setInt32(off + 8, r.xQ16 | 0, true);
    view.setInt32(off + 12, r.yQ16 | 0, true);
    view.setInt16(off + 16, r.vxQ16 | 0, true);
    view.setInt16(off + 18, r.vyQ16 | 0, true);
    view.setInt32(off + 20, r.hp | 0, true);
  }
  return out;
}

/**
 * Atomic MNG1 v1/v2 deserializer enforcing exact bounds, CRC32 integrity (v2),
 * slot uniqueness, generation validity, and zero destination mutation on error.
 */
export function decodeSaveFormatV2(
  bytes: Uint8Array,
  capacity = MNG1_MAX_ENTITIES,
  targetOut?: Mng1SaveSnapshot
): { ok: true; snapshot: Mng1SaveSnapshot } | { ok: false; error: string } {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < MNG1_V1_HEADER_BYTES) {
    return { ok: false, error: 'SAVE_TOO_SHORT' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, false) !== MNG1_MAGIC) {
    return { ok: false, error: 'INVALID_MNG1_MAGIC' };
  }

  const version = view.getUint16(4, true);
  if (version !== 1 && version !== 2) {
    return { ok: false, error: 'UNSUPPORTED_SAVE_VERSION' };
  }

  const headerBytes = version === 2 ? MNG1_V2_HEADER_BYTES : MNG1_V1_HEADER_BYTES;
  if (bytes.byteLength < headerBytes) {
    return { ok: false, error: 'TRUNCATED_SAVE_HEADER' };
  }

  if (version === 2) {
    const expectedHeaderCrc = computeCrc32(bytes, 0, 20);
    const storedHeaderCrc = view.getUint32(20, true);
    if (expectedHeaderCrc !== storedHeaderCrc) {
      return { ok: false, error: 'HEADER_CRC32_MISMATCH' };
    }
  }

  const count = view.getUint16(6, true);
  if (count > capacity || capacity > MNG1_MAX_ENTITIES) {
    return { ok: false, error: 'SAVE_COUNT_EXCEEDS_CAPACITY' };
  }

  const declaredPayloadLen = view.getUint32(8, true);
  const expectedPayloadLen = count * MNG1_RECORD_BYTES;
  if (declaredPayloadLen !== expectedPayloadLen) {
    return { ok: false, error: 'PAYLOAD_LENGTH_MISMATCH' };
  }
  if (bytes.byteLength !== headerBytes + expectedPayloadLen) {
    return { ok: false, error: bytes.byteLength < headerBytes + expectedPayloadLen ? 'TRUNCATED_PAYLOAD' : 'TRAILING_BYTES_REJECTED' };
  }

  if (version === 2) {
    const expectedPayloadCrc = computeCrc32(bytes, headerBytes, bytes.byteLength);
    const storedPayloadCrc = view.getUint32(16, true);
    if (expectedPayloadCrc !== storedPayloadCrc) {
      return { ok: false, error: 'PAYLOAD_CRC32_MISMATCH' };
    }
  }

  const tick = view.getUint32(12, true);
  const decoded: Mng1EntityRecord[] = new Array(count);
  const seenSlots = new Uint8Array(capacity);

  for (let i = 0; i < count; i++) {
    const off = headerBytes + i * MNG1_RECORD_BYTES;
    const slot = view.getUint16(off + 0, true);
    const generation = view.getUint16(off + 2, true);
    const kind = view.getUint8(off + 4);
    const flags = view.getUint8(off + 5);
    const reserved = view.getUint16(off + 6, true);
    const xQ16 = view.getInt32(off + 8, true);
    const yQ16 = view.getInt32(off + 12, true);
    const vxQ16 = view.getInt16(off + 16, true);
    const vyQ16 = view.getInt16(off + 18, true);
    const hp = view.getInt32(off + 20, true);

    if (slot >= capacity || seenSlots[slot] !== 0) {
      return { ok: false, error: 'INVALID_OR_DUPLICATE_SLOT' };
    }
    if (generation === 0) {
      return { ok: false, error: 'INVALID_ENTITY_GENERATION' };
    }
    if (reserved !== 0) {
      return { ok: false, error: 'NONZERO_RESERVED_FIELD' };
    }
    seenSlots[slot] = 1;
    decoded[i] = { slot, generation, kind, flags, xQ16, yQ16, vxQ16, vyQ16, hp, reserved };
  }

  const snapshot: Mng1SaveSnapshot = { version, tick, records: decoded };
  if (targetOut) {
    targetOut.version = snapshot.version;
    targetOut.tick = snapshot.tick;
    targetOut.records = snapshot.records;
  }
  return { ok: true, snapshot };
}

// ---------------------------------------------------------------------------
// RUN47 & OWASP ASVS — Archive Intake Bomb Guard + Untrusted HTML Sanitizer
// ---------------------------------------------------------------------------

export interface ArchiveEntryMetadata {
  path: string;
  uncompressedBytes: number;
  compressedBytes?: number;
  isSymlink?: boolean;
  isEncrypted?: boolean;
}

export interface ArchiveGuardLimits {
  maxEntries?: number;
  maxSingleEntryBytes?: number;
  maxTotalBytes?: number;
  maxCompressionRatio?: number;
}

/**
 * Bounded archive entry validator (RUN47 `safe_extract_zip.py` + OWASP File Upload parity):
 * rejects path traversal, drive letters, NUL/control chars, symlinks, encrypted members,
 * zip-bombs (>maxCompressionRatio), and duplicate normalized paths.
 */
export function validateSafeArchiveEntries(
  entries: ArchiveEntryMetadata[],
  limits: ArchiveGuardLimits = {}
): { ok: true; normalizedPaths: string[]; totalUncompressedBytes: number } | { ok: false; error: string } {
  const maxEntries = limits.maxEntries ?? 4096;
  const maxSingle = limits.maxSingleEntryBytes ?? 64 * 1024 * 1024;
  const maxTotal = limits.maxTotalBytes ?? 256 * 1024 * 1024;
  const maxRatio = limits.maxCompressionRatio ?? 120;

  if (!Array.isArray(entries) || entries.length > maxEntries) {
    return { ok: false, error: 'ARCHIVE_ENTRY_COUNT_EXCEEDED' };
  }

  const normalizedPaths: string[] = [];
  const seenLower = new Set<string>();
  let totalUncompressedBytes = 0;

  for (const entry of entries) {
    if (entry.isSymlink) return { ok: false, error: 'ARCHIVE_SYMLINK_REJECTED' };
    if (entry.isEncrypted) return { ok: false, error: 'ARCHIVE_ENCRYPTED_REJECTED' };

    const check = sanitizeAssetPath(entry.path);
    if (!check.valid) {
      return { ok: false, error: `UNSAFE_ARCHIVE_PATH:${check.reason || entry.path}` };
    }
    const lowerKey = check.normalized.toLowerCase();
    if (seenLower.has(lowerKey)) {
      return { ok: false, error: `DUPLICATE_OR_CASE_COLLIDING_PATH:${check.normalized}` };
    }
    seenLower.add(lowerKey);

    if (!Number.isFinite(entry.uncompressedBytes) || entry.uncompressedBytes < 0 || entry.uncompressedBytes > maxSingle) {
      return { ok: false, error: 'ARCHIVE_ENTRY_SIZE_OUT_OF_RANGE' };
    }
    if (
      typeof entry.compressedBytes === 'number' &&
      entry.compressedBytes >= 0 &&
      entry.uncompressedBytes > 0
    ) {
      const denom = Math.max(1, entry.compressedBytes);
      if (entry.uncompressedBytes / denom > maxRatio) {
        return { ok: false, error: 'ARCHIVE_COMPRESSION_BOMB_DETECTED' };
      }
    }

    totalUncompressedBytes += entry.uncompressedBytes;
    if (totalUncompressedBytes > maxTotal) {
      return { ok: false, error: 'ARCHIVE_TOTAL_SIZE_EXCEEDED' };
    }
    normalizedPaths.push(check.normalized);
  }

  return { ok: true, normalizedPaths, totalUncompressedBytes };
}

/**
 * Escape imported HTML fragments as inert text. This deliberately does not preserve
 * markup: imported notes are content, not trusted UI templates. Escaping &, <, >,
 * quotes and apostrophes before any HTML insertion prevents tag/attribute parsing.
 */
export function sanitizeUntrustedHtml(rawHtml: string): string {
  if (typeof rawHtml !== 'string' || !rawHtml) return '';
  const text = rawHtml.slice(0, 256 * 1024).replace(/(?:javascript|vbscript|data)[\x00-\x20]*:/gi, '');
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return text.replace(/[&<>"']/g, (character) => entities[character]!);
}


