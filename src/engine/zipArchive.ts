import { validateSafeArchiveEntries } from './storage.ts';
import { sanitizeAssetPath } from './runtime/core.ts';

export interface ResolvedZipImportLimits {
  maxArchiveBytes: number;
  maxEntries: number;
  maxSingleEntryBytes: number;
  maxTotalBytes: number;
  maxCompressionRatio: number;
}

export const ZIP_IMPORT_LIMITS: Readonly<ResolvedZipImportLimits> = Object.freeze({
  maxArchiveBytes: 48 * 1024 * 1024,
  maxEntries: 256,
  maxSingleEntryBytes: 24 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024,
  maxCompressionRatio: 120,
});

export interface ZipImportLimits extends Partial<ResolvedZipImportLimits> {}
export interface ZipAssetFile {
  path: string;
  bytes: Uint8Array;
  crc32: number;
}

interface CentralEntry {
  path: string;
  isDirectory: boolean;
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const DESCRIPTOR = 0x08074b50;
const utf8 = new TextDecoder('utf-8', { fatal: true });
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function fail(code: string): never {
  throw new Error(code);
}

function inRange(bytes: Uint8Array, offset: number, length: number): boolean {
  return Number.isSafeInteger(offset) && Number.isSafeInteger(length) &&
    offset >= 0 && length >= 0 && offset <= bytes.length && length <= bytes.length - offset;
}

function validateExtraFields(view: DataView, offset: number, length: number): void {
  let cursor = offset;
  const end = offset + length;
  while (cursor < end) {
    if (cursor + 4 > end) return fail('ZIP_EXTRA_FIELD_TRUNCATED');
    const id = view.getUint16(cursor, true);
    const size = view.getUint16(cursor + 2, true);
    cursor += 4;
    if (id === 0x0001) return fail('ZIP64_UNSUPPORTED');
    if (cursor + size > end) return fail('ZIP_EXTRA_FIELD_INVALID');
    cursor += size;
  }
}

function decodeName(bytes: Uint8Array, start: number, length: number): string {
  try {
    return utf8.decode(bytes.subarray(start, start + length));
  } catch {
    return fail('ZIP_FILENAME_UTF8_INVALID');
  }
}

function normalizePortableZipPath(rawName: string): string {
  if (!rawName || rawName.length > 260 || rawName.includes(':') || rawName.includes('\u0000')) {
    return fail('ZIP_PATH_INVALID');
  }
  // The shared sanitizer trims the whole path; reject non-portable segment spaces before it can hide them.
  if (rawName.split('/').some((segment) => segment !== segment.trim() || segment.endsWith('.'))) {
    return fail('ZIP_PATH_NONPORTABLE_SEGMENT');
  }
  const first = sanitizeAssetPath(rawName);
  if (!first.valid) return fail('ZIP_PATH_UNSAFE');
  if (first.normalized.split('/').some((segment) => /[ .]$/.test(segment))) {
    return fail('ZIP_PATH_NONPORTABLE_SEGMENT');
  }
  const canonical = sanitizeAssetPath(first.normalized.normalize('NFC'));
  if (!canonical.valid || canonical.normalized.length > 240) return fail('ZIP_PATH_TOO_LONG');
  for (const segment of canonical.normalized.split('/')) {
    if (/[ .]$/.test(segment)) return fail('ZIP_PATH_NONPORTABLE_SEGMENT');
    const deviceStem = segment.split('.')[0]!.toLowerCase();
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(deviceStem)) {
      return fail('ZIP_WINDOWS_DEVICE_NAME_REJECTED');
    }
  }
  return canonical.normalized;
}

function normalizedEntryPath(rawName: string): { path: string; isDirectory: boolean } {
  if (!rawName || rawName.length > 260 || rawName.includes(':') || rawName.includes('\u0000')) {
    return fail('ZIP_PATH_INVALID');
  }
  const isDirectory = rawName.endsWith('/');
  const candidate = isDirectory ? rawName.slice(0, -1) : rawName;
  return { path: normalizePortableZipPath(candidate), isDirectory };
}

