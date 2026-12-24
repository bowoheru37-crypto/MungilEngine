import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  where,
  type Firestore,
  type QueryConstraint,
  type Timestamp,
} from 'firebase/firestore';
import {
  getBytes,
  getMetadata,
  ref,
  uploadBytesResumable,
  type FirebaseStorage,
} from 'firebase/storage';

export const MAX_PRIVATE_PROJECT_ARCHIVE_BYTES = 64 * 1024 * 1024;
export const MAX_PRIVATE_PROJECT_ARCHIVES = 32;
export const DEFAULT_PROJECT_ARCHIVE_PAGE_SIZE = 12;

const PROJECT_ID_PATTERN = /^proj_[A-Za-z0-9_-]{1,56}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

export interface PrivateProjectArchiveMetadata {
  projectId: string;
  title: string;
  schemaVersion: string;
  revision: number;
  archiveSha256: string;
  archiveBytes: number;
  assetCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateProjectArchiveUploadInput {
  projectId: string;
  title: string;
  schemaVersion: string;
  assetCount: number;
  archiveBytes: Uint8Array;
  expectedRevision: number;
  signal?: AbortSignal;
  onProgress?: (transferredBytes: number, totalBytes: number) => void;
}

export interface PrivateProjectArchiveCursor {
  updatedAt: Timestamp;
  projectId: string;
}

export interface PrivateProjectArchivePageOptions {
  pageSize?: number;
  cursor?: PrivateProjectArchiveCursor | null;
}

export interface PrivateProjectArchivePage {
  items: PrivateProjectArchiveMetadata[];
  nextCursor: PrivateProjectArchiveCursor | null;
  hasMore: boolean;
}

export interface FirebaseProjectArchiveTransport {
  listArchives(): Promise<PrivateProjectArchiveMetadata[]>;
  listArchivesPage(options?: PrivateProjectArchivePageOptions): Promise<PrivateProjectArchivePage>;
  getArchive(projectId: string): Promise<PrivateProjectArchiveMetadata | null>;
  uploadArchive(input: PrivateProjectArchiveUploadInput): Promise<PrivateProjectArchiveMetadata>;
  downloadArchive(metadata: PrivateProjectArchiveMetadata): Promise<Uint8Array>;
}

export interface FirebaseProjectArchiveServices {
  db: Firestore;
  storage: FirebaseStorage;
  uid: string;
}

function assertProjectId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !PROJECT_ID_PATTERN.test(value)) {
    throw new Error('PROJECT_ID_INVALID');
  }
}

function assertUid(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 128 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('FIREBASE_UID_INVALID');
  }
}

function assertSha256(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !SHA256_PATTERN.test(value)) {
    throw new Error('PROJECT_ARCHIVE_HASH_INVALID');
  }
}

function timestampToIso(value: unknown): string {
  if (!value || typeof value !== 'object' || typeof (value as Timestamp).toDate !== 'function') {
    throw new Error('PROJECT_ARCHIVE_TIMESTAMP_INVALID');
  }
  const date = (value as Timestamp).toDate();
  if (!Number.isFinite(date.getTime())) throw new Error('PROJECT_ARCHIVE_TIMESTAMP_INVALID');
  return date.toISOString();
}

function normalizeMetadata(raw: Record<string, unknown>, expectedProjectId?: string): PrivateProjectArchiveMetadata {
  const projectId = raw.projectId;
  assertProjectId(projectId);
  if (expectedProjectId && projectId !== expectedProjectId) throw new Error('PROJECT_ARCHIVE_ID_MISMATCH');
  assertSha256(raw.archiveSha256);
  if (
    typeof raw.title !== 'string' || raw.title.length < 1 || raw.title.length > 64 ||
    typeof raw.schemaVersion !== 'string' || raw.schemaVersion.length < 1 || raw.schemaVersion.length > 16 ||
    !Number.isSafeInteger(raw.revision) || (raw.revision as number) < 1 ||
    !Number.isSafeInteger(raw.archiveBytes) || (raw.archiveBytes as number) < 4 ||
    (raw.archiveBytes as number) > MAX_PRIVATE_PROJECT_ARCHIVE_BYTES ||
    !Number.isSafeInteger(raw.assetCount) || (raw.assetCount as number) < 0 || (raw.assetCount as number) > 250
  ) {
    throw new Error('PROJECT_ARCHIVE_METADATA_INVALID');
  }
  return {
    projectId,
    title: raw.title,
    schemaVersion: raw.schemaVersion,
    revision: raw.revision as number,
    archiveSha256: raw.archiveSha256,
    archiveBytes: raw.archiveBytes as number,
    assetCount: raw.assetCount as number,
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

async function computeSha256(bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('PROJECT_ARCHIVE_CRYPTO_UNAVAILABLE');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08));
}

