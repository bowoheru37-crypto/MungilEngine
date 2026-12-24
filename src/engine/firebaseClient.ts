import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { backendFetch, setBackendAuthTokenProvider } from './backendConfig.ts';
import { createFirebaseProjectArchiveTransport, type FirebaseProjectArchiveTransport } from './firebaseProjectArchive.ts';
import {
  cloudSaveManager,
  sanitizeCloudSaveRecord,
  type CloudSaveRecord,
  type CloudSaveRemoteTransport,
} from './cloudSaveSync.ts';
import {
  sanitizeUserProviderVaultData,
  userProviderKeyVault,
  type ServerProviderVaultSummary,
  type ServerProviderVaultTransport,
  type UserProviderVaultData,
  type UserProviderVaultTransport,
} from './userProviderKeys.ts';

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
let connectionTestAttempted = false;
let authFlowEpoch = 0;

const SAVE_SLOTS = ['primary', 'slot_1', 'slot_2', 'slot_3'] as const;
const saveDocState = new Map<string, 'exists' | 'missing'>();
const vaultDocState = new Map<string, 'exists' | 'missing'>();

export function isValidFirebaseClientConfig(config: unknown): boolean {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
  const c = config as Record<string, unknown>;
  return Boolean(
    typeof c.projectId === 'string' &&
      c.projectId.trim().length > 0 &&
      c.projectId !== 'remixed-project-id' &&
      typeof c.apiKey === 'string' &&
      c.apiKey.trim().length > 0 &&
      typeof c.authDomain === 'string' &&
      c.authDomain.trim().length > 0 &&
      typeof c.firestoreDatabaseId === 'string' &&
      c.firestoreDatabaseId.trim().length > 0
  );
}

function hasValidConfig(): boolean {
  return isValidFirebaseClientConfig(firebaseConfig);
}

export function isFirebaseConfigured(): boolean {
  return hasValidConfig();
}

function createFirestoreInstance(app: FirebaseApp, databaseId: string): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        // Avoid WebChannel streaming hangs behind embedded preview iframes and buffering proxies.
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 20,
        },
        ignoreUndefinedProperties: true,
      },
      databaseId
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

