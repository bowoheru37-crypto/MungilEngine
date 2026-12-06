export const MAX_WAT_SOURCE_CHARS = 256 * 1024;

export function validateWatSource(source: unknown): string {
  if (typeof source !== 'string' || source.trim().length === 0) {
    throw new Error('WAT_SOURCE_EMPTY');
  }
  if (source.length > MAX_WAT_SOURCE_CHARS) {
    throw new Error('WAT_SOURCE_SIZE_LIMIT');
  }
  return source;
}
