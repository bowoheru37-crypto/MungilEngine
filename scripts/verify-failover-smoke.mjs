import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  fetchWithBackendFailover,
  getBackendFailoverState,
  probeBackendFailoverHealth,
  resetBackendFailoverState,
} from '../src/engine/backendConfig.ts';
import { validateRuntimeHealthContract } from '../src/engine/canonicalContracts.ts';
import { startMockUpstashRestServer } from './helpers/mock-upstash-rest.mjs';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForReady(baseUrl, child, getLogs, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Cloud Run backup server exited early (${child.exitCode}).\n${getLogs()}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/health/ready`, { cache: 'no-store' });
      if (res.status === 200) {
        return;
      }
    } catch {
      // Server still booting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health/ready.\n${getLogs()}`);
}

async function main() {
  resetBackendFailoverState();

  let primaryMode = 'outage_503';
  let primaryHealthHits = 0;
  let primaryProviderHits = 0;

  const primaryServer = http.createServer((req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/forbidden-probe')) {
      res.writeHead(403, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ error: 'Forbidden origin probe' }));
      return;
    }

    if (url.startsWith('/api/ai/providers')) {
      primaryProviderHits += 1;
    } else {
      primaryHealthHits += 1;
    }

    if (primaryMode === 'outage_503') {
      res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: 'Simulated Vercel outage' }));
      return;
    }

    if (url.startsWith('/api/health')) {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(
        JSON.stringify({
          ok: true,
          ready: true,
          engine: 'Mungil Engine V7',
          contractVersion: '7.1.0',
          platform: 'vercel',
          storageMode: 'process-local',
          uptimeSec: 12,
          timestamp: new Date().toISOString(),
        }),
      );
      return;
    }

    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: true, platform: 'vercel' }));
  });

  await new Promise((resolve, reject) => {
    primaryServer.once('error', reject);
    primaryServer.listen(0, '127.0.0.1', resolve);
  });

  const primaryAddress = primaryServer.address();
  assert.ok(primaryAddress && typeof primaryAddress === 'object');
  const primaryUrl = `http://127.0.0.1:${primaryAddress.port}`;

  const backupPort = await getFreePort();
  const backupUrl = `http://127.0.0.1:${backupPort}`;
  const smokeToken = randomBytes(32).toString('hex');
  const mockRedis = await startMockUpstashRestServer(smokeToken);

  let logs = '';
  const backupChild = spawn(process.execPath, ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(backupPort),
      K_SERVICE: 'mungil-cloudrun-failover-smoke',
      MUNGIL_API_TOKEN: smokeToken,
      MUNGIL_REDIS_REST_URL: mockRedis.url,
      MUNGIL_REDIS_REST_TOKEN: smokeToken,
      NODE_EXTRA_CA_CERTS: mockRedis.caFile,
      PUBLIC_APP_ORIGIN: backupUrl,
      BACKEND_ALLOWED_ORIGINS: `${primaryUrl},${backupUrl}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  backupChild.stdout?.on('data', (chunk) => {
    logs += chunk.toString();
  });
  backupChild.stderr?.on('data', (chunk) => {
    logs += chunk.toString();
  });

  try {
    await waitForReady(backupUrl, backupChild, () => logs);

    // 1. Validate Cloud Run readiness contract directly.
    const directReady = await fetch(`${backupUrl}/api/health/ready`, { cache: 'no-store' });
    assert.equal(directReady.status, 200);
    assert.equal(directReady.headers.get('cache-control'), 'no-store');
    const directPayload = await directReady.json();
    assert.equal(
      validateRuntimeHealthContract(directPayload),
      true,
      `Invalid health contract: ${JSON.stringify(directPayload)}`,
    );
    assert.equal(directPayload.platform, 'cloud-run');
    assert.equal(directPayload.ready, true);

    // If dist/index.html is built, verify production static fallback on Cloud Run backup too.
    const distHtml = path.resolve(process.cwd(), 'dist', 'index.html');
    if (fs.existsSync(distHtml)) {
      const rootRes = await fetch(`${backupUrl}/`);
      assert.equal(rootRes.status, 200);
      const html = await rootRes.text();
      assert.ok(html.includes('<html') || html.includes('<!doctype html'), 'Expected HTML document from Cloud Run backup');
    }

    // 2. Simulate primary 503 outage -> automatic failover to live Cloud Run backup.
    let now = 5_000;
    const failoverRes = await fetchWithBackendFailover(
      '/api/health/ready',
      { method: 'GET' },
      {
        primaryBaseUrl: primaryUrl,
        failoverBaseUrl: backupUrl,
        cooldownMs: 30_000,
        nowMs: () => now,
      },
    );
    assert.equal(failoverRes.status, 200);
    const failoverBody = await failoverRes.json();
    assert.equal(failoverBody.platform, 'cloud-run');
    assert.equal(getBackendFailoverState().activeTarget, 'backup');
    assert.equal(getBackendFailoverState().failoverCount, 1);

    // 3. Subsequent request during cooldown goes straight to Cloud Run backup without hitting down primary.
    const hitsBeforeCooldownCall = primaryProviderHits;
    const providerRes = await fetchWithBackendFailover(
      '/api/ai/providers',
      {
        method: 'GET',
        headers: {
          Origin: primaryUrl,
          Authorization: `Bearer ${smokeToken}`,
        },
      },
      {
        primaryBaseUrl: primaryUrl,
        failoverBaseUrl: backupUrl,
        cooldownMs: 30_000,
        nowMs: () => now + 2_000,
      },
    );
    assert.equal(providerRes.status, 200);
    assert.equal(primaryProviderHits, hitsBeforeCooldownCall);
    const providerPayload = await providerRes.json();
    assert.ok(Array.isArray(providerPayload.providers));

    // 4. Client/policy 403 must never trigger failover.
    resetBackendFailoverState();
    const forbiddenRes = await fetchWithBackendFailover(
      '/api/forbidden-probe',
      { method: 'GET' },
      {
        primaryBaseUrl: primaryUrl,
        failoverBaseUrl: backupUrl,
      },
    );
    assert.equal(forbiddenRes.status, 403);
    assert.equal(getBackendFailoverState().activeTarget, 'primary');
    assert.equal(getBackendFailoverState().failoverCount, 0);

    // 5. Recover primary -> health probe switches active target back to Vercel primary.
    primaryMode = 'healthy';
    await fetchWithBackendFailover(
      '/api/health/ready',
      { method: 'GET' },
      {
        primaryBaseUrl: primaryUrl,
        failoverBaseUrl: backupUrl,
        cooldownMs: 30_000,
        nowMs: () => 50_000,
      },
    );
    const probe = await probeBackendFailoverHealth({
      primaryBaseUrl: primaryUrl,
      failoverBaseUrl: backupUrl,
    });
    assert.equal(probe.primary.ok, true);
    assert.equal(probe.backup?.ok, true);
    assert.equal(probe.activeTarget, 'primary');

    const recoveredRes = await fetchWithBackendFailover(
      '/api/health/ready',
      { method: 'GET' },
      {
        primaryBaseUrl: primaryUrl,
        failoverBaseUrl: backupUrl,
      },
    );
    assert.equal(recoveredRes.status, 200);
    const recoveredBody = await recoveredRes.json();
    assert.equal(recoveredBody.platform, 'vercel');

    console.log('✅ Multi-platform failover smoke test passed (Vercel 503 outage -> Cloud Run backup -> primary recovery + graceful SIGTERM).');
  } finally {
    await new Promise((resolve) => primaryServer.close(resolve));
    if (backupChild.exitCode === null) {
      backupChild.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (backupChild.exitCode === null) backupChild.kill('SIGKILL');
          resolve();
        }, 5_000);
        backupChild.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    await mockRedis.close();
  }
}

main().catch((err) => {
  console.error('❌ Failover smoke test failed:', err);
  process.exit(1);
});
