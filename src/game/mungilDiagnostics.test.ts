import assert from 'node:assert/strict';
import test from 'node:test';
import { MungilDiagnostics } from '../engine/diagnostics/mungilDiagnostics.ts';

test('diagnostics ring is bounded and reports dropped events in sequence order', () => {
  const diagnostics = new MungilDiagnostics({ capacity: 16, clock: () => 123 });
  for (let i = 0; i < 20; i += 1) diagnostics.record({
    severity: 'info', category: 'runtime', code: 'RUNTIME.TICK', message: 'tick',
    fields: { index: i },
  });
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.events.length, 16);
  assert.equal(snapshot.droppedEvents, 4);
  assert.equal(snapshot.totalEvents, 20);
  assert.equal(snapshot.events[0].sequence, 5);
  assert.equal(snapshot.events[15].sequence, 20);
});

test('sensitive fields are excluded and field/message sizes are bounded', () => {
  const diagnostics = new MungilDiagnostics({ capacity: 16, maxMessageLength: 32 });
  diagnostics.record({
    severity: 'warning', category: 'security', code: 'SECURITY.REDACTION',
    message: 'x'.repeat(100),
    fields: { apiKey: 'secret', password: 'secret', safeCount: 3, note: 'y'.repeat(200) },
  });
  const event = diagnostics.snapshot().events[0];
  assert.equal(event.message.length, 32);
  assert.equal('apiKey' in event.fields, false);
  assert.equal('password' in event.fields, false);
  assert.equal(event.fields.safeCount, 3);
  assert.equal((event.fields.note as string).length, 160);
});

test('measure records completion and failure while preserving original errors', async () => {
  const diagnostics = new MungilDiagnostics({ capacity: 16 });
  assert.equal(await diagnostics.measure('asset', 'ASSET.LOAD', async () => 42), 42);
  const failure = new Error('do not persist error message');
  await assert.rejects(
    diagnostics.measure('compiler', 'COMPILER.RUN', async () => { throw failure; }),
    (error: unknown) => error === failure,
  );
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.counters['asset.success'], 1);
  assert.equal(snapshot.counters['compiler.failure'], 1);
  assert.equal(snapshot.events[1].message, 'Error');
  assert.equal(snapshot.events[1].code, 'COMPILER.RUN.FAILED');
  assert.equal(snapshot.events[1].message.includes('do not persist'), false);
});

test('disabled diagnostics is inert and clear resets bounded state', () => {
  const diagnostics = new MungilDiagnostics({ capacity: 16, enabled: false });
  assert.equal(diagnostics.record({
    severity: 'info', category: 'runtime', code: 'RUNTIME.SKIP', message: 'skip',
  }), undefined);
  diagnostics.increment('runtime.success');
  assert.equal(diagnostics.snapshot().events.length, 0);
  diagnostics.setEnabled(true);
  diagnostics.increment('runtime.success', 2);
  diagnostics.clear();
  assert.equal(diagnostics.snapshot().counters['runtime.success'], undefined);
});

test('hardware capability samples are normalized and carry provenance', () => {
  const diagnostics = new MungilDiagnostics({ capacity: 16 });
  diagnostics.updateHardwareCapabilities({
    platform: 'Android', architecture: 'arm64-v8a', logicalCpuCount: 8,
    deviceMemoryGiB: 4, gpuRenderer: 'Example GPU', source: 'platform-adapter', sampledAt: 100,
  });
  const hardware = diagnostics.snapshot().hardware;
  assert.equal(hardware?.logicalCpuCount, 8);
  assert.equal(hardware?.deviceMemoryGiB, 4);
  assert.equal(hardware?.source, 'platform-adapter');
});


test('counter cardinality is bounded even when callers supply unique names', () => {
  const diagnostics = new MungilDiagnostics({ capacity: 16, maxCounters: 16 });
  for (let index = 0; index < 100; index += 1) diagnostics.increment('dynamic.' + index);
  const counters = diagnostics.snapshot().counters;
  assert.equal(Object.keys(counters).length, 16);
  assert.equal(counters['dynamic.0'], 1);
  assert.equal(counters['dynamic.16'], undefined);
});

test('field sanitization never invokes accessor properties', () => {
  const diagnostics = new MungilDiagnostics({ capacity: 16 });
  let getterCalls = 0;
  const fields = Object.defineProperty({}, 'credential', {
    enumerable: true,
    get() { getterCalls += 1; return 'must-not-be-read'; },
  });
  Object.defineProperty(fields, 'safeCount', { enumerable: true, value: 7 });
  diagnostics.record({
    severity: 'warning', category: 'security', code: 'SECURITY.ACCESSOR',
    message: 'accessor fixture', fields,
  });
  const event = diagnostics.snapshot().events[0];
  assert.equal(getterCalls, 0);
  assert.equal(event.fields.safeCount, 7);
  assert.equal('credential' in event.fields, false);
});