function createAuthInstance(app: FirebaseApp): Auth {
  try {
    // Do NOT attach popupRedirectResolver eagerly: on mobile/Safari Firebase Auth
    // proactively opens the hidden __/auth/iframe on startup, which triggers
    // auth/network-request-failed when the iframe ping times out or is blocked.
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

function getFirebaseServices(): { app: FirebaseApp; db: Firestore; auth: Auth } | null {
  if (typeof window === 'undefined' || !hasValidConfig()) return null;
  if (!appInstance) {
    appInstance = initializeApp(firebaseConfig);
    dbInstance = createFirestoreInstance(appInstance, firebaseConfig.firestoreDatabaseId);
    authInstance = createAuthInstance(appInstance);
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

export type FirestoreConnectionProbeResult =
  | 'reachable'
  | 'offline_transient'
  | 'config_error'
  | 'unknown_error';

export function classifyFirestoreConnectionProbeError(error: unknown): FirestoreConnectionProbeResult {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error ?? '').toLowerCase();

  // Default-deny security rules respond with permission-denied from the live backend.
  if (code === 'permission-denied' || message.includes('missing or insufficient permissions')) {
    return 'reachable';
  }
  if (
    code === 'not-found' ||
    code === 'invalid-argument' ||
    (message.includes('database') && message.includes('does not exist')) ||
    (message.includes('project') && message.includes('not found')) ||
    message.includes('api key not valid')
  ) {
    return 'config_error';
  }
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    message.includes('the client is offline') ||
    message.includes('could not reach cloud firestore backend') ||
    message.includes('network')
  ) {
    return 'offline_transient';
  }
  return 'unknown_error';
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const services = getFirebaseServices();
  if (!services) return;
  try {
    await getDocFromServer(doc(services.db, 'test', 'connection'));
  } catch (error) {
    const result = classifyFirestoreConnectionProbeError(error);
    if (result === 'config_error') {
      console.error('Please check your Firebase configuration.');
    } else if (result === 'offline_transient') {
      console.warn('Cloud Firestore is currently unreachable; operating in offline mode until connectivity returns.');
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

export function isVerifiedProviderVaultMigration(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const payload = value as Record<string, unknown>;
  return payload.ok === true &&
    payload.readBackVerified === true &&
    (payload.status === 'migrated' || payload.status === 'already-migrated' || payload.status === 'no-legacy-record');
}

export function shouldUseGoogleRedirectFallback(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  const code = String((error as { code?: unknown }).code ?? '');
  return code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';
}

export interface FirebaseAccountSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export function subscribeFirebaseAccount(
  onAccount: (account: FirebaseAccountSummary | null) => void,
): () => void {
  const services = getFirebaseServices();
  if (!services) {
    onAccount(null);
    return () => {};
  }
  return onAuthStateChanged(services.auth, (user) => {
    if (!user || !user.emailVerified) {
      onAccount(null);
      return;
    }
    onAccount({
      uid: user.uid,
      email: user.email || null,
      displayName: user.displayName || null,
    });
  });
}

export function createCurrentFirebaseProjectArchiveTransport(): FirebaseProjectArchiveTransport {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!services || !user || !user.emailVerified) {
    throw new Error('FIREBASE_VERIFIED_ACCOUNT_REQUIRED');
  }
  return createFirebaseProjectArchiveTransport({
    db: services.db,
    storage: getStorage(services.app),
    uid: user.uid,
  });
}

export async function getCurrentFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!user || !user.emailVerified) return null;
  try {
    const token = await user.getIdToken(forceRefresh);
    return typeof token === 'string' && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

async function parseServerVaultSummaryResponse(
  res: Response,
  fallbackMessage: string,
): Promise<ServerProviderVaultSummary> {
  const payload = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    vault?: ServerProviderVaultSummary;
  } | null;
  if (!res.ok) {
    throw new Error(payload?.error || `${fallbackMessage} (HTTP ${res.status})`);
  }
  if (!payload?.vault) {
    throw new Error(fallbackMessage);
  }
  return payload.vault;
}

export function createServerProviderVaultTransport(): ServerProviderVaultTransport {
  return {
    mode: 'server-metadata',
    async fetchMetadata(): Promise<ServerProviderVaultSummary | null> {
      const res = await backendFetch('/api/user/provider-vault', {
        method: 'GET',
        cache: 'no-store',
      });
      if (res.status === 404) return null;
      return parseServerVaultSummaryResponse(res, 'Gagal memuat status vault API key dari server.');
    },
    async savePartial(_uid, payload): Promise<ServerProviderVaultSummary> {
      const res = await backendFetch('/api/user/provider-vault', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return parseServerVaultSummaryResponse(res, 'Gagal menyimpan API key terenkripsi ke server.');
    },
    async removeProvider(_uid, providerId): Promise<ServerProviderVaultSummary> {
      const res = await backendFetch(`/api/user/provider-vault/${encodeURIComponent(providerId)}`, {
        method: 'DELETE',
      });
      return parseServerVaultSummaryResponse(res, 'Gagal menghapus kredensial provider dari server.');
    },
    async clearVault(): Promise<ServerProviderVaultSummary> {
      const res = await backendFetch('/api/user/provider-vault', {
        method: 'DELETE',
      });
      return parseServerVaultSummaryResponse(res, 'Gagal membersihkan vault API key pada server.');
    },
  };
}

async function readLegacyFirestoreVaultOnce(uid: string): Promise<Record<string, unknown> | null> {
  const services = getFirebaseServices();
  if (!services) return null;
  try {
    const snap = await getDoc(doc(services.db, 'userProviderKeys', uid));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const sanitized = sanitizeUserProviderVaultData(raw);
    const nonEmptyKeys: Record<string, string> = {};
    for (const [k, v] of Object.entries(sanitized.keys)) {
      if (v) nonEmptyKeys[k] = v;
    }
    const createdAt =
      raw.createdAt instanceof Timestamp
        ? raw.createdAt.toDate().toISOString()
        : typeof raw.createdAt === 'string' && raw.createdAt
          ? raw.createdAt
          : undefined;
    return {
      ownerId: uid,
      preferUserKeys: sanitized.preferUserKeys,
      preferredTextProvider: sanitized.preferredTextProvider,
      preferredImageProvider: sanitized.preferredImageProvider,
      keys: nonEmptyKeys,
      ...(createdAt ? { createdAt } : {}),
    };
  } catch {
    throw new Error('Unable to read the legacy Firestore Provider Vault record for migration.');
  }
}

export function createFirestoreUserProviderVaultTransport(): UserProviderVaultTransport {
  return {
    async fetchVault(uid: string): Promise<UserProviderVaultData | null> {
      const services = getFirebaseServices();
      if (!services) return null;
      const docPath = `userProviderKeys/${uid}`;
      try {
        const snap = await getDoc(doc(services.db, 'userProviderKeys', uid));
        if (!snap.exists()) {
          vaultDocState.set(uid, 'missing');
          return null;
        }
        vaultDocState.set(uid, 'exists');
        const raw = snap.data() as Record<string, unknown>;
        return sanitizeUserProviderVaultData(raw);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, docPath);
      }
    },
    async saveVault(uid: string, data: UserProviderVaultData): Promise<void> {
      const services = getFirebaseServices();
      if (!services) return;
      const docPath = `userProviderKeys/${uid}`;
      const docRef = doc(services.db, 'userProviderKeys', uid);
      const clean = sanitizeUserProviderVaultData(data);

      let knownState = vaultDocState.get(uid);
      if (!knownState) {
        try {
          const existingSnap = await getDoc(docRef);
          knownState = existingSnap.exists() ? 'exists' : 'missing';
          vaultDocState.set(uid, knownState);
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, docPath);
        }
      }

      if (knownState === 'exists') {
        try {
          await updateDoc(docRef, {
            preferUserKeys: clean.preferUserKeys,
            preferredTextProvider: clean.preferredTextProvider,
            preferredImageProvider: clean.preferredImageProvider,
            keys: clean.keys,
            updatedAt: serverTimestamp(),
          });
          return;
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, docPath);
        }
      }

      try {
        await setDoc(docRef, {
          ownerId: uid,
          preferUserKeys: clean.preferUserKeys,
          preferredTextProvider: clean.preferredTextProvider,
          preferredImageProvider: clean.preferredImageProvider,
          keys: clean.keys,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        vaultDocState.set(uid, 'exists');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, docPath);
      }
    },
    async clearVault(uid: string): Promise<void> {
      const services = getFirebaseServices();
      if (!services) return;
      const docPath = `userProviderKeys/${uid}`;
      try {
        await deleteDoc(doc(services.db, 'userProviderKeys', uid));
        vaultDocState.set(uid, 'missing');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, docPath);
      }
    },
  };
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
        const seenIds = new Set<string>();
        const out: CloudSaveRecord[] = [];
        snap.forEach((docSnap) => {
          seenIds.add(docSnap.id);
          saveDocState.set(docSnap.id, 'exists');
          out.push(toCloudSaveRecord(docSnap.data() as Record<string, unknown>));
        });
        for (const slotId of SAVE_SLOTS) {
          const candidateId = `${uid}_${slotId}`;
          if (!seenIds.has(candidateId)) {
            saveDocState.set(candidateId, 'missing');
          }
        }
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

      let knownState = saveDocState.get(docId);
      if (!knownState) {
        try {
          const existingSnap = await getDoc(docRef);
          knownState = existingSnap.exists() ? 'exists' : 'missing';
          saveDocState.set(docId, knownState);
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, docPath);
        }
      }

      const mutableFields = {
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
        updatedAt: serverTimestamp(),
      };

      if (knownState === 'exists') {
        try {
          await updateDoc(docRef, mutableFields);
          return;
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, docPath);
        }
      }

      try {
        await setDoc(docRef, {
          ownerId: uid,
          slotId: clean.slotId,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
        saveDocState.set(docId, 'exists');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, docPath);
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
          const seenIds = new Set<string>();
          const out: CloudSaveRecord[] = [];
          snapshot.forEach((docSnap) => {
            seenIds.add(docSnap.id);
            saveDocState.set(docSnap.id, 'exists');
            out.push(toCloudSaveRecord(docSnap.data() as Record<string, unknown>));
          });
          for (const slotId of SAVE_SLOTS) {
            const candidateId = `${uid}_${slotId}`;
            if (!seenIds.has(candidateId)) {
              saveDocState.set(candidateId, 'missing');
            }
          }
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

async function migrateLegacyFirestoreProviderVault(uid: string): Promise<void> {
  const legacyVault = await readLegacyFirestoreVaultOnce(uid);
  if (!legacyVault) return;

  const response = await backendFetch('/api/user/provider-vault/migrate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ legacyVault }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !isVerifiedProviderVaultMigration(payload)) {
    throw new Error('Encrypted Provider Vault migration did not pass server read-back verification.');
  }

  // Delete the plaintext legacy Firestore document only after the encrypted server
  // envelope has been read back and verified for this authenticated UID.
  await createFirestoreUserProviderVaultTransport().clearVault(uid);
}

export function bootstrapFirebaseCloudSave(): () => void {
  if (typeof window === 'undefined' || runtimeBootstrapped) {
    return () => {};
  }
  runtimeBootstrapped = true;

  const onOnline = () => {
    cloudSaveManager.setOnlineState(true);
    if (!connectionTestAttempted) {
      connectionTestAttempted = true;
      void testConnection();
    }
  };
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
  userProviderKeyVault.setTransport(createFirestoreUserProviderVaultTransport());
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    if (!connectionTestAttempted) {
      connectionTestAttempted = true;
      void testConnection();
    }
  }

  const unsubAuth = onAuthStateChanged(services.auth, (user) => {
    const epoch = ++authFlowEpoch;
    if (user && user.emailVerified) {
      const vaultUser = {
        uid: user.uid,
        displayName: user.displayName || user.email || 'Player',
        email: user.email || null,
        photoUrl: user.photoURL || null,
      };
      cloudSaveManager.setUser({
        uid: vaultUser.uid,
        displayName: vaultUser.displayName,
        photoUrl: vaultUser.photoUrl,
      });

      void (async () => {
        let useServerVault = false;
        const idToken = await getCurrentFirebaseIdToken(false);
        if (epoch !== authFlowEpoch) return;

        if (idToken) {
          try {
            const probeRes = await backendFetch('/api/user/provider-vault', {
              method: 'GET',
              cache: 'no-store',
              headers: { Authorization: `Bearer ${idToken}` },
            });
            if (epoch !== authFlowEpoch) return;
            if (probeRes.status === 200) {
              const probeJson = (await probeRes.json().catch(() => null)) as {
                ok?: boolean;
                vault?: ServerProviderVaultSummary;
              } | null;
              if (probeJson?.ok && probeJson.vault) {
                useServerVault = true;
              }
            }
          } catch {
            // Keep Starter Tier Firestore transport when encrypted server vault is not configured on backend.
          }
        }

        if (epoch !== authFlowEpoch) return;
        if (useServerVault) {
          setBackendAuthTokenProvider(() => getCurrentFirebaseIdToken(false));
          userProviderKeyVault.setServerTransport(createServerProviderVaultTransport());
          try {
            await migrateLegacyFirestoreProviderVault(user.uid);
          } catch {
            // The original Firestore record is retained unless the server confirms encrypted read-back.
            console.warn('Provider Vault migration is pending; legacy credentials were retained safely.');
          }
          if (epoch !== authFlowEpoch) return;
          await userProviderKeyVault.setUser(vaultUser);
        } else {
          setBackendAuthTokenProvider(null);
          userProviderKeyVault.setServerTransport(null);
          await userProviderKeyVault.setUser(vaultUser);
        }
      })();
    } else {
      setBackendAuthTokenProvider(null);
      userProviderKeyVault.setServerTransport(null);
      cloudSaveManager.setUser(null);
      void userProviderKeyVault.setUser(null);
    }
  });

  return () => {
    authFlowEpoch += 1;
    setBackendAuthTokenProvider(null);
    userProviderKeyVault.setServerTransport(null);
    unsubAuth();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    runtimeBootstrapped = false;
  };
}

export function formatGoogleSignInError(error: unknown, hostname?: string): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const safeHost = (
    hostname ??
    (typeof window !== 'undefined' ? window.location.hostname : '')
  ).trim().replace(/[^a-zA-Z0-9.:-]/g, '');
  if (code === 'auth/unauthorized-domain') {
    const targetHost = safeHost || 'domain aplikasi ini';
    return `Domain "${targetHost}" belum terdaftar di Firebase Console (${firebaseConfig.projectId}) → Authentication → Settings → Authorized domains. Tambahkan bersama "mungil-engine.vercel.app" agar login Google aktif di keduanya.`;
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Jendela login Google ditutup sebelum selesai.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Permintaan login sebelumnya dibatalkan. Silakan tekan Login Google kembali.';
  }
  if (code === 'auth/network-request-failed') {
    return `Koneksi ke layanan login Google (${firebaseConfig.authDomain}) gagal atau terblokir. Periksa jaringan, nonaktifkan pemblokir pelacak untuk firebaseapp.com, atau buka aplikasi di tab browser biasa lalu coba lagi.`;
  }
  return error instanceof Error ? error.message : 'Google Sign-In failed.';
}

export async function signInWithGoogleForCloudSave(): Promise<{ ok: boolean; error?: string }> {
  const services = getFirebaseServices();
  if (!services) {
    return { ok: false, error: 'Firebase configuration unavailable.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: formatGoogleSignInError(Object.assign(new Error('offline'), { code: 'auth/network-request-failed' })),
    };
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(services.auth, provider, browserPopupRedirectResolver);
    return { ok: true };
  } catch (error) {
    if (shouldUseGoogleRedirectFallback(error)) {
      try {
        await signInWithRedirect(services.auth, provider, browserPopupRedirectResolver);
        return { ok: true };
      } catch (redirectError) {
        return { ok: false, error: formatGoogleSignInError(redirectError) };
      }
    }
    return { ok: false, error: formatGoogleSignInError(error) };
  }
}

export async function signOutFromCloudSave(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  authFlowEpoch += 1;
  setBackendAuthTokenProvider(null);
  userProviderKeyVault.setServerTransport(null);
  saveDocState.clear();
  vaultDocState.clear();
  await userProviderKeyVault.setUser(null);
  await signOut(services.auth);
}

