/**
 * Mungil Engine V7.1 — Cloud Run Production Validation, Security, Load & Regression Suite
 *
 * Usage:
 *   node scripts/validate-cloud-run-deployment.mjs
 *   node scripts/validate-cloud-run-deployment.mjs --url https://your-service.run.app
 *   CLOUD_RUN_URL=https://your-service.run.app MUNGIL_API_TOKEN=... node scripts/validate-cloud-run-deployment.mjs
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { startMockUpstashRestServer } from './helpers/mock-upstash-rest.mjs';
import {
  validateRuntimeHealthContract,
  verifyCanonicalContractInvariants,
} from '../src/engine/canonicalContracts.ts';
import {
  buildSampleSvgAssetBytes,
  compileImageToMungilAsset,
  MUNGIL_IMAGE_ROLES,
} from '../src/engine/mungilImageCompiler.ts';
import { auditRuntimeEnvironmentContract } from '../src/engine/serverSafety.ts';

function parseArgs(argv) {
  let targetUrl = process.env.CLOUD_RUN_URL?.trim() || '';
  let probeUrl = '';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--url' && argv[i + 1]) {
      targetUrl = argv[i + 1].trim();
      i += 1;
    } else if (argv[i] === '--probe-aistudio' && argv[i + 1]) {
      probeUrl = argv[i + 1].trim();
      i += 1;
    }
  }
  return { targetUrl, probeUrl };
}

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
    if (child && child.exitCode !== null) {
      throw new Error(`Server exited early (${child.exitCode}).\n${getLogs()}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/health/ready`, { cache: 'no-store' });
      if (res.status === 200) return;
    } catch {
      // booting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health/ready.\n${getLogs()}`);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function createSamplePngBytes(width = 64, height = 64) {
  const buf = new Uint8Array(25);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false);
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  buf[24] = 8;
  return buf;
}

function createSampleWebpBytes(width = 128, height = 64) {
  const buf = new Uint8Array(30);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  const view = new DataView(buf.buffer);
  view.setUint32(4, 22, true);
  buf.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 8); // WEBP + VP8X
  buf[24] = (width - 1) & 0xff;
  buf[25] = ((width - 1) >> 8) & 0xff;
  buf[26] = ((width - 1) >> 16) & 0xff;
  buf[27] = (height - 1) & 0xff;
  buf[28] = ((height - 1) >> 8) & 0xff;
  buf[29] = ((height - 1) >> 16) & 0xff;
  return buf;
}

async function runSuiteAgainstBaseUrl(baseUrl, originUrl, apiToken, modeLabel, redisToken = '') {
  const report = {
    mode: modeLabel,
    targetUrl: baseUrl,
    gates: {},
  };

  // Gate 1: Dependency-Aware Readiness & Liveness
  const healthRes = await fetch(`${baseUrl}/api/health`, { cache: 'no-store' });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  assert.equal(healthRes.headers.get('x-powered-by'), null);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');

  const readyRes = await fetch(`${baseUrl}/api/health/ready`, { cache: 'no-store' });
  assert.equal(readyRes.status, 200, `Readiness probe returned ${readyRes.status}`);
  const readyJson = await readyRes.json();
  assert.equal(validateRuntimeHealthContract(readyJson), true, 'Invalid RuntimeHealthContract');
  assert.equal(readyJson.ready, true);
  assert.ok(readyJson.checks, 'Expected dependency readiness checks in /api/health/ready');
  assert.equal(readyJson.checks.canonicalContracts.ok, true);
  assert.equal(readyJson.checks.mungilCompiler.ok, true);
  assert.equal(readyJson.checks.mungilCompiler.trap, 'OK');
  assert.equal(readyJson.checks.quotaStore.ok, true);
  if (fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'))) {
    assert.equal(readyJson.checks.frontendBundle.ok, true);
  }
  const rssBeforeMb = readyJson.checks.memory.rssMb;
  const heapBeforeMb = readyJson.checks.memory.heapUsedMb;
  report.gates.readiness = {
    passed: true,
    platform: readyJson.platform,
    frontend: readyJson.checks.frontendBundle.status,
    mungilTrap: readyJson.checks.mungilCompiler.trap,
    quotaMode: readyJson.checks.quotaStore.mode,
    rssBeforeMb,
  };

  // Gate 2: Auth, Authorization, API Protection & Secret Leak Prevention
  if (apiToken) {
    const unauthMcp = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Origin: originUrl,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-03-26',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(unauthMcp.status, 401);
    assert.match(unauthMcp.headers.get('www-authenticate') ?? '', /Bearer/);

    const badTokenMcp = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Origin: originUrl,
        Authorization: 'Bearer invalid-token-attempt',
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-03-26',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(badTokenMcp.status, 401);

    const authMcp = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Origin: originUrl,
        Authorization: `Bearer ${apiToken}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-03-26',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(authMcp.status, 200);
  }

  const noOriginGen = await fetch(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'test unauthorized machine call' }),
  });
  assert.ok(noOriginGen.status === 401 || noOriginGen.status === 503, `Expected 401/503, got ${noOriginGen.status}`);

  const evilOriginRes = await fetch(`${baseUrl}/api/ai/providers`, {
    method: 'GET',
    headers: { Origin: 'https://evil.untrusted-attacker.example' },
  });
  assert.equal(evilOriginRes.status, 403);

  const authHeaders = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
  const oversizedRes = await fetch(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: { Origin: originUrl, ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'a'.repeat(18_000) }),
  });
  assert.equal(oversizedRes.status, 413);

  const providersRes = await fetch(`${baseUrl}/api/ai/providers`, {
    method: 'GET',
    headers: { Origin: originUrl, ...authHeaders },
  });
  assert.equal(providersRes.status, 200);
  const providersText = await providersRes.text();
  const combinedSerialized = JSON.stringify(readyJson) + providersText;
  if (apiToken) {
    assert.equal(combinedSerialized.includes(apiToken), false, 'API token leaked in response');
  }
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey && geminiKey.length >= 8) {
    assert.equal(combinedSerialized.includes(geminiKey), false, 'GEMINI_API_KEY leaked in response');
  }
  assert.equal(/at\s+\S+\.(?:ts|js):\d+:\d+/.test(combinedSerialized), false, 'Stack trace leaked');

  // Verify frontend bundle does not embed server-side secrets
  const assetsDir = path.resolve(process.cwd(), 'dist', 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const file of fs.readdirSync(assetsDir)) {
      if (!file.endsWith('.js')) continue;
      const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
      if (apiToken) assert.equal(content.includes(apiToken), false, `MUNGIL_API_TOKEN value leaked in ${file}`);
      if (redisToken) assert.equal(content.includes(redisToken), false, `MUNGIL_REDIS_REST_TOKEN value leaked in ${file}`);
    }
  }
  report.gates.security = { passed: true };

  // Gate 3: Concurrency, Latency, RAM & Backpressure Load Test
  const totalRequests = 45;
  const concurrency = 15;
  const latencies = [];
  let okCount = 0;
  let rateOrBusyCount = 0;
  let serverErrorCount = 0;

  const tasks = Array.from({ length: totalRequests }, (_, idx) => async () => {
    const start = performance.now();
    let res;
    if (idx % 3 === 0) {
      res = await fetch(`${baseUrl}/api/health/ready`, { cache: 'no-store' });
    } else if (idx % 3 === 1) {
      res = await fetch(`${baseUrl}/api/ai/providers`, { headers: { Origin: originUrl, ...authHeaders } });
    } else {
      res = await fetch(`${baseUrl}/api/images/generate`, {
        method: 'POST',
        headers: { Origin: originUrl, ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `Bowo lantern sprite variant ${idx}`, seed: 1000 + idx, provider: 'local-fast-raster' }),
      });
    }
    await res.arrayBuffer();
    const elapsedMs = performance.now() - start;
    latencies.push(elapsedMs);
    if (res.status >= 200 && res.status < 300) okCount += 1;
    else if (res.status === 429 || res.status === 503) rateOrBusyCount += 1;
    else serverErrorCount += 1;
  });

  const loadStart = performance.now();
  for (let i = 0; i < tasks.length; i += concurrency) {
    await Promise.all(tasks.slice(i, i + concurrency).map((fn) => fn()));
  }
  const loadTotalMs = performance.now() - loadStart;
  latencies.sort((a, b) => a - b);

  assert.equal(serverErrorCount, 0, `Unexpected non-2xx/429/503 responses under load: ${serverErrorCount}`);
  assert.ok(okCount >= 35, `Too few successful responses under load: ${okCount}`);

  const readyAfterRes = await fetch(`${baseUrl}/api/health/ready`, { cache: 'no-store' });
  assert.equal(readyAfterRes.status, 200);
  const readyAfterJson = await readyAfterRes.json();
  const rssAfterMb = readyAfterJson.checks.memory.rssMb;
  const heapAfterMb = readyAfterJson.checks.memory.heapUsedMb;

  report.gates.load = {
    passed: true,
    totalRequests,
    concurrency,
    okCount,
    boundedBackpressureCount: rateOrBusyCount,
    throughputReqPerSec: Number((totalRequests / (loadTotalMs / 1000)).toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(1)),
    p95Ms: Number(percentile(latencies, 95).toFixed(1)),
    maxMs: Number((latencies[latencies.length - 1] ?? 0).toFixed(1)),
    rssDeltaMb: Number((rssAfterMb - rssBeforeMb).toFixed(1)),
    heapDeltaMb: Number((heapAfterMb - heapBeforeMb).toFixed(1)),
  };

  // Gate 4: MungilLang PNG / WEBP / SVG Image-to-Asset Pipeline Validation
  const pngBytes = createSamplePngBytes(512, 128);
  const webpBytes = createSampleWebpBytes(512, 64);
  const compiledRoles = [];
  for (const role of MUNGIL_IMAGE_ROLES) {
    const svgSample = buildSampleSvgAssetBytes(role);
    const svgRes = compileImageToMungilAsset(svgSample.bytes, { role, fileName: svgSample.fileName, tier: 0 });
    assert.equal(svgRes.ok, true, `SVG role ${role} failed`);
    if (svgRes.ok) {
      assert.equal(svgRes.vmResult.trap, 'OK');
      assert.ok(svgRes.targetDimensions.width <= 256 && svgRes.targetDimensions.height <= 256);
      compiledRoles.push(`${role}:svg:${svgRes.movementAnimations.length}clips`);
    }
  }
  const pngRes = compileImageToMungilAsset(pngBytes, { role: 'character', fileName: 'hero_sheet.png', tier: 0 });
  assert.equal(pngRes.ok, true);
  if (pngRes.ok) {
    assert.equal(pngRes.targetDimensions.width, 256);
    assert.equal(pngRes.sliceGrid.columns, 4);
    assert.ok(pngRes.movementAnimations.length >= 6);
  }
  const webpRes = compileImageToMungilAsset(webpBytes, { role: 'npc', fileName: 'kael_npc.webp', tier: 0, friendlyNpc: true });
  assert.equal(webpRes.ok, true);
  if (webpRes.ok) {
    assert.equal(webpRes.recommendedSlot, '2d_companion');
    assert.equal(webpRes.vmResult.trap, 'OK');
  }
  report.gates.mungilImagePipeline = { passed: true, rolesVerified: compiledRoles.length };

  // Gate 5: Configuration & Canonical Contract Regression
  const contracts = verifyCanonicalContractInvariants();
  assert.equal(contracts.ok, true);
  const envExample = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(envExample), false);
  assert.equal(envExample.includes('mungil-engine-nf8k'), false);
  const parsedEnvExample = {};
  for (const line of envExample.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    parsedEnvExample[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
  }
  const envAudit = auditRuntimeEnvironmentContract(parsedEnvExample);
  assert.equal(envAudit.ok, true, `Canonical .env.example contract failed: ${envAudit.errors.map((e) => e.code).join(', ')}`);
  assert.equal(parsedEnvExample.FIREBASE_PROJECT_ID, 'ace-catcher-n9brs');
  assert.equal(parsedEnvExample.FIREBASE_FIRESTORE_DATABASE_ID, 'ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7');
  assert.equal(parsedEnvExample.MUNGIL_AI_FREE_ONLY, 'true');
  assert.equal(parsedEnvExample.MUNGIL_AI_ROTATION_ENABLED, 'false');
  assert.equal(parsedEnvExample.MUNGIL_UPSTREAM_AI_HOURLY_CAP, '120');
  report.gates.configRegression = { passed: true, contractVersion: contracts.budgets.contractVersion };

  return report;
}

async function main() {
  const { targetUrl, probeUrl } = parseArgs(process.argv.slice(2));
  const externalNotes = [];

  if (probeUrl) {
    try {
      const probe = await fetch(`${probeUrl.replace(/\/$/, '')}/api/health/ready`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(5_000),
      });
      externalNotes.push(`${probeUrl} -> HTTP ${probe.status} (${probe.status === 302 ? 'AI Studio SSO gate active for anonymous curl' : 'direct response'})`);
    } catch (err) {
      externalNotes.push(`${probeUrl} -> unreachable (${err instanceof Error ? err.message : 'network error'})`);
    }
  }

  if (targetUrl) {
    const cleanTarget = targetUrl.replace(/\/$/, '');
    const apiToken = process.env.MUNGIL_API_TOKEN?.trim() || '';
    const result = await runSuiteAgainstBaseUrl(cleanTarget, cleanTarget, apiToken, 'EXTERNAL_CLOUD_RUN_URL', process.env.MUNGIL_REDIS_REST_TOKEN?.trim() || '');
    console.log(JSON.stringify({ ...result, externalNotes }, null, 2));
    return;
  }

  // Fallback: spawn local production Cloud Run emulation (`K_SERVICE` + built `dist/`)
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const smokeToken = randomBytes(32).toString('hex');
  const mockRedis = await startMockUpstashRestServer(smokeToken);
  let logs = '';

  const child = spawn(process.execPath, ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      K_SERVICE: 'mungil-cloudrun-validation',
      MUNGIL_API_TOKEN: smokeToken,
      MUNGIL_REDIS_REST_URL: mockRedis.url,
      MUNGIL_REDIS_REST_TOKEN: smokeToken,
      NODE_EXTRA_CA_CERTS: mockRedis.caFile,
      PUBLIC_APP_ORIGIN: baseUrl,
      BACKEND_ALLOWED_ORIGINS: baseUrl,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (c) => { logs += c.toString(); });
  child.stderr?.on('data', (c) => { logs += c.toString(); });

  try {
    await waitForReady(baseUrl, child, () => logs);
    const result = await runSuiteAgainstBaseUrl(baseUrl, baseUrl, smokeToken, 'LOCAL_CLOUD_RUN_PRODUCTION_RUNTIME', smokeToken);
    const cpuUsage = process.cpuUsage();
    console.log(JSON.stringify({
      ...result,
      externalNotes,
      validatorCpuMs: {
        user: Number((cpuUsage.user / 1000).toFixed(1)),
        system: Number((cpuUsage.system / 1000).toFixed(1)),
      },
    }, null, 2));
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          resolve();
        }, 4_000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
      });
    }
    await mockRedis.close();
  }
}

main().catch((err) => {
  console.error('❌ Cloud Run validation failed:', err);
  process.exit(1);
});
