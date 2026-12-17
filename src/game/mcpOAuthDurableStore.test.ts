import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  FailClosedMcpOAuthStore,
  InMemoryMcpOAuthStore,
  McpOAuthAuthorizationServer,
  McpOAuthStoreUnavailableError,
  UpstashMcpOAuthStore,
  createProductionMcpOAuthStore,
} from '../engine/mcpOAuthServer.ts';

interface StoredRedisEntry {
  value: string;
  expiresAtMs?: number;
}

type FaultMode =
  | { kind: 'none' }
  | { kind: 'http_status'; status: number }
  | { kind: 'invalid_json' }
  | { kind: 'redis_error'; message: string }
  | { kind: 'oversized_response' }
  | { kind: 'abort_timeout' }
  | { kind: 'network_drop' };

class SimulatedUpstashRedis {
  readonly kv = new Map<string, StoredRedisEntry>();
  nowMs: number;
  fault: FaultMode = { kind: 'none' };
  commandCount = 0;

  constructor(startMs = 1_800_000_000_000) {
    this.nowMs = startMs;
  }

  advanceTime(deltaMs: number): void {
    this.nowMs += deltaMs;
    this.sweepExpired();
  }

  private sweepExpired(): void {
    for (const [k, entry] of this.kv.entries()) {
      if (entry.expiresAtMs !== undefined && entry.expiresAtMs <= this.nowMs) {
        this.kv.delete(k);
      }
    }
  }

  private get(key: string): string | null {
    this.sweepExpired();
    return this.kv.get(key)?.value ?? null;
  }

  private set(key: string, value: string, pxMs?: number, nx = false): 'OK' | null {
    this.sweepExpired();
    if (nx && this.kv.has(key)) return null;
    this.kv.set(key, {
      value,
      ...(pxMs !== undefined ? { expiresAtMs: this.nowMs + pxMs } : {}),
    });
    return 'OK';
  }

  private del(key: string): number {
    return this.kv.delete(key) ? 1 : 0;
  }

  private exists(key: string): number {
    this.sweepExpired();
    return this.kv.has(key) ? 1 : 0;
  }

