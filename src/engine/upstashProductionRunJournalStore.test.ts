import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createProductionRunJournalStore,
  UpstashProductionRunJournalStore,
} from './upstashProductionRunJournalStore.ts';
import type { ProductionRunJournalEvent } from './productionRunJournal.ts';

const originalFetch = globalThis.fetch;
const token = '0123456789abcdef0123456789abcdef';

function createdEvent(runId = 'run_alpha'): ProductionRunJournalEvent {
  return {
    journalVersion: 1,
    runId,
    eventId: 'evt_create',
    sequence: 1,
    occurredAtMs: 100,
    type: 'run_created',
    taskIds: ['task_a'],
    maxAttempts: 2,
    graphFingerprint: 'graph_fingerprint_1',
  };
}

function store(overrides: Partial<ConstructorParameters<typeof UpstashProductionRunJournalStore>[0]> = {}) {
  return new UpstashProductionRunJournalStore({
    url: 'https://redis.example.com',
    token,
    ...overrides,
  });
}

test('rejects unsafe endpoint, credentials, token and resource settings', () => {
  assert.throws(() => store({ url: 'http://redis.example.com' }), /HTTPS/);
  assert.throws(() => store({ url: 'https://user:pass@redis.example.com' }), /HTTPS/);
  assert.throws(() => store({ token: 'short' }), /token is invalid/);
  assert.throws(() => store({ timeoutMs: 20_000 }), /timeoutMs/);
  assert.throws(() => store({ ttlSeconds: 10 }), /ttlSeconds/);
  assert.throws(() => store({ maxEvents: 9000 }), /maxEvents/);
  assert.throws(() => store({ maxEventBytes: 64 }), /maxEventBytes/);
});

