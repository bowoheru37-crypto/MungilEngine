export const ISO9660_LOGICAL_BLOCK_SIZE = 2048;
export const ISO9660_PRIMARY_VOLUME_DESCRIPTOR_SECTOR = 16;
export const ISO9660_MAX_VOLUME_DESCRIPTORS = 64;
export const ISO9660_DEFAULT_MAX_ENTRIES = 4096;
export const ISO9660_DEFAULT_MAX_DEPTH = 16;
export const ISO9660_DEFAULT_MAX_DIRECTORY_BYTES = 16 * 1024 * 1024;
export const ISO9660_DEFAULT_MAX_PATH_CHARS = 1024;

export interface Iso9660InspectorOptions {
  maxEntries?: number;
  maxDepth?: number;
  maxDirectoryBytes?: number;
  maxPathChars?: number;
}

export interface Iso9660Entry {
  path: string;
  name: string;
  type: 'file' | 'directory';
  extentLba: number;
  byteLength: number;
  depth: number;
  flags: number;
}

export interface Iso9660Inspection {
  format: 'ISO-9660';
  readOnly: true;
  executableContentRun: false;
  volumeIdentifier: string;
  volumeBlocks: number;
  logicalBlockSize: number;
  volumeBytes: number;
  entries: Iso9660Entry[];
  truncated: boolean;
  warnings: string[];
}

export type Iso9660InspectionResult =
  | { ok: true; report: Iso9660Inspection }
  | { ok: false; error: string };

interface DirectoryRecord {
  extentLba: number;
  extendedAttributeBlocks: number;
  byteLength: number;
  flags: number;
  identifier: Uint8Array;
}

interface PendingDirectory {
  path: string;
  record: DirectoryRecord;
  depth: number;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]! |
    (bytes[offset + 1]! << 8) |
    (bytes[offset + 2]! << 16) |
    (bytes[offset + 3]! << 24)
  ) >>> 0;
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! << 24) |
    (bytes[offset + 1]! << 16) |
    (bytes[offset + 2]! << 8) |
    bytes[offset + 3]!
  ) >>> 0;
}

function readBothU16(bytes: Uint8Array, offset: number): number | null {
  const little = readU16LE(bytes, offset);
  return little === readU16BE(bytes, offset + 2) ? little : null;
}

function readBothU32(bytes: Uint8Array, offset: number): number | null {
  const little = readU32LE(bytes, offset);
  return little === readU32BE(bytes, offset + 4) ? little : null;
}

function isDescriptor(bytes: Uint8Array, offset: number, type: number): boolean {
  return bytes[offset] === type &&
    bytes[offset + 1] === 0x43 &&
    bytes[offset + 2] === 0x44 &&
    bytes[offset + 3] === 0x30 &&
    bytes[offset + 4] === 0x30 &&
    bytes[offset + 5] === 0x31 &&
    bytes[offset + 6] === 1;
}

function decodeVolumeIdentifier(bytes: Uint8Array): string {
  return Array.from(bytes, (value) => String.fromCharCode(value))
    .join('')
    .replace(/[\x00 ]+$/g, '')
    .trim();
}

function decodeIdentifier(bytes: Uint8Array): string | null {
  if (bytes.length === 1 && (bytes[0] === 0 || bytes[0] === 1)) return null;
  let name = '';
  for (const value of bytes) {
    // The primary descriptor is the ASCII ISO-9660 namespace. Joliet/Rock Ridge
    // names are reported as unsupported instead of being guessed or normalized.
    if (value < 0x20 || value > 0x7e || value === 0x2f || value === 0x5c) {
      throw new Error('ISO_INVALID_DIRECTORY_IDENTIFIER');
    }
    name += String.fromCharCode(value);
  }
  name = name.replace(/;[0-9]+$/, '').replace(/\.$/, '');
  if (!name || name === '.' || name === '..' || name.includes('..')) {
    throw new Error('ISO_INVALID_DIRECTORY_IDENTIFIER');
  }
  return name;
}

