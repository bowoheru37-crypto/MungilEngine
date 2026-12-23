export const MAX_WASM_MODULE_BYTES = 8 * 1024 * 1024;
const MAX_WASM_SECTIONS = 128;

const SECTION_NAMES: Record<number, string> = {
  1: 'Type',
  2: 'Import',
  3: 'Function',
  4: 'Table',
  5: 'Memory',
  6: 'Global',
  7: 'Export',
  8: 'Start',
  9: 'Element',
  10: 'Code',
  11: 'Data',
  12: 'Data Count',
  13: 'Tag',
};

export interface WasmSectionSummary {
  id: number;
  name: string;
  offset: number;
  size: number;
  customName?: string;
}

function readU32Leb(bytes: Uint8Array, offset: number, limit: number): { value: number; next: number } {
  let value = 0;
  let cursor = offset;
  for (let index = 0; index < 5; index += 1) {
    if (cursor >= limit) throw new Error('WASM_SECTION_LENGTH_TRUNCATED');
    const byte = bytes[cursor]!;
    cursor += 1;
    if (index === 4 && (byte & 0xf0) !== 0) throw new Error('WASM_LEB128_U32_OVERFLOW');
    value += (byte & 0x7f) * (2 ** (index * 7));
    if ((byte & 0x80) === 0) return { value, next: cursor };
  }
  throw new Error('WASM_LEB128_U32_OVERFLOW');
}

export function inspectWasmSections(bytes: Uint8Array): WasmSectionSummary[] {
  if (!(bytes instanceof Uint8Array)) throw new Error('WASM_INPUT_NOT_UINT8ARRAY');
  if (bytes.byteLength > MAX_WASM_MODULE_BYTES) throw new Error('WASM_MODULE_SIZE_LIMIT');
  if (bytes.byteLength < 8) throw new Error('WASM_HEADER_TRUNCATED');

  if (bytes[0] !== 0x00 || bytes[1] !== 0x61 || bytes[2] !== 0x73 || bytes[3] !== 0x6d) {
    throw new Error('WASM_MAGIC_INVALID');
  }
  if (bytes[4] !== 0x01 || bytes[5] !== 0x00 || bytes[6] !== 0x00 || bytes[7] !== 0x00) {
    throw new Error('WASM_VERSION_UNSUPPORTED');
  }

  const sections: WasmSectionSummary[] = [];
  let cursor = 8;

  while (cursor < bytes.byteLength) {
    if (sections.length >= MAX_WASM_SECTIONS) throw new Error('WASM_SECTION_COUNT_LIMIT');
    const sectionOffset = cursor;
    const id = bytes[cursor]!;
    cursor += 1;
    if (id > 13) throw new Error('WASM_SECTION_ID_INVALID');

    const length = readU32Leb(bytes, cursor, bytes.byteLength);
    cursor = length.next;
    const payloadStart = cursor;
    const sectionEnd = payloadStart + length.value;
    if (!Number.isSafeInteger(sectionEnd) || sectionEnd > bytes.byteLength) {
      throw new Error('WASM_SECTION_OUT_OF_BOUNDS');
    }

    let customName: string | undefined;
    if (id === 0) {
      const nameLength = readU32Leb(bytes, payloadStart, sectionEnd);
      const nameStart = nameLength.next;
      const nameEnd = nameStart + nameLength.value;
      if (!Number.isSafeInteger(nameEnd) || nameEnd > sectionEnd || nameLength.value > 256) {
        throw new Error('WASM_CUSTOM_SECTION_NAME_INVALID');
      }
      try {
        customName = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(nameStart, nameEnd));
      } catch {
        throw new Error('WASM_CUSTOM_SECTION_NAME_INVALID');
      }
    }

    sections.push({
      id,
      name: id === 0 ? 'Custom' : (SECTION_NAMES[id] ?? ('Section ' + id)),
      offset: sectionOffset,
      size: length.value,
      ...(customName ? { customName } : {}),
    });
    cursor = sectionEnd;
  }

  return sections;
}


const MAX_WASM_METADATA_ITEMS = 2_048;
const MAX_WASM_NAME_BYTES = 256;
const WASM_EXTERNAL_KINDS: Record<number, string> = {
  0: 'function',
  1: 'table',
  2: 'memory',
  3: 'global',
  4: 'tag',
};