function readEocd(bytes: Uint8Array, view: DataView): { offset: number; count: number; centralOffset: number; centralSize: number } {
  const min = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 22; offset >= min; offset--) {
    if (view.getUint32(offset, true) !== EOCD) continue;
    if (!inRange(bytes, offset, 22)) continue;
    const commentLength = view.getUint16(offset + 20, true);
    if (offset + 22 + commentLength !== bytes.length) continue;
    const disk = view.getUint16(offset + 4, true);
    const centralDisk = view.getUint16(offset + 6, true);
    const entriesOnDisk = view.getUint16(offset + 8, true);
    const count = view.getUint16(offset + 10, true);
    const centralSize = view.getUint32(offset + 12, true);
    const centralOffset = view.getUint32(offset + 16, true);
    if (disk !== 0 || centralDisk !== 0 || entriesOnDisk !== count) return fail('ZIP_MULTIDISK_UNSUPPORTED');
    if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) return fail('ZIP64_UNSUPPORTED');
    if (centralOffset + centralSize !== offset || !inRange(bytes, centralOffset, centralSize)) {
      return fail('ZIP_CENTRAL_DIRECTORY_INVALID');
    }
    return { offset, count, centralOffset, centralSize };
  }
  return fail('ZIP_EOCD_NOT_FOUND');
}