test('uses an atomic sequence compare-and-append Redis stream script', async () => {
  let command: unknown[] = [];
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    command = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    return new Response(JSON.stringify({ result: [1, 1] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const result = await store().append(createdEvent(), null);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.status, 'appended');
      assert.equal(result.snapshot.lastSequence, 1);
    }
    assert.equal(command[0], 'EVAL');
    assert.equal(command[2], '1');
    assert.match(String(command[3]), /^mungil:run:[a-f0-9]{64}:events$/);
    assert.match(String(command[1]), /XREVRANGE/);
    assert.match(String(command[1]), /XADD/);
    assert.match(String(command[1]), /EXPIRE/);
    assert.match(String(command[1]), /expected ~= current/);
    assert.match(String(command[1]), /sequence <= current/);
    assert.equal(command[4], '0');
    assert.equal(command[5], '1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('returns the persisted canonical snapshot when a timed-out retry finds the exact event', async () => {
  const event = createdEvent();
  let calls = 0;
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    calls += 1;
    const command = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    if (calls === 1) {
      assert.equal(command[0], 'EVAL');
      return new Response(JSON.stringify({ result: [2, 1] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    assert.equal(command[0], 'XRANGE');
    return new Response(JSON.stringify({
      result: [['1-0', ['event', JSON.stringify(event)]]],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const result = await store().append(event, null);
    assert.equal(calls, 2, 'duplicate retries must reload the authoritative Redis history');
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.status, 'duplicate');
      assert.equal(result.snapshot.status, 'created');
      assert.equal(result.snapshot.lastSequence, 1);
      assert.equal(result.snapshot.tasks.task_a?.status, 'pending');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('recognizes a delayed exact retry after a later event and returns the latest replay snapshot', async () => {
  const retriedEvent = createdEvent();
  const laterEvent: ProductionRunJournalEvent = {
    journalVersion: 1,
    runId: 'run_alpha',
    eventId: 'evt_start_a',
    sequence: 2,
    occurredAtMs: 101,
    type: 'task_started',
    taskId: 'task_a',
    attempt: 1,
    idempotencyKey: 'idem_task_a',
  };
  let calls = 0;
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    calls += 1;
    const command = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    if (calls === 1) {
      assert.equal(command[0], 'EVAL');
      return new Response(JSON.stringify({ result: [2, 2] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    assert.equal(command[0], 'XRANGE');
    return new Response(JSON.stringify({
      result: [
        ['1-0', ['event', JSON.stringify(retriedEvent)]],
        ['2-0', ['event', JSON.stringify(laterEvent)]],
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  try {
    const result = await store().append(retriedEvent, null);
    assert.equal(calls, 2);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.status, 'duplicate');
      assert.equal(result.snapshot.lastSequence, 2);
      assert.equal(result.snapshot.status, 'running');
      assert.equal(result.snapshot.tasks.task_a?.status, 'running');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects stale concurrent workers and event-limit exhaustion without claiming commit', async () => {
  const responses = [[-1, 1], [-2, 8192]];
  globalThis.fetch = (async () => new Response(JSON.stringify({ result: responses.shift() }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })) as typeof fetch;
  try {
    const first = await store().append(createdEvent(), null);
    assert.deepEqual(first.ok ? null : [first.status, first.error], ['conflict', 'STALE_OR_CONFLICTING_SEQUENCE']);
    const second = await store().append(createdEvent(), null);
    assert.deepEqual(second.ok ? null : [second.status, second.error], ['limit', 'EVENT_LIMIT_EXCEEDED']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('validates event transitions and payload size before contacting Redis', async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ result: [1, 1] }), { status: 200 });
  }) as typeof fetch;
  try {
    const invalid = { ...createdEvent(), sequence: 2 };
    const result = await store().append(invalid, null);
    assert.equal(result.ok, false);
    assert.equal(calls, 0);
    const oversizedEvent = { ...createdEvent(), taskIds: Array.from({ length: 32 }, (_, index) => 'task_' + String(index).padStart(2, '0')) };
    const oversized = await store({ maxEventBytes: 256 }).append(oversizedEvent, null);
    assert.equal(oversized.ok, false);
    if (!oversized.ok) assert.equal(oversized.error, 'EVENT_TOO_LARGE');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('loads a bounded stream page and replays the canonical reducer', async () => {
  let calls = 0;
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    calls += 1;
    const command = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    assert.equal(command[0], 'XRANGE');
    return new Response(JSON.stringify({
      result: [[
        '1-0',
        ['event', JSON.stringify(createdEvent())],
      ]],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  try {
    const loaded = await store().load('run_alpha');
    assert.ok(loaded);
    assert.equal(loaded?.snapshot.status, 'created');
    assert.equal(loaded?.snapshot.lastSequence, 1);
    assert.equal(loaded?.events.length, 1);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('loads and replays multiple bounded Redis stream pages in sequence order', async () => {
  const taskIds = Array.from({ length: 16 }, (_, index) => 'task_' + String(index).padStart(2, '0'));
  const events: ProductionRunJournalEvent[] = [{
    journalVersion: 1,
    runId: 'run_alpha',
    eventId: 'evt_create',
    sequence: 1,
    occurredAtMs: 100,
    type: 'run_created',
    taskIds,
    maxAttempts: 2,
    graphFingerprint: 'graph_fingerprint_1',
  }];
  for (let index = 0; index < 16; index += 1) {
    events.push({
      journalVersion: 1,
      runId: 'run_alpha',
      eventId: 'evt_start_' + String(index).padStart(2, '0'),
      sequence: index + 2,
      occurredAtMs: 101 + index,
      type: 'task_started',
      taskId: taskIds[index]!,
      attempt: 1,
      idempotencyKey: 'idem_' + String(index).padStart(2, '0'),
    });
  }

  const commands: unknown[][] = [];
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    const command = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    commands.push(command);
    assert.equal(command[0], 'XRANGE');
    const page = commands.length === 1 ? events.slice(0, 16) : events.slice(16);
    return new Response(JSON.stringify({
      result: page.map((event) => [
        String(event.sequence) + '-0',
        ['event', JSON.stringify(event)],
      ]),
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  try {
    const loaded = await store().load('run_alpha');
    assert.ok(loaded);
    assert.equal(commands.length, 2);
    assert.equal(commands[0]?.[2], '-');
    assert.equal(commands[1]?.[2], '(16-0', 'the next page must exclude the previous page tail');
    assert.equal(loaded?.events.length, 17);
    assert.equal(loaded?.snapshot.lastSequence, 17);
    assert.equal(loaded?.snapshot.tasks.task_15?.status, 'running');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fails closed on malformed stream identity and Redis response errors', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({
    result: [['2-0', ['event', JSON.stringify(createdEvent())]]],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
  try {
    await assert.rejects(store().load('run_alpha'), /sequence is not contiguous/);
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = (async () => new Response('unavailable', { status: 503 })) as typeof fetch;
  try {
    await assert.rejects(store().load('run_alpha'), /HTTP 503/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('production factory fails closed for partial Redis credentials', () => {
  assert.equal(createProductionRunJournalStore({}), null);
  assert.throws(() => createProductionRunJournalStore({
    MUNGIL_REDIS_REST_URL: 'https://redis.example.com',
  } as NodeJS.ProcessEnv), /Both MUNGIL_REDIS_REST_URL/);
});
