export type AssetRegistryCategory = '3D' | 'Image' | 'Audio' | 'Other';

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

const DB_NAME = 'mungil_asset_registry';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const MAX_ASSET_COUNT = 2048;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('ASSET_REGISTRY_UNAVAILABLE'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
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

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('ASSET_REGISTRY_REQUEST_FAILED'));
  });
}

export async function listRegisteredAssets(): Promise<AssetRegistryRecord[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const rows = await requestResult(tx.objectStore(STORE_NAME).getAll()) as AssetRegistryRecord[];
    return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}

export async function saveRegisteredAssets(
  records: Array<Omit<AssetRegistryRecord, 'id' | 'name' | 'createdAt' | 'updatedAt'>>
): Promise<{ saved: number; totalBytes: number }> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const existing = await requestResult(store.getAll()) as AssetRegistryRecord[];
    const existingBytes = existing.reduce((sum, item) => sum + item.size, 0);
    const existingById = new Map(existing.map((item) => [item.id, item]));
    const newRecords = records.filter((item) => !existingById.has(item.path));
    const projectedBytes = existingBytes + records.reduce(
      (sum, item) => sum + item.size - (existingById.get(item.path)?.size ?? 0),
      0
    );
    if (existing.length + newRecords.length > MAX_ASSET_COUNT || projectedBytes > MAX_TOTAL_BYTES) {
      tx.abort();
      throw new Error('ASSET_REGISTRY_QUOTA_LIMIT');
    }
    const now = new Date().toISOString();
    for (const item of records) {
      const previous = existing.find((row) => row.id === item.path);
      store.put({
        ...item,
        id: item.path,
        name: item.path.slice(item.path.lastIndexOf('/') + 1).slice(0, 160),
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      } satisfies AssetRegistryRecord);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('ASSET_REGISTRY_WRITE_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('ASSET_REGISTRY_WRITE_ABORTED'));
    });
    return { saved: records.length, totalBytes: projectedBytes };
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