function inspectCentralDirectory(
  bytes: Uint8Array,
  view: DataView,
  info: ReturnType<typeof readEocd>,
  limits: ResolvedZipImportLimits
): CentralEntry[] {
  if (info.count < 1 || info.count > limits.maxEntries) return fail('ZIP_ENTRY_COUNT_LIMIT');
  const entries: CentralEntry[] = [];
  const metadata: Array<{ path: string; uncompressedBytes: number; compressedBytes: number; isSymlink: boolean; isEncrypted: boolean }> = [];
  const seen = new Set<string>();
  const localRanges: Array<{ start: number; end: number }> = [];
  let cursor = info.centralOffset;

  for (let index = 0; index < info.count; index++) {
    if (!inRange(bytes, cursor, 46) || view.getUint32(cursor, true) !== CENTRAL) return fail('ZIP_CENTRAL_ENTRY_INVALID');
    const madeBy = view.getUint16(cursor + 4, true);
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const diskStart = view.getUint16(cursor + 34, true);
    const externalAttributes = view.getUint32(cursor + 38, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const recordLength = 46 + nameLength + extraLength + commentLength;
    if (!inRange(bytes, cursor, recordLength)) return fail('ZIP_CENTRAL_ENTRY_TRUNCATED');
    validateExtraFields(view, cursor + 46 + nameLength, extraLength);
    if (diskStart !== 0 || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      return fail('ZIP64_OR_MULTIDISK_ENTRY_UNSUPPORTED');
    }
    if ((flags & (0x0001 | 0x0040 | 0x2000)) !== 0 || (flags & ~0x080e) !== 0) {
      return fail('ZIP_ENCRYPTED_OR_UNSUPPORTED_FLAGS');
    }
    if (method !== 0 && method !== 8) return fail('ZIP_COMPRESSION_METHOD_UNSUPPORTED');
    if (method === 0 && compressedSize !== uncompressedSize) return fail('ZIP_STORE_SIZE_MISMATCH');

    const rawName = decodeName(bytes, cursor + 46, nameLength);
    const normalized = normalizedEntryPath(rawName);
    const unixHost = (madeBy >>> 8) === 3;
    const unixMode = externalAttributes >>> 16;
    const fileType = unixMode & 0xf000;
    const isSymlink = unixHost && fileType === 0xa000;
    const isUnixDirectory = unixHost && fileType === 0x4000;
    if ((externalAttributes & 0x0440) !== 0) return fail('ZIP_REPARSE_OR_DEVICE_ATTRIBUTE_REJECTED');
    if (unixHost && fileType !== 0 && fileType !== 0x8000 && fileType !== 0x4000) {
      return fail('ZIP_SPECIAL_FILE_REJECTED');
    }
    if (normalized.isDirectory !== isUnixDirectory && isUnixDirectory) {
      return fail('ZIP_DIRECTORY_METADATA_MISMATCH');
    }
    const isDirectory = normalized.isDirectory || isUnixDirectory;
    if (isDirectory && (compressedSize !== 0 || uncompressedSize !== 0 || crc !== 0)) {
      return fail('ZIP_DIRECTORY_PAYLOAD_REJECTED');
    }
    const pathKey = normalized.path.toLowerCase();
    if (seen.has(pathKey)) return fail('ZIP_DUPLICATE_PATH');
    seen.add(pathKey);
    if (!inRange(bytes, localOffset, 30) || localOffset >= info.centralOffset || view.getUint32(localOffset, true) !== LOCAL) {
      return fail('ZIP_LOCAL_HEADER_INVALID');
    }

    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    const localCrc = view.getUint32(localOffset + 14, true);
    const localCompressed = view.getUint32(localOffset + 18, true);
    const localUncompressed = view.getUint32(localOffset + 22, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const localHeaderLength = 30 + localNameLength + localExtraLength;
    if (localFlags !== flags || localMethod !== method || localNameLength !== nameLength ||
        !inRange(bytes, localOffset, localHeaderLength)) {
      return fail('ZIP_LOCAL_CENTRAL_MISMATCH');
    }
    validateExtraFields(view, localOffset + 30 + localNameLength, localExtraLength);
    if (decodeName(bytes, localOffset + 30, localNameLength) !== rawName) return fail('ZIP_LOCAL_FILENAME_MISMATCH');
    if ((flags & 0x0008) === 0) {
      if (localCrc !== crc || localCompressed !== compressedSize || localUncompressed !== uncompressedSize) {
        return fail('ZIP_LOCAL_CENTRAL_SIZE_MISMATCH');
      }
    } else if ((localCrc !== 0 && localCrc !== crc) ||
               (localCompressed !== 0 && localCompressed !== compressedSize) ||
               (localUncompressed !== 0 && localUncompressed !== uncompressedSize)) {
      return fail('ZIP_DATA_DESCRIPTOR_HEADER_MISMATCH');
    }
    const dataOffset = localOffset + localHeaderLength;
    const dataEnd = dataOffset + compressedSize;
    if (dataEnd > info.centralOffset || dataEnd < dataOffset) return fail('ZIP_COMPRESSED_DATA_OUT_OF_RANGE');

    let localEnd = dataEnd;
    if ((flags & 0x0008) !== 0) {
      if (!inRange(bytes, dataEnd, 12)) return fail('ZIP_DATA_DESCRIPTOR_TRUNCATED');
      // The optional descriptor signature equals a valid CRC value in some archives.
      // Treat it as a signature only when the complete signed descriptor matches;
      // otherwise parse the first word as the CRC, as required for unsigned descriptors.
      const hasDescriptorSignature =
        inRange(bytes, dataEnd, 16) &&
        view.getUint32(dataEnd, true) === DESCRIPTOR &&
        view.getUint32(dataEnd + 4, true) === crc &&
        view.getUint32(dataEnd + 8, true) === compressedSize &&
        view.getUint32(dataEnd + 12, true) === uncompressedSize;
      const descriptorOffset = hasDescriptorSignature ? dataEnd + 4 : dataEnd;
      if (!inRange(bytes, descriptorOffset, 12) || descriptorOffset + 12 > info.centralOffset ||
          view.getUint32(descriptorOffset, true) !== crc ||
          view.getUint32(descriptorOffset + 4, true) !== compressedSize ||
          view.getUint32(descriptorOffset + 8, true) !== uncompressedSize) {
        return fail('ZIP_DATA_DESCRIPTOR_INVALID');
      }
      localEnd = descriptorOffset + 12;
    }
    localRanges.push({ start: localOffset, end: localEnd });
    entries.push({ path: normalized.path, isDirectory, flags, method, crc, compressedSize, uncompressedSize, localOffset });
    metadata.push({
      path: normalized.path,
      uncompressedBytes: uncompressedSize,
      compressedBytes: compressedSize,
      isSymlink,
      isEncrypted: (flags & (0x0001 | 0x0040 | 0x2000)) !== 0,
    });
    cursor += recordLength;
  }

  if (cursor !== info.centralOffset + info.centralSize) return fail('ZIP_CENTRAL_DIRECTORY_TRAILING_DATA');
  localRanges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < localRanges.length; i++) {
    if (localRanges[i]!.start < localRanges[i - 1]!.end) return fail('ZIP_LOCAL_ENTRIES_OVERLAP');
  }
  const guard = validateSafeArchiveEntries(metadata, {
    maxEntries: limits.maxEntries,
    maxSingleEntryBytes: limits.maxSingleEntryBytes,
    maxTotalBytes: limits.maxTotalBytes,
    maxCompressionRatio: limits.maxCompressionRatio,
  });
  if (!guard.ok) return fail(guard.error);
  return entries;
}

async function inflateRawBounded(compressed: Uint8Array, expectedBytes: number, maximumBytes: number): Promise<Uint8Array> {
  if (expectedBytes > maximumBytes) return fail('ZIP_ENTRY_SIZE_LIMIT');
  if (typeof DecompressionStream === 'undefined') return fail('ZIP_DEFLATE_UNAVAILABLE');
  let stream: DecompressionStream;
  try {
    stream = new DecompressionStream('deflate-raw');
  } catch {
    return fail('ZIP_DEFLATE_UNAVAILABLE');
  }
  // Enqueue a view of the existing archive buffer instead of cloning the compressed member.
  // The decompressor only reads it; the bounded output buffer is the sole expanded allocation.
  const compressedView = new Uint8Array(
    compressed.buffer as ArrayBuffer,
    compressed.byteOffset,
    compressed.byteLength
  );
  const source = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(compressedView);
      controller.close();
    },
  }).pipeThrough(stream);
  const reader = source.getReader();
  const output = new Uint8Array(expectedBytes);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (value.byteLength > expectedBytes - offset || value.byteLength > maximumBytes - offset) {
        await reader.cancel().catch(() => undefined);
        return fail('ZIP_DECOMPRESSED_SIZE_MISMATCH');
      }
      output.set(value, offset);
      offset += value.byteLength;
    }
  } catch (caught) {
    if (caught instanceof Error && caught.message === 'ZIP_DECOMPRESSED_SIZE_MISMATCH') {
      throw caught;
    }
    return fail('ZIP_DEFLATE_INVALID');
  } finally {
    reader.releaseLock();
  }
  if (offset !== expectedBytes) return fail('ZIP_DECOMPRESSED_SIZE_MISMATCH');
  return output;
}

