import assert from 'node:assert/strict';
import test from 'node:test';
import { compileGameProductionRequest } from '../engine/gameProductionCompiler.ts';
import {
  computeBytesSha256Hex,
  inspectGenerationArtifactStructureSync,
} from '../engine/generationContracts.ts';
import { buildPromptDirectorPackageFallback } from '../engine/promptDirector.ts';
import { encodeRgbaToPngBytes } from '../engine/browserMediaDecoder.ts';
import {
  deriveProductionTaskSeed,
  executeProductionPipeline,
  resolveProductionPipelineEnvironment,
  recoverProductionPipelineFromEvents,
} from '../engine/productionPipelineExecutor.ts';
import type { ProductionRunJournalEvent } from '../engine/productionRunJournal.ts';

test('creative task seeds vary across fresh runs, replay within a run, and remain stable on resume', () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Photorealistic lantern guardian in a rain-soaked island village',
    seed: 2026,
    platform: 'web',
  });
  const task = compiled.promptTasks[0];
  assert.ok(task);
  const first = deriveProductionTaskSeed(task, 'run_alpha');
  const replay = deriveProductionTaskSeed(task, 'run_alpha');
  const secondRun = deriveProductionTaskSeed(task, 'run_beta');
  const resumed = deriveProductionTaskSeed(task, 'run_alpha');
  const resumedAgain = deriveProductionTaskSeed(task, 'run_alpha');
  assert.equal(first, replay, 'the same logical run must replay exactly');
  assert.notEqual(first, secondRun, 'a fresh run must not reuse the previous creative seed');
  assert.equal(first, resumed, 'resume must preserve the original creative seed');
  assert.equal(first, resumedAgain, 'multiple resumes must preserve the original creative seed');
  assert.notEqual(first, deriveProductionTaskSeed(task, 'run_alpha_resume'), 'an explicitly named run ending in _resume must not alias the original run');
  assert.notEqual(first, deriveProductionTaskSeed({ ...task, prompt: task.prompt + ' with a silver observatory' }, 'run_alpha'), 'task prompt changes must invalidate the creative seed');
  assert.notEqual(first, deriveProductionTaskSeed(task, 'run_alpha', 2027), 'the caller-selected base seed must remain part of the creative seed');
  assert.throws(() => deriveProductionTaskSeed(task, 'run_alpha', -1), /PRODUCTION_CREATIVE_BASE_SEED_MUST_BE_UINT32/);
  assert.ok(Number.isInteger(first) && first >= 0 && first <= 0xffff_ffff);
});

test('offline scene variation uses the canonical creative plan and replays exactly', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Anime fantasy forest island with a stone observatory, waterfalls and lantern paths',
    seed: 211,
    platform: 'web',
  });
  const sceneTask = compiled.promptTasks.find(
    (task) => task.kind === 'scene' && task.target === 'scene_environment',
  );
  assert.ok(sceneTask, 'the compiler must produce a canonical scene environment task');

  const executeScene = (runId: string) => executeProductionPipeline({
    ...compiled,
    promptTasks: [{ ...sceneTask, dependsOn: [] }],
  }, { runId, maxAttempts: 1 });

  const first = await executeScene('run_scene_variation_alpha');
  const replay = await executeScene('run_scene_variation_alpha');
  const second = await executeScene('run_scene_variation_beta');
  for (const report of [first, replay, second]) {
    assert.equal(report.ok, true, JSON.stringify({
      error: report.error,
      failed: report.records.filter((record) => record.status === 'failed')
        .map((record) => ({ target: record.target, error: record.lastErrorCode })),
    }));
    assert.equal(report.replayVerified, true);
  }

  const signature = (report: typeof first) => {
    const summary = report.records[0]?.summary ?? '';
    return summary.match(/Creative variation (CV-[0-9A-F]{8})/)?.[1] ?? '';
  };
  const glbHash = (report: typeof first) =>
    report.records[0]?.verifiedArtifacts.find((artifact) => artifact.format === 'glb')?.sha256 ?? '';

  assert.match(signature(first), /^CV-[0-9A-F]{8}$/);
  assert.equal(signature(replay), signature(first), 'same logical run must replay the same creative plan');
  assert.notEqual(signature(second), signature(first), 'fresh runs must receive a distinct creative plan');
  assert.equal(glbHash(replay), glbHash(first), 'same logical run must reproduce identical GLB bytes');
  assert.notEqual(glbHash(second), glbHash(first), 'fresh runs must produce a distinct scene GLB');
});

test('production pipeline environment resolution is safe when browser process globals are absent', () => {
  assert.deepEqual(resolveProductionPipelineEnvironment(undefined), {});
  assert.deepEqual(
    resolveProductionPipelineEnvironment({ env: { MUNGIL_IMAGE_ONLINE_GENERATION: 'true', IMAGE_GENERATION_PROVIDER: 'auto' } }),
    { MUNGIL_IMAGE_ONLINE_GENERATION: 'true', IMAGE_GENERATION_PROVIDER: 'auto' },
  );
});

test('fresh interactive pipeline executions receive distinct run identities by default', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'A small underwater puzzle game with a glass submarine and coral maze',
    seed: 19,
    platform: 'web',
  });
  const stopAfterStart = async () => executeProductionPipeline(compiled, {
    maxAttempts: 1,
    taskExecutor: async () => ({ ok: false, errorCode: 'FIXTURE_STOP', retryable: false }),
  });
  const [first, second] = await Promise.all([stopAfterStart(), stopAfterStart()]);
  assert.notEqual(first.runId, second.runId);
  assert.match(first.runId, /^run_[a-f0-9]{32}$/);
  assert.match(second.runId, /^run_[a-f0-9]{32}$/);
});

