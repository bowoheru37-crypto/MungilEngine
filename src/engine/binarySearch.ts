export const MAX_BINARY_SEARCH_PATTERN_BYTES = 256;
export const MAX_BINARY_SEARCH_INPUT_CHARS = 2_048;

/**
 * Parse a whitespace-separated hexadecimal byte pattern.
 * Invalid nibbles, odd-length input and oversized patterns fail closed.
 */
export function parseHexBytePattern(raw: string): Uint8Array | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_BINARY_SEARCH_INPUT_CHARS) {
    return null;
  }

  const compact = raw.replace(/\s+/g, '');
  if (
    compact.length === 0 ||
    compact.length % 2 !== 0 ||
    compact.length > MAX_BINARY_SEARCH_PATTERN_BYTES * 2 ||
    !/^[0-9a-fA-F]+$/.test(compact)
  ) {
    return null;
  }

  const pattern = new Uint8Array(compact.length / 2);
  for (let index = 0; index < pattern.length; index += 1) {
    pattern[index] = Number.parseInt(compact.slice(index * 2, index * 2 + 2), 16);
  }
  return pattern;
}

/**
 * Find a byte pattern with KMP so hostile or accidental long patterns cannot
 * turn a linear scan into an O(input × pattern) UI-thread operation.
 */
export function findBytePattern(data: Uint8Array, pattern: Uint8Array): number {
  if (!(data instanceof Uint8Array) || !(pattern instanceof Uint8Array) ||
      pattern.length === 0 || pattern.length > MAX_BINARY_SEARCH_PATTERN_BYTES ||
      pattern.length > data.length) {
    return -1;
  }

  const prefix = new Uint16Array(pattern.length);
  for (let i = 1, matched = 0; i < pattern.length;) {
    if (pattern[i] === pattern[matched]) {
      matched += 1;
      prefix[i] = matched;
      i += 1;
    } else if (matched > 0) {
      matched = prefix[matched - 1]!;
    } else {
      prefix[i] = 0;
      i += 1;
    }
  }

  for (let i = 0, matched = 0; i < data.length;) {
    if (data[i] === pattern[matched]) {
      i += 1;
      matched += 1;
      if (matched === pattern.length) return i - matched;
    } else if (matched > 0) {
      matched = prefix[matched - 1]!;
    } else {
      i += 1;
    }
  }
  return -1;
}