/** Parses a single-disk, non-ZIP64 archive with bounded STORE/DEFLATE entries and CRC verification. */
export async function parseZipArchive(input: Uint8Array, overrides: ZipImportLimits = {}): Promise<ZipAssetFile[]> {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return fail('ZIP_LIMITS_INVALID');
  const limitKeys = new Set<keyof ResolvedZipImportLimits>([
    'maxArchiveBytes', 'maxEntries', 'maxSingleEntryBytes', 'maxTotalBytes', 'maxCompressionRatio',
  ]);
  for (const [rawKey, value] of Object.entries(overrides)) {
    if (!limitKeys.has(rawKey as keyof ResolvedZipImportLimits) ||
        !Number.isSafeInteger(value) || (value as number) <= 0) return fail('ZIP_LIMITS_INVALID');
    const key = rawKey as keyof ResolvedZipImportLimits;
    if ((value as number) > ZIP_IMPORT_LIMITS[key]) return fail('ZIP_LIMIT_OVERRIDE_CANNOT_INCREASE');
  }
  const limits: ResolvedZipImportLimits = { ...ZIP_IMPORT_LIMITS, ...overrides };
  if (!(input instanceof Uint8Array) || input.byteLength < 22 || input.byteLength > limits.maxArchiveBytes) {
    return fail('ZIP_ARCHIVE_SIZE_LIMIT');
  }
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const info = readEocd(input, view);
  const entries = inspectCentralDirectory(input, view, info, limits);
  const files: ZipAssetFile[] = [];
  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const local = entry.localOffset;
    const nameLength = view.getUint16(local + 26, true);
    const extraLength = view.getUint16(local + 28, true);
    const dataOffset = local + 30 + nameLength + extraLength;
    const compressed = input.subarray(dataOffset, dataOffset + entry.compressedSize);
    const bytes = entry.method === 0
      ? compressed.slice()
      : await inflateRawBounded(compressed, entry.uncompressedSize, limits.maxSingleEntryBytes);
    if (bytes.byteLength !== entry.uncompressedSize) return fail('ZIP_UNCOMPRESSED_SIZE_MISMATCH');
    if (crc32(bytes) !== entry.crc) return fail('ZIP_CRC_MISMATCH');
    files.push({ path: entry.path, bytes, crc32: entry.crc });
  }
  return files;
}