test('executes compiled game production DAG deterministically with verified ProductionRunJournal replay', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Lantern guardian defending a misty archipelago temple with sword dash and rune puzzles',
    seed: 2026,
    platform: 'web',
  });
  assert.ok(compiled.promptTasks.length > 0);

  const report = await executeProductionPipeline(compiled, { maxAttempts: 2 });
  assert.equal(report.ok, true, JSON.stringify({ error: report.error, snapshot: report.snapshot?.status, replayVerified: report.replayVerified, failed: report.records.filter((record) => record.status === 'failed').map((record) => ({ taskId: record.taskId, lastErrorCode: record.lastErrorCode })) }));
  assert.equal(report.replayVerified, true);
  assert.equal(report.completedCount, compiled.promptTasks.length);
  assert.equal(report.failedCount, 0);
  assert.equal(report.cancelledCount, 0);
  assert.equal(report.snapshot?.status, 'completed');
  assert.ok(report.records.every((r) => r.artifactRefs.length >= 1));
  const sceneRecord = report.records.find((record) => record.kind === 'scene');
  assert.equal(sceneRecord?.status, 'succeeded');
  assert.ok(sceneRecord?.verifiedArtifacts.some((artifact) => artifact.format === 'svg' || artifact.format === 'png'));

  // Replay recovery from persisted event log must match exact snapshot state
  const recovered = recoverProductionPipelineFromEvents(report.events);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.snapshot?.status, 'completed');
  assert.equal(recovered.recoverableTaskIds.length, 0);
});

test('adaptive 3D concept plans classify the playable model as the humanoid runtime asset', () => {
  const compiled = compileGameProductionRequest({
    prompt: '3D third-person action RPG with a playable humanoid guardian and combat movement',
    seed: 73,
    platform: 'web',
    adaptiveOptions: {
      platform: 'web',
      preferredDimension: '3D',
      preferredCamera: 'third_person',
      preferredArtStyle: 'semi_realistic_pbr',
      scope: 'vertical_slice',
    },
  });
  const heroTask = compiled.promptTasks.find((task) => task.kind === 'model' && task.target === '3d_humanoid');
  assert.ok(heroTask, 'the adaptive concept pipeline must plan the 3D humanoid output');
  const heroNode = compiled.assetGraph.nodes.find((node) => node.id === heroTask.outputNodeId);
  assert.equal(heroNode?.assetClass, 'humanoid');
  assert.equal(heroNode?.targetSlot, '3d_humanoid');
});

test('routes a prompt-director 3D hero to the humanoid slot and produces a validated eight-camera GLB', async () => {
  const prompt = 'Build a semi-realistic third-person 3D exploration game with a playable humanoid guardian, bronze armor, a travel cloak, and a misty island temple.';
  const director = buildPromptDirectorPackageFallback(prompt, {
    DimensionMode: '3D',
    CameraPerspective: 'third_person',
    ArtStyle: 'semi_realistic_pbr',
    SkillMovement: 'dash_slash',
    BehavioralStyle: 'heroic_guardian',
    DressStyle: 'layered bronze armor with a practical travel cloak',
    HairStyle: 'short tied-back hair',
    ColorMood: 'weathered bronze and deep teal',
  });
  const compiled = compileGameProductionRequest({
    prompt,
    seed: 2026,
    platform: 'android',
    adaptiveOptions: {
      platform: 'android',
      preferredDimension: '3D',
      preferredCamera: 'third_person',
      preferredArtStyle: 'semi_realistic_pbr',
      scope: 'vertical_slice',
    },
    promptDirector: director,
  });

  const humanoidTask = compiled.promptTasks.find((task) => task.kind === 'model' && task.target === '3d_humanoid');
  assert.ok(humanoidTask, '3D player hero must target the canonical 3d_humanoid slot');
  const graphNode = compiled.assetGraph.nodes.find((node) => node.id === humanoidTask?.outputNodeId);
  assert.equal(graphNode?.assetClass, 'humanoid');
  assert.equal(graphNode?.targetSlot, '3d_humanoid');

  const persisted: Array<{ artifactRef: string; idempotencyKey: string; bytes: number }> = [];
  const persistenceAttempts: Array<{ sha256: string; idempotencyKey: string }> = [];
  const report = await executeProductionPipeline(compiled, {
    runId: 'run_3d_humanoid_e2e',
    maxAttempts: 2,
    persistArtifact: async ({ task, artifact, bytes, idempotencyKey }) => {
      if (task.target !== '3d_humanoid') return null;
      assert.equal(task.kind, 'model');
      assert.equal(artifact.format, 'glb');
      assert.equal(bytes.byteLength, artifact.byteLength);
      assert.ok(/^[a-f0-9]{64}$/.test(artifact.sha256));
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      assert.equal(view.getUint32(0, true), 0x46546c67, 'GLB magic');
      assert.equal(view.getUint32(4, true), 2, 'GLB 2.0 version');
      const jsonLength = view.getUint32(12, true);
      assert.equal(view.getUint32(16, true), 0x4e4f534a, 'GLB JSON chunk');
      const json = JSON.parse(new TextDecoder('utf-8', { fatal: true })
        .decode(bytes.subarray(20, 20 + jsonLength)).trim()) as {
          cameras?: unknown[];
          nodes?: Array<{ camera?: number; mesh?: number; extras?: Record<string, unknown> }>;
        };
      assert.equal(json.cameras?.length, 8);
      const cameraNodes = (json.nodes ?? []).filter((node) => Number.isInteger(node.camera));
      const meshNode = (json.nodes ?? []).find((node) => typeof node.mesh === 'number');
      assert.equal(meshNode?.extras?.headlessTextureMapsOmitted, true, 'headless export must disclose omitted raster PBR maps');
      assert.equal(cameraNodes.length, 8);
      assert.deepEqual(
        cameraNodes.map((node) => node.extras?.direction).sort(),
        ['back', 'back-left', 'back-right', 'front', 'front-left', 'front-right', 'left', 'right'].sort(),
      );
      persistenceAttempts.push({ sha256: artifact.sha256, idempotencyKey });
      if (persistenceAttempts.length === 1) throw new Error('TEMPORARY_ASSET_STORE_UNAVAILABLE');
      const persistedRef = 'generated-test-' + artifact.sha256.slice(0, 16) + '.glb';
      persisted.push({ artifactRef: persistedRef, idempotencyKey, bytes: bytes.byteLength });
      return persistedRef;
    },
  });

  assert.equal(report.ok, true, JSON.stringify({
    error: report.error,
    failureCategory: report.failureCategory,
    failed: report.records.filter((record) => record.status === 'failed')
      .map((record) => ({ target: record.target, lastErrorCode: record.lastErrorCode })),
  }));
  assert.equal(report.replayVerified, true);
  const humanoidRecord = report.records.find((record) => record.target === '3d_humanoid');
  assert.equal(humanoidRecord?.status, 'succeeded');
  assert.equal(humanoidRecord?.attempts, 2, 'transient persistence failure must retry the task');
  assert.equal(persistenceAttempts.length, 2);
  assert.equal(persistenceAttempts[0]?.sha256, persistenceAttempts[1]?.sha256, 'deterministic generation must preserve the artifact hash across retry');
  assert.equal(persistenceAttempts[0]?.idempotencyKey, persistenceAttempts[1]?.idempotencyKey, 'persistence idempotency key must remain stable across retry attempts');
  assert.equal(humanoidRecord?.verifiedArtifacts[0]?.format, 'glb');
  assert.ok((humanoidRecord?.verifiedArtifacts[0]?.byteLength ?? 0) > 0);
  assert.equal(humanoidRecord?.verifiedArtifacts[0]?.artifactRef, persisted[0]?.artifactRef);
  assert.equal(persisted.length, 1);
  assert.ok(persisted[0]?.idempotencyKey.startsWith('persist:run_3d_humanoid_e2e:'));
  assert.match(humanoidRecord?.summary ?? '', /eight directional camera nodes/);
  assert.match(humanoidRecord?.summary ?? '', /semi_realistic/);
  assert.match(humanoidRecord?.summary ?? '', /Headless export omitted raster PBR maps/);
});

