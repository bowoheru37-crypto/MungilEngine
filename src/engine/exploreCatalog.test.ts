import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_EXPERIENCES,
  STARTER_BLUEPRINTS,
  buildGoogleAiStudioConnectorRows,
  buildRemixProjectCopy,
  filterStarterBlueprints,
} from './exploreCatalog.ts';
import { createProjectDocument } from './runtime/projectDocument.ts';

test('explore catalog exposes only honestly labeled built-in experiences and blueprints', () => {
  assert.equal(BUILT_IN_EXPERIENCES.length, 2);
  assert.ok(BUILT_IN_EXPERIENCES.every((exp) => exp.tag.startsWith('Built-in')));
  assert.ok(STARTER_BLUEPRINTS.length >= 6);
  assert.ok(STARTER_BLUEPRINTS.every((bp) => bp.sourceKind === 'built-in-blueprint'));
  assert.ok(STARTER_BLUEPRINTS.every((bp) => bp.prompt.length >= 20));
});

test('filterStarterBlueprints filters accurately by dimension and multilingual search query', () => {
  const only3d = filterStarterBlueprints(STARTER_BLUEPRINTS, '3D', '');
  assert.ok(only3d.length >= 1);
  assert.ok(only3d.every((bp) => bp.dimension === '3D'));

  const lanternHits = filterStarterBlueprints(STARTER_BLUEPRINTS, 'ALL', 'lantern');
  assert.ok(lanternHits.some((bp) => bp.id === 'bp_lantern_temple'));

  const emptyHits = filterStarterBlueprints(STARTER_BLUEPRINTS, '2D', 'nonexistent_xyz_term');
  assert.equal(emptyHits.length, 0);
});

test('buildGoogleAiStudioConnectorRows reports real server/account readiness without false connected states', () => {
  const unconfigured = buildGoogleAiStudioConnectorRows({
    payload: {
      ok: true,
      aiStudio: {
        geminiConfigured: false,
        mcp: { toolCount: 14, latestProtocol: '2026-07-28' },
      },
    },
    firebaseConfigValid: true,
    userSignedIn: false,
    userGeminiKeyPresent: false,
    online: true,
  });

  const geminiUnconf = unconfigured.find((r) => r.id === 'gemini-api');
  assert.equal(geminiUnconf?.state, 'needs-config');
  assert.match(geminiUnconf?.stateLabel ?? '', /GEMINI_API_KEY/);

  const offlineRow = unconfigured.find((r) => r.id === 'offline-tier0');
  assert.equal(offlineRow?.state, 'ready');

  const githubRow = unconfigured.find((r) => r.id === 'github-sync');
  assert.equal(githubRow?.state, 'workspace-sync');

  const configured = buildGoogleAiStudioConnectorRows({
    payload: {
      ok: true,
      aiStudio: {
        geminiConfigured: true,
        models: { text: 'gemini-3.8-flash' },
        mcp: { toolCount: 14, latestProtocol: '2026-07-28' },
      },
    },
    firebaseConfigValid: true,
    userSignedIn: true,
    userGeminiKeyPresent: false,
    online: true,
  });

  assert.equal(configured.find((r) => r.id === 'gemini-api')?.state, 'ready');
  assert.equal(configured.find((r) => r.id === 'firebase-auth')?.state, 'ready');
  assert.equal(configured.find((r) => r.id === 'mcp-server')?.stateLabel, '14 Tools Ready');
});

test('buildRemixProjectCopy creates an isolated copy with valid projectId and Remix title', () => {
  const original = createProjectDocument({
    projectId: 'proj_orig_01',
    title: 'Bamboo Lantern Quest',
    renderMode: '2.5D',
    genreId: 'action-rpg',
  });
  const copy = buildRemixProjectCopy(original, '2026-12-22T12:00:00.000Z', 'abc12');

  assert.notEqual(copy.projectId, original.projectId);
  assert.match(copy.projectId, /^proj_[a-zA-Z0-9_-]{1,56}$/);
  assert.equal(copy.title, 'Bamboo Lantern Quest (Remix)');
  assert.equal(copy.renderMode, original.renderMode);
  assert.equal(copy.genreId, original.genreId);
  assert.equal(copy.updatedAt, '2026-12-22T12:00:00.000Z');

  // Double-remix should not stack "(Remix) (Remix)"
  const copy2 = buildRemixProjectCopy(copy, '2026-12-22T12:01:00.000Z', 'def34');
  assert.equal(copy2.title, 'Bamboo Lantern Quest (Remix)');
});
