export type AssetRegistryCategory = '3D' | 'Image' | 'Audio' | 'Video' | 'Other';

export interface AssetRegistryRecord {
  id: string;
  path: string;
  name: string;
  category: AssetRegistryCategory;
  mime: string;
  size: number;
  bytes: Uint8Array;
  createdAt: string;
  updatedAt: string;
}

export type AssetRegistryMetadata = Omit<AssetRegistryRecord, 'bytes'>;

export const ASSET_REGISTRY_DB_NAME = 'mungil_asset_registry';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const MAX_ASSET_COUNT = 2048;
const MAX_BATCH_ENTRIES = 256;
const MAX_SINGLE_ASSET_BYTES = 24 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const MIME_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i;
const CATEGORIES = new Set<AssetRegistryCategory>(['3D', 'Image', 'Audio', 'Video', 'Other']);

export function isAssetRegistryAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('ASSET_REGISTRY_UNAVAILABLE'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(ASSET_REGISTRY_DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('path', 'path', { unique: false });
        store.createIndex('category', 'category', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('ASSET_REGISTRY_OPEN_FAILED'));
    request.onblocked = () => reject(new Error('ASSET_REGISTRY_BLOCKED'));
  });
}

function getStoredAssetByteLength(record: Partial<AssetRegistryRecord>): number {
  const rawBytes: unknown = record.bytes;
  if (rawBytes instanceof Uint8Array || rawBytes instanceof ArrayBuffer) return rawBytes.byteLength;
  return Number.isSafeInteger(record.size) && (record.size ?? -1) >= 0 ? record.size ?? 0 : 0;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('ASSET_REGISTRY_REQUEST_FAILED'));
  });
}

function normalizeAssetRegistryPath(path: unknown): string {
  if (
    typeof path !== 'string' ||
    path.length === 0 ||
    path.length > 512 ||
    path !== path.trim() ||
    path.startsWith('/') ||
    path.includes('\\') ||
    path.includes(':') ||
    /[\u0000-\u001f\u007f-\u009f]/.test(path)
  ) {
    throw new Error('ASSET_REGISTRY_INVALID_PATH');
  }
  const normalized = path.normalize('NFC');
  if (normalized.length === 0 || normalized.length > 512) {
    throw new Error('ASSET_REGISTRY_INVALID_PATH');
  }
  const segments = normalized.split('/');
  if (segments.some((segment) =>
    segment.length === 0 ||
    segment === '.' ||
    segment === '..' ||
    segment !== segment.trim() ||
    segment.endsWith('.') ||
    segment.endsWith(' ')
  )) {
    throw new Error('ASSET_REGISTRY_INVALID_PATH');
  }
  for (const segment of segments) {
    const deviceStem = segment.split('.')[0]!.toLowerCase();
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(deviceStem)) {
      throw new Error('ASSET_REGISTRY_INVALID_PATH');
    }
  }
  return normalized;
}

/** Stable cross-platform key used to detect Unicode- and case-equivalent paths. */
export function getAssetRegistryPathCollisionKey(path: string): string {
  if (typeof path !== 'string') throw new TypeError('ASSET_REGISTRY_INVALID_PATH');
  return path.normalize('NFC').toLowerCase();
}

export interface SaveRegisteredAssetsOptions {
  /** Reject existing paths for non-replace import operations. */
  collisionPolicy?: 'reject' | 'replace';
}

function validateAssetBatch(
  records: Array<Omit<AssetRegistryRecord, 'id' | 'name' | 'createdAt' | 'updatedAt'>>
): Array<Omit<AssetRegistryRecord, 'id' | 'name' | 'createdAt' | 'updatedAt'>> {
  if (!Array.isArray(records) || records.length > MAX_BATCH_ENTRIES) {
    throw new Error('ASSET_REGISTRY_BATCH_LIMIT');
  }
  const seen = new Set<string>();
  return records.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('ASSET_REGISTRY_INVALID_RECORD');
    const path = normalizeAssetRegistryPath(item.path);
    const collisionKey = getAssetRegistryPathCollisionKey(path);
    if (seen.has(collisionKey)) throw new Error('ASSET_REGISTRY_DUPLICATE_PATH');
    seen.add(collisionKey);
    if (
      !CATEGORIES.has(item.category) ||
      typeof item.mime !== 'string' ||
      item.mime.length > 128 ||
      !MIME_PATTERN.test(item.mime) ||
      !(item.bytes instanceof Uint8Array) ||
      !Number.isSafeInteger(item.size) ||
      item.size <= 0 ||
      item.size !== item.bytes.byteLength ||
      item.size > MAX_SINGLE_ASSET_BYTES
    ) {
      throw new Error('ASSET_REGISTRY_INVALID_RECORD');
    }
    return { ...item, path };
  });
}

/**
 * Legacy API that loads every binary payload. Prefer listRegisteredAssetMetadata()
 * and getRegisteredAssetBytes() for UI lists and on-demand access.
 * @deprecated Use listRegisteredAssetMetadata() to avoid retaining all blobs.
 */