test('reports in-memory verification without claiming durable storage when IndexedDB is unavailable', async () => {
  if (typeof indexedDB !== 'undefined') return;
  const compiled = compileGameProductionRequest({
    prompt: '3D third-person role playing game with a playable humanoid explorer',
    seed: 991,
    platform: 'web',
    adaptiveOptions: {
      platform: 'web',
      preferredDimension: '3D',
      preferredCamera: 'third_person',
      preferredArtStyle: 'stylized',
      scope: 'vertical_slice',
    },
  });
  const report = await executeProductionPipeline(compiled, {
    runId: 'run_3d_humanoid_ephemeral',
    maxAttempts: 1,
  });
  assert.equal(report.ok, true, report.error ?? 'pipeline failed');
  const humanoid = report.records.find((record) => record.target === '3d_humanoid');
  assert.equal(humanoid?.status, 'succeeded');
  assert.ok((humanoid?.verifiedArtifacts[0]?.byteLength ?? 0) > 0);
  assert.match(humanoid?.summary ?? '', /Artifact bytes verified in memory; no durable store was available/);
});

test('retries transient task failures up to maxAttempts and succeeds cleanly', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Retro pixel knight fighting slimes in a crystal cave',
    seed: 77,
    platform: 'web',
  });

  const seenAttempts = new Map<string, number>();
  const report = await executeProductionPipeline(compiled, {
    maxAttempts: 3,
    taskExecutor: (task, ctx) => {
      seenAttempts.set(task.id, ctx.attempt);
      if (ctx.attempt === 1) {
        return { ok: false, errorCode: 'PROVIDER_TIMEOUT', retryable: true };
      }
      return { ok: true, artifactRefs: [`asset:retry_ok:${task.id}:${ctx.attempt}`] };
    },
  });

  assert.equal(report.ok, true);
  assert.equal(report.replayVerified, true);
  assert.ok(report.records.every((r) => r.attempts === 2));
});

test('aborts in-flight pipeline via AbortSignal and records valid cancelled journal replay', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Cyberpunk hoverbike courier across neon canals with boss drone encounter',
    seed: 99,
    platform: 'web',
  });
  const controller = new AbortController();
  let executed = 0;

  const report = await executeProductionPipeline(compiled, {
    maxAttempts: 2,
    signal: controller.signal,
    taskExecutor: (task) => {
      executed += 1;
      if (executed === 1) {
        controller.abort();
      }
      return { ok: true, artifactRefs: [`asset:ok:${task.id}`] };
    },
  });

  assert.equal(report.ok, false);
  assert.equal(report.replayVerified, true);
  assert.equal(report.snapshot?.status, 'cancelled');
  assert.ok(report.cancelledCount >= 1);
  assert.ok(report.events.some((e) => e.type === 'run_cancel_requested'));
});

test('crash-recovery rejects tampered event sequences fail-closed and detects pending tasks on partial logs', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Top-down alchemist crafting potions in floating gardens',
    seed: 123,
    platform: 'web',
  });
  const full = await executeProductionPipeline(compiled);
  assert.ok(full.events.length >= 3);

  // Simulate crash right after run_created + first task_started
  const partialEvents = full.events.slice(0, 2);
  const partialRecovered = recoverProductionPipelineFromEvents(partialEvents);
  assert.equal(partialRecovered.ok, true);
  assert.ok(partialRecovered.recoverableTaskIds.length >= 1);

  // Tamper sequence gap -> fail closed
  const corrupted: ProductionRunJournalEvent[] = [
    full.events[0]!,
    { ...full.events[1]!, sequence: 99 },
  ];
  const badRecovered = recoverProductionPipelineFromEvents(corrupted);
  assert.equal(badRecovered.ok, false);
  assert.equal(badRecovered.error, 'NON_CONTIGUOUS_SEQUENCE');
});