/** Creates a deterministic STORE-only ZIP for selected assets; no compression CPU or hidden dependencies. */
export function createZipArchive(files: ReadonlyArray<{ path: string; bytes: Uint8Array }>, maxOutputBytes = 64 * 1024 * 1024): Uint8Array {
  if (!Array.isArray(files) || files.length < 1 || files.length > ZIP_IMPORT_LIMITS.maxEntries) return fail('ZIP_EXPORT_ENTRY_COUNT_LIMIT');
  if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes <= 0) return fail('ZIP_EXPORT_LIMIT_INVALID');
  const sorted = [...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const seen = new Set<string>();
  const encoder = new TextEncoder();
  const prepared: Array<{ file: { path: string; bytes: Uint8Array }; path: string; name: Uint8Array; crc: number; localOffset: number }> = [];
  let localSize = 0;
  let centralSize = 0;
  let totalBytes = 0;

  for (const file of sorted) {
    if (!(file.bytes instanceof Uint8Array) || typeof file.path !== 'string') return fail('ZIP_EXPORT_DATA_INVALID');
    let path: string;
    try {
      path = normalizePortableZipPath(file.path);
    } catch {
      return fail('ZIP_EXPORT_PATH_UNSAFE');
    }
    const key = path.toLowerCase();
    if (seen.has(key)) return fail('ZIP_EXPORT_DUPLICATE_PATH');
    seen.add(key);
    if (path.length > 240 || file.bytes.byteLength > ZIP_IMPORT_LIMITS.maxSingleEntryBytes) return fail('ZIP_EXPORT_ENTRY_LIMIT');
    totalBytes += file.bytes.byteLength;
    if (totalBytes > ZIP_IMPORT_LIMITS.maxTotalBytes) return fail('ZIP_EXPORT_TOTAL_LIMIT');
    const name = encoder.encode(path);
    if (name.byteLength > 0xffff || file.bytes.byteLength > 0xffffffff ||
        localSize > 0xffffffff || localSize + 30 + name.length + file.bytes.length > 0xffffffff) {
      return fail('ZIP64_EXPORT_UNSUPPORTED');
    }
    prepared.push({ file, path, name, crc: crc32(file.bytes), localOffset: localSize });
    localSize += 30 + name.length + file.bytes.length;
    centralSize += 46 + name.length;
    if (!Number.isSafeInteger(localSize) || !Number.isSafeInteger(centralSize)) return fail('ZIP_EXPORT_SIZE_OVERFLOW');
  }

  const outputBytes = localSize + centralSize + 22;
  if (outputBytes > maxOutputBytes || outputBytes > ZIP_IMPORT_LIMITS.maxArchiveBytes) return fail('ZIP_EXPORT_ARCHIVE_LIMIT');
  const output = new Uint8Array(outputBytes);
  const view = new DataView(output.buffer);
  const date = 0x0021;
  const time = 0;

  for (const entry of prepared) {
    const cursor = entry.localOffset;
    view.setUint32(cursor, LOCAL, true);
    view.setUint16(cursor + 4, 20, true);
    view.setUint16(cursor + 6, 0x0800, true);
    view.setUint16(cursor + 8, 0, true);
    view.setUint16(cursor + 10, time, true);
    view.setUint16(cursor + 12, date, true);
    view.setUint32(cursor + 14, entry.crc, true);
    view.setUint32(cursor + 18, entry.file.bytes.length, true);
    view.setUint32(cursor + 22, entry.file.bytes.length, true);
    view.setUint16(cursor + 26, entry.name.length, true);
    view.setUint16(cursor + 28, 0, true);
    output.set(entry.name, cursor + 30);
    output.set(entry.file.bytes, cursor + 30 + entry.name.length);
  }

  const centralOffset = localSize;
  let centralCursor = centralOffset;
  for (const entry of prepared) {
    const cursor = centralCursor;
    view.setUint32(cursor, CENTRAL, true);
    view.setUint16(cursor + 4, 20, true);
    view.setUint16(cursor + 6, 20, true);
    view.setUint16(cursor + 8, 0x0800, true);
    view.setUint16(cursor + 10, 0, true);
    view.setUint16(cursor + 12, time, true);
    view.setUint16(cursor + 14, date, true);
    view.setUint32(cursor + 16, entry.crc, true);
    view.setUint32(cursor + 20, entry.file.bytes.length, true);
    view.setUint32(cursor + 24, entry.file.bytes.length, true);
    view.setUint16(cursor + 28, entry.name.length, true);
    view.setUint16(cursor + 30, 0, true);
    view.setUint16(cursor + 32, 0, true);
    view.setUint16(cursor + 34, 0, true);
    view.setUint16(cursor + 36, 0, true);
    view.setUint32(cursor + 38, 0, true);
    view.setUint32(cursor + 42, entry.localOffset, true);
    output.set(entry.name, cursor + 46);
    centralCursor += 46 + entry.name.length;
  }

  view.setUint32(centralCursor, EOCD, true);
  view.setUint16(centralCursor + 4, 0, true);
  view.setUint16(centralCursor + 6, 0, true);
  view.setUint16(centralCursor + 8, prepared.length, true);
  view.setUint16(centralCursor + 10, prepared.length, true);
  view.setUint32(centralCursor + 12, centralSize, true);
  view.setUint32(centralCursor + 16, centralOffset, true);
  view.setUint16(centralCursor + 20, 0, true);
  return output;
}
