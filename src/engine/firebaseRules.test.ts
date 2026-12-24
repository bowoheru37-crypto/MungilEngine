import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import type { Firestore } from 'firebase/firestore';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import { createFirebaseProjectArchiveTransport } from './firebaseProjectArchive.ts';
import { buildProjectZipBundle } from './projectArchiveExport.ts';
import { createProjectDocument } from './runtime/projectDocument.ts';

const PROJECT_ID = 'demo-mungilengine-private-projects';
const OWNER_UID = 'owner_uid_01';
const PROJECT_ID_VALUE = 'proj_test_01';
const SHA = 'a'.repeat(64);
const ARCHIVE_PATH = 'users/' + OWNER_UID + '/projects/' + PROJECT_ID_VALUE + '/archives/' + SHA;
const ASSET_PATH = 'users/' + OWNER_UID + '/projects/' + PROJECT_ID_VALUE + '/assets/' + SHA;

let environment: RulesTestEnvironment;

test.before(async () => {
  environment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
    storage: { rules: await readFile('storage.rules', 'utf8') },
  });
});

test.after(async () => {
  await environment.cleanup();
});

function projectMetadata(ownerId = OWNER_UID) {
  return {
    ownerId,
    projectId: PROJECT_ID_VALUE,
    title: 'Private test project',
    schemaVersion: '7.1.0',
    revision: 1,
    archiveSha256: SHA,
    archiveBytes: 4,
    assetCount: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

test('private project archive metadata is owner-scoped and revision-checked', async () => {
  const ownerDb = environment.authenticatedContext(OWNER_UID, { email_verified: true }).firestore();
  const otherDb = environment.authenticatedContext('other_uid_02', { email_verified: true }).firestore();
  const anonymousDb = environment.unauthenticatedContext().firestore();
  const projectRef = doc(ownerDb, 'users', OWNER_UID, 'projects', PROJECT_ID_VALUE);

  await assertSucceeds(setDoc(projectRef, projectMetadata()));
  const created = await getDoc(projectRef);
  assert.equal(created.exists(), true);
  const createdAt = created.data()?.createdAt;

  await assertSucceeds(updateDoc(projectRef, {
    title: 'Renamed project',
    revision: 2,
    updatedAt: serverTimestamp(),
  }));

  await assertFails(updateDoc(projectRef, {
    title: 'Skipped revision',
    revision: 4,
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(projectRef, {
    ownerId: 'other_uid_02',
    revision: 3,
    updatedAt: serverTimestamp(),
  }));

  const updated = await getDoc(projectRef);
  assert.equal(updated.data()?.createdAt?.isEqual(createdAt), true);
  assert.equal(updated.data()?.revision, 2);

  await assertSucceeds(getDocs(query(
    collection(ownerDb, 'users', OWNER_UID, 'projects'),
    where('ownerId', '==', OWNER_UID),
    limit(12),
  )));
  await assertFails(getDocs(collection(ownerDb, 'users', OWNER_UID, 'projects')));
  await assertFails(getDoc(doc(otherDb, 'users', OWNER_UID, 'projects', PROJECT_ID_VALUE)));
  await assertFails(getDocs(collection(otherDb, 'users', OWNER_UID, 'projects')));
  await assertFails(getDoc(doc(anonymousDb, 'users', OWNER_UID, 'projects', PROJECT_ID_VALUE)));
  await assertFails(setDoc(
    doc(otherDb, 'users', OWNER_UID, 'projects', 'proj_forged'),
    projectMetadata('owner_uid_01'),
  ));
});

test('private archive objects are immutable, bounded and inaccessible across accounts', async () => {
  const ownerStorage = environment.authenticatedContext(OWNER_UID, { email_verified: true }).storage();
  const otherStorage = environment.authenticatedContext('other_uid_02', { email_verified: true }).storage();
  const anonymousStorage = environment.unauthenticatedContext().storage();
  const unverifiedStorage = environment.authenticatedContext(OWNER_UID, { email_verified: false }).storage();
  const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  const metadata = {
    contentType: 'application/zip',
    customMetadata: { ownerId: OWNER_UID, projectId: PROJECT_ID_VALUE, sha256: SHA },
  };
  const ownerRef = ref(ownerStorage, ARCHIVE_PATH);

  await assertSucceeds(uploadBytes(ownerRef, bytes, metadata));
  assert.deepEqual(Array.from(new Uint8Array(await getBytes(ownerRef))), Array.from(bytes));
  await assertFails(getBytes(ref(otherStorage, ARCHIVE_PATH)));
  await assertFails(getBytes(ref(anonymousStorage, ARCHIVE_PATH)));
  await assertFails(getBytes(ref(unverifiedStorage, ARCHIVE_PATH)));
  await assertFails(uploadBytes(
    ref(unverifiedStorage, 'users/' + OWNER_UID + '/projects/' + PROJECT_ID_VALUE + '/archives/' + 'e'.repeat(64)),
    bytes,
    { ...metadata, customMetadata: { ...metadata.customMetadata, sha256: 'e'.repeat(64) } },
  ));

  await assertFails(uploadBytes(ownerRef, bytes, metadata));
  await assertFails(uploadBytes(
    ref(ownerStorage, 'users/' + OWNER_UID + '/projects/' + PROJECT_ID_VALUE + '/archives/' + 'b'.repeat(64)),
    bytes,
    { ...metadata, customMetadata: { ...metadata.customMetadata, sha256: SHA } },
  ));
  await assertFails(uploadBytes(
    ref(ownerStorage, 'users/' + OWNER_UID + '/projects/' + PROJECT_ID_VALUE + '/archives/' + 'c'.repeat(64)),
    bytes,
    { ...metadata, contentType: 'application/javascript', customMetadata: { ...metadata.customMetadata, sha256: 'c'.repeat(64) } },
  ));
  await assertFails(uploadBytes(
    ref(ownerStorage, 'users/' + OWNER_UID + '/projects/' + PROJECT_ID_VALUE + '/archives/' + 'f'.repeat(64)),
    bytes,
    { ...metadata, customMetadata: { ...metadata.customMetadata, ownerId: 'other_uid_02', sha256: 'f'.repeat(64) } },
  ));
  await assertFails(deleteObject(ref(otherStorage, ARCHIVE_PATH)));
  await assertSucceeds(deleteObject(ownerRef));
});

test('private asset objects enforce MIME allowlists and owner-only access', async () => {
  const ownerStorage = environment.authenticatedContext(OWNER_UID, { email_verified: true }).storage();
  const otherStorage = environment.authenticatedContext('other_uid_02', { email_verified: true }).storage();
  const bytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46]);
  const assetRef = ref(ownerStorage, ASSET_PATH);
  await assertSucceeds(uploadBytes(assetRef, bytes, {
    contentType: 'model/gltf-binary',
    customMetadata: { ownerId: OWNER_UID, projectId: PROJECT_ID_VALUE, sha256: SHA },
  }));
  await assertFails(getBytes(ref(otherStorage, ASSET_PATH)));
  await assertFails(uploadBytes(
    ref(ownerStorage, 'users/' + OWNER_UID + '/projects/' + PROJECT_ID_VALUE + '/assets/' + 'd'.repeat(64)),
    bytes,
    {
      contentType: 'application/javascript',
      customMetadata: { ownerId: OWNER_UID, projectId: PROJECT_ID_VALUE, sha256: 'd'.repeat(64) },
    },
  ));
});


test('Firebase project archive transport uploads resumably, verifies SHA-256, and enforces optimistic revisions', async () => {
  const uid = 'archive_transport_owner';
  const projectId = 'proj_transport_02';
  const ownerContext = environment.authenticatedContext(uid, { email_verified: true });
  const transport = createFirebaseProjectArchiveTransport({
    db: ownerContext.firestore() as unknown as Firestore,
    storage: ownerContext.storage(),
    uid,
  });
  const bundle = buildProjectZipBundle({
    doc: createProjectDocument({ projectId, title: 'Cloud archive test' }),
  });
  const upload = {
    projectId,
    title: 'Cloud archive test',
    schemaVersion: '7.1.0',
    assetCount: bundle.assetCount,
    archiveBytes: bundle.archiveBytes,
    expectedRevision: 0,
  };

  const first = await transport.uploadArchive(upload);
  assert.equal(first.revision, 1);
  assert.equal(first.archiveBytes, bundle.byteLength);
  assert.match(first.archiveSha256, /^[a-f0-9]{64}$/);

  const listed = await transport.listArchives();
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.projectId, projectId);
  assert.equal((await transport.getArchive(projectId))?.revision, 1);
  assert.equal(await transport.getArchive('proj_missing_03'), null);

  const restored = await transport.downloadArchive(first);
  assert.deepEqual(Array.from(restored), Array.from(bundle.archiveBytes));

  await assert.rejects(
    transport.uploadArchive({ ...upload, title: 'Stale revision attempt' }),
    /PROJECT_REVISION_CONFLICT/,
  );

  const second = await transport.uploadArchive({
    ...upload,
    title: 'Cloud archive renamed',
    expectedRevision: 1,
  });
  assert.equal(second.revision, 2);
  assert.equal(second.archiveSha256, first.archiveSha256);
  assert.equal(second.title, 'Cloud archive renamed');
});

function validProviderKeysMap() {
  return {
    geminiApiKey: '',
    groqApiKey: '',
    cerebrasApiKey: '',
    cloudflareApiToken: '',
    cloudflareAccountId: '',
    openrouterApiKey: '',
    nvidiaApiKey: '',
    mistralApiKey: '',
    cohereApiKey: '',
    huggingfaceApiKey: '',
    githubModelsToken: '',
    stabilityApiKey: '',
    braveApiKey: '',
    metaApiKey: '',
    lmStudioEndpoint: '',
    lmStudioApiToken: '',
  };
}

function validProviderVaultDoc(ownerId = OWNER_UID) {
  return {
    ownerId,
    preferUserKeys: true,
    preferredTextProvider: 'auto',
    preferredImageProvider: 'auto',
    keys: validProviderKeysMap(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

test('userProviderKeys enforces path-bound owner get, no list, and strict schema on writes', async () => {
  const ownerDb = environment.authenticatedContext(OWNER_UID, { email_verified: true }).firestore();
  const otherDb = environment.authenticatedContext('other_uid_02', { email_verified: true }).firestore();
  const unverifiedDb = environment.authenticatedContext(OWNER_UID, { email_verified: false }).firestore();
  const anonymousDb = environment.unauthenticatedContext().firestore();
  const ownerVaultRef = doc(ownerDb, 'userProviderKeys', OWNER_UID);

  // Owner can get non-existent doc cleanly; other/unverified/anonymous users are denied.
  const emptySnap = await assertSucceeds(getDoc(ownerVaultRef));
  assert.equal(emptySnap.exists(), false);
  await assertFails(getDoc(doc(otherDb, 'userProviderKeys', OWNER_UID)));
  await assertFails(getDoc(doc(unverifiedDb, 'userProviderKeys', OWNER_UID)));
  await assertFails(getDoc(doc(anonymousDb, 'userProviderKeys', OWNER_UID)));
  await assertFails(getDocs(collection(ownerDb, 'userProviderKeys')));

  // Legacy doc missing ownerId is still readable by the path owner, never by others.
  await environment.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'userProviderKeys', OWNER_UID), {
      preferUserKeys: true,
      preferredTextProvider: 'auto',
      preferredImageProvider: 'auto',
      keys: validProviderKeysMap(),
    });
  });
  await assertSucceeds(getDoc(ownerVaultRef));
  await assertFails(getDoc(doc(otherDb, 'userProviderKeys', OWNER_UID)));

  // Verify strict create/update lifecycle for a fresh account.
  const freshUid = 'vault_user_04';
  const freshDb = environment.authenticatedContext(freshUid, { email_verified: true }).firestore();
  const freshRef = doc(freshDb, 'userProviderKeys', freshUid);

  await assertFails(setDoc(freshRef, { ...validProviderVaultDoc(freshUid), isAdmin: true }));
  await assertFails(setDoc(freshRef, {
    ...validProviderVaultDoc(freshUid),
    keys: { ...validProviderKeysMap(), geminiApiKey: 'AIza\r\nX-Injected: 1' },
  }));
  await assertSucceeds(setDoc(freshRef, validProviderVaultDoc(freshUid)));
  await assertSucceeds(getDoc(freshRef));
  await assertSucceeds(updateDoc(freshRef, {
    preferUserKeys: false,
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(freshRef, {
    ownerId: 'other_uid_02',
    updatedAt: serverTimestamp(),
  }));
});

function validCloudSaveDoc(ownerId = OWNER_UID, slotId = 'primary') {
  return {
    ownerId,
    slotId,
    title: 'Bowo: Penjaga Cahaya',
    styleId: 'pixel',
    level: 1,
    unlockedLevels: [1],
    highScore: 100,
    bestScoreStory: 100,
    bestScoreArena: 0,
    bestScoreSandbox: 0,
    hp: 90,
    maxHp: 100,
    shardsCollected: 2,
    settings: {
      eco30Fps: true,
      sunlightContrast: false,
      layoutMode: 'auto',
      themePreference: 'dark',
      preferredDimension: '2D',
      qualityTier: 'low',
      audioVolume: 80,
      muted: false,
    },
    syncVersion: 2,
    checksum: 'abcdef0123456789',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

test('cloudSaves enforces owner isolation, hp <= maxHp, monotonic syncVersion, and blocks shadow fields', async () => {
  const ownerDb = environment.authenticatedContext(OWNER_UID, { email_verified: true }).firestore();
  const otherDb = environment.authenticatedContext('other_uid_02', { email_verified: true }).firestore();
  const saveId = `${OWNER_UID}_primary`;
  const saveRef = doc(ownerDb, 'cloudSaves', saveId);

  await assertFails(setDoc(saveRef, { ...validCloudSaveDoc(), hp: 150, maxHp: 100 }));
  await assertFails(setDoc(saveRef, { ...validCloudSaveDoc(), isAdmin: true }));
  await assertSucceeds(setDoc(saveRef, validCloudSaveDoc()));

  await assertSucceeds(getDocs(query(
    collection(ownerDb, 'cloudSaves'),
    where('ownerId', '==', OWNER_UID),
    limit(4),
  )));
  await assertFails(getDocs(collection(ownerDb, 'cloudSaves')));
  await assertFails(getDoc(doc(otherDb, 'cloudSaves', saveId)));

  await assertFails(updateDoc(saveRef, {
    syncVersion: 1,
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(saveRef, {
    hp: 120,
    syncVersion: 3,
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(saveRef, {
    hp: 95,
    syncVersion: 3,
    updatedAt: serverTimestamp(),
  }));
});