test('does not blindly retry deterministic thrown errors and classifies failureCategory', async () => {
  const compiled = compileGameProductionRequest({
    prompt: 'Isometric tactical tower defense in mossy ruins',
    seed: 314,
    platform: 'web',
  });
  const callsByTask = new Map<string, number>();
  const report = await executeProductionPipeline(compiled, {
    maxAttempts: 4,
    taskExecutor: (task) => {
      callsByTask.set(task.id, (callsByTask.get(task.id) ?? 0) + 1);
      throw new Error('UNAUTHORIZED_PROVIDER_SCOPE');
    },
  });
  assert.equal(report.ok, false);
  assert.equal(report.replayVerified, true);
  assert.equal(report.failureCategory, 'deterministic_error');
  assert.ok(callsByTask.size >= 1);
  for (const count of callsByTask.values()) {
    assert.equal(count, 1);
  }
  const authFailures = report.events.filter(
    (evt) => evt.type === 'task_failed' && evt.errorCode === 'UNAUTHORIZED_PROVIDER_SCOPE'
  );
  assert.equal(authFailures.length, callsByTask.size);
  for (const evt of authFailures) {
    if (evt.type === 'task_failed') assert.equal(evt.retryable, false);
  }
});

test('handles NaN numeric options, approval callback errors, and malformed verifiedArtifacts fail-closed', async () => {
  const compiled = compileGameProductionRequest({
    prompt: '2D pixel art dungeon crawler with torch lighting',
    seed: 42,
    platform: 'web',
  });

  const approvalErrReport = await executeProductionPipeline(compiled, {
    maxAttempts: Number.NaN,
    maxDurationMs: Number.NaN,
    onApprovalRequired: () => {
      throw new Error('UI_BRIDGE_LOST');
    },
  });
  assert.equal(approvalErrReport.ok, false);
  assert.equal(approvalErrReport.approvalStatus, 'error');
  assert.equal(approvalErrReport.failureCategory, 'approval_declined');
  assert.equal(approvalErrReport.replayVerified, true);

  const badMetaReport = await executeProductionPipeline(compiled, {
    maxAttempts: 1,
    taskExecutor: (task) => ({
      ok: true,
      artifactRefs: [`asset:${task.id}`],
      verifiedArtifacts: [
        {
          artifactRef: `asset:${task.id}`,
          format: 'png',
          byteLength: 1024 * 1024 * 1024, // exceeds maxArtifactBytes
          sha256: 'a'.repeat(64),
          maturity: 'artifact-validated',
        },
      ],
    }),
  });
  assert.equal(badMetaReport.ok, false);
  assert.equal(badMetaReport.replayVerified, true);
  assert.equal(badMetaReport.records[0]?.lastErrorCode, 'INVALID_VERIFIED_ARTIFACT_METADATA');
});

test('default offline production DAG verifies actual raster and WAV bytes before asset persistence', async () => {
  const compiled = compileGameProductionRequest({
    prompt: '2D pixel art platformer for Android with a playable hero, enemies, layered forest backgrounds, looping music and jump and attack sound effects',
    seed: 20261222,
    platform: 'android',
    adaptiveOptions: {
      platform: 'android',
      preferredDimension: '2D',
      preferredCamera: 'side_scrolling',
      preferredArtStyle: 'pixel_art',
      targetFps: 30,
      offlineRequired: true,
      scope: 'vertical_slice',
    },
  });

  const plannedKinds = new Set(compiled.promptTasks.map((task) => task.kind));
  assert.ok(plannedKinds.has('sprite') || plannedKinds.has('image'), 'the 2D plan must contain raster work');
  assert.ok(plannedKinds.has('audio'), 'the 2D plan must contain audio work');

  const verifiedMedia: Array<{
    taskKind: string;
    target: string;
    format: string;
    bytes: number;
    sha256: string;
    metrics: unknown;
  }> = [];
  const report = await executeProductionPipeline(compiled, {
    runId: 'run_offline_raster_audio_e2e',
    maxAttempts: 2,
    persistArtifact: async ({ task, artifact, bytes, idempotencyKey }) => {
      assert.equal(bytes.byteLength, artifact.byteLength, 'persisted bytes must match verified byte length');
      assert.match(artifact.sha256, /^[a-f0-9]{64}$/);
      const digest = await computeBytesSha256Hex(bytes);
      assert.equal(digest, artifact.sha256, 'the executor must pass bytes matching its recomputed SHA-256');
      const inspected = inspectGenerationArtifactStructureSync(artifact.format, bytes, digest ?? undefined);
      assert.equal(inspected.ok, true, inspected.ok ? undefined : inspected.error);

      if (task.kind === 'image' || task.kind === 'sprite' || task.kind === 'vfx') {
        assert.ok(['png', 'svg'].includes(artifact.format), `unexpected raster output format: ${artifact.format}`);
        assert.ok(inspected.ok && inspected.metrics.width && inspected.metrics.width > 0);
        assert.ok(inspected.ok && inspected.metrics.height && inspected.metrics.height > 0);
        verifiedMedia.push({
          taskKind: task.kind, target: task.target, format: artifact.format,
          bytes: artifact.byteLength, sha256: artifact.sha256,
          metrics: inspected.ok ? inspected.metrics : {},
        });
      } else if (task.kind === 'audio') {
        assert.equal(artifact.format, 'wav', 'offline music and SFX tasks must produce real WAV containers');
        assert.ok(inspected.ok && (inspected.metrics.sampleRateHz ?? 0) > 0);
        assert.ok(inspected.ok && (inspected.metrics.channels ?? 0) > 0);
        assert.ok(inspected.ok && (inspected.metrics.bitsPerSample ?? 0) > 0);
        assert.ok(inspected.ok && (inspected.metrics.durationSec ?? 0) > 0);
        if (task.target === 'audio_sfx') {
          assert.ok((inspected.ok ? inspected.metrics.durationSec ?? 0 : Infinity) <= 0.72,
            'offline SFX must use the short event-sound renderer, not the music/jingle renderer');
        }
        verifiedMedia.push({
          taskKind: task.kind, target: task.target, format: artifact.format,
          bytes: artifact.byteLength, sha256: artifact.sha256,
          metrics: inspected.ok ? inspected.metrics : {},
        });
      } else if (task.kind === 'voice') {
        assert.equal(artifact.format, 'json', 'offline voice must be an explicit cue specification until TTS exists');
        const descriptor = JSON.parse(new TextDecoder().decode(bytes)) as { offlineStatus?: string; requiredCapability?: string };
        assert.equal(descriptor.offlineStatus, 'provider-required');
        assert.equal(descriptor.requiredCapability, 'audio-voice');
        verifiedMedia.push({
          taskKind: task.kind, target: task.target, format: artifact.format,
          bytes: artifact.byteLength, sha256: artifact.sha256,
          metrics: inspected.ok ? inspected.metrics : {},
        });
      }
      // The test callback records verified bytes in memory; it does not impersonate
      // a durable IndexedDB/cloud store or a live external provider.
      return `test-memory:${task.id}:${artifact.sha256.slice(0, 16)}:${idempotencyKey.slice(0, 12)}`;
    },
  });

  assert.equal(report.ok, true, JSON.stringify({
    error: report.error,
    failureCategory: report.failureCategory,
    failed: report.records.filter((record) => record.status === 'failed')
      .map((record) => ({ target: record.target, error: record.lastErrorCode })),
  }));
  assert.equal(report.replayVerified, true);
  assert.equal(report.failedCount, 0);
  assert.ok(verifiedMedia.some((item) => item.taskKind === 'sprite' || item.taskKind === 'image'),
    'at least one real raster byte payload must pass structure and hash validation');
  assert.ok(verifiedMedia.some((item) => item.taskKind === 'audio'),
    'at least one real WAV payload must pass container and metadata validation');
  assert.ok(verifiedMedia.every((item) => item.bytes > 0 && /^[a-f0-9]{64}$/.test(item.sha256)));
  for (const record of report.records) {
    assert.equal(record.status, 'succeeded', `task ${record.target} did not complete`);
    assert.ok(record.verifiedArtifacts.length > 0, `task ${record.target} has no verified raw artifact`);
  }
});