function readWasmName(bytes: Uint8Array, offset: number, limit: number): { value: string; next: number } {
  const length = readU32Leb(bytes, offset, limit);
  if (length.value > MAX_WASM_NAME_BYTES) throw new Error('WASM_METADATA_NAME_LIMIT');
  const end = length.next + length.value;
  if (!Number.isSafeInteger(end) || end > limit) throw new Error('WASM_METADATA_NAME_TRUNCATED');
  try {
    return {
      value: new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(length.next, end)),
      next: end,
    };
  } catch {
    throw new Error('WASM_METADATA_NAME_INVALID_UTF8');
  }
}

function skipWasmLimits(bytes: Uint8Array, offset: number, limit: number): number {
  const flags = readU32Leb(bytes, offset, limit);
  const minimum = readU32Leb(bytes, flags.next, limit);
  let next = minimum.next;
  if ((flags.value & 0x01) !== 0) next = readU32Leb(bytes, next, limit).next;
  return next;
}

function skipWasmImportType(bytes: Uint8Array, offset: number, limit: number, kind: number): number {
  if (kind === 0) return readU32Leb(bytes, offset, limit).next;
  if (kind === 1) {
    if (offset >= limit) throw new Error('WASM_IMPORT_TABLE_TYPE_TRUNCATED');
    return skipWasmLimits(bytes, offset + 1, limit);
  }
  if (kind === 2) return skipWasmLimits(bytes, offset, limit);
  if (kind === 3) {
    if (offset + 2 > limit) throw new Error('WASM_IMPORT_GLOBAL_TYPE_TRUNCATED');
    return offset + 2;
  }
  if (kind === 4) {
    if (offset >= limit) throw new Error('WASM_IMPORT_TAG_TYPE_TRUNCATED');
    return readU32Leb(bytes, offset + 1, limit).next;
  }
  throw new Error('WASM_IMPORT_KIND_INVALID');
}

export interface WasmModuleMetadata {
  imports: string[];
  exports: string[];
}

/**
 * Read import/export names from bounded Wasm sections after WebAssembly.validate
 * has confirmed the module structure. This avoids compiling or instantiating
 * an untrusted module just to display its metadata.
 */
export function inspectWasmImportsExports(bytes: Uint8Array): WasmModuleMetadata {
  const sections = inspectWasmSections(bytes);
  const imports: string[] = [];
  const exports: string[] = [];

  for (const section of sections) {
    const id = bytes[section.offset]!;
    const length = readU32Leb(bytes, section.offset + 1, bytes.byteLength);
    const payloadStart = length.next;
    const payloadEnd = payloadStart + length.value;

    if (id === 2) {
      const count = readU32Leb(bytes, payloadStart, payloadEnd);
      if (count.value > MAX_WASM_METADATA_ITEMS) throw new Error('WASM_IMPORT_COUNT_LIMIT');
      let entry = count.next;
      for (let index = 0; index < count.value; index += 1) {
        const moduleName = readWasmName(bytes, entry, payloadEnd);
        const fieldName = readWasmName(bytes, moduleName.next, payloadEnd);
        if (fieldName.next >= payloadEnd) throw new Error('WASM_IMPORT_DESCRIPTOR_TRUNCATED');
        const kind = bytes[fieldName.next]!;
        const next = skipWasmImportType(bytes, fieldName.next + 1, payloadEnd, kind);
        imports.push(moduleName.value + '.' + fieldName.value + ' (' + WASM_EXTERNAL_KINDS[kind] + ')');
        entry = next;
      }
      if (entry !== payloadEnd) throw new Error('WASM_IMPORT_SECTION_LENGTH_MISMATCH');
    }

    if (id === 7) {
      const count = readU32Leb(bytes, payloadStart, payloadEnd);
      if (count.value > MAX_WASM_METADATA_ITEMS) throw new Error('WASM_EXPORT_COUNT_LIMIT');
      let entry = count.next;
      for (let index = 0; index < count.value; index += 1) {
        const name = readWasmName(bytes, entry, payloadEnd);
        if (name.next >= payloadEnd) throw new Error('WASM_EXPORT_DESCRIPTOR_TRUNCATED');
        const kind = bytes[name.next]!;
        if (!(kind in WASM_EXTERNAL_KINDS)) throw new Error('WASM_EXPORT_KIND_INVALID');
        const next = readU32Leb(bytes, name.next + 1, payloadEnd).next;
        exports.push(name.value + ' (' + WASM_EXTERNAL_KINDS[kind] + ')');
        entry = next;
      }
      if (entry !== payloadEnd) throw new Error('WASM_EXPORT_SECTION_LENGTH_MISMATCH');
    }
  }
  return { imports, exports };
}

export function formatWorkerErrorMessage(error: unknown, fallback: string, maxLen = 240): string {
  const raw = error instanceof Error ? error.message : fallback;
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, maxLen);
}