function parseDirectoryRecord(
  bytes: Uint8Array,
  offset: number,
  limit: number,
  volumeBytes: number,
  blockSize: number,
): DirectoryRecord | null {
  if (offset < 0 || offset >= limit) throw new Error('ISO_INVALID_DIRECTORY_RECORD_OFFSET');
  const length = bytes[offset]!;
  if (length === 0) return null;
  const withinBlock = offset % blockSize;
  if (length < 34 || offset + length > limit || withinBlock + length > blockSize) {
    throw new Error('ISO_INVALID_DIRECTORY_RECORD_LENGTH');
  }
  const identifierLength = bytes[offset + 32]!;
  const minimumLength = 33 + identifierLength;
  if (identifierLength === 0 || minimumLength > length) {
    throw new Error('ISO_INVALID_DIRECTORY_IDENTIFIER_LENGTH');
  }
  const extentLba = readBothU32(bytes, offset + 2);
  const byteLength = readBothU32(bytes, offset + 10);
  const extendedAttributeBlocks = bytes[offset + 1]!;
  const flags = bytes[offset + 25]!;
  const volumeSequence = readBothU16(bytes, offset + 28);
  if (extentLba === null || byteLength === null || volumeSequence !== 1) {
    throw new Error('ISO_INVALID_BOTH_ENDIAN_FIELD');
  }
  const dataStartLba = extentLba + extendedAttributeBlocks;
  const dataEndBytes = (dataStartLba * blockSize) + byteLength;
  if (!Number.isSafeInteger(dataEndBytes) || dataStartLba < extentLba || dataEndBytes > volumeBytes) {
    throw new Error('ISO_EXTENT_OUT_OF_RANGE');
  }
  return {
    extentLba,
    extendedAttributeBlocks,
    byteLength,
    flags,
    identifier: bytes.slice(offset + 33, offset + 33 + identifierLength),
  };
}

function validateLimit(value: number | undefined, fallback: number, max: number): number {
  const candidate = value ?? fallback;
  if (!Number.isSafeInteger(candidate) || candidate < 1 || candidate > max) {
    throw new Error('ISO_INVALID_INSPECTION_LIMIT');
  }
  return candidate;
}

/**
 * Bounded, read-only ISO-9660 Primary Volume Descriptor inspection.
 *
 * The parser never extracts file contents, executes binaries, resolves network
 * dependencies or interprets DRM/console-specific data. Joliet/Rock Ridge and
 * multi-extent files are not decoded; the result reports only primary-volume
 * ASCII names and directory metadata.
 */