  private evalScript(script: string, keys: string[], args: string[]): unknown {
    // Dispatch accurately based on the canonical Lua scripts in UpstashMcpOAuthStore.
    if (script.includes('doc.createdAtMs = nowMs')) {
      const doc = JSON.parse(args[0]!) as Record<string, unknown>;
      const ttlMs = Number(args[1]);
      doc.createdAtMs = this.nowMs;
      doc.expiresAtMs = this.nowMs + ttlMs;
      const res = this.set(keys[0]!, JSON.stringify(doc), ttlMs, true);
      if (!res) return [-2];
      return [1, doc.createdAtMs, doc.expiresAtMs];
    }

    if (script.includes('doc.expiresAtMs = nowMs + ttlMs') && script.includes("'NX'")) {
      const ttlMs = Number(args[1]);
      if (!Number.isFinite(ttlMs) || ttlMs < 1000) return null;
      const doc = JSON.parse(args[0]!) as Record<string, unknown>;
      doc.expiresAtMs = this.nowMs + ttlMs;
      return this.set(keys[0]!, JSON.stringify(doc), ttlMs, true);
    }

    if (script.includes('record.nonceHash ~= ARGV[1]')) {
      const raw = this.get(keys[0]!);
      if (!raw) return [0];
      const rec = JSON.parse(raw) as { expiresAtMs?: number; nonceHash?: string };
      if (rec.expiresAtMs !== undefined && rec.expiresAtMs <= this.nowMs) {
        this.del(keys[0]!);
        return [0];
      }
      if (rec.nonceHash !== args[0]) return [0];
      this.del(keys[0]!);
      return [1, raw];
    }

    if (script.includes('maxClients') && script.includes('client.createdAtMs = nowMs')) {
      const clientId = args[0]!;
      const client = JSON.parse(args[1]!) as Record<string, unknown>;
      const maxClients = Number(args[2] ?? 256);
      const prefix = args[3]!;
      client.createdAtMs = this.nowMs;
      client.rotatedAtMs = this.nowMs;
      const idxRaw = this.get(keys[0]!);
      let idx: string[] = idxRaw ? (JSON.parse(idxRaw) as string[]) : [];
      idx = idx.filter((x) => x !== clientId);
      while (idx.length >= maxClients) {
        const evicted = idx.shift();
        if (evicted) this.del(prefix + evicted);
      }
      idx.push(clientId);
      this.set(keys[0]!, JSON.stringify(idx));
      this.set(keys[1]!, JSON.stringify(client));
      return [1, this.nowMs];
    }

    if (script.includes('local raw = redis.call(\'GET\', KEYS[1])\nif not raw then return {nowMs, \'\'}')) {
      const raw = this.get(keys[0]!);
      return raw ? [this.nowMs, raw] : [this.nowMs, ''];
    }

    if (script.includes('client.isPublic == true')) {
      const raw = this.get(keys[0]!);
      if (!raw) return [-1, 'client_not_found'];
      const client = JSON.parse(raw) as Record<string, unknown>;
      if (client.isPublic === true) return [-3, 'public_client_has_no_secret'];
      const graceMs = Number(args[0] ?? 0);
      if (graceMs > 0 && typeof client.secretHash === 'string' && typeof client.secretSalt === 'string') {
        client.previousSecretHash = `${client.secretSalt}:${client.secretHash}`;
        client.previousSecretExpiresAtMs = this.nowMs + graceMs;
      } else {
        delete client.previousSecretHash;
        delete client.previousSecretExpiresAtMs;
      }
      client.secretSalt = args[1];
      client.secretHash = args[2];
      client.rotatedAtMs = this.nowMs;
      this.set(keys[0]!, JSON.stringify(client));
      return [1, this.nowMs];
    }

    if (script.includes('local expMs = nowMs + ttlMs')) {
      const doc = JSON.parse(args[0]!) as Record<string, unknown>;
      const ttlMs = Number(args[1]);
      const expMs = this.nowMs + ttlMs;
      doc.expiresAtMs = expMs;
      const res = this.set(keys[0]!, JSON.stringify(doc), ttlMs, true);
      if (!res) return [-2];
      return [1, expMs];
    }

    if (script.includes('record.codeChallenge ~= ARGV[3]')) {
      const raw = this.get(keys[0]!);
      if (!raw) return [-1, 'not_found'];
      const rec = JSON.parse(raw) as Record<string, unknown>;
      const refreshTtlMs = Number(args[3]);
      const revokedFamilyKey = String(rec.revokedFamilyKey);
      if (rec.consumed === true) {
        this.set(revokedFamilyKey, String(this.nowMs + refreshTtlMs), refreshTtlMs);
        this.del(keys[0]!);
        return [-2, 'replayed', String(rec.tokenFamilyId ?? '')];
      }
      if (this.exists(revokedFamilyKey) === 1) {
        this.del(keys[0]!);
        return [-3, 'family_revoked', String(rec.tokenFamilyId ?? '')];
      }
      if (Number(rec.expiresAtMs) <= this.nowMs) {
        this.del(keys[0]!);
        return [-4, 'expired'];
      }
      if (rec.clientId !== args[0] || rec.redirectUriHash !== args[1]) {
        return [-5, 'client_or_redirect_mismatch'];
      }
      if (rec.codeChallenge !== args[2]) {
        return [-6, 'pkce_mismatch'];
      }
      rec.consumed = true;
      const remTtl = Math.max(1000, Math.floor(Number(rec.expiresAtMs) - this.nowMs));
      this.set(keys[0]!, JSON.stringify(rec), remTtl);

      const refreshRecord = {
        tokenHash: args[4],
        clientId: rec.clientId,
        tokenFamilyId: rec.tokenFamilyId,
        revokedFamilyKey,
        scope: rec.scope,
        resource: rec.resource,
        expiresAtMs: this.nowMs + refreshTtlMs,
        consumed: false,
        subjectEnvelope: rec.subjectEnvelope,
      };
      const setRes = this.set(keys[1]!, JSON.stringify(refreshRecord), refreshTtlMs, true);
      if (!setRes) return [-9, 'refresh_collision'];

      return [
        1,
        JSON.stringify({
          clientId: rec.clientId,
          tokenFamilyId: rec.tokenFamilyId,
          scope: rec.scope,
          resource: rec.resource,
          subjectEnvelope: rec.subjectEnvelope,
        }),
        this.nowMs,
      ];
    }

    if (script.includes('local reqScope = ARGV[2]')) {
      const raw = this.get(keys[0]!);
      if (!raw) return [-1, 'not_found'];
      const rec = JSON.parse(raw) as Record<string, unknown>;
      const refreshTtlMs = Number(args[2]);
      const revokedFamilyKey = String(rec.revokedFamilyKey);
      if (rec.consumed === true || this.exists(revokedFamilyKey) === 1) {
        this.set(revokedFamilyKey, String(this.nowMs + refreshTtlMs), refreshTtlMs);
        this.del(keys[0]!);
        return [-2, 'replayed_or_revoked', String(rec.tokenFamilyId ?? '')];
      }
      if (Number(rec.expiresAtMs) <= this.nowMs) {
        this.del(keys[0]!);
        return [-4, 'expired'];
      }
      if (rec.clientId !== args[0]) return [-5, 'client_mismatch'];

      let effectiveScope = String(rec.scope ?? '');
      const reqScope = args[1] ?? '';
      if (reqScope !== '') {
        const granted = new Set(effectiveScope.split(/\s+/).filter(Boolean));
        const requested = reqScope.split(/\s+/).filter(Boolean);
        const seen = new Set<string>();
        const chosen: string[] = [];
        for (const s of requested) {
          if (!granted.has(s)) return [-6, 'invalid_scope'];
          if (!seen.has(s)) {
            seen.add(s);
            chosen.push(s);
          }
        }
        if (chosen.length === 0) return [-6, 'invalid_scope'];
        effectiveScope = chosen.join(' ');
      }

      rec.consumed = true;
      const remTtl = Math.max(1000, Math.floor(Number(rec.expiresAtMs) - this.nowMs));
      this.set(keys[0]!, JSON.stringify(rec), remTtl);

      const nextRecord = {
        tokenHash: args[3],
        clientId: rec.clientId,
        tokenFamilyId: rec.tokenFamilyId,
        revokedFamilyKey,
        scope: effectiveScope,
        resource: rec.resource,
        expiresAtMs: this.nowMs + refreshTtlMs,
        consumed: false,
        subjectEnvelope: rec.subjectEnvelope,
      };
      const setRes = this.set(keys[1]!, JSON.stringify(nextRecord), refreshTtlMs, true);
      if (!setRes) return [-9, 'refresh_collision'];

      return [
        1,
        JSON.stringify({
          clientId: rec.clientId,
          tokenFamilyId: rec.tokenFamilyId,
          scope: effectiveScope,
          resource: rec.resource,
          subjectEnvelope: rec.subjectEnvelope,
        }),
        this.nowMs,
      ];
    }

    if (script.includes('if record.consumed == true or redis.call(\'EXISTS\', record.revokedFamilyKey) == 1 then\n  return {0}')) {
      const raw = this.get(keys[0]!);
      if (!raw) return [0];
      const rec = JSON.parse(raw) as Record<string, unknown>;
      if (rec.consumed === true || this.exists(String(rec.revokedFamilyKey)) === 1) return [0];
      if (Number(rec.expiresAtMs) <= this.nowMs) {
        this.del(keys[0]!);
        return [0];
      }
      return [1, raw];
    }

    if (script.includes('record.revokedFamilyKey') && script.includes("redis.call('DEL', KEYS[1])\nreturn {1}")) {
      const raw = this.get(keys[0]!);
      if (!raw) return [0];
      const rec = JSON.parse(raw) as Record<string, unknown>;
      const ttlMs = Number(args[0]);
      if (typeof rec.revokedFamilyKey === 'string' && rec.revokedFamilyKey) {
        this.set(rec.revokedFamilyKey, String(this.nowMs + ttlMs), ttlMs);
      }
      this.del(keys[0]!);
      return [1];
    }

    if (script.includes('doc.createdAtMs = nowMs')) {
      const doc = JSON.parse(args[0]!) as Record<string, unknown>;
      const ttlMs = Number(args[1]);
      doc.createdAtMs = this.nowMs;
      doc.expiresAtMs = this.nowMs + ttlMs;
      const res = this.set(keys[0]!, JSON.stringify(doc), ttlMs, true);
      if (!res) return [-2];
      return [1, doc.createdAtMs, doc.expiresAtMs];
    }

    if (script.includes("if not tonumber(doc.expiresAtMs) or tonumber(doc.expiresAtMs) <= nowMs then\n  redis.call('DEL', KEYS[1])\n  return {0}")) {
      const raw = this.get(keys[0]!);
      if (!raw) return [0];
      const doc = JSON.parse(raw) as Record<string, unknown>;
      if (Number(doc.expiresAtMs) <= this.nowMs) {
        this.del(keys[0]!);
        return [0];
      }
      return [1, raw];
    }

    if (script.includes('doc.linkedFamilies = fams')) {
      const famHash = args[0]!;
      const revokeTtlMs = Number(args[1]);
      const raw = this.get(keys[0]!);
      if (!raw) {
        this.set(keys[1]!, String(this.nowMs + revokeTtlMs), revokeTtlMs);
        return [0];
      }
      const doc = JSON.parse(raw) as { expiresAtMs?: number; linkedFamilies?: string[] };
      if (!doc.expiresAtMs || doc.expiresAtMs <= this.nowMs) {
        this.del(keys[0]!);
        this.set(keys[1]!, String(this.nowMs + revokeTtlMs), revokeTtlMs);
        return [0];
      }
      const fams = Array.isArray(doc.linkedFamilies) ? doc.linkedFamilies : [];
      if (!fams.includes(famHash) && fams.length < 32) {
        fams.push(famHash);
        doc.linkedFamilies = fams;
        const remTtl = Math.max(1000, Math.floor(doc.expiresAtMs - this.nowMs));
        this.set(keys[0]!, JSON.stringify(doc), remTtl);
      }
      return [1];
    }

    if (script.includes('for _, famHash in ipairs(doc.linkedFamilies)')) {
      const raw = this.get(keys[0]!);
      if (!raw) return [0];
      const doc = JSON.parse(raw) as { linkedFamilies?: unknown[] };
      const prefix = args[0]!;
      const ttlMs = Number(args[1] ?? 604_800_000);
      if (Array.isArray(doc.linkedFamilies)) {
        for (const fh of doc.linkedFamilies) {
          if (typeof fh === 'string' && fh) {
            this.set(prefix + fh, String(this.nowMs + ttlMs), ttlMs);
          }
        }
      }
      this.del(keys[0]!);
      return [1];
    }

    if (script.includes("redis.call('SET', KEYS[1], string.format('%.0f', nowMs + ttlMs)")) {
      const ttlMs = Number(args[0]);
      this.set(keys[0]!, String(this.nowMs + ttlMs), ttlMs);
      return [1];
    }

    if (script.includes('jtiVal') && script.includes('famVal')) {
      const jtiVal = this.get(keys[0]!);
      if (jtiVal && Number(jtiVal) > this.nowMs) return [1, this.nowMs];
      if (args[0] === '1') {
        const famVal = this.get(keys[1]!);
        if (famVal && Number(famVal) > this.nowMs) return [1, this.nowMs];
      }
      return [0, this.nowMs];
    }

    if (script.includes('ring.activeKid = candidate.kid')) {
      const candidate = JSON.parse(args[0]!) as Record<string, unknown>;
      const graceMs = Number(args[1] ?? 0);
      const maxKeys = Number(args[2] ?? 4);
      const raw = this.get(keys[0]!);
      if (!raw) {
        candidate.createdAtMs = this.nowMs;
        const initRing = { v: 1, activeKid: candidate.kid, keys: [candidate] };
        const encoded = JSON.stringify(initRing);
        this.set(keys[0]!, encoded);
        return [1, encoded, this.nowMs];
      }
      const ring = JSON.parse(raw) as { v: number; activeKid: string; keys: Array<Record<string, unknown>> };
      let pruned = false;
      const kept = ring.keys.filter((k) => {
        if (k.kid === ring.activeKid) return true;
        if (k.expiresAtMs === undefined || k.expiresAtMs === null || Number(k.expiresAtMs) > this.nowMs) return true;
        pruned = true;
        return false;
      });
      if (kept.length >= maxKeys) {
        if (pruned) {
          ring.keys = kept;
          this.set(keys[0]!, JSON.stringify(ring));
        }
        return [-1, 'Signing-key rotation is temporarily unavailable: retained key limit reached.'];
      }
      for (const k of kept) {
        if (k.kid === ring.activeKid) {
          k.retiredAtMs = this.nowMs;
          k.expiresAtMs = graceMs > 0 ? this.nowMs + graceMs : this.nowMs;
        }
      }
      candidate.createdAtMs = this.nowMs;
      kept.push(candidate);
      const finalKeys = kept.filter(
        (k) => k.kid === candidate.kid || k.expiresAtMs === undefined || k.expiresAtMs === null || Number(k.expiresAtMs) > this.nowMs,
      );
      ring.activeKid = String(candidate.kid);
      ring.keys = finalKeys;
      const encoded = JSON.stringify(ring);
      this.set(keys[0]!, encoded);
      return [1, encoded, this.nowMs];
    }

    if (script.includes('local newRing = { v = 1, activeKid = candidate.kid, keys = { candidate } }')) {
      const raw = this.get(keys[0]!);
      if (raw) {
        const ring = JSON.parse(raw) as { v: number; activeKid: string; keys: Array<Record<string, unknown>> };
        let changed = false;
        const kept = ring.keys.filter((k) => {
          if (k.kid === ring.activeKid) return true;
          if (k.expiresAtMs === undefined || k.expiresAtMs === null || Number(k.expiresAtMs) > this.nowMs) return true;
          changed = true;
          return false;
        });
        if (changed) {
          ring.keys = kept;
          const updated = JSON.stringify(ring);
          this.set(keys[0]!, updated);
          return [1, updated, this.nowMs];
        }
        return [1, raw, this.nowMs];
      }
      const candidate = JSON.parse(args[0]!) as Record<string, unknown>;
      candidate.createdAtMs = this.nowMs;
      const ring = { v: 1, activeKid: candidate.kid, keys: [candidate] };
      const encoded = JSON.stringify(ring);
      this.set(keys[0]!, encoded, undefined, true);
      return [1, encoded, this.nowMs];
    }

    if (script.includes('redis.call(\'SET\', KEYS[1], cjson.encode(doc), \'PX\', tostring(ttlMs))')) {
      const doc = JSON.parse(args[0]!) as Record<string, unknown>;
      const ttlMs = Number(args[1]);
      doc.expiresAtMs = this.nowMs + ttlMs;
      this.set(keys[0]!, JSON.stringify(doc), ttlMs);
      return [1];
    }

    throw new Error(`Unhandled Lua script in simulator: ${script.slice(0, 120)}`);
  }