test('offline audio executor separates SFX, ambience, BGM and voice cue specifications', async () => {
  const prompt = '2D pixel-art adventure platformer with energy pickups, jumping and a repair station.';
  const fallback = buildPromptDirectorPackageFallback(prompt, {
    DimensionMode: '2D',
    CameraPerspective: 'side_scrolling',
    ArtStyle: 'pixel_art',
  });
  const director = {
    ...fallback,
    audio: {
      ...fallback.audio,
      musicPrompt: 'Looping exploratory synth BGM at 92 BPM.',
      ambiencePrompt: 'Quiet cave ambience with distant water drops and soft wind.',
      voiceDirection: 'Short reactive player callouts, Indonesian, clear articulation.',
      soundEffects: [
        { event: 'energy_pickup', prompt: 'Short bright energy pickup chime.', priority: 'critical' as const },
        { event: 'jump', prompt: 'Soft mechanical jump cue.', priority: 'high' as const },
        { event: 'repair', prompt: 'Warm repair confirmation tone.', priority: 'normal' as const },
      ],
    },
  };
  const compiled = compileGameProductionRequest({
    prompt,
    seed: 20261225,
    platform: 'web',
    promptDirector: director,
  });
  const task = (target: string, kind: 'audio' | 'voice') =>
    compiled.promptTasks.find((item) => item.kind === kind && item.target === target);
  const sfxTask = task('audio_sfx', 'audio');
  const voiceTask = task('voice', 'voice');
  const bgmTask = compiled.promptTasks.find((item) =>
    item.kind === 'audio' && item.target === 'audio_bgm' && /Gameplay BGM/i.test(item.prompt),
  );
  const ambienceTask = compiled.promptTasks.find((item) =>
    item.kind === 'audio' && /Environment ambience/i.test(item.prompt),
  );
  assert.ok(sfxTask, 'the compiler must create a dedicated SFX task');
  assert.ok(voiceTask, 'the compiler must create a separate voice task');
  assert.ok(bgmTask, 'the compiler must create a dedicated BGM task');
  assert.ok(ambienceTask, 'the compiler must create a separate ambience task');

  const executeOne = (selected: NonNullable<typeof sfxTask>, runId: string) =>
    executeProductionPipeline({
      ...compiled,
      promptTasks: [{ ...selected, dependsOn: [] }],
    }, { runId, maxAttempts: 1 });

  const sfxReport = await executeOne(sfxTask!, 'run_audio_sfx_routing');
  assert.equal(sfxReport.ok, true, JSON.stringify(sfxReport.records));
  assert.equal(sfxReport.records[0]?.verifiedArtifacts[0]?.format, 'wav');
  assert.match(sfxReport.records[0]?.summary ?? '', /coin SFX WAV/);
  assert.ok((sfxReport.records[0]?.verifiedArtifacts[0]?.metrics.durationSec ?? Infinity) <= 0.72);

  const bgmReport = await executeOne(bgmTask!, 'run_audio_bgm_routing');
  assert.equal(bgmReport.ok, true, JSON.stringify(bgmReport.records));
  assert.match(bgmReport.records[0]?.summary ?? '', /bgm WAV/);

  const ambienceReport = await executeOne(ambienceTask!, 'run_audio_ambience_routing');
  assert.equal(ambienceReport.ok, true, JSON.stringify(ambienceReport.records));
  assert.match(ambienceReport.records[0]?.summary ?? '', /ambient WAV/);

  let voiceDescriptor: Record<string, unknown> | undefined;
  const voiceReport = await executeProductionPipeline({
    ...compiled,
    promptTasks: [{ ...voiceTask!, dependsOn: [] }],
  }, {
    runId: 'run_audio_voice_specification',
    maxAttempts: 1,
    persistArtifact: async ({ artifact, bytes, task: persistedTask }) => {
      assert.equal(persistedTask.kind, 'voice');
      assert.equal(artifact.format, 'json');
      voiceDescriptor = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
      return 'test-memory:voice-specification:' + artifact.sha256.slice(0, 16);
    },
  });
  assert.equal(voiceReport.ok, true, JSON.stringify(voiceReport.records));
  assert.equal(voiceDescriptor?.offlineStatus, 'provider-required');
  assert.equal(voiceDescriptor?.requiredCapability, 'audio-voice');
  assert.equal(voiceDescriptor?.voiceDirection, voiceTask!.prompt);
  assert.match(voiceReport.records[0]?.summary ?? '', /no spoken audio was synthesized/i);
});