export function inspectIso9660(
  image: Uint8Array,
  options: Iso9660InspectorOptions = {},
): Iso9660InspectionResult {
  try {
    if (!(image instanceof Uint8Array) || image.byteLength < (ISO9660_PRIMARY_VOLUME_DESCRIPTOR_SECTOR + 1) * ISO9660_LOGICAL_BLOCK_SIZE) {
      throw new Error('ISO_IMAGE_TOO_SMALL');
    }
    const maxEntries = validateLimit(options.maxEntries, ISO9660_DEFAULT_MAX_ENTRIES, 100_000);
    const maxDepth = validateLimit(options.maxDepth, ISO9660_DEFAULT_MAX_DEPTH, 64);
    const maxDirectoryBytes = validateLimit(options.maxDirectoryBytes, ISO9660_DEFAULT_MAX_DIRECTORY_BYTES, 128 * 1024 * 1024);
    const maxPathChars = validateLimit(options.maxPathChars, ISO9660_DEFAULT_MAX_PATH_CHARS, 8192);
    const blockSize = ISO9660_LOGICAL_BLOCK_SIZE;

    let primaryOffset = -1;
    let terminatorFound = false;
    const descriptorCount = Math.min(
      ISO9660_MAX_VOLUME_DESCRIPTORS,
      Math.floor(image.byteLength / blockSize) - ISO9660_PRIMARY_VOLUME_DESCRIPTOR_SECTOR,
    );
    for (let index = 0; index < descriptorCount; index += 1) {
      const offset = (ISO9660_PRIMARY_VOLUME_DESCRIPTOR_SECTOR + index) * blockSize;
      const type = image[offset]!;
      if (isDescriptor(image, offset, 255)) {
        terminatorFound = true;
        break;
      }
      if (isDescriptor(image, offset, 1) && primaryOffset < 0) primaryOffset = offset;
      if (type !== 0 && !isDescriptor(image, offset, type)) {
        throw new Error('ISO_INVALID_VOLUME_DESCRIPTOR');
      }
    }
    if (primaryOffset < 0 || !terminatorFound) {
      throw new Error('ISO_PRIMARY_VOLUME_DESCRIPTOR_NOT_FOUND');
    }

    const volumeBlocks = readBothU32(image, primaryOffset + 80);
    const logicalBlockSize = readBothU16(image, primaryOffset + 128);
    if (volumeBlocks === null || logicalBlockSize !== blockSize) {
      throw new Error('ISO_UNSUPPORTED_VOLUME_LAYOUT');
    }
    const volumeBytes = volumeBlocks * blockSize;
    if (!Number.isSafeInteger(volumeBytes) || volumeBytes > image.byteLength) {
      throw new Error('ISO_VOLUME_EXCEEDS_IMAGE_BOUNDS');
    }
    const volumeIdentifier = decodeVolumeIdentifier(image.slice(primaryOffset + 40, primaryOffset + 72));
    const rootRecord = parseDirectoryRecord(
      image,
      primaryOffset + 156,
      primaryOffset + blockSize,
      volumeBytes,
      blockSize,
    );
    if (!rootRecord || rootRecord.byteLength === 0 || (rootRecord.flags & 0x02) === 0 ||
      rootRecord.identifier.length !== 1 || rootRecord.identifier[0] !== 0) {
      throw new Error('ISO_INVALID_ROOT_DIRECTORY_RECORD');
    }

    const entries: Iso9660Entry[] = [];
    const warnings: string[] = [];
    const pending: PendingDirectory[] = [{ path: '', record: rootRecord, depth: 0 }];
    const visited = new Set<string>();
    const seenPaths = new Set<string>();
    let totalDirectoryBytesScanned = 0;
    let truncated = false;

    while (pending.length > 0) {
      const current = pending.shift()!;
      const key = current.record.extentLba + ':' + current.record.byteLength;
      if (visited.has(key)) {
        warnings.push('ISO_DIRECTORY_CYCLE_OR_DUPLICATE_EXTENT:' + (current.path || '/'));
        continue;
      }
      visited.add(key);
      if (current.record.byteLength > maxDirectoryBytes - totalDirectoryBytesScanned) {
        warnings.push('ISO_TOTAL_DIRECTORY_BYTE_LIMIT:' + (current.path || '/'));
        truncated = true;
        break;
      }
      totalDirectoryBytesScanned += current.record.byteLength;
      const startLba = current.record.extentLba + current.record.extendedAttributeBlocks;
      const start = startLba * blockSize;
      const end = start + current.record.byteLength;
      if (start < 0 || end > volumeBytes || end > image.byteLength) {
        throw new Error('ISO_EXTENT_OUT_OF_RANGE');
      }
      let offset = start;
      while (offset < end) {
        const recordLength = image[offset]!;
        if (recordLength === 0) {
          offset = Math.min(end, (Math.floor(offset / blockSize) + 1) * blockSize);
          continue;
        }
        const record = parseDirectoryRecord(image, offset, end, volumeBytes, blockSize);
        if (!record) break;
        const name = decodeIdentifier(record.identifier);
        offset += recordLength;
        if (name === null) continue;
        const isDirectory = (record.flags & 0x02) !== 0;
        if ((record.flags & 0x80) !== 0) {
          warnings.push('ISO_MULTI_EXTENT_UNSUPPORTED:' + name);
          continue;
        }
        const path = current.path ? current.path + '/' + name : name;
        if (path.length > maxPathChars) {
          warnings.push('ISO_PATH_LENGTH_LIMIT:' + path.slice(0, 96));
          truncated = true;
          continue;
        }
        if (seenPaths.has(path)) {
          throw new Error('ISO_DUPLICATE_PATH');
        }
        seenPaths.add(path);
        if (entries.length >= maxEntries) {
          truncated = true;
          warnings.push('ISO_ENTRY_LIMIT');
          pending.length = 0;
          break;
        }
        entries.push({
          path,
          name,
          type: isDirectory ? 'directory' : 'file',
          extentLba: record.extentLba,
          byteLength: record.byteLength,
          depth: current.depth + 1,
          flags: record.flags,
        });
        if (isDirectory) {
          if (current.depth + 1 > maxDepth) {
            truncated = true;
            warnings.push('ISO_DIRECTORY_DEPTH_LIMIT:' + path);
          } else {
            pending.push({ path, record, depth: current.depth + 1 });
          }
        }
      }
    }

    return {
      ok: true,
      report: {
        format: 'ISO-9660',
        readOnly: true,
        executableContentRun: false,
        volumeIdentifier,
        volumeBlocks,
        logicalBlockSize: blockSize,
        volumeBytes,
        entries,
        truncated,
        warnings,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'ISO_INSPECTION_FAILED',
    };
  }
}
