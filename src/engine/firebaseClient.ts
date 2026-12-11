import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  cloudSaveManager,
  sanitizeCloudSaveRecord,
  type CloudSaveRecord,
  type CloudSaveRemoteTransport,
} from './cloudSaveSync.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let runtimeBootstrapped = false;

const createdAtCache = new Map<string, Timestamp>();

function hasValidConfig(): boolean {
  return Boolean(
    firebaseConfig &&
      typeof firebaseConfig.projectId === 'string' &&
      firebaseConfig.projectId.length > 0 &&
      firebaseConfig.projectId !== 'remixed-project-id' &&
      typeof firebaseConfig.firestoreDatabaseId === 'string' &&
      firebaseConfig.firestoreDatabaseId.length > 0
  );
}

function getFirebaseServices(): { app: FirebaseApp; db: Firestore; auth: Auth } | null {
  if (typeof window === 'undefined' || !hasValidConfig()) return null;
  if (!appInstance) {
    appInstance = initializeApp(firebaseConfig);
    dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
    authInstance = getAuth(appInstance);
  }
  return appInstance && dbInstance && authInstance
    ? { app: appInstance, db: dbInstance, auth: authInstance }
    : null;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const auth = authInstance;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  try {
    await getDocFromServer(doc(services.db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function toCloudSaveRecord(data: Record<string, unknown>): CloudSaveRecord {
  const updatedAtRaw = data.updatedAt;
  let updatedAtIso = new Date().toISOString();
  if (updatedAtRaw && typeof (updatedAtRaw as Timestamp).toDate === 'function') {
    updatedAtIso = (updatedAtRaw as Timestamp).toDate().toISOString();
  }
  return sanitizeCloudSaveRecord({
    ...data,
    updatedAtIso,
    pendingSync: false,
  });
}

export function createFirestoreCloudTransport(): CloudSaveRemoteTransport {
  return {
    isConfigured: () => hasValidConfig(),
    async fetchSaves(uid: string): Promise<CloudSaveRecord[]> {
      const services = getFirebaseServices();
      if (!services) return [];
      const pathForList = 'cloudSaves';
      try {
        const q = query(
          collection(services.db, pathForList),
          where('ownerId', '==', uid),
          limit(4)
        );
        const snap = await getDocs(q);
        const out: CloudSaveRecord[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          if (data.createdAt instanceof Timestamp) {
            createdAtCache.set(docSnap.id, data.createdAt);
          }
          out.push(toCloudSaveRecord(data));
        });
        return out;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, pathForList);
      }
    },
    async pushSave(uid: string, record: CloudSaveRecord): Promise<void> {
      const services = getFirebaseServices();
      if (!services) return;
      const docId = `${uid}_${record.slotId}`;
      const docPath = `cloudSaves/${docId}`;
      const docRef = doc(services.db, 'cloudSaves', docId);
      const clean = sanitizeCloudSaveRecord(record);

      let existingCreatedAt = createdAtCache.get(docId) ?? null;
      if (!existingCreatedAt) {
        try {
          const existingSnap = await getDoc(docRef);
          if (existingSnap.exists()) {
            const rawCreated = existingSnap.data()?.createdAt;
            if (rawCreated instanceof Timestamp) {
              existingCreatedAt = rawCreated;
              createdAtCache.set(docId, rawCreated);
            }
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, docPath);
        }
      }

      const payload = {
        ownerId: uid,
        slotId: clean.slotId,
        title: clean.title,
        styleId: clean.styleId,
        level: clean.level,
        unlockedLevels: clean.unlockedLevels,
        highScore: clean.highScore,
        bestScoreStory: clean.bestScoreStory,
        bestScoreArena: clean.bestScoreArena,
        bestScoreSandbox: clean.bestScoreSandbox,
        hp: clean.hp,
        maxHp: clean.maxHp,
        shardsCollected: clean.shardsCollected,
        settings: clean.settings,
        syncVersion: clean.syncVersion,
        checksum: clean.checksum,
        createdAt: existingCreatedAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(docRef, payload);
      } catch (error) {
        handleFirestoreError(error, existingCreatedAt ? OperationType.UPDATE : OperationType.CREATE, docPath);
      }
    },
    subscribeSaves(uid, onRecords, onError) {
      const services = getFirebaseServices();
      if (!services) return () => {};
      const pathForOnSnapshot = 'cloudSaves';
      const liveQuery = query(
        collection(services.db, pathForOnSnapshot),
        where('ownerId', '==', uid),
        limit(4)
      );
      return onSnapshot(
        liveQuery,
        (snapshot) => {
          const out: CloudSaveRecord[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Record<string, unknown>;
            if (data.createdAt instanceof Timestamp) {
              createdAtCache.set(docSnap.id, data.createdAt);
            }
            out.push(toCloudSaveRecord(data));
          });
          onRecords(out);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, pathForOnSnapshot);
          } catch (formatted) {
            onError(formatted instanceof Error ? formatted.message : String(formatted));
          }
        }
      );
    },
  };
}

export function bootstrapFirebaseCloudSave(): () => void {
  if (typeof window === 'undefined' || runtimeBootstrapped) {
    return () => {};
  }
  runtimeBootstrapped = true;

  const onOnline = () => cloudSaveManager.setOnlineState(true);
  const onOffline = () => cloudSaveManager.setOnlineState(false);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  const services = getFirebaseServices();
  if (!services) {
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      runtimeBootstrapped = false;
    };
  }

  cloudSaveManager.setTransport(createFirestoreCloudTransport());
  void testConnection();

  const unsubAuth = onAuthStateChanged(services.auth, (user) => {
    if (user && user.emailVerified) {
      cloudSaveManager.setUser({
        uid: user.uid,
        displayName: user.displayName || user.email || 'Player',
        photoUrl: user.photoURL || null,
      });
    } else {
      cloudSaveManager.setUser(null);
    }
  });

  return () => {
    unsubAuth();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    runtimeBootstrapped = false;
  };
}

export async function signInWithGoogleForCloudSave(): Promise<{ ok: boolean; error?: string }> {
  const services = getFirebaseServices();
  if (!services) {
    return { ok: false, error: 'Firebase configuration unavailable.' };
  }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(services.auth, provider);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Google Sign-In failed.';
    return { ok: false, error: message };
  }
}

export async function signOutFromCloudSave(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  createdAtCache.clear();
  await signOut(services.auth);
}