test('routes scene_environment through online sceneProvider with comparison and explicit compositor fallback on failure', async () => {
  const validPng = encodeRgbaToPngBytes(640, 360, new Uint8Array(640 * 360 * 4).fill(77));
  const compiled = compileGameProductionRequest({
    prompt: 'Lantern temple arena with mossy stone walls and waterfall backdrop',
    seed: 2027,
    platform: 'web',
  });

  const validPngSha = (await computeBytesSha256Hex(validPng)) ?? '';
  let providerCalls = 0;
  const onlineReport = await executeProductionPipeline(compiled, {
    maxAttempts: 2,
    sceneProviderCompare: true,
    sceneProvider: async () => {
      providerCalls += 1;
      return {
        ok: true,
        provider: 'cloudflare-workers-ai',
        model: 'flux-2',
        format: 'png',
        bytes: validPng,
        width: 640,
        height: 360,
        sha256: validPngSha,
        latencyMs: 420,
        decodeStatus: 'decoded',
      };
    },
  });
  assert.equal(onlineReport.ok, true, onlineReport.error);
  assert.ok(providerCalls >= 1, 'online sceneProvider hook must be invoked for scene tasks');
  const onlineScene = onlineReport.records.find((r) => r.kind === 'scene');
  assert.equal(onlineScene?.status, 'succeeded');
  assert.ok(onlineScene?.summary?.includes('cloudflare-workers-ai'), onlineScene?.summary);

  const forgedDigestReport = await executeProductionPipeline(compiled, {
    maxAttempts: 2,
    sceneProviderCompare: true,
    sceneProvider: async () => ({
      ok: true,
      provider: 'cloudflare-workers-ai',
      model: 'flux-2',
      format: 'png',
      bytes: validPng,
      width: 640,
      height: 360,
      sha256: '0'.repeat(64),
      decodeStatus: 'decoded',
    }),
  });
  assert.equal(forgedDigestReport.ok, true, forgedDigestReport.error);
  const forgedDigestScene = forgedDigestReport.records.find((record) => record.kind === 'scene');
  assert.equal(forgedDigestScene?.status, 'succeeded');
  assert.doesNotMatch(forgedDigestScene?.summary ?? '', /cloudflare-workers-ai/);
  assert.match(forgedDigestScene?.summary ?? '', /Deterministic offline scene image/i);

  const fallbackReport = await executeProductionPipeline(compiled, {
    maxAttempts: 2,
    sceneProvider: async () => {
      throw new Error('PROVIDER_OFFLINE');
    },
  });
  assert.equal(fallbackReport.ok, true, fallbackReport.error);
  const fallbackScene = fallbackReport.records.find((r) => r.kind === 'scene');
  assert.equal(fallbackScene?.status, 'succeeded');
  assert.ok(fallbackScene?.verifiedArtifacts.some((a) => a.format === 'png' || a.format === 'svg'));
  assert.match(fallbackScene?.summary ?? '', /fallback|compositor|deterministic/i);
});

