#!/usr/bin/env node
/**
 * Secret-safe MungilEngine environment contract verifier.
 *
 * Prints ONLY variable names, presence status (SET / MISSING), and validation
 * rule codes — never secret values.
 *
 * Usage:
 *   npm run verify:env
 *   node scripts/verify-env-contract.mjs --env-file .env.vercel.tmp --strict-production
 */

import fs from 'node:fs';
import path from 'node:path';
import { auditRuntimeEnvironmentContract, CANONICAL_VERCEL_ORIGIN } from '../src/engine/serverSafety.ts';

function parseArgs(argv) {
  let envFile = '';
  let strictProduction = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--env-file' && argv[i + 1]) {
      envFile = argv[i + 1].trim();
      i += 1;
    } else if (argv[i] === '--strict-production') {
      strictProduction = true;
    }
  }
  return { envFile, strictProduction };
}

function parseDotEnvFile(filePath) {
  const result = {};
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

const { envFile, strictProduction } = parseArgs(process.argv.slice(2));
const resolvedEnvFile = envFile
  ? path.resolve(process.cwd(), envFile)
  : path.resolve(process.cwd(), '.env');

let fileEnv = {};
let envSource = 'process.env';
if (fs.existsSync(resolvedEnvFile)) {
  fileEnv = parseDotEnvFile(resolvedEnvFile);
  envSource = path.basename(resolvedEnvFile);
} else if (envFile) {
  console.error(`[env-contract] FAIL: env file not found: ${envFile}`);
  process.exit(1);
}

const mergedEnv = envFile ? { ...fileEnv } : { ...fileEnv, ...process.env };
if (strictProduction) {
  mergedEnv.NODE_ENV = 'production';
}

const audit = auditRuntimeEnvironmentContract(mergedEnv);

const expectedNonSecrets = [
  ['APP_URL', CANONICAL_VERCEL_ORIGIN],
  ['PUBLIC_APP_ORIGIN', CANONICAL_VERCEL_ORIGIN],
  ['BACKEND_ALLOWED_ORIGINS', CANONICAL_VERCEL_ORIGIN],
  ['MCP_ALLOWED_ORIGINS', CANONICAL_VERCEL_ORIGIN],
  ['FIREBASE_PROJECT_ID', 'ace-catcher-n9brs'],
  ['FIREBASE_FIRESTORE_DATABASE_ID', 'ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7'],
  ['GEMINI_TEXT_MODEL', 'gemini-3.8-flash'],
  ['CLOUDFLARE_TEXT_MODEL', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  ['GROQ_TEXT_MODEL', 'openai/gpt-oss-120b'],
  ['OPENROUTER_FREE_MODEL', 'openrouter/free'],
  ['MUNGIL_T2I_02_MODEL', 'black-forest-labs/flux.1-schnell'],
  ['MUNGIL_AI_FREE_ONLY', 'true'],
  ['MUNGIL_AI_ROTATION_ENABLED', 'false'],
  ['MUNGIL_UPSTREAM_AI_HOURLY_CAP', '120'],
];

const secretPresenceKeys = [
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'MUNGIL_API_TOKEN',
  'MUNGIL_REDIS_REST_URL',
  'MUNGIL_REDIS_REST_TOKEN',
  'FIREBASE_WEB_API_KEY',
  'MUNGIL_OAUTH_ENCRYPTION_KEY',
  'MUNGIL_PROVIDER_VAULT_KEYRING',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GROQ_API_KEY',
  'OPENROUTER_API_KEY',
  'OLLAMA_API_KEY',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'META_MODEL_API_KEY',
  'STABILITY_API_KEY',
  'BRAVE_SEARCH_API_KEY',
  'MUNGIL_T2I_02_API_KEY',
];

const isAiStudioOrigin = (val) => /^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9.-]+\.run\.app$/i.test(val);

const nonSecretMismatches = [];
for (const [key, expected] of expectedNonSecrets) {
  const actual = (mergedEnv[key] ?? '').trim();
  if (actual === expected) continue;
  if (!strictProduction && !envFile && key === 'APP_URL' && isAiStudioOrigin(actual)) {
    continue;
  }
  nonSecretMismatches.push(`${key} (expected "${expected}", got ${actual ? 'different-value' : 'MISSING'})`);
}

const presenceSummary = {};
for (const key of secretPresenceKeys) {
  presenceSummary[key] = (mergedEnv[key] ?? '').trim().length > 0 ? 'SET' : 'MISSING';
}

const strictMissing = [];
if (strictProduction) {
  for (const key of ['GEMINI_API_KEY', 'MUNGIL_API_TOKEN', 'MUNGIL_REDIS_REST_URL', 'MUNGIL_REDIS_REST_TOKEN']) {
    if (presenceSummary[key] !== 'SET') {
      strictMissing.push(key);
    }
  }
}

const ok = audit.ok && nonSecretMismatches.length === 0 && strictMissing.length === 0;
console.log(JSON.stringify({
  ok,
  source: envSource,
  strictProduction,
  errors: audit.errors.map((e) => ({ code: e.code, variable: e.variable, message: e.message })),
  warnings: audit.warnings.map((w) => ({ code: w.code, variable: w.variable, message: w.message })),
  nonSecretMismatches,
  strictMissing,
  secrets: presenceSummary,
}, null, 2));

if (!ok) {
  process.exit(1);
}