export async function listRegisteredAssets(): Promise<AssetRegistryRecord[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const rows = await requestResult(tx.objectStore(STORE_NAME).getAll()) as AssetRegistryRecord[];
    return rows.map((row) => ({ ...row, size: getStoredAssetByteLength(row) }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}

export async function listRegisteredAssetMetadata(): Promise<AssetRegistryMetadata[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).openCursor();
      const rows: AssetRegistryMetadata[] = [];
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const record = cursor.value as AssetRegistryRecord;
        const { bytes, ...metadata } = record;
        rows.push({ ...metadata, size: getStoredAssetByteLength({ ...metadata, bytes }) });
        cursor.continue();
      };
      tx.oncomplete = () => {
        rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        resolve(rows);
      };
      request.onerror = () => reject(request.error ?? new Error('ASSET_REGISTRY_LIST_FAILED'));
      tx.onerror = () => reject(tx.error ?? new Error('ASSET_REGISTRY_LIST_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('ASSET_REGISTRY_LIST_ABORTED'));
    });
  } finally {
    db.close();
  }
}

export async function getRegisteredAssetBytes(id: string): Promise<Uint8Array | null> {
  if (typeof id !== 'string' || id.length === 0 || id.length > 512) return null;
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const record = await requestResult(tx.objectStore(STORE_NAME).get(id)) as AssetRegistryRecord | undefined;
    if (!record) return null;
    const rawBytes: unknown = record.bytes;
    // IndexedDB structured clone already returns an isolated copy owned by the caller;
    // returning it directly avoids doubling peak RAM on low-entry Android devices.
    if (rawBytes instanceof Uint8Array) return rawBytes;
    if (rawBytes instanceof ArrayBuffer) return new Uint8Array(rawBytes);
    return null;
  } finally {
    db.close();
  }
}

export async function saveRegisteredAssets(
  records: Array<Omit<AssetRegistryRecord, 'id' | 'name' | 'createdAt' | 'updatedAt'>>,
  options: SaveRegisteredAssetsOptions = {}
): Promise<{ saved: number; totalBytes: number }> {
  const collisionPolicy = options.collisionPolicy ?? 'replace';
  if (collisionPolicy !== 'reject' && collisionPolicy !== 'replace') {
    throw new Error('ASSET_REGISTRY_COLLISION_POLICY_INVALID');
  }
  const normalized = validateAssetBatch(records);
  if (normalized.length === 0) return { saved: 0, totalBytes: 0 };

  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const cursorRequest = store.openCursor();
      const existing = new Map<string, { size: number; createdAt: string }>();
      const existingByCollisionKey = new Map<string, { path: string }>();
      let existingBytes = 0;
      let existingCount = 0;
      let outcome: { saved: number; totalBytes: number } | null = null;
      let failure: Error | null = null;

      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (cursor) {
          const row = cursor.value as AssetRegistryRecord;
          const storedSize = getStoredAssetByteLength(row);
          existing.set(row.id, { size: storedSize, createdAt: row.createdAt });
          if (typeof row.path === 'string') {
            const key = getAssetRegistryPathCollisionKey(row.path);
            if (!existingByCollisionKey.has(key)) {
              existingByCollisionKey.set(key, { path: row.path });
            }
          }
          existingBytes += storedSize;
          existingCount++;
          cursor.continue();
          return;
        }

        let projectedBytes = existingBytes;
        let newCount = 0;
        for (const item of normalized) {
          const previous = existing.get(item.path);
          const collision = existingByCollisionKey.get(getAssetRegistryPathCollisionKey(item.path));
          if (collision && collision.path !== item.path) {
            failure = new Error('ASSET_REGISTRY_PATH_COLLISION');
            try { tx.abort(); } catch { reject(failure); }
            return;
          }
          if (collisionPolicy === 'reject' && previous) {
            failure = new Error('ASSET_REGISTRY_PATH_EXISTS');
            try { tx.abort(); } catch { reject(failure); }
            return;
          }
          if (!previous) newCount++;
          projectedBytes += item.size - (previous?.size ?? 0);
        }
        if (existingCount + newCount > MAX_ASSET_COUNT || projectedBytes > MAX_TOTAL_BYTES) {
          failure = new Error('ASSET_REGISTRY_QUOTA_LIMIT');
          try { tx.abort(); } catch { reject(failure); }
          return;
        }

        const now = new Date().toISOString();
        for (const item of normalized) {
          const previous = existing.get(item.path);
          store.put({
            ...item,
            id: item.path,
            name: item.path.slice(item.path.lastIndexOf('/') + 1).slice(0, 160),
            createdAt: previous?.createdAt ?? now,
            updatedAt: now,
          } satisfies AssetRegistryRecord);
        }
        outcome = { saved: normalized.length, totalBytes: projectedBytes };
      };

      cursorRequest.onerror = () => {
        failure = cursorRequest.error ?? new Error('ASSET_REGISTRY_READ_FAILED');
        try { tx.abort(); } catch { reject(failure); }
      };
      tx.oncomplete = () => resolve(outcome ?? { saved: 0, totalBytes: 0 });
      tx.onerror = () => reject(failure ?? tx.error ?? new Error('ASSET_REGISTRY_WRITE_FAILED'));
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('ASSET_REGISTRY_WRITE_ABORTED'));
    });
  } finally {
    db.close();
  }
}

export async function deleteRegisteredAssets(ids: readonly string[]): Promise<void> {
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))];
  if (uniqueIds.length === 0) return;

  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const id of uniqueIds) store.delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('ASSET_REGISTRY_DELETE_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('ASSET_REGISTRY_DELETE_ABORTED'));
    });
  } finally {
    db.close();
  }
}

export async function deleteRegisteredAsset(id: string): Promise<void> {
  return deleteRegisteredAssets([id]);
}