test("scene production task executes the configured online image provider and emits independently verified image plus GLB artifacts", async () => {
  const originalFetch = globalThis.fetch;
  const original = {
    enabled: process.env.MUNGIL_SCENE_ONLINE_GENERATION,
    provider: process.env.IMAGE_GENERATION_PROVIDER,
    endpoint: process.env.STABLE_DIFFUSION_WEBUI_URL,
  };
  const providerPng = encodeRgbaToPngBytes(1024, 576, new Uint8Array(1024 * 576 * 4).fill(255));
  try {
    process.env.MUNGIL_SCENE_ONLINE_GENERATION = "true";
    process.env.IMAGE_GENERATION_PROVIDER = "stable-diffusion-webui";
    process.env.STABLE_DIFFUSION_WEBUI_URL = "http://127.0.0.1:7860";
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ images: [Buffer.from(providerPng).toString('base64')] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;
    const compiled = compileGameProductionRequest({
      prompt:
        "Wide fantasy environment with a forest fortress, river, cliffs and glowing crystals",
      seed: 9917,
      platform: "web",
    });
    const sceneTask = compiled.promptTasks.find(
      (task) => task.kind === "scene" && task.target === "scene_environment",
    );
    assert.ok(sceneTask);
    const report = await executeProductionPipeline(
      { ...compiled, promptTasks: [sceneTask] },
      { maxAttempts: 1 },
    );
    assert.equal(report.ok, true, JSON.stringify(report.records));
    const record = report.records.find((item) => item.taskId === sceneTask.id);
    assert.equal(record?.status, "succeeded");
    assert.match(
      record?.summary ?? "",
      /Online provider stable-diffusion-webui/,
    );
    assert.ok(
      record?.verifiedArtifacts.some((artifact) => artifact.format === "png"),
    );
    assert.ok(
      record?.verifiedArtifacts.some((artifact) => artifact.format === "glb"),
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (original.enabled === undefined)
      delete process.env.MUNGIL_SCENE_ONLINE_GENERATION;
    else process.env.MUNGIL_SCENE_ONLINE_GENERATION = original.enabled;
    if (original.provider === undefined)
      delete process.env.IMAGE_GENERATION_PROVIDER;
    else process.env.IMAGE_GENERATION_PROVIDER = original.provider;
    if (original.endpoint === undefined)
      delete process.env.STABLE_DIFFUSION_WEBUI_URL;
    else process.env.STABLE_DIFFUSION_WEBUI_URL = original.endpoint;
  }
});

test("image, sprite and texture production tasks use the opt-in provider path and independently verify returned bytes", async () => {
  const originalFetch = globalThis.fetch;
  const original = {
    enabled: process.env.MUNGIL_IMAGE_ONLINE_GENERATION,
    sceneEnabled: process.env.MUNGIL_SCENE_ONLINE_GENERATION,
    provider: process.env.IMAGE_GENERATION_PROVIDER,
    endpoint: process.env.STABLE_DIFFUSION_WEBUI_URL,
  };
  let requestBody: Record<string, unknown> | undefined;
  let fetchCount = 0;
  try {
    process.env.MUNGIL_IMAGE_ONLINE_GENERATION = 'true';
    process.env.MUNGIL_SCENE_ONLINE_GENERATION = 'false';
    process.env.IMAGE_GENERATION_PROVIDER = 'stable-diffusion-webui';
    process.env.STABLE_DIFFUSION_WEBUI_URL = 'http://127.0.0.1:7860';
    globalThis.fetch = (async (_input, init) => {
      fetchCount += 1;
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const square = requestBody.width === 1024 && requestBody.height === 1024;
      const width = square ? 1024 : 1024;
      const height = square ? 1024 : 576;
      const providerPng = encodeRgbaToPngBytes(width, height, new Uint8Array(width * height * 4).fill(193));
      return new Response(JSON.stringify({ images: [Buffer.from(providerPng).toString('base64')] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const prompt = '2D side-scrolling adventure with a masked forest ranger, layered misty forest, readable HUD and collectible crystal props';
    const director = buildPromptDirectorPackageFallback(prompt, {
      DimensionMode: '2D',
      CameraPerspective: 'side_scrolling',
      ArtStyle: 'watercolor_hand',
      SkillMovement: 'aerial_leap',
      BehavioralStyle: 'heroic_guardian',
      DressStyle: 'weathered ranger coat with practical leather gear',
      HairStyle: 'short dark hair',
      ColorMood: 'moss green, amber and cool mist',
    });
    const compiled = compileGameProductionRequest({
      prompt,
      seed: 8812,
      platform: 'web',
      promptDirector: director,
    });
    const rasterTask = compiled.promptTasks.find(task =>
      task.kind === 'image' || task.kind === 'sprite' || task.kind === 'vfx',
    );
    assert.ok(rasterTask, 'Prompt Director must compile at least one raster asset task');

    const report = await executeProductionPipeline({
      ...compiled,
      promptTasks: [{ ...rasterTask, dependsOn: [] }],
    }, { runId: 'run_provider_backed_raster_test', maxAttempts: 1 });
    assert.equal(report.ok, true, JSON.stringify(report.records));
    assert.equal(fetchCount, 1, 'the selected raster task must execute one configured provider request');
    assert.equal(requestBody?.seed !== undefined, true);
    assert.match(String(requestBody?.prompt ?? ''), /CREATIVE VARIATION DIRECTION/);
    const expectsSquareOutput = rasterTask.kind === 'sprite' || /texture/i.test(rasterTask.target);
    assert.equal(requestBody?.width, 1024);
    assert.equal(requestBody?.height, expectsSquareOutput ? 1024 : 576);
    const record = report.records.find(item => item.taskId === rasterTask.id);
    assert.equal(record?.status, 'succeeded');
    assert.match(record?.summary ?? '', /Generated provider-backed PNG via stable-diffusion-webui/);
    assert.match(record?.summary ?? '', /variation salt [1-9][0-9]*/,
      'online generation must receive a run-derived non-zero variation salt instead of a pinned zero salt');
    assert.ok(record?.verifiedArtifacts.some(artifact => artifact.format === 'png' && /^[a-f0-9]{64}$/.test(artifact.sha256)));
  } finally {
    globalThis.fetch = originalFetch;
    if (original.enabled === undefined) delete process.env.MUNGIL_IMAGE_ONLINE_GENERATION;
    else process.env.MUNGIL_IMAGE_ONLINE_GENERATION = original.enabled;
    if (original.sceneEnabled === undefined) delete process.env.MUNGIL_SCENE_ONLINE_GENERATION;
    else process.env.MUNGIL_SCENE_ONLINE_GENERATION = original.sceneEnabled;
    if (original.provider === undefined) delete process.env.IMAGE_GENERATION_PROVIDER;
    else process.env.IMAGE_GENERATION_PROVIDER = original.provider;
    if (original.endpoint === undefined) delete process.env.STABLE_DIFFUSION_WEBUI_URL;
    else process.env.STABLE_DIFFUSION_WEBUI_URL = original.endpoint;
  }
});

test("explicit online raster generation fails closed instead of silently substituting the offline forge", async () => {
  const originalFetch = globalThis.fetch;
  const original = {
    enabled: process.env.MUNGIL_IMAGE_ONLINE_GENERATION,
    provider: process.env.IMAGE_GENERATION_PROVIDER,
    endpoint: process.env.STABLE_DIFFUSION_WEBUI_URL,
  };
  try {
    process.env.MUNGIL_IMAGE_ONLINE_GENERATION = 'true';
    process.env.IMAGE_GENERATION_PROVIDER = 'stable-diffusion-webui';
    process.env.STABLE_DIFFUSION_WEBUI_URL = 'http://127.0.0.1:7860';
    globalThis.fetch = (async () => new Response('provider unavailable', {
      status: 503,
      headers: { 'content-type': 'text/plain' },
    })) as typeof fetch;
    const prompt = 'A hand-painted crystal compass game prop';
    const director = buildPromptDirectorPackageFallback(prompt, {
      DimensionMode: '2D',
      CameraPerspective: 'side_scrolling',
      ArtStyle: 'watercolor_hand',
      SkillMovement: 'aerial_leap',
      BehavioralStyle: 'heroic_guardian',
      DressStyle: 'not applicable',
      HairStyle: 'not applicable',
      ColorMood: 'indigo and warm brass',
    });
    const compiled = compileGameProductionRequest({ prompt, seed: 91, platform: 'web', promptDirector: director });
    const rasterTask = compiled.promptTasks.find(task =>
      task.kind === 'image' || task.kind === 'sprite' || task.kind === 'vfx',
    );
    assert.ok(rasterTask);
    const report = await executeProductionPipeline({
      ...compiled,
      promptTasks: [{ ...rasterTask, dependsOn: [] }],
    }, { runId: 'run_provider_failure_must_not_fallback', maxAttempts: 1 });
    assert.equal(report.ok, false);
    const record = report.records.find(item => item.taskId === rasterTask.id);
    assert.equal(record?.status, 'failed');
    assert.match(record?.lastErrorCode ?? '', /HTTP|PROVIDER|IMAGE/i);
    assert.doesNotMatch(record?.summary ?? '', /Synthesized deterministic|Fast Forge/i);
  } finally {
    globalThis.fetch = originalFetch;
    if (original.enabled === undefined) delete process.env.MUNGIL_IMAGE_ONLINE_GENERATION;
    else process.env.MUNGIL_IMAGE_ONLINE_GENERATION = original.enabled;
    if (original.provider === undefined) delete process.env.IMAGE_GENERATION_PROVIDER;
    else process.env.IMAGE_GENERATION_PROVIDER = original.provider;
    if (original.endpoint === undefined) delete process.env.STABLE_DIFFUSION_WEBUI_URL;
    else process.env.STABLE_DIFFUSION_WEBUI_URL = original.endpoint;
  }
});

test("scene comparison executes explicit provider/model candidates and persists each verified image", async () => {
  const originalFetch = globalThis.fetch;
  const keys = [
    "MUNGIL_SCENE_ONLINE_GENERATION",
    "MUNGIL_SCENE_COMPARISON_CANDIDATES_JSON",
    "IMAGE_GENERATION_PROVIDER",
    "MUNGIL_AI_FREE_ONLY",
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
  ] as const;
  const originalEnv = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const colors = [
    new Uint8Array(1024 * 576 * 4).map((_, index) => index % 4 === 3 ? 255 : 28),
    new Uint8Array(1024 * 576 * 4).map((_, index) => index % 4 === 3 ? 255 : 220),
  ];
  const images = colors.map(rgba => encodeRgbaToPngBytes(1024, 576, rgba));
  const requestUrls: string[] = [];
  try {
    process.env.MUNGIL_SCENE_ONLINE_GENERATION = "true";
    process.env.MUNGIL_SCENE_COMPARISON_CANDIDATES_JSON = JSON.stringify([
      { provider: "cloudflare-workers-ai", model: "@cf/black-forest-labs/flux-2-klein-4b" },
      { provider: "cloudflare-workers-ai", model: "@cf/black-forest-labs/flux-2-klein-9b" },
    ]);
    process.env.MUNGIL_AI_FREE_ONLY = "true";
    process.env.CLOUDFLARE_API_TOKEN = "cf-test-token";
    process.env.CLOUDFLARE_ACCOUNT_ID = "account-test";
    globalThis.fetch = (async input => {
      requestUrls.push(String(input));
      const image = images[(requestUrls.length - 1) % images.length]!;
      const body = new ArrayBuffer(image.byteLength);
      new Uint8Array(body).set(image);
      return new Response(body, { status: 200, headers: { "content-type": "image/png" } });
    }) as typeof fetch;

    const compiled = compileGameProductionRequest({
      prompt: "Wide fantasy environment with a forest fortress, river, cliffs and glowing crystals",
      seed: 9918,
      platform: "web",
    });
    const sceneTask = compiled.promptTasks.find(
      task => task.kind === "scene" && task.target === "scene_environment",
    );
    assert.ok(sceneTask);
    const report = await executeProductionPipeline(
      { ...compiled, promptTasks: [sceneTask] },
      { maxAttempts: 1 },
    );
    assert.equal(report.ok, true, JSON.stringify(report.records));
    const record = report.records.find(item => item.taskId === sceneTask.id);
    assert.equal(record?.status, "succeeded");
    assert.equal(requestUrls.length, 2);
    assert.ok(requestUrls.some(url => url.includes("flux-2-klein-4b")));
    assert.ok(requestUrls.some(url => url.includes("flux-2-klein-9b")));
    assert.equal(record?.verifiedArtifacts.filter(artifact => artifact.format === "png").length, 2);
    assert.ok(record?.verifiedArtifacts.some(artifact => artifact.format === "glb"));
    assert.match(record?.summary ?? "", /Scene comparison: 2 verified candidates/);
    assert.match(record?.summary ?? "", /not a quality ranking/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("scene comparison blocks paid provider candidates when free-only policy is active", async () => {
  const originalFetch = globalThis.fetch;
  const keys = [
    "MUNGIL_SCENE_ONLINE_GENERATION",
    "MUNGIL_SCENE_COMPARISON_CANDIDATES_JSON",
    "MUNGIL_AI_FREE_ONLY",
    "STABILITY_API_KEY",
  ] as const;
  const originalEnv = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  let providerCalled = false;
  try {
    process.env.MUNGIL_SCENE_ONLINE_GENERATION = "true";
    process.env.MUNGIL_SCENE_COMPARISON_CANDIDATES_JSON = JSON.stringify([
      { provider: "stability-ai" },
      { provider: "cloudflare-workers-ai", model: "@cf/black-forest-labs/flux-2-klein-4b" },
    ]);
    process.env.MUNGIL_AI_FREE_ONLY = "true";
    process.env.STABILITY_API_KEY = "test-stability-key";
    globalThis.fetch = (async () => {
      providerCalled = true;
      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;

    const compiled = compileGameProductionRequest({
      prompt: "Wide fantasy environment with a river valley and mountain citadel",
      seed: 9919,
      platform: "web",
    });
    const sceneTask = compiled.promptTasks.find(
      task => task.kind === "scene" && task.target === "scene_environment",
    );
    assert.ok(sceneTask);
    const report = await executeProductionPipeline(
      { ...compiled, promptTasks: [sceneTask] },
      { maxAttempts: 1 },
    );
    assert.equal(report.ok, false);
    assert.equal(providerCalled, false);
    assert.match(JSON.stringify(report.records), /SCENE_COMPARISON_PROVIDER_BLOCKED_BY_FREE_ONLY_POLICY/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