  createFetch(): typeof fetch {
    return async (_input, init) => {
      this.commandCount += 1;
      if (this.fault.kind === 'http_status') {
        return new Response(JSON.stringify({ error: 'internal fault' }), { status: this.fault.status });
      }
      if (this.fault.kind === 'invalid_json') {
        return new Response('{broken json', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (this.fault.kind === 'redis_error') {
        return new Response(JSON.stringify({ error: this.fault.message }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (this.fault.kind === 'oversized_response') {
        const big = 'x'.repeat(200 * 1024);
        return new Response(JSON.stringify({ result: big }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Content-Length': String(big.length + 16) },
        });
      }
      if (this.fault.kind === 'abort_timeout') {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      }
      if (this.fault.kind === 'network_drop') {
        throw new TypeError('fetch failed');
      }

      const cmd = JSON.parse(String(init?.body ?? '[]')) as unknown[];
      if (cmd[0] === 'PING') {
        return new Response(JSON.stringify({ result: 'PONG' }), { status: 200 });
      }
      if (cmd[0] === 'EVAL') {
        const script = String(cmd[1]);
        const numKeys = Number(cmd[2]);
        const keys = cmd.slice(3, 3 + numKeys).map(String);
        const args = cmd.slice(3 + numKeys).map(String);
        const result = this.evalScript(script, keys, args);
        return new Response(JSON.stringify({ result }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'Unsupported command' }), { status: 400 });
    };
  }
}

const TEST_ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const ALT_ENC_KEY = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

function makeStore(redis: SimulatedUpstashRedis, encryptionKey = TEST_ENC_KEY): UpstashMcpOAuthStore {
  return new UpstashMcpOAuthStore({
    url: 'https://redis.upstash.test',
    token: 'upstash-test-token-value-123456',
    encryptionKey,
    fetchImpl: redis.createFetch(),
  });
}

function makePkce(verifier: string) {
  return {
    verifier,
    challenge: crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url'),
  };
}

test('Concurrency: 25 concurrent auth-code exchanges & 20 concurrent refresh rotations allow exactly 1 winner and replay revokes entire family across replicas', async () => {
  const redis = new SimulatedUpstashRedis();
  const replicaA = new McpOAuthAuthorizationServer(makeStore(redis));
  const replicaB = new McpOAuthAuthorizationServer(makeStore(redis));
  const issuer = 'https://studio.example.com';

  const reg = await replicaA.registerClient({
    clientName: 'Concurrency Client',
    redirectUris: ['https://app.example.com/cb'],
    tokenEndpointAuthMethod: 'client_secret_post',
    scope: 'openid mcp:tools',
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  const pkce = makePkce('concurrency_verifier_at_least_43_chars_long_abcdef');
  const authReq = await replicaA.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: reg.client.client_id,
      redirectUri: 'https://app.example.com/cb',
      codeChallenge: pkce.challenge,
      codeChallengeMethod: 'S256',
      state: 'conc_state_123456',
      scope: 'openid mcp:tools',
    },
    issuer,
  );
  assert.equal(authReq.ok, true);
  if (!authReq.ok) return;

  const code = await replicaA.issueAuthorizationCode(
    authReq.auth,
    {
      sub: 'google:conc-user',
      email: 'alice@example.com',
      emailVerified: true,
      name: 'Alice Conc',
      provider: 'google-oidc',
      authenticatedAtMs: redis.nowMs,
    },
    issuer,
  );

  // Confirm raw secret/PII confidentiality in Redis before exchange
  for (const [k, entry] of redis.kv.entries()) {
    assert.equal(k.includes(code), false);
    assert.equal(entry.value.includes('alice@example.com'), false, 'user email must be encrypted in Redis');
    assert.equal(entry.value.includes('Alice Conc'), false, 'user name must be encrypted in Redis');
    assert.equal(entry.value.includes('PRIVATE KEY'), false);
  }

  // Launch 25 parallel exchanges across Replica A and Replica B
  const attempts = await Promise.all(
    Array.from({ length: 25 }, (_, i) =>
      (i % 2 === 0 ? replicaA : replicaB).exchangeAuthorizationCode({
        code,
        clientId: reg.client.client_id,
        clientSecret: reg.client.client_secret,
        redirectUri: 'https://app.example.com/cb',
        codeVerifier: pkce.verifier,
        issuer,
      }),
    ),
  );
  const winners = attempts.filter((r) => r.ok);
  assert.equal(winners.length, 1, 'exactly 1 concurrent auth-code exchange must succeed');
  const winner = winners[0]!;
  if (!winner.ok) return;

  // Because concurrent losing attempts hit record.consumed === true, the token family was immediately revoked!
  const verifiedOnB = await replicaB.verifyAccessToken(winner.tokens.access_token, { expectedIssuer: issuer });
  assert.equal(verifiedOnB.ok, false, 'replay/race losers on consumed auth code must revoke token family immediately');

  // Test clean 20-way concurrent refresh token rotation on a fresh non-raced code
  const code2 = await replicaA.issueAuthorizationCode(
    authReq.auth,
    {
      sub: 'google:conc-user-2',
      email: 'bob@example.com',
      emailVerified: true,
      name: 'Bob Refresh',
      provider: 'google-oidc',
      authenticatedAtMs: redis.nowMs,
    },
    issuer,
  );
  const initialTokens = await replicaA.exchangeAuthorizationCode({
    code: code2,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    redirectUri: 'https://app.example.com/cb',
    codeVerifier: pkce.verifier,
    issuer,
  });
  assert.equal(initialTokens.ok, true);
  if (!initialTokens.ok) return;

  // Single legitimate refresh on Replica B produces rt2; old rt1 must NOT be reusable anywhere
  const rotated1 = await replicaB.refreshAccessToken({
    refreshToken: initialTokens.tokens.refresh_token,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    issuer,
  });
  assert.equal(rotated1.ok, true);
  if (!rotated1.ok) return;

  // Now race rt2 across 20 concurrent calls on both replicas
  const refreshRace = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      (i % 2 === 0 ? replicaA : replicaB).refreshAccessToken({
        refreshToken: rotated1.tokens.refresh_token,
        clientId: reg.client.client_id,
        clientSecret: reg.client.client_secret,
        issuer,
      }),
    ),
  );
  const refreshWinners = refreshRace.filter((r) => r.ok);
  assert.equal(refreshWinners.length, 1, 'exactly 1 concurrent refresh rotation may win');
  if (refreshWinners[0]?.ok) {
    // Losers hit consumed rt2 and atomically revoked the family across Redis
    const childCheck = await replicaA.verifyAccessToken(refreshWinners[0].tokens.access_token, { expectedIssuer: issuer });
    assert.equal(childCheck.ok, false, 'family must be revoked when concurrent refresh replay hits consumed token');
  }
});

test('Concurrency: 20 concurrent cold-boot signing key inits converge and key rotation works across replicas without evicting unexpired keys', async () => {
  const redis = new SimulatedUpstashRedis();
  const replicas = Array.from({ length: 20 }, () => new McpOAuthAuthorizationServer(makeStore(redis)));

  const initialKeys = await Promise.all(replicas.map((r) => r.getActiveSigningKey()));
  const uniqueKids = new Set(initialKeys.map((k) => k.kid));
  assert.equal(uniqueKids.size, 1, 'all cold-boot replicas must converge on the same canonical ES256 kid');

  // Verify no plaintext private key is stored anywhere in Redis
  const rawRing = redis.kv.get('mungil:oauth:v1:signing-keys')?.value ?? '';
  assert.equal(rawRing.includes('PRIVATE KEY'), false);
  assert.equal(rawRing.includes('"d":'), false);

  const replicaA = replicas[0]!;
  const replicaB = replicas[1]!;
  const issuer = 'https://studio.example.com';

  const reg = await replicaA.registerClient({
    redirectUris: ['https://app.example.com/cb'],
    tokenEndpointAuthMethod: 'none',
    scope: 'openid mcp:tools',
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  const pkce = makePkce('key_rotation_verifier_at_least_43_chars_long_12345');
  const auth = await replicaA.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: reg.client.client_id,
      redirectUri: 'https://app.example.com/cb',
      codeChallenge: pkce.challenge,
      codeChallengeMethod: 'S256',
      state: 'keyrot_state_123',
      scope: 'openid mcp:tools',
    },
    issuer,
  );
  assert.equal(auth.ok, true);
  if (!auth.ok) return;

  const codeOld = await replicaA.issueAuthorizationCode(
    auth.auth,
    { sub: 'google:k1', email: 'k1@example.com', emailVerified: true, name: 'K1', provider: 'google-oidc', authenticatedAtMs: redis.nowMs },
    issuer,
  );
  const tokOld = await replicaA.exchangeAuthorizationCode({
    code: codeOld,
    clientId: reg.client.client_id,
    redirectUri: 'https://app.example.com/cb',
    codeVerifier: pkce.verifier,
    issuer,
  });
  assert.equal(tokOld.ok, true);
  if (!tokOld.ok) return;

  // Populate Replica B's public key cache with kid1 first
  assert.equal((await replicaB.verifyAccessToken(tokOld.tokens.access_token, { expectedIssuer: issuer })).ok, true);

  // Rotate signing key on Replica A with 60s grace window
  const rotated = await replicaA.rotateSigningKeys(60_000);
  assert.equal(rotated.retainedKids.length, 2);

  // Issue new token using Replica A's rotated active key kid2
  const codeNew = await replicaB.issueAuthorizationCode(
    auth.auth,
    { sub: 'google:k2', email: 'k2@example.com', emailVerified: true, name: 'K2', provider: 'google-oidc', authenticatedAtMs: redis.nowMs },
    issuer,
  );
  const tokNew = await replicaB.exchangeAuthorizationCode({
    code: codeNew,
    clientId: reg.client.client_id,
    redirectUri: 'https://app.example.com/cb',
    codeVerifier: pkce.verifier,
    issuer,
  });
  assert.equal(tokNew.ok, true);
  if (!tokNew.ok) return;

  // Replica B verifies BOTH the old retired token and the newly signed token immediately during grace window
  assert.equal((await replicaB.verifyAccessToken(tokOld.tokens.access_token, { expectedIssuer: issuer })).ok, true);
  assert.equal((await replicaB.verifyAccessToken(tokNew.tokens.access_token, { expectedIssuer: issuer })).ok, true);

  // Cross-replica JTI revocation on Replica A immediately blocks Replica B despite local key cache
  assert.equal(await replicaA.revokeToken(tokNew.tokens.access_token), true);
  assert.equal(
    (await replicaB.verifyAccessToken(tokNew.tokens.access_token, { expectedIssuer: issuer })).ok,
    false,
    'revoking JTI on Replica A must immediately block Replica B',
  );

  // Advance Redis server time past the 60s grace window -> kid1 expires & can no longer validate old tokens
  redis.advanceTime(65_000);
  assert.equal(
    (await replicaB.verifyAccessToken(tokOld.tokens.access_token, { expectedIssuer: issuer })).ok,
    false,
    'expired retired key must fail once Redis server time passes grace window',
  );
});

test('Concurrency & Logout Atomicity: concurrent deleteSession vs refreshAccessToken and linkFamilyToSession leaves zero surviving tokens', async () => {
  const redis = new SimulatedUpstashRedis();
  const replicaA = new McpOAuthAuthorizationServer(makeStore(redis));
  const replicaB = new McpOAuthAuthorizationServer(makeStore(redis));
  const issuer = 'https://studio.example.com';

  const reg = await replicaA.registerClient({
    redirectUris: ['https://app.example.com/cb'],
    tokenEndpointAuthMethod: 'none',
    scope: 'openid mcp:tools',
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  const session = await replicaA.createSession({
    sub: 'google:logout-race',
    email: 'race@example.com',
    emailVerified: true,
    name: 'Race User',
    provider: 'google-oidc',
    authenticatedAtMs: redis.nowMs,
  });

  const pkce = makePkce('logout_race_verifier_at_least_43_characters_12345');
  const auth = await replicaA.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: reg.client.client_id,
      redirectUri: 'https://app.example.com/cb',
      codeChallenge: pkce.challenge,
      codeChallengeMethod: 'S256',
      state: 'race_state_12345',
      scope: 'openid mcp:tools',
    },
    issuer,
  );
  assert.equal(auth.ok, true);
  if (!auth.ok) return;

  const code = await replicaA.issueAuthorizationCode(auth.auth, session.user, issuer, {
    sessionId: session.sessionId,
  });
  const tokens = await replicaA.exchangeAuthorizationCode({
    code,
    clientId: reg.client.client_id,
    redirectUri: 'https://app.example.com/cb',
    codeVerifier: pkce.verifier,
    issuer,
  });
  assert.equal(tokens.ok, true);
  if (!tokens.ok) return;

  // Race logout on Replica A against refreshAccessToken + second code linking on Replica B
  const [, refreshRes] = await Promise.all([
    replicaA.deleteSession(session.sessionId),
    replicaB.refreshAccessToken({
      refreshToken: tokens.tokens.refresh_token,
      clientId: reg.client.client_id,
      issuer,
    }),
    replicaB.linkFamilyToSession(session.sessionId, 'fam_late_arrival_123456'),
  ]);

  assert.equal(await replicaB.getSession(session.sessionId), null, 'session must be deleted');
  // Original access token must be rejected across replicas after logout
  assert.equal((await replicaB.verifyAccessToken(tokens.tokens.access_token, { expectedIssuer: issuer })).ok, false);
  // Even if refresh ran just before deleteSession in the event loop, the newly minted access token belongs to the revoked family and MUST be rejected!
  if (refreshRes.ok) {
    assert.equal(
      (await replicaA.verifyAccessToken(refreshRes.tokens.access_token, { expectedIssuer: issuer })).ok,
      false,
      'no access token rotated concurrently during logout may survive',
    );
    const secondRefresh = await replicaB.refreshAccessToken({
      refreshToken: refreshRes.tokens.refresh_token,
      clientId: reg.client.client_id,
      issuer,
    });
    assert.equal(secondRefresh.ok, false, 'no refresh token rotated concurrently during logout may survive');
  }
  // And any family linked after deleteSession deleted the session must be fail-closed revoked!
  assert.equal(await makeStore(redis).isRevoked('jti_any', 'fam_late_arrival_123456'), true);
});

test('Process restart & isolation: new server instances recover clients, sessions, refresh tokens, signing keys, and revocations; InMemory stores never leak globally', async () => {
  const redis = new SimulatedUpstashRedis();
  const issuer = 'https://studio.example.com';

  // Process #1
  const proc1 = new McpOAuthAuthorizationServer(makeStore(redis));
  const reg = await proc1.registerClient({
    clientName: 'Restart Client',
    redirectUris: ['https://app.example.com/cb'],
    tokenEndpointAuthMethod: 'client_secret_post',
    scope: 'openid mcp:tools',
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  const session = await proc1.createSession({
    sub: 'google:restart-user',
    email: 'restart@example.com',
    emailVerified: true,
    name: 'Restart User',
    provider: 'google-oidc',
    authenticatedAtMs: redis.nowMs,
  });

  const pkce = makePkce('restart_pkce_verifier_at_least_43_characters_123456');
  const auth = await proc1.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: reg.client.client_id,
      redirectUri: 'https://app.example.com/cb',
      codeChallenge: pkce.challenge,
      codeChallengeMethod: 'S256',
      state: 'restart_state_123',
      scope: 'openid mcp:tools',
    },
    issuer,
  );
  assert.equal(auth.ok, true);
  if (!auth.ok) return;

  const code = await proc1.issueAuthorizationCode(auth.auth, session.user, issuer, { sessionId: session.sessionId });
  const tok1 = await proc1.exchangeAuthorizationCode({
    code,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    redirectUri: 'https://app.example.com/cb',
    codeVerifier: pkce.verifier,
    issuer,
  });
  assert.equal(tok1.ok, true);
  if (!tok1.ok) return;
  const kidBeforeRestart = (await proc1.getActiveSigningKey()).kid;

  // Simulate process restart: completely fresh UpstashMcpOAuthStore + McpOAuthAuthorizationServer
  const proc2 = new McpOAuthAuthorizationServer(makeStore(redis));
  assert.equal((await proc2.getActiveSigningKey()).kid, kidBeforeRestart);
  assert.equal((await proc2.getClient(reg.client.client_id))?.clientName, 'Restart Client');
  assert.equal((await proc2.getSession(session.sessionId))?.user.sub, 'google:restart-user');
  assert.equal((await proc2.verifyAccessToken(tok1.tokens.access_token, { expectedIssuer: issuer })).ok, true);

  // Introspect & refresh work after restart
  const intro = await proc2.introspectToken(tok1.tokens.refresh_token, issuer);
  assert.equal(intro.active, true);
  assert.equal(intro.token_type, 'refresh_token');

  const tok2 = await proc2.refreshAccessToken({
    refreshToken: tok1.tokens.refresh_token,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    issuer,
  });
  assert.equal(tok2.ok, true);
  if (!tok2.ok) return;

  // Process #3 after logout revokes across restarts
  await proc2.deleteSession(session.sessionId);
  const proc3 = new McpOAuthAuthorizationServer(makeStore(redis));
  assert.equal(await proc3.getSession(session.sessionId), null);
  assert.equal((await proc3.verifyAccessToken(tok2.tokens.access_token, { expectedIssuer: issuer })).ok, false);

  // Verify InMemoryMcpOAuthStore is strictly per-instance (no globalThis fallback/leakage)
  const mem1 = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore());
  const mem2 = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore());
  const memClient = await mem1.registerClient({ redirectUris: ['https://isolated.example/cb'] });
  assert.equal(memClient.ok, true);
  if (memClient.ok) {
    assert.equal(await mem2.getClient(memClient.client.client_id), null);
  }
});

test('Redis failures, invalid config, ciphertext tampering, plaintext key rejection, and TTL server expiry fail closed', async () => {
  // 1. Validate UpstashMcpOAuthStore constructor bounds
  assert.throws(
    () => new UpstashMcpOAuthStore({ url: 'http://insecure.example.com', token: 'a'.repeat(32), encryptionKey: TEST_ENC_KEY }),
    /HTTPS/,
  );
  assert.throws(
    () => new UpstashMcpOAuthStore({ url: 'https://user:pass@redis.example.com', token: 'a'.repeat(32), encryptionKey: TEST_ENC_KEY }),
    /credentials/,
  );
  assert.throws(
    () => new UpstashMcpOAuthStore({ url: 'https://redis.example.com', token: 'short', encryptionKey: TEST_ENC_KEY }),
    /token/,
  );
  assert.throws(
    () => new UpstashMcpOAuthStore({ url: 'https://redis.example.com', token: 'a'.repeat(32), encryptionKey: 'not-32-bytes' }),
    /32 bytes/,
  );

  // 2. Partial/missing production environment configuration fails closed
  assert.throws(
    () =>
      createProductionMcpOAuthStore({
        NODE_ENV: 'production',
        MUNGIL_REDIS_REST_URL: 'https://redis.example.com',
        MUNGIL_REDIS_REST_TOKEN: 'a'.repeat(32),
      }),
    /MUNGIL_OAUTH_ENCRYPTION_KEY/,
  );
  assert.throws(
    () =>
      createProductionMcpOAuthStore({
        NODE_ENV: 'production',
        GOOGLE_CLIENT_ID: 'cid',
        GOOGLE_CLIENT_SECRET: 'csec',
      }),
    /MUNGIL_REDIS_REST_URL/,
  );
  const fcStore = createProductionMcpOAuthStore(
    { NODE_ENV: 'production' },
    { allowFailClosedInProduction: true },
  );
  assert.ok(fcStore instanceof FailClosedMcpOAuthStore);
  assert.equal(await fcStore.ping(), false);
  await assert.rejects(() => fcStore.ensureSigningKeyRing(), McpOAuthStoreUnavailableError);

  // 3. Redis runtime outages fail closed with McpOAuthStoreUnavailableError
  const redis = new SimulatedUpstashRedis();
  const store = makeStore(redis);
  const server = new McpOAuthAuthorizationServer(store);
  await server.getActiveSigningKey();

  const faultModes: FaultMode[] = [
    { kind: 'http_status', status: 503 },
    { kind: 'invalid_json' },
    { kind: 'redis_error', message: 'WRONGTYPE Operation against a key holding the wrong kind of value' },
    { kind: 'oversized_response' },
    { kind: 'abort_timeout' },
    { kind: 'network_drop' },
  ];
  for (const fault of faultModes) {
    redis.fault = fault;
    assert.equal(await server.pingStore(), false);
    await assert.rejects(
      () => server.registerClient({ redirectUris: ['https://app.example.com/cb'] }),
      (err: unknown) => err instanceof McpOAuthStoreUnavailableError && !/WRONGTYPE|redis\.upstash\.test/i.test(err.message),
    );
  }
  redis.fault = { kind: 'none' };

  // 4. Plaintext private key rejection & ciphertext tampering / wrong key rejection
  const wrongKeyServer = new McpOAuthAuthorizationServer(makeStore(redis, ALT_ENC_KEY));
  await assert.rejects(() => wrongKeyServer.getActiveSigningKey(), McpOAuthStoreUnavailableError);

  const ringEntry = redis.kv.get('mungil:oauth:v1:signing-keys')!;
  const originalRing = JSON.parse(ringEntry.value) as { v: number; activeKid: string; keys: Array<Record<string, unknown>> };
  const tamperedRing = structuredClone(originalRing);
  tamperedRing.keys[0]!.privateKey = 'EXPOSED_PLAINTEXT_PRIVATE_KEY';
  redis.kv.set('mungil:oauth:v1:signing-keys', { value: JSON.stringify(tamperedRing) });
  await assert.rejects(() => server.getActiveSigningKey(), /Plaintext private key/);

  const dInPubRing = structuredClone(originalRing);
  (dInPubRing.keys[0]!.publicJwk as Record<string, unknown>).d = 'leaked-private-scalar';
  redis.kv.set('mungil:oauth:v1:signing-keys', { value: JSON.stringify(dInPubRing) });
  await assert.rejects(() => server.getActiveSigningKey(), /Private JWK parameter/);

  // Restore valid ring and test TTL expiration via Redis server clock
  redis.kv.set('mungil:oauth:v1:signing-keys', ringEntry);
  const sess = await server.createSession({
    sub: 'google:ttl-user',
    email: 'ttl@example.com',
    emailVerified: true,
    name: 'TTL User',
    provider: 'google-oidc',
    authenticatedAtMs: redis.nowMs,
  });
  assert.ok(await server.getSession(sess.sessionId));
  redis.advanceTime(8 * 24 * 60 * 60 * 1000);
  assert.equal(await server.getSession(sess.sessionId), null, 'session must expire based on Redis server time');
});