function objectNotFound(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === 'object' &&
    'code' in error &&
    (error as { code?: unknown }).code === 'storage/object-not-found'
  );
}

function archiveObjectPath(uid: string, projectId: string, sha256: string): string {
  return 'users/' + uid + '/projects/' + projectId + '/archives/' + sha256;
}

async function verifyStoredArchive(
  storage: FirebaseStorage,
  uid: string,
  projectId: string,
  sha256: string,
  expectedBytes: number,
): Promise<void> {
  const objectRef = ref(storage, archiveObjectPath(uid, projectId, sha256));
  const metadata = await getMetadata(objectRef);
  if (
    metadata.size !== expectedBytes ||
    metadata.contentType !== 'application/zip' ||
    metadata.customMetadata?.ownerId !== uid ||
    metadata.customMetadata?.projectId !== projectId ||
    metadata.customMetadata?.sha256 !== sha256
  ) {
    throw new Error('PROJECT_ARCHIVE_REMOTE_METADATA_MISMATCH');
  }
  const stored = new Uint8Array(await getBytes(objectRef, MAX_PRIVATE_PROJECT_ARCHIVE_BYTES));
  if (stored.byteLength !== expectedBytes || await computeSha256(stored) !== sha256) {
    throw new Error('PROJECT_ARCHIVE_REMOTE_INTEGRITY_FAILED');
  }
}

