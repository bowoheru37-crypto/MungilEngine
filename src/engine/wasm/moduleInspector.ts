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