export function createFirebaseProjectArchiveTransport(
  services: FirebaseProjectArchiveServices,
): FirebaseProjectArchiveTransport {
  assertUid(services.uid);
  const uid = services.uid;

  const listArchivesPage = async (
    options?: PrivateProjectArchivePageOptions,
  ): Promise<PrivateProjectArchivePage> => {
    const requestedSize = options?.pageSize ?? DEFAULT_PROJECT_ARCHIVE_PAGE_SIZE;
    const boundedPageSize = Number.isSafeInteger(requestedSize)
      ? Math.max(1, Math.min(MAX_PRIVATE_PROJECT_ARCHIVES, requestedSize))
      : DEFAULT_PROJECT_ARCHIVE_PAGE_SIZE;
    const projectsRef = collection(services.db, 'users', uid, 'projects');
    const constraints: QueryConstraint[] = [
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    if (options?.cursor) {
      constraints.push(startAfter(options.cursor.updatedAt, options.cursor.projectId));
    }
    constraints.push(limit(boundedPageSize + 1));

    const snapshot = await getDocs(query(projectsRef, ...constraints));
    const hasMore = snapshot.docs.length > boundedPageSize;
    const pageDocs = hasMore ? snapshot.docs.slice(0, boundedPageSize) : snapshot.docs;
    const items = pageDocs.map((item) => normalizeMetadata(item.data(), item.id));
    const lastDoc = pageDocs.at(-1);
    const lastUpdatedAt = lastDoc?.data()?.updatedAt;
    const nextCursor: PrivateProjectArchiveCursor | null =
      hasMore && lastDoc && lastUpdatedAt && typeof (lastUpdatedAt as Timestamp).toDate === 'function'
        ? { updatedAt: lastUpdatedAt as Timestamp, projectId: lastDoc.id }
        : null;
    return { items, nextCursor, hasMore };
  };

  return {
    listArchivesPage,

    async listArchives(): Promise<PrivateProjectArchiveMetadata[]> {
      const page = await listArchivesPage({ pageSize: MAX_PRIVATE_PROJECT_ARCHIVES });
      return page.items;
    },

    async getArchive(projectId): Promise<PrivateProjectArchiveMetadata | null> {
      assertProjectId(projectId);
      const snapshot = await getDoc(doc(services.db, 'users', uid, 'projects', projectId));
      return snapshot.exists() ? normalizeMetadata(snapshot.data(), projectId) : null;
    },

    async uploadArchive(input): Promise<PrivateProjectArchiveMetadata> {
      assertProjectId(input.projectId);
      if (
        typeof input.title !== 'string' || !input.title.trim() || input.title.trim().length > 64 ||
        typeof input.schemaVersion !== 'string' || !input.schemaVersion.trim() || input.schemaVersion.length > 16 ||
        !Number.isSafeInteger(input.assetCount) || input.assetCount < 0 || input.assetCount > 250 ||
        !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 ||
        !(input.archiveBytes instanceof Uint8Array) ||
        input.archiveBytes.byteLength < 4 ||
        input.archiveBytes.byteLength > MAX_PRIVATE_PROJECT_ARCHIVE_BYTES ||
        !hasZipSignature(input.archiveBytes)
      ) {
        throw new Error('PROJECT_ARCHIVE_UPLOAD_INPUT_INVALID');
      }
      if (input.signal?.aborted) throw new Error('PROJECT_ARCHIVE_UPLOAD_ABORTED');

      const bytes = input.archiveBytes.slice();
      const archiveSha256 = await computeSha256(bytes);
      const objectRef = ref(services.storage, archiveObjectPath(uid, input.projectId, archiveSha256));
      const customMetadata = { ownerId: uid, projectId: input.projectId, sha256: archiveSha256 };
      let objectExists = false;

      try {
        await verifyStoredArchive(services.storage, uid, input.projectId, archiveSha256, bytes.byteLength);
        objectExists = true;
        input.onProgress?.(bytes.byteLength, bytes.byteLength);
      } catch (error) {
        if (!objectNotFound(error)) throw error;
      }

      if (!objectExists) {
        const task = uploadBytesResumable(objectRef, bytes, {
          contentType: 'application/zip',
          customMetadata,
        });
        const onAbort = () => task.cancel();
        input.signal?.addEventListener('abort', onAbort, { once: true });
        try {
          await new Promise<void>((resolve, reject) => {
            task.on(
              'state_changed',
              (snapshot) => input.onProgress?.(snapshot.bytesTransferred, snapshot.totalBytes),
              reject,
              resolve,
            );
          });
        } catch (error) {
          if (input.signal?.aborted) throw new Error('PROJECT_ARCHIVE_UPLOAD_ABORTED');
          // A concurrent client may have created the same content-addressed object.
          try {
            await verifyStoredArchive(services.storage, uid, input.projectId, archiveSha256, bytes.byteLength);
            objectExists = true;
          } catch {
            throw error;
          }
        } finally {
          input.signal?.removeEventListener('abort', onAbort);
        }
        if (input.signal?.aborted) throw new Error('PROJECT_ARCHIVE_UPLOAD_ABORTED');
        if (!objectExists) {
          await verifyStoredArchive(services.storage, uid, input.projectId, archiveSha256, bytes.byteLength);
        }
      }

      const projectRef = doc(services.db, 'users', uid, 'projects', input.projectId);
      const nextRevision = await runTransaction(services.db, async (transaction) => {
        const snapshot = await transaction.get(projectRef);
        const existing = snapshot.exists() ? snapshot.data() : null;
        const currentRevision = existing ? existing.revision : 0;
        if (!Number.isSafeInteger(currentRevision) || currentRevision !== input.expectedRevision) {
          throw new Error('PROJECT_REVISION_CONFLICT');
        }
        if (existing && (existing.ownerId !== uid || existing.projectId !== input.projectId)) {
          throw new Error('PROJECT_ARCHIVE_OWNER_MISMATCH');
        }
        const now = serverTimestamp();
        transaction.set(projectRef, {
          ownerId: uid,
          projectId: input.projectId,
          title: input.title.trim(),
          schemaVersion: input.schemaVersion.trim(),
          revision: currentRevision + 1,
          archiveSha256,
          archiveBytes: bytes.byteLength,
          assetCount: input.assetCount,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        });
        return currentRevision + 1;
      });

      const committed = await getDoc(projectRef);
      if (!committed.exists()) throw new Error('PROJECT_ARCHIVE_COMMIT_NOT_FOUND');
      const metadata = normalizeMetadata(committed.data(), input.projectId);
      if (metadata.revision !== nextRevision || metadata.archiveSha256 !== archiveSha256) {
        throw new Error('PROJECT_ARCHIVE_COMMIT_MISMATCH');
      }
      return metadata;
    },

    async downloadArchive(metadata): Promise<Uint8Array> {
      assertProjectId(metadata.projectId);
      assertSha256(metadata.archiveSha256);
      if (
        !Number.isSafeInteger(metadata.archiveBytes) ||
        metadata.archiveBytes < 4 ||
        metadata.archiveBytes > MAX_PRIVATE_PROJECT_ARCHIVE_BYTES
      ) {
        throw new Error('PROJECT_ARCHIVE_METADATA_INVALID');
      }
      const objectRef = ref(services.storage, archiveObjectPath(uid, metadata.projectId, metadata.archiveSha256));
      const metadataFromServer = await getMetadata(objectRef);
      if (
        metadataFromServer.size !== metadata.archiveBytes ||
        metadataFromServer.contentType !== 'application/zip' ||
        metadataFromServer.customMetadata?.ownerId !== uid ||
        metadataFromServer.customMetadata?.projectId !== metadata.projectId ||
        metadataFromServer.customMetadata?.sha256 !== metadata.archiveSha256
      ) {
        throw new Error('PROJECT_ARCHIVE_REMOTE_METADATA_MISMATCH');
      }
      const bytes = new Uint8Array(await getBytes(objectRef, MAX_PRIVATE_PROJECT_ARCHIVE_BYTES));
      if (
        bytes.byteLength !== metadata.archiveBytes ||
        await computeSha256(bytes) !== metadata.archiveSha256 ||
        !hasZipSignature(bytes)
      ) {
        throw new Error('PROJECT_ARCHIVE_REMOTE_INTEGRITY_FAILED');
      }
      return bytes;
    },
  };
}
