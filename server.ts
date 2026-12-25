import 'dotenv/config';
import { handleBase44Gateway } from './src/engine/base44Gateway.ts';
import { readAscii } from './src/engine/runtime/core.ts';
import express, { type ErrorRequestHandler, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { BoundedSlidingWindowRateLimitStore } from './src/engine/boundedRateLimitStore.ts';
import { UpstashQuotaStore } from './src/engine/upstashQuotaStore.ts';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  normalizeMungilVideoRequest,
  toGeminiOmniVideoInput,
  MUNGIL_VIDEO_MODEL_ID,
} from './src/engine/mungilVideo.ts';
import {
  normalizeMungilMusicRequest,
  toLyriaMusicContents,
  collectLyriaStreamResult,
  type LyriaStreamChunkLike,
} from './src/engine/mungilMusic.ts';
import {
  GENIE_WORLD_MODEL_ID,
  MAX_GENIE_SESSION_SECONDS,
  normalizePlayableWorldRequest,
} from './src/engine/playableWorld.ts';
import {
  isValidMungilVideoFileId,
  resolveTrustedMungilVideoRedirect,
  signMungilVideoFileId,
  verifyMungilVideoFileSignature,
  signMungilVideoJobId,
  verifyMungilVideoJobSignature,
} from './src/engine/mungilVideoProxy.ts';
import { GoogleGenAI } from '@google/genai';
import { callMetaMuse } from './src/engine/metaProvider.ts';
import { BraveSearchError, searchBraveWeb } from './src/engine/braveSearch.ts';
import { getAiProviderRegistry, getConfiguredProvidersForTask, isAiTask } from './src/engine/aiProviderRegistry.ts';
import { generateStructuredPromptDetailed, type TextAiProviderId } from './src/engine/aiPromptRouter.ts';
import {
  MAX_PROMPT_DIRECTOR_PROMPT_CHARS,
  buildPromptDirectorPackageFallback,
  validatePromptDirectorPackage,
  validatePromptDirectorPackageDetailed,
} from './src/engine/promptDirector.ts';
import {
  MAX_AI_GAME_EXISTING_HTML_BYTES,
  MAX_AI_GAME_PROMPT_CHARS,
  MAX_AI_GAME_REFINE_CHARS,
  buildAiGamePackage,
  buildAiGameSystemInstruction,
  buildAiGameUserPrompt,
  extractHtmlDocument,
  injectSandboxCspAndHardening,
  validateGeneratedGameHtml,
  type AiGameDimension,
} from './src/engine/aiGameGenerator.ts';
import { buildMungilProductionPrompt } from './src/engine/promptTemplates.ts';
import { buildCreativeVariationPlan, formatCreativeVariationBrief } from './src/engine/creativeVariation.ts';
import { handleMetaMcpMessage } from './src/engine/metaMcp.ts';
import { diversifyConceptPrompt } from './src/engine/conceptDiversifier.ts';
import { allocateVariationSalt } from './src/engine/generators.ts';
import { generateImageWithProvider, type ImageProviderId } from './src/engine/imageGenerationProviders.ts';
import { dispatchMcpToolCall, MCP_TOOL_CATALOG } from './src/engine/mcpRouter.ts';
import { handleModernMcpHttpRequest, isModernMcpCandidate } from './src/engine/mcpModernProtocol.ts';
import type { ForgedImageAsset } from './src/engine/imageForge.ts';
import { sanitizeGenerationContext } from './src/engine/generationContext.ts';
import type { GenerationContext } from './src/engine/types.ts';
import {
  isMcpOriginAllowed,
  McpSessionStore,
  validateMcpAcceptHeader,
  validateMcpProtocolHeader,
} from './src/engine/mcpHttpSecurity.ts';
import { stripUnsafeKeysDeep } from './src/engine/runtime/core.ts';
import { buildDeploymentOriginAllowList } from './src/engine/deploymentOrigins.ts';
import {
  CANONICAL_CONTRACT_VERSION,
  verifyCanonicalContractInvariants,
  type DeploymentPlatformId,
  type RuntimeReadinessChecks,
} from './src/engine/canonicalContracts.ts';
import { validateCanonicalV1Envelope } from './src/engine/canonicalContractV1.ts';
import { compilePromptToCanonicalProject, computeProductionSchedule } from './src/engine/gameProductionCompiler.ts';
import {
  computeBytesSha256Hex,
  inspectAudioContainerBytes,
  inspectGenerationArtifactStructureSync,
  inspectJpegDimensions,
  inspectVideoContainerBytes,
} from './src/engine/generationContracts.ts';
import { synthesizeOfflineMusicWav } from './src/engine/offlineMusicSynth.ts';
import {
  DECISION_MODEL_ID,
  normalizeDecisionResponse,
  validateDecisionRequest,
} from './src/engine/decisionJudge.ts';
import {
  getGoogleOidcRedirectUri,
  isAllowedCookieMutationOrigin,
  McpOAuthAuthorizationServer,
  createProductionMcpOAuthStore,
  McpOAuthStoreUnavailableError,
  OAUTH_SESSION_COOKIE_NAME,
  OAUTH_SESSION_TTL_MS,
  OAUTH_STATE_COOKIE_NAME,
  parseCookieHeader,
  renderOAuthCallbackHtml,
  type VerifiedMcpAccessToken,
} from './src/engine/mcpOAuthServer.ts';
import {
  FirebaseIdTokenVerifier,
  FirebaseTokenVerificationError,
  InMemoryFirebaseRevocationStore,
  isValidFirebaseProjectId,
  lookupFirebaseAccountStatus,
  UpstashFirebaseRevocationStore,
  type FirebaseAccountStatus,
  type FirebaseRevocationWatermarkStore,
} from './src/engine/firebaseIdToken.ts';
import {
  decryptProviderSecrets,
  encryptProviderSecrets,
  parseLegacyPlaintextProviderVault,
  parseProviderVaultKeyring,
  PROVIDER_TO_KEY_FIELDS,
  ProviderVaultCryptoError,
  resolveScopedEnvFromDecryptedSecrets,
  summarizeProviderVaultMetadata,
  validateStrictProviderPreferences,
  validateStrictProviderSecretsMap,
  verifyDecryptedProviderSecretsMatch,
  type ProviderVaultKeyring,
  type ProviderVaultPreferences,
} from './src/engine/providerVaultCrypto.ts';
import {
  createProductionProviderVaultStore,
  ProviderVaultConcurrencyError,
  ProviderVaultStoreUnavailableError,
  type ProviderVaultServerStore,
} from './src/engine/providerVaultStore.ts';
import { USER_PROVIDER_KEY_FIELDS, type UserProviderKeysMap } from './src/engine/userProviderKeys.ts';
import { compileAndRunMungilSource, MUNGIL_PRESET_PROGRAMS } from './src/engine/mungilLang.ts';
import { ServerDiagnosticLogStore } from './src/engine/diagnostics/serverLogStore.ts';
import type { DiagnosticCategory, DiagnosticSeverity } from './src/engine/diagnostics/mungilDiagnostics.ts';
import {
  AI_REQUEST_TIMEOUT_MS,
  auditRuntimeEnvironmentContract,
  BoundedConcurrencyGuard,
  BoundedUpstreamAiBudget,
  boundedString,
  buildApiSecurityHeaders,
  CANONICAL_FIREBASE_PROJECT_ID,
  CANONICAL_VERCEL_ORIGIN,
  createInFlightGate,
  detectRuntimePlatform,
  extractBearerToken,
  hasHeaderControlChars,
  isProductionApiTokenConfigured,
  isValidAccountIdentifier,
  isValidServerGeminiApiKey,
  clampFiniteNumber,
  isPlainJsonObject,
  MAX_AI_CONCURRENCY,
  MAX_GENERATION_HTTP_BODY_BYTES,
  MAX_GENERATION_IN_FLIGHT,
  MAX_GENERATION_PROMPT_CHARS,
  MAX_GENERATION_STORE_ENTRIES,
  MAX_GUIDE_HTTP_BODY_BYTES,
  MAX_GUIDE_IN_FLIGHT,
  MAX_IMAGE_HTTP_BODY_BYTES,
  MAX_IMAGE_IN_FLIGHT,
  MAX_IMAGE_SESSION_ENTRIES,
  MAX_MCP_HTTP_BODY_BYTES,
  MAX_MCP_IN_FLIGHT,
  normalizeFiniteSeed,
  parseUpstreamHourlyCap,
  resolveGeminiTextModel,
  resolveTrustedProxyHops,
  sanitizeHexColor,
  sanitizeSafeErrorMessage,
  trimOldestEntriesBeforeInsert,
  validateGenerationId,
  validateGenerationPrompt,
  validateGuideQuestion,
  validateImageEditOp,
  verifyApiBearerToken,
  withTimeout,
} from './src/engine/serverSafety.ts';

const rawPort = Number(process.env.PORT || 3000);
const isAiStudioDevContainer = process.env.NODE_ENV !== 'production' && /^ais-dev-/i.test(process.env.K_SERVICE?.trim() ?? '');
const PORT = isAiStudioDevContainer && rawPort === 8080
  ? 3000
  : Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535
    ? rawPort
    : 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

type AuthenticatedPrincipal =
  | { kind: 'user'; subject: string }
  | { kind: 'firebase-user'; subject: string; emailVerified: boolean; authTimeSec: number }
  | { kind: 'service'; subject: 'server-api-token' };

function canAccessOwnedResource(owner: AuthenticatedPrincipal, principal: AuthenticatedPrincipal): boolean {
  // The server-only bearer is a privileged service principal; user sessions stay isolated per namespace.
  return principal.kind === 'service' ||
    (owner.kind === principal.kind && owner.subject === principal.subject);
}

interface GenerationJobRecord {
  id: string;
  owner: AuthenticatedPrincipal;
  kind: 'sprite' | 'blueprint' | 'guide' | 'audio' | 'haiku' | 'creative';
  status: 'completed' | 'failed';
  prompt: string;
  descriptivePrompt: string;
  provider: string;
  model: string;
  createdAt: string;
  result: Record<string, unknown>;
}

function toPublicGenerationJob(record: GenerationJobRecord): Omit<GenerationJobRecord, 'owner'> {
  const { owner, ...publicRecord } = record;
  void owner;
  return publicRecord;
}

const generationStore = new Map<string, GenerationJobRecord>();

function createInFlightMiddleware(maxInFlight: number): RequestHandler {
  const gate = createInFlightGate(maxInFlight);
  return (_req, res, next) => {
    const release = gate.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '1');
      res.status(503).json({ error: 'Service is busy. Retry shortly.' });
      return;
    }

    let released = false;
    const releaseOnce = () => {
      if (released) return;
      released = true;
      release();
    };
    res.once('finish', releaseOnce);
    res.once('close', releaseOnce);
    next();
  };
}

function buildBackendDescriptivePrompt(body: Record<string, unknown>, rawPromptOverride?: string): {
  descriptivePrompt: string;
  variantSignature: string;
  creativeAngle: string;
  context: GenerationContext;
  variationSalt: number;
} {
  const prompt = rawPromptOverride ?? boundedString(body.prompt, 'Bowo Lantern Guardian', MAX_GENERATION_PROMPT_CHARS);
  const context = sanitizeGenerationContext(body.generationContext);
  const seed = normalizeFiniteSeed(body.seed, 2026);
  const rawSalt = typeof body.variationSalt === 'number' ? body.variationSalt : body.salt;
  const salt = typeof rawSalt === 'number' && Number.isFinite(rawSalt) ? Math.floor(rawSalt) >>> 0 : allocateVariationSalt();
  const diversification = diversifyConceptPrompt({ prompt, seed, variationSalt: salt, context, avoidRecentRepeat: true });
  const effectiveSalt = diversification.variationSalt;
  const descriptivePrompt = [
    `Subject: ${prompt}`,
    `Dimension: ${context.DimensionMode}`,
    `ColorMood: ${context.ColorMood}`,
    `CameraPerspective: ${context.CameraPerspective}`,
    `ArtStyle: ${context.ArtStyle}`,
    `SkillMovement: ${context.SkillMovement}`,
    `BehavioralStyle: ${context.BehavioralStyle}`,
    `DressStyle: ${context.DressStyle}`,
    `HairStyle: ${context.HairStyle}`,
    `CreativeLens: ${diversification.creativeLens.lensName}`,
    `SilhouetteCraft: ${diversification.silhouette.label}`,
    `HarmonicMood: ${diversification.harmonicTriad.label}`,
    `BiomeTwist: ${diversification.environmentTwist.biomeName}`,
    'Target: entry-level Android device (<=35 draw calls, 1024px ASTC atlas, crisp readable silhouette)',
  ].join(' | ');
  return { descriptivePrompt, variantSignature: diversification.variantSignature, creativeAngle: diversification.creativeAngle, context, variationSalt: effectiveSalt };
}

const USER_PROVIDER_ENV_FIELDS: Readonly<Record<string, string>> = Object.freeze({
  geminiApiKey: 'GEMINI_API_KEY',
  groqApiKey: 'GROQ_API_KEY',
  cerebrasApiKey: 'CEREBRAS_API_KEY',
  cloudflareApiToken: 'CLOUDFLARE_API_TOKEN',
  cloudflareAccountId: 'CLOUDFLARE_ACCOUNT_ID',
  openrouterApiKey: 'OPENROUTER_API_KEY',
  nvidiaApiKey: 'NVIDIA_API_KEY',
  mistralApiKey: 'MISTRAL_API_KEY',
  cohereApiKey: 'COHERE_API_KEY',
  huggingfaceApiKey: 'HF_TOKEN',
  githubModelsToken: 'GITHUB_MODELS_TOKEN',
  stabilityApiKey: 'STABILITY_API_KEY',
  braveApiKey: 'BRAVE_SEARCH_API_KEY',
  metaApiKey: 'META_MODEL_API_KEY',
});

function getRequestProviderEnv(req: Request, allowedEnvKeys: readonly string[]): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  if (req.get('x-mungil-prefer-user-keys')?.trim().toLowerCase() === 'false') return env;

  const allow = new Set(allowedEnvKeys);
  const raw = req.get('x-mungil-provider-keys') ?? '';
  if (raw && Buffer.byteLength(raw, 'utf8') <= 6_144) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [field, envKey] of Object.entries(USER_PROVIDER_ENV_FIELDS)) {
          if (!allow.has(envKey)) continue;
          const value = (parsed as Record<string, unknown>)[field];
          if (typeof value !== 'string') continue;
          const cleaned = value.trim();
          if (field === 'cloudflareAccountId' && !/^[A-Za-z0-9_-]{1,128}$/.test(cleaned)) continue;
          if (cleaned.length > 0 && cleaned.length <= 512 && /^[ -~]+$/.test(cleaned)) {
            env[envKey] = cleaned;
          }
        }
      }
    } catch {
      // Malformed or oversized user vault headers are ignored; never turn them into server errors.
    }
  }

  const directHeaders: ReadonlyArray<readonly [string, string]> = [
    ['x-mungil-gemini-key', 'GEMINI_API_KEY'],
    ['x-mungil-search-key', 'BRAVE_SEARCH_API_KEY'],
  ];
  for (const [header, envKey] of directHeaders) {
    if (!allow.has(envKey)) continue;
    const value = req.get(header)?.trim() ?? '';
    if (value.length > 0 && value.length <= 512 && /^[ -~]+$/.test(value)) {
      env[envKey] = value;
    }
  }
  return env;
}

function rejectRemoteAiInOfflineMode(res: Response): boolean {
  if (process.env.MUNGIL_AI_OFFLINE_ONLY?.trim().toLowerCase() !== 'true') return false;
  res.status(503).json({
    error: 'Remote AI provider execution is disabled by strict offline-only mode.',
    code: 'OFFLINE_ONLY_REMOTE_PROVIDER_DISABLED',
  });
  return true;
}

function getGeminiClient(
  apiVersion?: 'v1' | 'v1beta',
  env: Record<string, string | undefined> = process.env,
): GoogleGenAI | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!isValidServerGeminiApiKey(apiKey)) return null;
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function imageMatchesDeclaredMime(base64: string, mimeType: string): boolean {
  const prefix = Buffer.from(base64.slice(0, 40), 'base64');
  if (mimeType === 'image/png') {
    return prefix.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === 'image/jpeg') return prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff;
  if (mimeType === 'image/webp') return readAscii(prefix, 0, 4) === 'RIFF' && readAscii(prefix, 8, 4) === 'WEBP';
  return false;
}

export async function createApp(options: {
  serveFrontend?: boolean;
  diagnosticsLogDir?: string;
  oauthServer?: McpOAuthAuthorizationServer;
  firebaseTokenVerifier?: FirebaseIdTokenVerifier;
  firebaseAccountStatusLookup?: (idToken: string) => Promise<FirebaseAccountStatus>;
  providerVaultStore?: ProviderVaultServerStore;
  providerVaultKeyring?: ProviderVaultKeyring;
  rejectLegacyProviderHeaders?: boolean;
} = {}) {
  const app = express();
  const serverStartedAtMs = Date.now();
  let isDraining = false;
  const serverLogStore = new ServerDiagnosticLogStore({
    ...(options.diagnosticsLogDir ? { baseDir: options.diagnosticsLogDir } : {}),
  });
  app.locals.serverLogStore = serverLogStore;

  app.locals.setDraining = (draining: boolean) => {
    isDraining = draining;
  };

  // Vercel & Cloud Run overwrite/prepend edge client IPs. Trust 1 edge proxy hop
  // automatically on VERCEL=1 or Cloud Run (K_SERVICE), and 0 hops otherwise unless
  // explicitly configured via MUNGIL_TRUST_PROXY_HOPS=0..8.
  app.set('trust proxy', resolveTrustedProxyHops(process.env.VERCEL, process.env.MUNGIL_TRUST_PROXY_HOPS, process.env.K_SERVICE));
  app.disable('x-powered-by');

  const secHeaders = buildApiSecurityHeaders();
  app.use((_req: Request, res: Response, next: NextFunction) => {
    for (const [header, val] of Object.entries(secHeaders)) {
      res.setHeader(header, val);
    }
    next();
  });

  // Validate canonical environment-variable relationships without logging any secret values.
  const envContract = auditRuntimeEnvironmentContract(process.env);
  const fatalEnvCodes = new Set([
    'DUPLICATE_VERCEL_PROJECT',
    'SECRET_IN_VITE_ENV',
    'INVALID_GEMINI_API_KEY_FORMAT',
    'GEMINI_KEY_EQUALS_FIREBASE_WEB_KEY',
    'INVALID_REDIS_REST_URL',
    'INVALID_REDIS_REST_TOKEN',
    'OAUTH_VAULT_KEY_REUSE',
    'VAULT_KEYRING_WITHOUT_REDIS',
    'DEPRECATED_GEMINI_MODEL',
    'AISTUDIO_PREVIEW_IN_VERCEL_PROD',
  ]);
  const fatalEnvIssue = envContract.errors.find((issue) => fatalEnvCodes.has(issue.code));
  if (fatalEnvIssue) {
    throw new Error(`[${fatalEnvIssue.code}] ${fatalEnvIssue.message}`);
  }
  for (const warn of envContract.warnings) {
    serverLogStore.append({
      severity: 'warning',
      category: 'security',
      code: `ENV.${warn.code}`,
      message: warn.message,
    }, 'server');
  }

  // Use atomic shared quotas across serverless replicas when Upstash is configured.
  // Production server-managed provider spend fails closed when shared storage is absent
  // or unavailable; local development retains deterministic process-local budgets.
  const redisUrl = process.env.MUNGIL_REDIS_REST_URL?.trim();
  const redisToken = process.env.MUNGIL_REDIS_REST_TOKEN?.trim();
  if (Boolean(redisUrl) !== Boolean(redisToken)) {
    throw new Error('Both MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN must be configured.');
  }
  const sharedQuotaConfigured = Boolean(redisUrl && redisToken);
  const upstreamHourlyCap = parseUpstreamHourlyCap(process.env.MUNGIL_UPSTREAM_AI_HOURLY_CAP);
  const createRateLimitStore = (scope: string, maxRequests: number) => sharedQuotaConfigured
    ? new UpstashQuotaStore({ url: redisUrl!, token: redisToken!, windowMs: 60_000, maxRequests, prefix: 'mungil:rate:' + scope })
    : new BoundedSlidingWindowRateLimitStore({ windowMs: 60_000, maxRequests });
  const generationRateStore = createRateLimitStore('generation', 60);
  const guideRateStore = createRateLimitStore('guide', 60);
  const promptDirectorRateStore = createRateLimitStore('prompt-director', 12);
  const aiGameGenRateStore = createRateLimitStore('ai-game-gen', 10);
  const providerRegistryRateStore = createRateLimitStore('provider-registry', 60);
  const webSearchRateStore = createRateLimitStore('web-search', 30);
  const metaMcpRateStore = createRateLimitStore('meta-mcp', 10);
  const imageRateStore = createRateLimitStore('images', 120);
  const geminiImageRateStore = createRateLimitStore('gemini-images', 30);
  const musicRateStore = createRateLimitStore('ai-music', 12);
  const decisionsRateStore = createRateLimitStore('ai-decisions', 30);
  const canonicalRateStore = createRateLimitStore('canonical', 60);
  const compileProdRateStore = createRateLimitStore('compile-production', 30);
  const oauthRateStore = createRateLimitStore('oauth', 90);
  const apiAuthRateStore = createRateLimitStore('api-auth', 90);
  const videoRateStore = createRateLimitStore('ai-video', 12);
  const videoDownloadRateStore = createRateLimitStore('ai-video-download', 240);
  const videoJobPollRateStore = createRateLimitStore('ai-video-job-poll', 240);
  const videoJobCancelRateStore = createRateLimitStore('ai-video-job-cancel', 60);
  const playableWorldRateStore = createRateLimitStore('ai-playable-world', 10);
  const mcpRateStore = createRateLimitStore('mcp', 120);
  const diagnosticsRateStore = createRateLimitStore('diagnostics-logs', 120);
  const vaultReadRateStore = createRateLimitStore('provider-vault-read', 60);
  const vaultWriteRateStore = createRateLimitStore('provider-vault-write', 20);
  const vaultRevokeRateStore = createRateLimitStore('provider-vault-revoke', 20);
  const staticAssetRateStore = createRateLimitStore('static-assets', 1_200);
  const staticAssetRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 1_200,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ipv6Subnet: 56,
    store: staticAssetRateStore,
    message: { error: 'Static request rate limit exceeded. Please wait before retrying.' },
  });
  const aiConcurrencyGuard = new BoundedConcurrencyGuard(MAX_AI_CONCURRENCY);
  const upstreamAiBudget = new BoundedUpstreamAiBudget(upstreamHourlyCap);
  const sharedUpstreamAiBudget = sharedQuotaConfigured
    ? new UpstashQuotaStore({
      url: redisUrl!,
      token: redisToken!,
      windowMs: 3_600_000,
      maxRequests: upstreamHourlyCap,
      prefix: 'mungil:budget',
    })
    : null;
  const consumeServerUpstreamBudget = async (usesServerManagedCredentials: boolean) => {
    if (!usesServerManagedCredentials) return { allowed: true, retryAfterSec: 0 };
    if (sharedUpstreamAiBudget) {
      try {
        const decision = await sharedUpstreamAiBudget.consumeBudget(
          'global-server-managed-upstream-ai',
          3_600_000,
          upstreamHourlyCap,
        );
        return { allowed: decision.allowed, retryAfterSec: decision.retryAfterSec };
      } catch {
        return { allowed: false, retryAfterSec: 60 };
      }
    }
    if (process.env.NODE_ENV === 'production') return { allowed: false, retryAfterSec: 60 };
    const decision = upstreamAiBudget.consume();
    return { allowed: decision.allowed, retryAfterSec: decision.retryAfterSec };
  };

  const noStoreMiddleware = (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  const requireApiToken = (req: Request, res: Response, next: NextFunction) => {
    const expectedToken = process.env.MUNGIL_API_TOKEN;
    if (!isProductionApiTokenConfigured(expectedToken, process.env.NODE_ENV)) {
      res.status(503).json({ error: 'API authentication is not configured for this deployment.' });
      return;
    }
    if (!verifyApiBearerToken(req.get('authorization'), expectedToken)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-engine"');
      if (req.baseUrl === '/api/mcp' || req.path === '/api/mcp') {
        res.status(401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: valid Bearer token required.' } });
      } else {
        res.status(401).json({ error: 'Unauthorized: valid Bearer token required.' });
      }
      return;
    }
    next();
  };

  const sanitizeJsonBody = (req: Request, _res: Response, next: NextFunction) => {
    if (req.body !== undefined && req.body !== null && typeof req.body === 'object') {
      req.body = stripUnsafeKeysDeep(req.body);
    }
    next();
  };

  const trustedDeploymentOrigins = [
    ...(process.env.BACKEND_ALLOWED_ORIGINS ?? '').split(','),
    process.env.PUBLIC_APP_ORIGIN,
    process.env.APP_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  const backendAllowedOrigins = buildDeploymentOriginAllowList(trustedDeploymentOrigins)
    .split(',')
    .filter(Boolean);
  const mcpAllowedOriginsConfig = buildDeploymentOriginAllowList([
    ...(process.env.MCP_ALLOWED_ORIGINS ?? '').split(','),
    process.env.PUBLIC_APP_ORIGIN,
    process.env.APP_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]);
  const mcpAllowedOrigins = mcpAllowedOriginsConfig.split(',').filter(Boolean);

  // Exact-origin CORS policy for browser clients. MCP origins are scoped to MCP only.
  // Credentialed browser sessions are enabled only for exact backend deployment origins, never MCP.
  app.use(['/api', '/v1'], (req: Request, res: Response, next: NextFunction) => {
    const origin = req.get('origin');
    if (origin) {
      const requestPath = req.originalUrl.split('?')[0] ?? '';
      const isMcpRoute = requestPath === '/api/mcp' || requestPath.startsWith('/api/mcp/') || requestPath === '/api/meta/mcp' || requestPath.startsWith('/api/meta/mcp/');
      const configuredBackendOrigin = backendAllowedOrigins.find((configuredOrigin) => configuredOrigin === origin);
      const configuredMcpOrigin = isMcpRoute
        ? mcpAllowedOrigins.find((configuredOrigin) => configuredOrigin === origin)
        : undefined;
      if (isMcpRoute && (configuredBackendOrigin || configuredMcpOrigin)) {
        // Reflect only a value sourced from trusted deployment configuration; MCP is never credentialed.
        res.setHeader('Access-Control-Allow-Origin', configuredBackendOrigin ?? configuredMcpOrigin!);
      } else if (!isMcpRoute && configuredBackendOrigin) {
        // The header value is the matched trusted configuration value, not the request header.
        res.setHeader('Access-Control-Allow-Origin', configuredBackendOrigin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
      } else {
        serverLogStore.append({
          severity: 'warning',
          category: 'security',
          code: 'HTTP.ORIGIN_REJECTED',
          message: 'Blocked disallowed request origin on API/V1 route.',
          fields: { method: req.method, path: requestPath.slice(0, 80) },
        }, 'server');
        res.status(403).json({ error: 'Forbidden: Origin is not allowed.' });
        return;
      }
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Accept, Authorization, Content-Type, Last-Event-ID, Mcp-Method, Mcp-Name, Mcp-Protocol-Version, Mcp-Session-Id, X-Meta-Api-Key, X-Mungil-AI-Provider, X-Mungil-AI-Key, X-Mungil-AI-Account, X-Mungil-AI-Model, X-Mungil-Image-Provider, X-Mungil-Image-Key, X-Mungil-Image-Account, X-Mungil-Provider-Keys, X-Mungil-Gemini-Key, X-Mungil-Search-Key, X-Mungil-Prefer-User-Keys');
      if (isMcpRoute) {
        res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, MCP-Protocol-Version');
      }
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });



  const mcpOAuth =
    options.oauthServer ??
    new McpOAuthAuthorizationServer(
      createProductionMcpOAuthStore(process.env, { allowFailClosedInProduction: true }),
    );

  // Origin, Referer and Fetch Metadata are browser/CORS signals only, never authentication.
  // Browser API access requires a server-verified OAuth session; machine clients use the
  // server-only gateway bearer token.
  const requireBrowserOrApiToken = async (req: Request, res: Response, next: NextFunction) => {
    const sessionId = parseCookieHeader(req.get('cookie'))[OAUTH_SESSION_COOKIE_NAME];
    if (sessionId) {
      let session: Awaited<ReturnType<McpOAuthAuthorizationServer['getSession']>> = null;
      try {
        session = await mcpOAuth.getSession(sessionId);
      } catch (error) {
        if (error instanceof McpOAuthStoreUnavailableError) {
          res.status(503).json({ error: 'OAuth storage is temporarily unavailable.' });
          return;
        }
        res.status(500).json({ error: 'OAuth session lookup failed.' });
        return;
      }
      if (session) {
        const isMutation = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
        const origin = req.get('origin');
        const originAllowed = isAllowedCookieMutationOrigin(origin, PORT) ||
          Boolean(origin && backendAllowedOrigins.includes(origin));
        if (isMutation && !originAllowed) {
          res.status(403).json({ error: 'Forbidden: valid Origin required for cookie-authenticated mutations.' });
          return;
        }
        res.locals.authPrincipal = { kind: 'user', subject: session.user.sub } satisfies AuthenticatedPrincipal;
        next();
        return;
      }
    }
    requireApiToken(req, res, () => {
      // The shared server-only bearer token is an explicitly privileged service principal.
      res.locals.authPrincipal = { kind: 'service', subject: 'server-api-token' } satisfies AuthenticatedPrincipal;
      next();
    });
  };

  // AI & Media route middleware: verified Firebase Bearer tokens establish a
  // dedicated `firebase-user` principal; invalid Bearer tokens ALWAYS fail
  // closed without falling back to OAuth session cookies or dev-open access.
  const requireAiAppAuth = async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.get('authorization');
    const bearer = extractBearerToken(authHeader);
    const expectedServiceToken = process.env.MUNGIL_API_TOKEN?.trim() || '';

    if (bearer) {
      if (expectedServiceToken && verifyApiBearerToken(authHeader, expectedServiceToken)) {
        res.locals.authPrincipal = { kind: 'service', subject: 'server-api-token' } satisfies AuthenticatedPrincipal;
        next();
        return;
      }

      if (!firebaseTokenVerifier) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-engine", error="invalid_token"');
        res.status(401).json({
          error: 'Unauthorized: valid Bearer token required.',
          code: 'FIREBASE_AUTH_UNCONFIGURED',
        });
        return;
      }

      try {
        const verified = await firebaseTokenVerifier.verifyIdToken(bearer);
        res.locals.authPrincipal = {
          kind: 'firebase-user',
          subject: verified.uid,
          emailVerified: verified.emailVerified,
          authTimeSec: verified.authTimeSec,
        } satisfies AuthenticatedPrincipal;
        next();
        return;
      } catch (error) {
        if (error instanceof FirebaseTokenVerificationError) {
          if (error.status === 401) {
            res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-engine", error="invalid_token"');
          }
          res.status(error.status).json({ error: error.message, code: error.code });
          return;
        }
        res.status(401).json({
          error: 'Unauthorized: valid Bearer token required.',
          code: 'FIREBASE_VERIFICATION_FAILED',
        });
        return;
      }
    }

    await requireBrowserOrApiToken(req, res, next);
  };

  const defaultFirebaseRevocationStore: FirebaseRevocationWatermarkStore | undefined =
    options.firebaseTokenVerifier?.revocationStore ??
    (sharedQuotaConfigured
      ? new UpstashFirebaseRevocationStore({ url: redisUrl!, token: redisToken! })
      : process.env.NODE_ENV !== 'production'
        ? new InMemoryFirebaseRevocationStore()
        : undefined);

  const configuredFirebaseProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const firebaseTokenVerifier: FirebaseIdTokenVerifier | null =
    options.firebaseTokenVerifier ??
    (isValidFirebaseProjectId(configuredFirebaseProjectId)
      ? new FirebaseIdTokenVerifier({
          projectId: configuredFirebaseProjectId,
          revocationStore: defaultFirebaseRevocationStore,
        })
      : null);

  const firebaseWebApiKey = process.env.FIREBASE_WEB_API_KEY?.trim() ?? '';
  const firebaseAccountStatusLookup = options.firebaseAccountStatusLookup ??
    ((idToken: string) => lookupFirebaseAccountStatus(idToken, { webApiKey: firebaseWebApiKey }));

  const providerVaultStore: ProviderVaultServerStore | null =
    options.providerVaultStore ?? createProductionProviderVaultStore(process.env);
  const resolveProviderVaultRuntime = ():
    | { ok: true; store: ProviderVaultServerStore; keyring: ProviderVaultKeyring }
    | { ok: false; status: number; code: string; error: string } => {
    if (!providerVaultStore) {
      return {
        ok: false,
        status: 503,
        code: 'PROVIDER_VAULT_UNAVAILABLE',
        error: 'Personal provider vault storage is not configured for this deployment.',
      };
    }
    if (options.providerVaultKeyring) {
      return { ok: true, store: providerVaultStore, keyring: options.providerVaultKeyring };
    }
    try {
      const keyring = parseProviderVaultKeyring(process.env.MUNGIL_PROVIDER_VAULT_KEYRING);
      return { ok: true, store: providerVaultStore, keyring };
    } catch {
      return {
        ok: false,
        status: 503,
        code: 'PROVIDER_VAULT_UNAVAILABLE',
        error: 'Personal provider vault encryption keyring is not configured for this deployment.',
      };
    }
  };

  const LEGACY_SECRET_HEADER_NAMES = [
    'x-mungil-provider-keys',
    'x-mungil-gemini-key',
    'x-mungil-search-key',
    'x-mungil-ai-key',
    'x-mungil-image-key',
    'x-meta-api-key',
  ] as const;

  const hasLegacyProviderSecretHeader = (req: Request): boolean =>
    LEGACY_SECRET_HEADER_NAMES.some((headerName) => Boolean(req.get(headerName)?.trim()));

  const resolveScopedRequestProviderContext = async (
    req: Request,
    res: Response,
    allowedEnvKeys: readonly string[],
  ): Promise<
    | { aborted: true }
    | {
        aborted: false;
        env: Record<string, string | undefined>;
        usedPersonalCredential: boolean;
        preferences: ProviderVaultPreferences | null;
        vaultActiveForPrincipal: boolean;
      }
  > => {
    if (options.rejectLegacyProviderHeaders === true && hasLegacyProviderSecretHeader(req)) {
      res.status(400).json({
        error: 'Legacy provider secret headers are disabled. Use personal Provider Vault authentication.',
        code: 'LEGACY_SECRET_HEADERS_DISABLED',
      });
      return { aborted: true };
    }

    const principal = res.locals.authPrincipal as AuthenticatedPrincipal | undefined;
    if (principal?.kind === 'firebase-user') {
      const runtime = resolveProviderVaultRuntime();
      if (runtime.ok) {
        try {
          const envelope = await runtime.store.getEnvelope(principal.subject);
          if (envelope) {
            if (hasLegacyProviderSecretHeader(req)) {
              res.status(400).json({
                error: 'Legacy provider secret headers cannot be combined with an encrypted server vault.',
                code: 'LEGACY_SECRET_HEADERS_DISABLED',
              });
              return { aborted: true };
            }
            const decrypted = decryptProviderSecrets({
              envelope,
              expectedOwnerId: principal.subject,
              keyring: runtime.keyring,
            });
            const scoped = resolveScopedEnvFromDecryptedSecrets({
              baseEnv: process.env,
              secrets: decrypted.secrets,
              preferences: decrypted.preferences,
              allowedEnvKeys,
            });
            return {
              aborted: false,
              env: scoped.env,
              usedPersonalCredential: scoped.usedPersonalCredential,
              preferences: decrypted.preferences,
              vaultActiveForPrincipal: true,
            };
          }
        } catch (error) {
          handleVaultRouteError(error, res, 'Unable to resolve personal provider vault.');
          return { aborted: true };
        }
      }
    }

    // OAuth-only and service principals never touch any Firebase user's vault.
    // Compatibility header resolution applies only when legacy headers are permitted.
    const env = options.rejectLegacyProviderHeaders === true
      ? { ...process.env }
      : getRequestProviderEnv(req, allowedEnvKeys);
    const usedPersonalCredential = allowedEnvKeys.some((envKey) => {
      const resolvedVal = env[envKey]?.trim();
      const baseVal = process.env[envKey]?.trim();
      return Boolean(resolvedVal && resolvedVal !== baseVal);
    });
    return {
      aborted: false,
      env,
      usedPersonalCredential,
      preferences: null,
      vaultActiveForPrincipal: false,
    };
  };

  // Dedicated Firebase-only authentication middleware for personal Provider Vault operations.
  // Rejects MUNGIL_API_TOKEN service tokens, MCP OAuth cookies/tokens, and caller-supplied UIDs.
  const requireFirebaseVaultAuth = async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.get('authorization');
    const bearer = extractBearerToken(authHeader);
    if (!bearer) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-firebase-vault"');
      res.status(401).json({ error: 'Unauthorized: Firebase ID token required.', code: 'FIREBASE_TOKEN_MISSING' });
      return;
    }

    const expectedServiceToken = process.env.MUNGIL_API_TOKEN?.trim() || '';
    if (expectedServiceToken && verifyApiBearerToken(authHeader, expectedServiceToken)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-firebase-vault", error="invalid_token"');
      res.status(401).json({
        error: 'Personal vault endpoints require a Firebase user ID token, not a service token.',
        code: 'FIREBASE_AUTH_REQUIRED',
      });
      return;
    }

    if (!firebaseTokenVerifier) {
      res.status(503).json({
        error: 'Firebase authentication is not configured for this deployment.',
        code: 'FIREBASE_AUTH_UNCONFIGURED',
      });
      return;
    }

    try {
      const verified = await firebaseTokenVerifier.verifyIdToken(bearer);
      const account = await firebaseAccountStatusLookup(bearer);
      if (account.uid !== verified.uid || account.disabled || !account.emailVerified ||
          verified.authTimeSec < account.validSince) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-firebase-vault", error="invalid_token"');
        res.status(401).json({
          error: 'Firebase account is disabled, unverified, or its session has been revoked.',
          code: 'FIREBASE_ACCOUNT_INACTIVE',
        });
        return;
      }
      res.locals.authPrincipal = {
        kind: 'firebase-user',
        subject: verified.uid,
        emailVerified: verified.emailVerified,
        authTimeSec: verified.authTimeSec,
      } satisfies AuthenticatedPrincipal;
      next();
    } catch (error) {
      if (error instanceof FirebaseTokenVerificationError) {
        if (error.status === 401) {
          res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-firebase-vault", error="invalid_token"');
        }
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      const errorCode = error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
      if (errorCode === 'INVALID_ACCOUNT_TOKEN') {
        res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-firebase-vault", error="invalid_token"');
        res.status(401).json({ error: 'Firebase account session is invalid or expired.', code: 'FIREBASE_ACCOUNT_INACTIVE' });
        return;
      }
      res.status(503).json({
        error: 'Firebase account status validation is temporarily unavailable.',
        code: 'FIREBASE_ACCOUNT_STATUS_UNAVAILABLE',
      });
    }
  };
  const resolveOAuthIssuer = (): string => {
    const raw = process.env.OAUTH_ISSUER?.trim() || process.env.APP_URL?.trim() || `http://localhost:${PORT}`;
    return raw.replace(/\/+$/, '');
  };
  const resolveMcpRequiredScope = (method: string): string | null => {
    if (method === 'tools/list' || method === 'tools/call') return 'mcp:tools';
    if (
      method === 'resources/list' ||
      method === 'resources/read' ||
      method === 'resources/templates/list' ||
      method === 'resources/subscribe' ||
      method === 'resources/unsubscribe'
    ) {
      return 'mcp:resources';
    }
    if (method === 'prompts/list' || method === 'prompts/get') return 'mcp:prompts';
    return null;
  };
  const requireMcpAuth = async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.get('authorization');
    const bearer = extractBearerToken(authHeader);
    const expectedToken = process.env.MUNGIL_API_TOKEN?.trim() || '';
    const issuer = resolveOAuthIssuer();

    if (expectedToken && bearer && verifyApiBearerToken(authHeader, expectedToken)) {
      next();
      return;
    }

    if (bearer) {
      let verified: Awaited<ReturnType<McpOAuthAuthorizationServer['verifyAccessToken']>>;
      try {
        verified = await mcpOAuth.verifyAccessToken(bearer, {
          expectedIssuer: issuer,
          expectedAudience: `${issuer}/api/mcp`,
        });
      } catch (error) {
        if (error instanceof McpOAuthStoreUnavailableError) {
          res.status(503).json({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32002, message: 'OAuth verification storage is temporarily unavailable.' },
          });
          return;
        }
        res.status(500).json({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32002, message: 'OAuth verification failed.' },
        });
        return;
      }
      if (verified.ok) {
        (req as Request & { mcpOAuthClaims?: VerifiedMcpAccessToken }).mcpOAuthClaims = verified.claims;
        next();
        return;
      }
      res.setHeader('WWW-Authenticate', mcpOAuth.buildWwwAuthenticateHeader(issuer, { error: verified.error }));
      res.status(verified.status).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: 'Unauthorized: invalid or expired Bearer access token.' },
      });
      return;
    }

    if (!isProductionApiTokenConfigured(process.env.MUNGIL_API_TOKEN, process.env.NODE_ENV)) {
      res.setHeader('WWW-Authenticate', mcpOAuth.buildWwwAuthenticateHeader(issuer));
      res.status(503).json({ error: 'API authentication is not configured for this deployment.' });
      return;
    }

    if (!expectedToken) {
      // Development/test zero-config when MUNGIL_API_TOKEN is unset
      next();
      return;
    }

    res.setHeader('WWW-Authenticate', mcpOAuth.buildWwwAuthenticateHeader(issuer));
    res.status(401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: valid Bearer token required.' } });
  };

  app.use('/.well-known', noStoreMiddleware, (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Accept, Authorization, Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use('/oauth', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: oauthRateStore, message: { error: 'OAuth rate limit exceeded.' } }), (req: Request, res: Response, next: NextFunction) => {
    const origin = req.get('origin');
    const configuredBackendOrigin = origin
      ? backendAllowedOrigins.find((configuredOrigin) => configuredOrigin === origin)
      : undefined;
    if (configuredBackendOrigin) {
      // Credentialed OAuth CORS uses only a value matched from trusted deployment configuration.
      res.setHeader('Access-Control-Allow-Origin', configuredBackendOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    } else if (req.path === '/jwks' || req.path === '/token' || req.path === '/register' || req.path === '/revoke' || req.path === '/introspect') {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Accept, Authorization, Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use('/api/auth', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: apiAuthRateStore, message: { error: 'Auth rate limit exceeded.' } }), (req: Request, res: Response, next: NextFunction) => {
    const origin = req.get('origin');
    const configuredBackendOrigin = origin
      ? backendAllowedOrigins.find((configuredOrigin) => configuredOrigin === origin)
      : undefined;
    if (configuredBackendOrigin) {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    next();
  });
  app.use('/auth/callback', noStoreMiddleware);

  app.use('/api/mcp', noStoreMiddleware, (req: Request, res: Response, next: NextFunction) => {
    if (!isMcpOriginAllowed(req.get('origin'), mcpAllowedOriginsConfig)) {
      res.status(403).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Forbidden: Origin is not allowed.' } });
      return;
    }
    next();
  });
  app.use('/api/meta/mcp', noStoreMiddleware, (req: Request, res: Response, next: NextFunction) => {
    if (!isMcpOriginAllowed(req.get('origin'), mcpAllowedOriginsConfig)) {
      res.status(403).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Forbidden: Origin is not allowed.' } });
      return;
    }
    next();
  });
  // Rate-limit every attempt before authentication and body parsing; failed token
  // guesses and malformed-body floods must consume the same bounded IP budget.
  app.use('/api/mcp', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: mcpRateStore, message: { error: 'Rate limit exceeded. Please wait before retrying.' } }), requireMcpAuth, createInFlightMiddleware(MAX_MCP_IN_FLIGHT), express.json({ limit: MAX_MCP_HTTP_BODY_BYTES, inflate: false }), sanitizeJsonBody);
  app.use('/v1/generations', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: generationRateStore, message: { error: 'Rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(MAX_GENERATION_IN_FLIGHT), express.json({ limit: MAX_GENERATION_HTTP_BODY_BYTES, inflate: false }), sanitizeJsonBody);
  app.use('/api/ai/guide', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: guideRateStore, message: { error: 'Rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(MAX_GUIDE_IN_FLIGHT), express.json({ limit: MAX_GUIDE_HTTP_BODY_BYTES, inflate: false }), sanitizeJsonBody);
  app.use('/api/ai/prompt-director', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: promptDirectorRateStore, message: { error: 'Prompt director rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(2), express.json({ limit: '32kb', inflate: false }), sanitizeJsonBody);
  app.post('/api/ai/generate-game', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: aiGameGenRateStore, message: { error: 'AI game generation rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(2), express.json({ limit: '256kb', inflate: false }), sanitizeJsonBody);
  app.post('/api/ai/decisions', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: decisionsRateStore, message: { error: 'Decisions API rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(4), express.json({ limit: '16mb', inflate: false }), sanitizeJsonBody);
  app.post('/api/ai/compile-production', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: compileProdRateStore, message: { error: 'Compile production rate limit exceeded.' } }), requireBrowserOrApiToken, createInFlightMiddleware(4), express.json({ limit: '256kb', inflate: false }), sanitizeJsonBody);
  app.post('/api/canonical/validate', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: canonicalRateStore, message: { error: 'Canonical validation rate limit exceeded.' } }), requireBrowserOrApiToken, createInFlightMiddleware(4), express.json({ limit: '256kb', inflate: false }), sanitizeJsonBody);
  app.use('/api/ai/providers', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: providerRegistryRateStore, message: { error: 'Provider registry rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth);
  app.use('/api/ai/web/search', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: webSearchRateStore, message: { error: 'Web search rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(4), express.json({ limit: '32kb', inflate: false }), sanitizeJsonBody);
  app.use('/api/meta/mcp', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: metaMcpRateStore, message: { error: 'Meta MCP rate limit exceeded. Please wait before retrying.' } }), requireApiToken, createInFlightMiddleware(2), express.json({ limit: '32kb', inflate: false }), sanitizeJsonBody);
  app.use('/api/images/gemini', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: geminiImageRateStore, message: { error: 'Gemini image rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(2), express.json({ limit: '4mb', inflate: false }), sanitizeJsonBody);
  app.post('/api/ai/music', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: musicRateStore, message: { error: 'Music generation rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(2), express.json({ limit: '4mb', inflate: false }), sanitizeJsonBody);
  app.post('/api/ai/video', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: videoRateStore, message: { error: 'Video generation rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(2), express.json({ limit: '4mb', inflate: false }), sanitizeJsonBody);
  app.get('/api/ai/video/files/:fileId/download', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: videoDownloadRateStore, message: { error: 'Video download rate limit exceeded.' } }), requireAiAppAuth, createInFlightMiddleware(4));
  app.get('/api/ai/video/jobs/:jobId', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: videoJobPollRateStore, message: { error: 'Video job polling rate limit exceeded.' } }), requireAiAppAuth, createInFlightMiddleware(4));
  app.post('/api/ai/video/jobs/:jobId/cancel', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: videoJobCancelRateStore, message: { error: 'Video job cancellation rate limit exceeded.' } }), requireAiAppAuth, createInFlightMiddleware(2));
  app.post('/api/ai/playable-world/session', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: playableWorldRateStore, message: { error: 'Playable world session rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(2), express.json({ limit: '128kb', inflate: false }), sanitizeJsonBody);
  app.use('/api/images', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: imageRateStore, message: { error: 'Rate limit exceeded. Please wait before retrying.' } }), requireAiAppAuth, createInFlightMiddleware(MAX_IMAGE_IN_FLIGHT), express.json({ limit: MAX_IMAGE_HTTP_BODY_BYTES, inflate: false }), sanitizeJsonBody);
  app.use('/api/diagnostics/logs', noStoreMiddleware, rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, ipv6Subnet: 56, store: diagnosticsRateStore, message: { error: 'Diagnostics log rate limit exceeded. Please wait before retrying.' } }), requireBrowserOrApiToken, createInFlightMiddleware(4), express.json({ limit: '64kb', inflate: false }), sanitizeJsonBody);

  const vaultReadRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ipv6Subnet: 56,
    store: vaultReadRateStore,
    message: { error: 'Provider vault read rate limit exceeded. Please wait before retrying.' },
  });
  const vaultWriteRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ipv6Subnet: 56,
    store: vaultWriteRateStore,
    message: { error: 'Provider vault write rate limit exceeded. Please wait before retrying.' },
  });
  const vaultRevokeRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ipv6Subnet: 56,
    store: vaultRevokeRateStore,
    message: { error: 'Session revocation rate limit exceeded. Please wait before retrying.' },
  });

  const handleVaultRouteError = (error: unknown, res: Response, fallbackMessage: string) => {
    if (error instanceof ProviderVaultStoreUnavailableError || error instanceof ProviderVaultConcurrencyError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    if (error instanceof ProviderVaultCryptoError) {
      const safeStatus = error.status === 400 || error.status === 403 || error.status === 413 || error.status === 503
        ? error.status
        : 500;
      res.status(safeStatus).json({ error: error.message, code: error.code });
      return;
    }
    if (error instanceof FirebaseTokenVerificationError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    res.status(500).json({ error: fallbackMessage, code: 'PROVIDER_VAULT_ERROR' });
  };

  const getVerifiedFirebaseVaultPrincipal = (res: Response): string | null => {
    const principal = res.locals.authPrincipal as AuthenticatedPrincipal | undefined;
    if (!principal || principal.kind !== 'firebase-user') {
      res.status(401).json({ error: 'Firebase user authentication required.', code: 'FIREBASE_AUTH_REQUIRED' });
      return null;
    }
    return principal.subject;
  };

  app.get('/api/user/provider-vault', noStoreMiddleware, vaultReadRateLimit, requireFirebaseVaultAuth, async (_req: Request, res: Response) => {
    const ownerId = getVerifiedFirebaseVaultPrincipal(res);
    if (!ownerId) return;
    const runtime = resolveProviderVaultRuntime();
    if (!runtime.ok) {
      res.status(runtime.status).json({ error: runtime.error, code: runtime.code });
      return;
    }
    try {
      const envelope = await runtime.store.getEnvelope(ownerId);
      if (!envelope) {
        res.json({
          ok: true,
          vault: summarizeProviderVaultMetadata({ ownerId, envelope: null, secrets: null }),
        });
        return;
      }
      const decrypted = decryptProviderSecrets({
        envelope,
        expectedOwnerId: ownerId,
        keyring: runtime.keyring,
      });
      res.json({
        ok: true,
        vault: summarizeProviderVaultMetadata({
          ownerId,
          envelope,
          secrets: decrypted.secrets,
        }),
      });
    } catch (error) {
      handleVaultRouteError(error, res, 'Unable to read provider vault metadata.');
    }
  });

  app.put(
    '/api/user/provider-vault',
    noStoreMiddleware,
    vaultWriteRateLimit,
    requireFirebaseVaultAuth,
    createInFlightMiddleware(4),
    express.json({ limit: '16kb', inflate: false }),
    sanitizeJsonBody,
    async (req: Request, res: Response) => {
      const ownerId = getVerifiedFirebaseVaultPrincipal(res);
      if (!ownerId) return;
      const runtime = resolveProviderVaultRuntime();
      if (!runtime.ok) {
        res.status(runtime.status).json({ error: runtime.error, code: runtime.code });
        return;
      }
      if (!isPlainJsonObject(req.body)) {
        res.status(400).json({ error: 'Request body must be a JSON object.', code: 'VAULT_INVALID_BODY' });
        return;
      }

      const allowedPutKeys = new Set([
        'preferences',
        'secrets',
        'keys',
        'preferUserKeys',
        'preferredTextProvider',
        'preferredImageProvider',
        // Explicitly ignored spoofing keys: owner is derived exclusively from verified Firebase token UID.
        'uid',
        'ownerId',
      ]);
      for (const key of Object.keys(req.body)) {
        if (!allowedPutKeys.has(key)) {
          res.status(400).json({ error: `Unsupported field "${key}" in provider vault payload.`, code: 'VAULT_INVALID_BODY' });
          return;
        }
      }

      try {
        const existingEnvelope = await runtime.store.getEnvelope(ownerId);
        let mergedSecrets: Partial<UserProviderKeysMap> = {};
        let nextPrefsInput: Record<string, unknown> = existingEnvelope ? { ...existingEnvelope.preferences } : {};

        if (existingEnvelope) {
          const existingDecrypted = decryptProviderSecrets({
            envelope: existingEnvelope,
            expectedOwnerId: ownerId,
            keyring: runtime.keyring,
          });
          mergedSecrets = { ...existingDecrypted.secrets };
        }

        const rawPreferences = req.body.preferences !== undefined
          ? req.body.preferences
          : {
              ...(req.body.preferUserKeys !== undefined ? { preferUserKeys: req.body.preferUserKeys } : {}),
              ...(req.body.preferredTextProvider !== undefined ? { preferredTextProvider: req.body.preferredTextProvider } : {}),
              ...(req.body.preferredImageProvider !== undefined ? { preferredImageProvider: req.body.preferredImageProvider } : {}),
            };
        if (!isPlainJsonObject(rawPreferences)) {
          res.status(400).json({ error: 'preferences must be a JSON object.', code: 'VAULT_INVALID_PREFERENCES' });
          return;
        }
        nextPrefsInput = { ...nextPrefsInput, ...rawPreferences };
        const preferences: ProviderVaultPreferences = validateStrictProviderPreferences(nextPrefsInput);

        const rawSecretsPatch = req.body.secrets !== undefined ? req.body.secrets : req.body.keys;
        if (rawSecretsPatch !== undefined) {
          const validatedPatch = validateStrictProviderSecretsMap(rawSecretsPatch);
          for (const field of USER_PROVIDER_KEY_FIELDS) {
            const incoming = validatedPatch[field];
            if (typeof incoming === 'string' && incoming.length > 0) {
              mergedSecrets[field] = incoming;
            }
          }
        }

        const nowIso = new Date().toISOString();
        const nextEnvelope = encryptProviderSecrets({
          ownerId,
          keyring: runtime.keyring,
          secrets: mergedSecrets,
          preferences,
          nowIso,
          createdAtIso: existingEnvelope?.createdAt ?? nowIso,
          ...(existingEnvelope?.migratedFromLegacyAt ? { migratedFromLegacyAt: existingEnvelope.migratedFromLegacyAt } : {}),
        });

        await runtime.store.putEnvelope(ownerId, nextEnvelope, {
          expectedUpdatedAt: existingEnvelope?.updatedAt ?? null,
        });

        const readBackEnvelope = await runtime.store.getEnvelope(ownerId);
        if (!readBackEnvelope) {
          throw new ProviderVaultStoreUnavailableError('Provider vault write could not be verified.');
        }
        const readBackDecrypted = decryptProviderSecrets({
          envelope: readBackEnvelope,
          expectedOwnerId: ownerId,
          keyring: runtime.keyring,
        });
        if (!verifyDecryptedProviderSecretsMatch(mergedSecrets, readBackDecrypted.secrets)) {
          throw new ProviderVaultCryptoError('VAULT_READBACK_MISMATCH', 'Provider vault write verification failed.', 500);
        }

        res.status(200).json({
          ok: true,
          vault: summarizeProviderVaultMetadata({
            ownerId,
            envelope: readBackEnvelope,
            secrets: readBackDecrypted.secrets,
          }),
        });
      } catch (error) {
        handleVaultRouteError(error, res, 'Unable to update provider vault.');
      }
    },
  );

  app.delete('/api/user/provider-vault/:provider', noStoreMiddleware, vaultWriteRateLimit, requireFirebaseVaultAuth, createInFlightMiddleware(4), async (req: Request, res: Response) => {
    const ownerId = getVerifiedFirebaseVaultPrincipal(res);
    if (!ownerId) return;
    const runtime = resolveProviderVaultRuntime();
    if (!runtime.ok) {
      res.status(runtime.status).json({ error: runtime.error, code: runtime.code });
      return;
    }

    const providerId = typeof req.params.provider === 'string' ? req.params.provider.trim() : '';
    const fieldsToRemove = PROVIDER_TO_KEY_FIELDS[providerId];
    if (!fieldsToRemove) {
      res.status(400).json({ error: 'Unknown provider identifier.', code: 'VAULT_UNKNOWN_PROVIDER' });
      return;
    }

    try {
      const existingEnvelope = await runtime.store.getEnvelope(ownerId);
      if (!existingEnvelope) {
        res.status(200).json({
          ok: true,
          deletedProvider: providerId,
          changed: false,
          vault: summarizeProviderVaultMetadata({ ownerId, envelope: null, secrets: null }),
        });
        return;
      }

      const decrypted = decryptProviderSecrets({
        envelope: existingEnvelope,
        expectedOwnerId: ownerId,
        keyring: runtime.keyring,
      });
      const updatedSecrets: Partial<UserProviderKeysMap> = { ...decrypted.secrets };
      let changed = false;
      for (const field of fieldsToRemove) {
        if (updatedSecrets[field]) {
          delete updatedSecrets[field];
          changed = true;
        }
      }

      if (!changed) {
        res.status(200).json({
          ok: true,
          deletedProvider: providerId,
          changed: false,
          vault: summarizeProviderVaultMetadata({
            ownerId,
            envelope: existingEnvelope,
            secrets: updatedSecrets,
          }),
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextEnvelope = encryptProviderSecrets({
        ownerId,
        keyring: runtime.keyring,
        secrets: updatedSecrets,
        preferences: decrypted.preferences,
        nowIso,
        createdAtIso: existingEnvelope.createdAt,
        ...(existingEnvelope.migratedFromLegacyAt ? { migratedFromLegacyAt: existingEnvelope.migratedFromLegacyAt } : {}),
      });
      await runtime.store.putEnvelope(ownerId, nextEnvelope, {
        expectedUpdatedAt: existingEnvelope.updatedAt,
      });

      const readBackEnvelope = await runtime.store.getEnvelope(ownerId);
      if (!readBackEnvelope) {
        throw new ProviderVaultStoreUnavailableError('Provider vault deletion could not be verified.');
      }
      const readBackDecrypted = decryptProviderSecrets({
        envelope: readBackEnvelope,
        expectedOwnerId: ownerId,
        keyring: runtime.keyring,
      });
      if (!verifyDecryptedProviderSecretsMatch(updatedSecrets, readBackDecrypted.secrets)) {
        throw new ProviderVaultCryptoError('VAULT_READBACK_MISMATCH', 'Provider vault update verification failed.', 500);
      }

      res.status(200).json({
        ok: true,
        deletedProvider: providerId,
        changed: true,
        vault: summarizeProviderVaultMetadata({
          ownerId,
          envelope: readBackEnvelope,
          secrets: readBackDecrypted.secrets,
        }),
      });
    } catch (error) {
      handleVaultRouteError(error, res, 'Unable to remove provider credentials.');
    }
  });

  app.delete('/api/user/provider-vault', noStoreMiddleware, vaultWriteRateLimit, requireFirebaseVaultAuth, createInFlightMiddleware(4), async (_req: Request, res: Response) => {
    const ownerId = getVerifiedFirebaseVaultPrincipal(res);
    if (!ownerId) return;
    const runtime = resolveProviderVaultRuntime();
    if (!runtime.ok) {
      res.status(runtime.status).json({ error: runtime.error, code: runtime.code });
      return;
    }
    try {
      const deleted = await runtime.store.deleteEnvelope(ownerId);
      res.status(200).json({
        ok: true,
        deleted,
        vault: summarizeProviderVaultMetadata({ ownerId, envelope: null, secrets: null }),
      });
    } catch (error) {
      handleVaultRouteError(error, res, 'Unable to delete provider vault.');
    }
  });

  app.post(
    '/api/user/provider-vault/migrate',
    noStoreMiddleware,
    vaultWriteRateLimit,
    requireFirebaseVaultAuth,
    createInFlightMiddleware(2),
    express.json({ limit: '16kb', inflate: false }),
    sanitizeJsonBody,
    async (req: Request, res: Response) => {
      const ownerId = getVerifiedFirebaseVaultPrincipal(res);
      if (!ownerId) return;
      const runtime = resolveProviderVaultRuntime();
      if (!runtime.ok) {
        res.status(runtime.status).json({ error: runtime.error, code: runtime.code });
        return;
      }

      if (req.body !== undefined) {
        if (!isPlainJsonObject(req.body)) {
          res.status(400).json({ error: 'Request body must be a JSON object.', code: 'VAULT_INVALID_BODY' });
          return;
        }
        const allowedMigrateKeys = new Set(['legacyVault', 'uid', 'ownerId']);
        for (const key of Object.keys(req.body)) {
          if (!allowedMigrateKeys.has(key)) {
            res.status(400).json({ error: `Unsupported field "${key}" in migration payload.`, code: 'VAULT_INVALID_BODY' });
            return;
          }
        }
      }

      try {
        const existingEnvelope = await runtime.store.getEnvelope(ownerId);
        const bodyLegacy = isPlainJsonObject(req.body) ? req.body.legacyVault : undefined;
        let legacyRaw: unknown = bodyLegacy;
        if (legacyRaw === undefined) {
          legacyRaw = runtime.store.getLegacyPlaintext ? await runtime.store.getLegacyPlaintext(ownerId) : null;
        }

        if (!legacyRaw) {
          if (existingEnvelope) {
            const decrypted = decryptProviderSecrets({
              envelope: existingEnvelope,
              expectedOwnerId: ownerId,
              keyring: runtime.keyring,
            });
            res.status(200).json({
              ok: true,
              status: 'already-migrated',
              readBackVerified: true,
              vault: summarizeProviderVaultMetadata({ ownerId, envelope: existingEnvelope, secrets: decrypted.secrets }),
            });
            return;
          }
          res.status(200).json({
            ok: true,
            status: 'no-legacy-record',
            readBackVerified: true,
            vault: summarizeProviderVaultMetadata({ ownerId, envelope: null, secrets: null }),
          });
          return;
        }

        const parsedLegacy = parseLegacyPlaintextProviderVault(legacyRaw, ownerId);
        let mergedSecrets: Partial<UserProviderKeysMap> = { ...parsedLegacy.secrets };
        let finalPrefs = parsedLegacy.preferences;

        if (existingEnvelope) {
          const existingDecrypted = decryptProviderSecrets({
            envelope: existingEnvelope,
            expectedOwnerId: ownerId,
            keyring: runtime.keyring,
          });
          finalPrefs = existingDecrypted.preferences;
          for (const field of USER_PROVIDER_KEY_FIELDS) {
            if (existingDecrypted.secrets[field]) {
              mergedSecrets[field] = existingDecrypted.secrets[field];
            }
          }
        }

        const nowIso = new Date().toISOString();
        const nextEnvelope = encryptProviderSecrets({
          ownerId,
          keyring: runtime.keyring,
          secrets: mergedSecrets,
          preferences: finalPrefs,
          nowIso,
          createdAtIso: existingEnvelope?.createdAt ?? parsedLegacy.createdAt ?? nowIso,
          migratedFromLegacyAt: existingEnvelope?.migratedFromLegacyAt ?? nowIso,
        });

        await runtime.store.putEnvelope(ownerId, nextEnvelope, {
          expectedUpdatedAt: existingEnvelope?.updatedAt ?? null,
        });

        const verifyEnvelope = await runtime.store.getEnvelope(ownerId);
        if (!verifyEnvelope) {
          throw new ProviderVaultStoreUnavailableError('Migrated vault envelope could not be read back.');
        }
        const verifyDecrypted = decryptProviderSecrets({
          envelope: verifyEnvelope,
          expectedOwnerId: ownerId,
          keyring: runtime.keyring,
        });
        if (!verifyDecryptedProviderSecretsMatch(mergedSecrets, verifyDecrypted.secrets)) {
          throw new ProviderVaultCryptoError('VAULT_READBACK_MISMATCH', 'Migrated vault contents failed read-back comparison.', 500);
        }

        res.status(200).json({
          ok: true,
          status: existingEnvelope ? 'already-migrated' : 'migrated',
          readBackVerified: true,
          vault: summarizeProviderVaultMetadata({
            ownerId,
            envelope: verifyEnvelope,
            secrets: verifyDecrypted.secrets,
          }),
        });
      } catch (error) {
        handleVaultRouteError(error, res, 'Unable to migrate legacy provider vault.');
      }
    },
  );

  app.post('/api/user/provider-vault/revoke-sessions', noStoreMiddleware, vaultRevokeRateLimit, requireFirebaseVaultAuth, createInFlightMiddleware(4), async (_req: Request, res: Response) => {
    const ownerId = getVerifiedFirebaseVaultPrincipal(res);
    if (!ownerId) return;
    const revocationStore = firebaseTokenVerifier?.revocationStore ?? defaultFirebaseRevocationStore;
    if (!revocationStore) {
      res.status(503).json({
        error: 'Session revocation storage is not configured for this deployment.',
        code: 'FIREBASE_REVOCATION_UNAVAILABLE',
      });
      return;
    }
    try {
      const revokedAtSec = Math.floor(Date.now() / 1000);
      await revocationStore.revokeSessionsAtSec(ownerId, revokedAtSec);
      res.status(200).json({
        ok: true,
        uid: ownerId,
        revokedAtSec,
      });
    } catch (error) {
      handleVaultRouteError(error, res, 'Unable to revoke Firebase sessions.');
    }
  });

  app.use('/api/health', noStoreMiddleware);
  app.use('/oauth/token', express.urlencoded({ extended: false, limit: '32kb' }));
  app.use('/oauth/revoke', express.urlencoded({ extended: false, limit: '32kb' }));
  app.use('/oauth/introspect', express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(express.json({ limit: '128kb', inflate: false }), sanitizeJsonBody);

  // Server-only Qolbu Core Base44 gateway; upstream PAT is never exposed to clients.
  app.use('/api/base44', noStoreMiddleware, rateLimit({
    windowMs: 60_000, limit: 40, standardHeaders: 'draft-8',
    store: createRateLimitStore('base44-gateway', 40),
    legacyHeaders: false, ipv6Subnet: 56, message: { error: 'Base44 gateway rate limit exceeded.' },
  }), requireApiToken, express.json({ limit: '128kb', inflate: false }), sanitizeJsonBody, handleBase44Gateway);

  const resolvePlatform = (): DeploymentPlatformId => {
    if (process.env.VERCEL === '1') return 'vercel';
    if (process.env.K_SERVICE?.trim()) return 'cloud-run';
    return 'node';
  };

  let cachedMungilCheck: { checkedAt: number; ok: boolean; trap: string; steps: number } | null = null;
  let cachedRedisCheck: { checkedAt: number; ok: boolean } | null = null;
  let cachedOauthRedisCheck: { checkedAt: number; ok: boolean } | null = null;

  const evaluateReadiness = async (): Promise<{ ready: boolean; checks: RuntimeReadinessChecks }> => {
    const now = Date.now();
    const isProdRuntime = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1' || Boolean(process.env.K_SERVICE?.trim());

    let frontendBundle: RuntimeReadinessChecks['frontendBundle'];
    if (options.serveFrontend === false) {
      frontendBundle = { ok: true, status: 'api-only' };
    } else if (isProdRuntime) {
      if (!fs.existsSync(DIST_DIR)) {
        frontendBundle = { ok: true, status: 'api-only' };
      } else {
        const distIndex = path.join(DIST_DIR, 'index.html');
        let readable = false;
        try {
          fs.accessSync(distIndex, fs.constants.R_OK);
          readable = true;
        } catch {
          readable = false;
        }
        frontendBundle = { ok: readable, status: readable ? 'ready' : 'missing' };
      }
    } else {
      frontendBundle = { ok: true, status: 'dev-middleware' };
    }

    const contractRes = verifyCanonicalContractInvariants();

    if (!cachedMungilCheck || now - cachedMungilCheck.checkedAt > 15_000) {
      try {
        const preset = MUNGIL_PRESET_PROGRAMS[0];
        const run = preset
          ? compileAndRunMungilSource(preset.source, { optimize: true, maxSteps: 128 })
          : null;
        const ok = Boolean(run && run.compile.ok && run.vm?.trap === 'OK' && run.irOracle?.trap === 'OK');
        cachedMungilCheck = {
          checkedAt: now,
          ok,
          trap: run?.vm?.trap ?? 'ERR',
          steps: run?.vm?.steps ?? 0,
        };
      } catch {
        cachedMungilCheck = { checkedAt: now, ok: false, trap: 'EXCEPTION', steps: 0 };
      }
    }

    // Process-local quotas are suitable only for local development. Production
    // readiness requires a reachable shared store across serverless replicas.
    let quotaOk = !isProdRuntime;
    if (sharedUpstreamAiBudget) {
      if (!cachedRedisCheck || now - cachedRedisCheck.checkedAt > 5_000) {
        const pong = await sharedUpstreamAiBudget.ping();
        cachedRedisCheck = { checkedAt: now, ok: pong };
      }
      quotaOk = cachedRedisCheck.ok;
    }

    const oauthMode = mcpOAuth.getStoreMode();
    let oauthOk = oauthMode !== 'fail-closed';
    if (oauthMode === 'upstash-redis') {
      if (!cachedOauthRedisCheck || now - cachedOauthRedisCheck.checkedAt > 5_000) {
        const pong = await mcpOAuth.pingStore();
        cachedOauthRedisCheck = { checkedAt: now, ok: pong };
      }
      oauthOk = cachedOauthRedisCheck.ok;
    }
    const oauthGateRequired =
      oauthMode === 'upstash-redis' ||
      mcpOAuth.isGoogleOidcConfigured() ||
      Boolean(process.env.MUNGIL_OAUTH_ENCRYPTION_KEY?.trim());

    const tokenConfigured = isProductionApiTokenConfigured(process.env.MUNGIL_API_TOKEN, process.env.NODE_ENV);
    const tokenPresent = Boolean(process.env.MUNGIL_API_TOKEN?.trim());
    const usableToken = tokenPresent && tokenConfigured;
    const apiAuth: RuntimeReadinessChecks['apiAuth'] = {
      ok: !isProdRuntime || tokenConfigured,
      mode: usableToken ? 'bearer-configured' : (tokenPresent ? 'invalid-token' : (isProdRuntime ? 'fail-closed-unset' : 'dev-open')),
      tokenConfigured: usableToken,
    };

    const providers = getAiProviderRegistry();
    const configuredProviders = providers.filter((p) => p.configured);
    const mem = process.memoryUsage();

    const checks: RuntimeReadinessChecks = {
      frontendBundle,
      canonicalContracts: {
        ok: contractRes.ok,
        clockStepSec: Number(contractRes.clockStepSec.toFixed(6)),
      },
      mungilCompiler: {
        ok: cachedMungilCheck.ok,
        trap: cachedMungilCheck.trap,
        steps: cachedMungilCheck.steps,
      },
      quotaStore: {
        ok: quotaOk,
        mode: sharedQuotaConfigured ? 'upstash-redis' : 'process-local',
      },
      oauthStore: {
        ok: oauthOk,
        mode: oauthMode,
      },
      apiAuth,
      aiProviders: {
        ok: true,
        configuredCount: configuredProviders.length,
        configuredIds: configuredProviders.map((p) => p.id),
      },
      memory: {
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        heapTotalMb: Number((mem.heapTotal / (1024 * 1024)).toFixed(1)),
      },
    };

    const ready =
      !isDraining &&
      checks.frontendBundle.ok &&
      checks.canonicalContracts.ok &&
      checks.mungilCompiler.ok &&
      checks.quotaStore.ok &&
      (!oauthGateRequired || oauthOk) &&
      checks.apiAuth.ok;

    return { ready, checks };
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      ready: !isDraining,
      engine: 'Mungil Engine V7',
      contractVersion: CANONICAL_CONTRACT_VERSION,
      platform: resolvePlatform(),
      storageMode: sharedQuotaConfigured ? 'upstash-redis' : 'process-local',
      uptimeSec: Math.max(0, Math.floor((Date.now() - serverStartedAtMs) / 1000)),
      timestamp: new Date().toISOString(),
    });
  });

  let lastReadinessDegradedKey = '';
  let lastReadinessDegradedLoggedAtMs = 0;
  let wasReadinessDegraded = false;
  const READINESS_DEGRADED_LOG_COOLDOWN_MS = 60_000;

  app.get('/api/health/ready', async (_req: Request, res: Response) => {
    const { ready, checks } = await evaluateReadiness();
    const payload = {
      ok: ready,
      ready,
      engine: 'Mungil Engine V7' as const,
      contractVersion: CANONICAL_CONTRACT_VERSION,
      platform: resolvePlatform(),
      storageMode: sharedQuotaConfigured ? 'upstash-redis' : 'process-local',
      uptimeSec: Math.max(0, Math.floor((Date.now() - serverStartedAtMs) / 1000)),
      timestamp: new Date().toISOString(),
      checks,
    };
    if (!ready) {
      const degradedKey = [
        checks.frontendBundle.ok,
        checks.canonicalContracts.ok,
        checks.mungilCompiler.ok,
        checks.quotaStore.ok,
        checks.apiAuth.ok,
      ].join('|');
      const nowMs = Date.now();
      if (!wasReadinessDegraded || degradedKey !== lastReadinessDegradedKey || (nowMs - lastReadinessDegradedLoggedAtMs) >= READINESS_DEGRADED_LOG_COOLDOWN_MS) {
        serverLogStore.append({
          severity: 'warning',
          category: 'runtime',
          code: 'SERVER.READINESS_DEGRADED',
          message: 'Readiness probe failed one or more dependency gates.',
          fields: {
            bundleOk: checks.frontendBundle.ok,
            contractsOk: checks.canonicalContracts.ok,
            compilerOk: checks.mungilCompiler.ok,
            quotaOk: checks.quotaStore.ok,
            authOk: checks.apiAuth.ok,
          },
        }, 'server');
        lastReadinessDegradedKey = degradedKey;
        lastReadinessDegradedLoggedAtMs = nowMs;
      }
      wasReadinessDegraded = true;
      res.status(503).json(payload);
      return;
    }
    if (wasReadinessDegraded) {
      serverLogStore.append({
        severity: 'info',
        category: 'runtime',
        code: 'SERVER.READINESS_RECOVERED',
        message: 'Readiness probe dependency gates recovered.',
        fields: {
          bundleOk: checks.frontendBundle.ok,
          contractsOk: checks.canonicalContracts.ok,
          compilerOk: checks.mungilCompiler.ok,
          quotaOk: checks.quotaStore.ok,
          authOk: checks.apiAuth.ok,
        },
      }, 'server');
      wasReadinessDegraded = false;
      lastReadinessDegradedKey = '';
      lastReadinessDegradedLoggedAtMs = 0;
    }
    res.json(payload);
  });

  // Global operational logs are privileged: a normal OAuth user may submit client events,
  // but only the server-only API credential can inspect retained logs.
  app.get('/api/diagnostics/logs', requireApiToken, (req: Request, res: Response) => {
    const severityRaw = typeof req.query.severity === 'string' ? req.query.severity : 'all';
    const categoryRaw = typeof req.query.category === 'string' ? req.query.category : 'all';
    const sourceRaw = typeof req.query.source === 'string' ? req.query.source : 'all';
    const searchRaw = typeof req.query.search === 'string' ? req.query.search.slice(0, 80) : '';
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 200;
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(500, Math.floor(limitRaw))) : 200;
    const result = serverLogStore.query({
      severity: severityRaw as DiagnosticSeverity | 'all',
      category: categoryRaw as DiagnosticCategory | 'all',
      source: sourceRaw === 'client' || sourceRaw === 'server' ? sourceRaw : 'all',
      search: searchRaw,
      limit,
    });
    res.json({ ok: true, ...result });
  });

  app.post('/api/diagnostics/logs', (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body) || !Array.isArray(req.body.events)) {
      res.status(400).json({ error: 'Request body must contain an events array.', code: 'DIAGNOSTICS_INVALID_BODY' });
      return;
    }
    if (req.body.events.length === 0 || req.body.events.length > 32) {
      res.status(400).json({ error: 'events array must contain 1-32 entries per batch.', code: 'DIAGNOSTICS_BATCH_RANGE' });
      return;
    }
    const sanitizedInputs = [];
    for (const item of req.body.events) {
      if (!isPlainJsonObject(item)) {
        res.status(400).json({ error: 'Each diagnostic event must be a JSON object.', code: 'DIAGNOSTICS_INVALID_EVENT' });
        return;
      }
      if (typeof item.code !== 'string' || typeof item.message !== 'string') {
        res.status(400).json({ error: 'Each diagnostic event requires string code and message.', code: 'DIAGNOSTICS_MISSING_FIELDS' });
        return;
      }
      sanitizedInputs.push({
        sequence: typeof item.sequence === 'number' ? item.sequence : undefined,
        timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
        severity: (typeof item.severity === 'string' ? item.severity : 'info') as DiagnosticSeverity,
        category: (typeof item.category === 'string' ? item.category : 'unknown') as DiagnosticCategory,
        code: item.code,
        message: item.message,
        durationMs: typeof item.durationMs === 'number' ? item.durationMs : undefined,
        correlationId: typeof item.correlationId === 'string' ? item.correlationId : undefined,
        fields: isPlainJsonObject(item.fields) ? (item.fields as Record<string, string | number | boolean | null>) : undefined,
      });
    }
    const accepted = serverLogStore.appendBatch(sanitizedInputs, 'client', 32);
    const after = serverLogStore.query({ limit: 1 });
    res.status(201).json({ ok: true, accepted: accepted.length, totalRetained: after.totalRetained });
  });

  // Clearing the process-wide diagnostic store is an administrative operation.
  app.delete('/api/diagnostics/logs', requireApiToken, (_req: Request, res: Response) => {
    serverLogStore.clear();
    res.status(200).json({ ok: true, cleared: true });
  });

  app.post('/api/ai/web/search', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    if (!isPlainJsonObject(req.body) || typeof req.body.query !== 'string') {
      res.status(400).json({ error: 'A JSON object with a query string is required.' });
      return;
    }
    const query = req.body.query.trim();
    if (!query || query.length > 600 || query.split(/\s+/).length > 75) {
      res.status(400).json({ error: 'Query must contain 1–600 characters and at most 75 words.' });
      return;
    }

    // Credentials are server-managed or resolved from verified user vault; never accept a provider token from body.
    const providerCtx = await resolveScopedRequestProviderContext(req, res, ['BRAVE_SEARCH_API_KEY']);
    if (providerCtx.aborted) return;
    const requestEnv = providerCtx.env;
    const apiKey = requestEnv.BRAVE_SEARCH_API_KEY?.trim() || process.env.MUNGIL_WEB_01_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({ ok: false, error: 'Brave Search is not configured.', code: 'PROVIDER_NOT_CONFIGURED' });
      return;
    }

    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({ ok: false, error: 'Web search queue is busy. Retry shortly.', code: 'WEB_SEARCH_QUEUE_BUSY' });
      return;
    }
    try {
      // Personal provider keys are billed by the user's provider account, not the
      // shared server credential budget. Keep the budget for server-managed keys only.
      const budget = await consumeServerUpstreamBudget(!providerCtx.usedPersonalCredential);
      if (!budget.allowed) {
        res.setHeader('Retry-After', String(budget.retryAfterSec));
        res.status(429).json({
          ok: false,
          error: 'Hourly server-managed upstream AI budget exceeded.',
          code: 'WEB_SEARCH_UPSTREAM_BUDGET_EXCEEDED',
        });
        return;
      }
      const result = await searchBraveWeb(query, {
        apiKey,
        count: typeof req.body.count === 'number' ? req.body.count : 8,
        country: typeof req.body.country === 'string' ? req.body.country : 'ID',
        searchLang: typeof req.body.searchLang === 'string' ? req.body.searchLang : 'id',
      });
      res.json({ ok: true, ...result });
    } catch (error) {
      if (error instanceof BraveSearchError) {
        if (error.retryable) res.setHeader('Retry-After', String(error.retryAfterSec));
        const status = error.status === 400 ? 400 : error.status === 429 ? 429 : error.status === 503 ? 503 : 502;
        res.status(status).json({ ok: false, error: error.message, code: error.code, retryable: error.retryable });
        return;
      }
      res.status(502).json({ ok: false, error: 'Web search provider failed.' });
    } finally {
      release();
    }
  });

  app.get('/api/ai/providers', async (req: Request, res: Response) => {
    const taskRaw = typeof req.query.task === 'string' ? req.query.task : '';
    if (taskRaw && !isAiTask(taskRaw)) {
      res.status(400).json({ error: 'Unsupported AI task.' });
      return;
    }
    const providerCtx = await resolveScopedRequestProviderContext(req, res, Object.values(USER_PROVIDER_ENV_FIELDS));
    if (providerCtx.aborted) return;
    const requestEnv = providerCtx.env;
    const providers = getAiProviderRegistry(requestEnv);
    const validTask = isAiTask(taskRaw) ? taskRaw : undefined;
    const configuredForTask = validTask ? getConfiguredProvidersForTask(validTask, requestEnv) : [];
    res.json({
      ok: true,
      registryVersion: 1,
      task: taskRaw || null,
      providers,
      configuredForTask: configuredForTask.map((provider) => provider.id),
      aiStudio: {
        geminiConfigured: Boolean(requestEnv.GEMINI_API_KEY?.trim()),
        userAgent: 'aistudio-build',
        runtime: {
          environment: detectRuntimePlatform(process.env),
          firebaseProjectConfigured: Boolean(configuredFirebaseProjectId),
          firebaseProjectCanonical: configuredFirebaseProjectId === CANONICAL_FIREBASE_PROJECT_ID,
          firebaseAccountLookupConfigured: Boolean(firebaseWebApiKey),
          googleOidcConfigured: mcpOAuth.isGoogleOidcConfigured(),
          sharedRedisConfigured: sharedQuotaConfigured,
          providerVaultConfigured: Boolean(providerVaultStore),
          allowedOriginCount: backendAllowedOrigins.length,
          coexistsWithCanonicalVercel: backendAllowedOrigins.includes(CANONICAL_VERCEL_ORIGIN),
        },
        models: {
          text: resolveGeminiTextModel(requestEnv),
          imageDefault: 'gemini-3.1-flash-lite-image',
          imagePro: 'gemini-nano-banana-3',
          decisions: DECISION_MODEL_ID,
          musicClip: 'lyria-3-clip-preview',
          musicPro: 'lyria-3-pro-preview',
          video: MUNGIL_VIDEO_MODEL_ID,
        },
        mcp: {
          endpoint: '/api/mcp',
          stdioCommand: 'node tools/mcp-server.mjs',
          latestProtocol: '2026-07-28',
          legacyProtocols: ['2024-11-05', '2025-03-26', '2025-11-25'],
          toolCount: MCP_TOOL_CATALOG.length,
          tokenProtected: true,
          oauth21Protected: true,
          protectedResourceMetadata: '/.well-known/oauth-protected-resource',
          authorizationServerMetadata: '/.well-known/oauth-authorization-server',
          googleOidcConfigured: mcpOAuth.isGoogleOidcConfigured(),
        },
      },
      quotaStatus: 'not-probed',
      note: 'Configured means required server-side credentials or a valid local workflow configuration are present; live quota, reachability and model availability are determined at execution time.',
    });
  });


  app.post('/v1/generations', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const body = req.body;
    const promptValidation = validateGenerationPrompt(body.prompt);
    if (!promptValidation.ok) {
      res.status(promptValidation.status).json({ error: promptValidation.error });
      return;
    }
    const rawPrompt = promptValidation.prompt;

    const kindRaw = typeof body.kind === 'string' ? body.kind : 'sprite';
    const allowedKinds: GenerationJobRecord['kind'][] = ['sprite', 'blueprint', 'guide', 'audio', 'haiku', 'creative'];
    if (!allowedKinds.includes(kindRaw as GenerationJobRecord['kind'])) {
      res.status(400).json({ error: 'Unsupported generation kind.' });
      return;
    }
    const kind = kindRaw as GenerationJobRecord['kind'];
    const requestedProvider = body.provider === undefined ? 'auto' : body.provider;
    if (requestedProvider !== 'auto' && requestedProvider !== 'local' && requestedProvider !== 'meta') {
      res.status(400).json({ error: 'Unsupported generation provider. Use auto, local or meta.' });
      return;
    }
    const freeOnlyMode = (process.env.MUNGIL_AI_FREE_ONLY ?? 'true').trim().toLowerCase() !== 'false';
    const useMetaMuse = requestedProvider === 'meta' || ((kind === 'haiku' || kind === 'creative') && requestedProvider !== 'local' && !freeOnlyMode);

    const providerCtx = await resolveScopedRequestProviderContext(
      req,
      res,
      useMetaMuse ? ['META_MODEL_API_KEY'] : ['GEMINI_API_KEY'],
    );
    if (providerCtx.aborted) return;

    const { descriptivePrompt, variantSignature, creativeAngle } = buildBackendDescriptivePrompt(body, rawPrompt);
    const id = `gen_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}`;

    const ai = useMetaMuse || requestedProvider === 'local' ? null : getGeminiClient(undefined, providerCtx.env);
    const canSpendServerUpstream = (await consumeServerUpstreamBudget(
      !providerCtx.usedPersonalCredential && (useMetaMuse || ai !== null),
    )).allowed;
    let aiNotes = '';
    let provider = 'local-deterministic-forge';
    let model = 'mungil-loomis-v7';

    if (useMetaMuse && (providerCtx.usedPersonalCredential || canSpendServerUpstream)) {
      const release = aiConcurrencyGuard.tryAcquire();
      if (!release) {
        res.setHeader('Retry-After', '2');
        res.status(503).json({ error: 'AI generation queue saturated. Retry shortly.' });
        return;
      }
      try {
        const styleInstruction = kind === 'haiku'
          ? 'Write one original haiku (three lines, concise and evocative).'
          : 'Write concise creative game flavor text or narrative concept prose (maximum three short paragraphs).';
        const narrativePrompt = buildMungilProductionPrompt('narrative', {
          title: kind === 'haiku' ? 'Game haiku' : 'Game flavor text',
          purpose: styleInstruction,
          brief: rawPrompt,
          constraints: [
            'Bounded design context: ' + descriptivePrompt,
            'Keep content suitable for a family-friendly mobile game.',
          ],
        });
        const metaResult = await callMetaMuse(
          narrativePrompt,
          {
            timeoutMs: 12_000,
            maxOutputChars: 1_200,
            apiKeyOverride: providerCtx.env.META_MODEL_API_KEY,
          },
        );
        if (metaResult) {
          aiNotes = metaResult.text;
          provider = metaResult.provider;
          model = metaResult.model;
        } else {
          aiNotes = `Local fallback [${variantSignature}]: ${creativeAngle}`;
        }
      } finally {
        release();
      }
    } else if (ai && canSpendServerUpstream) {
      const release = aiConcurrencyGuard.tryAcquire();
      if (!release) {
        res.setHeader('Retry-After', '2');
        res.status(503).json({ error: 'Upstream AI director queue saturated. Retry shortly.' });
        return;
      }
      try {
        const geminiModel = resolveGeminiTextModel(providerCtx.env);
        const response = await withTimeout(
          ai.models.generateContent({
            model: geminiModel,
            contents: buildMungilProductionPrompt('game-summary', {
              title: 'Compact game design and asset summary',
              purpose: 'Refine the brief into exactly three concise, practical game-design bullets.',
              brief: rawPrompt,
              constraints: [
                'Bounded design context: ' + descriptivePrompt,
                'Target low-end mobile design; use current repository budgets as targets, never as measured results.',
              ],
            }),
          }),
          AI_REQUEST_TIMEOUT_MS,
          'generation'
        );
        aiNotes = (response.text || '').trim();
        provider = 'google-genai';
        model = geminiModel;
      } catch {
        aiNotes = `Fallback local synthesis [${variantSignature}]: ${creativeAngle}`;
      } finally {
        release();
      }
    } else {
      aiNotes = `Synthesized locally [${variantSignature}]: ${creativeAngle}`;
    }

    const principal = res.locals.authPrincipal as AuthenticatedPrincipal | undefined;
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    let verifiedArtifact: Record<string, unknown> | undefined;
    let artifactStatus: 'artifact-validated' | 'engine-integrated' | 'descriptor-only' = 'descriptor-only';

    if (kind === 'sprite') {
      const forged = createForgedImageFromPrompt({ prompt: rawPrompt, seed: normalizeFiniteSeed(body.seed, 2026), size: 64 });
      const b64Part = forged.dataUrl.split(',')[1] ?? '';
      const rawBytes = Uint8Array.from(Buffer.from(b64Part, 'base64'));
      const fmt = forged.dataUrl.startsWith('data:image/svg+xml') ? 'svg' as const : 'png' as const;
      const sha256 = await computeBytesSha256Hex(rawBytes);
      const checked = inspectGenerationArtifactStructureSync(fmt, rawBytes, sha256 ?? '');
      if (checked.ok && sha256) {
        artifactStatus = 'artifact-validated';
        verifiedArtifact = {
          artifactId: forged.id,
          format: fmt,
          byteLength: checked.byteLength,
          sha256,
          status: 'validated',
          maturity: 'artifact-validated',
          dataUrl: forged.dataUrl,
          mpak7Key: forged.mpak7Key,
        };
      }
    } else if (kind === 'audio') {
      const synth = synthesizeOfflineMusicWav({ prompt: rawPrompt, mode: 'bgm', variationSeed: normalizeFiniteSeed(body.seed, 2026) });
      const sha256 = await computeBytesSha256Hex(synth.audioBytes);
      const checked = inspectGenerationArtifactStructureSync('wav', synth.audioBytes, sha256 ?? '');
      if (checked.ok && sha256) {
        artifactStatus = 'artifact-validated';
        verifiedArtifact = {
          artifactId: synth.id,
          format: 'wav',
          byteLength: checked.byteLength,
          sha256,
          status: 'validated',
          maturity: 'artifact-validated',
          durationSec: synth.durationSec,
          sampleRate: synth.sampleRate,
          audioDataUrl: synth.audioDataUrl,
        };
      }
    } else if (kind === 'blueprint') {
      const compiled = compilePromptToCanonicalProject({
        prompt: rawPrompt,
        seed: normalizeFiniteSeed(body.seed, 2026),
      });
      const jsonBytes = new TextEncoder().encode(JSON.stringify(compiled.canonicalEnvelope));
      const sha256 = await computeBytesSha256Hex(jsonBytes);
      const checked = inspectGenerationArtifactStructureSync('json', jsonBytes, sha256 ?? '');
      if (checked.ok && compiled.canonicalValidation.ok && sha256) {
        artifactStatus = 'engine-integrated';
        verifiedArtifact = {
          artifactId: `bp_${id}`,
          format: 'json',
          byteLength: checked.byteLength,
          sha256,
          status: 'validated',
          maturity: 'engine-integrated',
          projectTitle: compiled.production.gameSpec.meta.title,
          tasksCount: compiled.production.promptTasks.length,
        };
      }
    }

    const record: GenerationJobRecord = {
      id,
      owner: principal,
      kind,
      status: 'completed',
      prompt: rawPrompt.slice(0, 280),
      descriptivePrompt,
      provider,
      model,
      createdAt: new Date().toISOString(),
      result: {
        descriptivePrompt,
        variantSignature,
        creativeAngle,
        aiNotes,
        artifactStatus,
        freeOnlyApplied: freeOnlyMode,
        ...(verifiedArtifact ? { artifact: verifiedArtifact } : {}),
        itelA70Budget: {
          maxDrawCalls: 35,
          maxTrisFrame: 44000,
          maxHeapMb: 300,
          targetFps: 30,
        },
      },
    };

    trimOldestEntriesBeforeInsert(generationStore, MAX_GENERATION_STORE_ENTRIES);
    generationStore.set(id, record);
    res.status(201).json(toPublicGenerationJob(record));
  });

  app.get('/v1/generations/:id', (req: Request, res: Response) => {
    const id = validateGenerationId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid generation ID format.' });
      return;
    }
    const found = generationStore.get(id);
    if (!found) {
      res.status(404).json({ error: 'Generation job not found.' });
      return;
    }
    const principal = res.locals.authPrincipal as AuthenticatedPrincipal | undefined;
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!canAccessOwnedResource(found.owner, principal)) {
      // Do not reveal whether another user's generation ID exists.
      res.status(404).json({ error: 'Generation job not found.' });
      return;
    }
    res.json(toPublicGenerationJob(found));
  });

  app.post('/api/ai/guide', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const body = req.body;
    const validation = validateGuideQuestion(body.question);
    if (!validation.ok) {
      res.status(validation.status).json({ error: validation.error });
      return;
    }
    const question = validation.question;
    const knowledgeResult = dispatchMcpToolCall('mungil.explain_engine', { topic: question.slice(0, 256).replace(/[\uD800-\uDBFF]$/, '') }) as {
      entries?: Array<{ id: string; kind: string; title: string; content: string; sourceUrl?: string; confidence: number }>;
    };
    const evidence = Array.isArray(knowledgeResult.entries)
      ? knowledgeResult.entries.filter((entry) => Boolean(entry.sourceUrl)).slice(0, 6)
      : [];
    const evidenceContext = evidence.length
      ? evidence.map((entry) => `[${entry.id}] ${entry.title}: ${entry.content} Source: ${entry.sourceUrl ?? 'repository knowledge'}`).join('\n')
      : 'No matching curated repository knowledge was found. State uncertainty and do not invent implementation details.';

    const guideProviderCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (guideProviderCtx.aborted) return;
    const ai = getGeminiClient(undefined, guideProviderCtx.env);
    const canSpendGuideUpstream = ai
      ? (guideProviderCtx.usedPersonalCredential || (await consumeServerUpstreamBudget(true)).allowed)
      : false;
    if (ai && canSpendGuideUpstream) {
      const release = aiConcurrencyGuard.tryAcquire();
      if (!release) {
        res.setHeader('Retry-After', '2');
        res.status(503).json({ error: 'Upstream AI guide queue saturated. Retry shortly.' });
        return;
      }
      try {
        const geminiGuideModel = resolveGeminiTextModel(guideProviderCtx.env);
        const response = await withTimeout(
          ai.models.generateContent({
            model: geminiGuideModel,
            contents: [
              'You are Qolbu AI Guide, a technical mentor for MungilEngine. Answer in the language used by the user and teach in a structured way: concept, actual implementation, trade-offs or limitations, and a practical next step. Distinguish implemented behavior, tested behavior, design targets, and missing work. Never present a target as a benchmark result. Prefer supplied repository evidence; if evidence is missing, say so.',
              `Curated repository evidence:\n${evidenceContext}`,
              `User question: ${question.slice(0, 400).replace(/[\\uD800-\\uDBFF]$/, '')}`,
            ].join('\n'),
          }),
          AI_REQUEST_TIMEOUT_MS,
          'guide'
        );
        const text = (response.text || '').trim();
        if (text) {
          res.json({
            provider: 'google-genai',
            model: geminiGuideModel,
            answer: text,
            evidence,
          });
          return;
        }
      } catch {
        // Upstream transient error or timeout: fall back deterministically to offline Qolbu MCP
      } finally {
        release();
      }
    }

    const localAnswer = evidence.length
      ? [
          `Repository-grounded explanation for: ${question.slice(0, 160)}`,
          ...evidence.slice(0, 3).map((entry, index) => `${index + 1}. ${entry.title}: ${entry.content.slice(0, 700)}`),
          'These are curated implementation notes, not benchmark results. Use the source links below and verify performance claims against tests and device measurements.',
        ].join('\n')
      : 'No curated repository entry matched this question. The local guide will not invent implementation details; add verified source-backed knowledge or retry with a specific subsystem name.';
    res.json({
      provider: 'local-qolbu-knowledge',
      model: 'mungil-knowledge-v1',
      answer: localAnswer,
      evidence,
    });
  });

  // Fast, high-volume zero-paid-key Text-to-Image Create & Edit Forge endpoints
  interface ImageSessionRecord {
    owner: AuthenticatedPrincipal;
    asset: ForgedImageAsset;
  }
  const imageSessions = new Map<string, ImageSessionRecord>();
  const {
    createForgedImageFromPrompt,
    editForgedImage,
    cacheExternalGeneratedImage,
  } = await import('./src/engine/imageForge.ts');
  const { handleMcpJsonRpc } = await import('./src/engine/mcpRouter.ts');


  app.post('/api/ai/prompt-director', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
      return;
    }
    const safeBody = stripUnsafeKeysDeep(req.body);
    if (!isPlainJsonObject(safeBody)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
      return;
    }
    const prompt = typeof safeBody.prompt === 'string' ? safeBody.prompt.trim() : '';
    const promptLength = Array.from(prompt).length;
    if (promptLength < 1 || promptLength > MAX_PROMPT_DIRECTOR_PROMPT_CHARS) {
      res.status(400).json({ error: 'Prompt is required and must be 1-4000 characters.', code: 'INVALID_PROMPT' });
      return;
    }

    const generationContext = sanitizeGenerationContext(safeBody.generationContext);
    const analysisSource = isPlainJsonObject(safeBody.localAnalysis) ? safeBody.localAnalysis : {};
    const localAnalysis = {
      intent: boundedString(analysisSource.intent, 'unknown', 32),
      qualityScore: clampFiniteNumber(analysisSource.qualityScore, 0, 100, 0),
      missingInformation: Array.isArray(analysisSource.missingInformation)
        ? analysisSource.missingInformation.filter((item): item is string => typeof item === 'string').slice(0, 8).map((item) => boundedString(item, '', 160)).filter(Boolean)
        : [],
      ambiguities: Array.isArray(analysisSource.ambiguities)
        ? analysisSource.ambiguities.filter((item): item is string => typeof item === 'string').slice(0, 8).map((item) => boundedString(item, '', 160)).filter(Boolean)
        : [],
      conflicts: Array.isArray(analysisSource.conflicts)
        ? analysisSource.conflicts.filter((item): item is string => typeof item === 'string').slice(0, 8).map((item) => boundedString(item, '', 160)).filter(Boolean)
        : [],
    };
    const localKnowledge = Array.isArray(safeBody.localKnowledge)
      ? safeBody.localKnowledge.slice(0, 6).flatMap((entry) => {
          if (!isPlainJsonObject(entry)) return [];
          const title = boundedString(entry.title, '', 120);
          const content = boundedString(entry.content, '', 900);
          if (!title || !content) return [];
          return [{
            title,
            content,
            tags: Array.isArray(entry.tags)
              ? entry.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 8).map((tag) => boundedString(tag, '', 32)).filter(Boolean)
              : [],
          }];
        })
      : [];

    const variationSalt = normalizeFiniteSeed(safeBody.variationSalt, allocateVariationSalt());
    const creativeVariation = diversifyConceptPrompt({
      prompt,
      seed: variationSalt,
      variationSalt,
      context: generationContext,
      avoidRecentRepeat: true,
    });
    const inputContext = {
      project: 'Mungil Engine game project',
      userPrompt: prompt,
      variation: {
        salt: creativeVariation.variationSalt,
        signature: creativeVariation.variantSignature,
        creativeAngle: creativeVariation.creativeAngle,
        creativeLens: creativeVariation.creativeLens.lensName,
        silhouetteDirection: creativeVariation.silhouette.label,
        environmentDirection: creativeVariation.environmentTwist.biomeName,
        moodDirection: creativeVariation.harmonicTriad.label,
      },
      generationContext,
      localAnalysis,
      relevantLocalKnowledge: localKnowledge,
      targetProfile: {
        platform: 'Android-first mobile, web preview and export',
        targetDevice: 'entry-level Android device',
        frameRate: 30,
        drawCallsMax: 35,
        trianglesPerFrameMax: 44_000,
        assetCacheMbMax: 300,
        textureAtlasEdgeMaxPx: 1024,
        touchTargetMinPx: 44,
      },
      outputIntent: 'Build a coherent production prompt package for gameplay, scenes, images, 3D assets, animation, VFX, music, ambience, voice direction and event-based sound effects. Keep prompts copy-ready and internally consistent. Do not claim assets or audio have been rendered.',
    };

    const promptDirectorCtx = await resolveScopedRequestProviderContext(req, res, [
      'META_MODEL_API_KEY',
      'GEMINI_API_KEY',
      'GROQ_API_KEY',
      'CEREBRAS_API_KEY',
      'CLOUDFLARE_API_TOKEN',
      'CLOUDFLARE_ACCOUNT_ID',
      'OPENROUTER_API_KEY',
      'NVIDIA_API_KEY',
      'MISTRAL_API_KEY',
      'COHERE_API_KEY',
      'HF_TOKEN',
      'GITHUB_MODELS_TOKEN',
    ]);
    if (promptDirectorCtx.aborted) return;
    const requestEnv = promptDirectorCtx.env;

    const providerHeader = req.get('x-mungil-ai-provider');
    const apiKeyHeader = req.get('x-mungil-ai-key');
    const accountHeader = req.get('x-mungil-ai-account');
    const modelHeader = req.get('x-mungil-ai-model');
    const endpointHeader = req.get('x-mungil-ai-endpoint');
    // Keep this endpoint aligned with hosted text providers implemented by generateStructuredPrompt.
    const supportedTextProviders: readonly TextAiProviderId[] = [
      'meta-model-api',
      'google-gemini',
      'openai',
      'groq',
      'cerebras',
      'nvidia-nim',
      'mistral',
      'cohere',
      'cloudflare-workers-ai',
      'huggingface',
      'github-models',
      'openrouter',
    ];
    let providerOverride: {
      provider: TextAiProviderId;
      apiKey?: string;
      accountId?: string;
      model?: string;
    } | undefined;
    if (apiKeyHeader && !providerHeader) {
      res.status(400).json({ error: 'Select an AI provider before supplying its API key.', code: 'AI_PROVIDER_REQUIRED' });
      return;
    }
    if (providerHeader) {
      if (!supportedTextProviders.includes(providerHeader as TextAiProviderId)) {
        res.status(400).json({ error: 'Unsupported text AI provider.', code: 'AI_PROVIDER_UNSUPPORTED' });
        return;
      }
      const minKeyLen = 9;
      if (apiKeyHeader !== undefined && (apiKeyHeader.trim().length < minKeyLen || apiKeyHeader.length > 512 || apiKeyHeader.includes(String.fromCharCode(13)) || apiKeyHeader.includes(String.fromCharCode(10)))) {
        res.status(400).json({ error: `API key must contain ${minKeyLen}-512 characters without line breaks.`, code: 'AI_API_KEY_INVALID' });
        return;
      }
      if (accountHeader !== undefined && (accountHeader.trim().length < 4 || accountHeader.length > 128 || !/^[A-Za-z0-9_-]+$/.test(accountHeader.trim()))) {
        res.status(400).json({ error: 'Cloudflare account ID is invalid.', code: 'AI_ACCOUNT_ID_INVALID' });
        return;
      }
      if (modelHeader !== undefined && (modelHeader.trim().length < 1 || modelHeader.length > 160 || !/^[A-Za-z0-9_./:@-]+$/.test(modelHeader.trim()))) {
        res.status(400).json({ error: 'Model identifier is invalid.', code: 'AI_MODEL_INVALID' });
        return;
      }
      if (providerHeader !== 'cloudflare-workers-ai' && accountHeader) {
        res.status(400).json({ error: 'Account ID is only supported for Cloudflare Workers AI.', code: 'AI_ACCOUNT_ID_UNEXPECTED' });
        return;
      }
      if (providerHeader === 'cloudflare-workers-ai' && apiKeyHeader && !accountHeader && !requestEnv.CLOUDFLARE_ACCOUNT_ID?.trim()) {
        res.status(400).json({ error: 'Cloudflare Workers AI requires an account ID.', code: 'AI_ACCOUNT_ID_REQUIRED' });
        return;
      }
      if (endpointHeader !== undefined) {
        res.status(400).json({ error: 'Custom AI endpoints are not supported.', code: 'AI_ENDPOINT_UNEXPECTED' });
        return;
      }
      providerOverride = {
        provider: providerHeader as TextAiProviderId,
        ...(apiKeyHeader ? { apiKey: apiKeyHeader.trim() } : {}),
        ...(accountHeader ? { accountId: accountHeader.trim() } : {}),
        ...(modelHeader ? { model: modelHeader.trim() } : {}),
      };
    } else if (accountHeader || modelHeader || endpointHeader) {
      res.status(400).json({ error: 'Select a provider before supplying account, model, or endpoint settings.', code: 'AI_PROVIDER_REQUIRED' });
      return;
    } else if (
      promptDirectorCtx.preferences &&
      promptDirectorCtx.preferences.preferUserKeys &&
      promptDirectorCtx.preferences.preferredTextProvider !== 'auto' &&
      supportedTextProviders.includes(promptDirectorCtx.preferences.preferredTextProvider as TextAiProviderId)
    ) {
      providerOverride = {
        provider: promptDirectorCtx.preferences.preferredTextProvider as TextAiProviderId,
      };
    }

    const hasServerTextProvider = getConfiguredProvidersForTask('text', requestEnv).length > 0;
    if (!providerOverride?.apiKey && !promptDirectorCtx.usedPersonalCredential && hasServerTextProvider) {
      const budget = await consumeServerUpstreamBudget(true);
      if (!budget.allowed) {
        res.setHeader('Retry-After', String(budget.retryAfterSec));
        res.status(429).json({
          error: 'Hourly server AI budget exceeded. Supply a provider API key or retry later.',
          code: 'AI_UPSTREAM_BUDGET_EXCEEDED',
        });
        return;
      }
    }

    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '3');
      res.status(503).json({ error: 'AI prompt director queue is busy. Retry shortly.', code: 'AI_QUEUE_BUSY' });
      return;
    }
    const directorAbort = new AbortController();
    const abortDirectorOnClose = () => {
      if (!res.writableEnded) directorAbort.abort();
    };
    res.once('close', abortDirectorOnClose);
    try {
      const diagnoseText = (text: string): string[] => {
        try {
          const validation = validatePromptDirectorPackageDetailed(JSON.parse(text) as unknown);
          return validation.ok ? [] : validation.issues;
        } catch (err) {
          return ['JSON_PARSE_ERROR: ' + sanitizeSafeErrorMessage(err, 'Response is not valid JSON.')];
        }
      };
      const outcome = await generateStructuredPromptDetailed(
        inputContext,
        (text) => diagnoseText(text).length === 0,
        requestEnv,
        fetch,
        providerOverride,
        {
          diagnoseText,
          maxRepairAttempts: 1,
          signal: directorAbort.signal,
        },
      );
      if (directorAbort.signal.aborted && res.writableEnded) return;
      if (!outcome.ok) {
        serverLogStore.append({
          severity: 'warning',
          category: 'integration',
          code: 'AI.PROMPT_DIRECTOR_UNAVAILABLE',
          message: 'No configured AI text provider returned a valid prompt director package.',
          fields: {
            requestedProvider: providerOverride?.provider ?? 'auto',
            errorCode: outcome.errorCode,
            attempts: outcome.attempts.length,
          },
        }, 'server');
        res.setHeader('Retry-After', '10');
        res.status(outcome.errorCode === 'ABORTED' ? 499 : 503).json({
          error: 'No configured AI text provider completed a valid prompt package. Configure a provider and check its quota/model access.',
          code: 'AI_PROVIDERS_UNAVAILABLE',
          errorCode: outcome.errorCode,
          freeOnlyApplied: outcome.freeOnlyApplied ?? (requestEnv.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false'),
          attempts: outcome.attempts,
          ...(outcome.skippedProviders ? { skippedProviders: outcome.skippedProviders } : {}),
        });
        return;
      }
      const generated = outcome.result;
      const parsed = JSON.parse(generated.text) as unknown;
      res.json({
        provider: generated.provider,
        model: generated.model,
        repaired: Boolean(generated.repaired),
        repairAttempts: generated.repairAttempts ?? 0,
        fallbackUsed: Boolean(generated.fallbackUsed),
        freeOnlyApplied: Boolean(generated.freeOnlyApplied),
        attempts: generated.attempts ?? [],
        ...(generated.skippedProviders ? { skippedProviders: generated.skippedProviders } : {}),
        result: parsed,
        localContext: { analysisProvided: true, knowledgeItemsUsed: localKnowledge.length },
      });
    } finally {
      res.removeListener('close', abortDirectorOnClose);
      release();
    }
  });

  app.post('/api/ai/generate-game', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
      return;
    }
    const safeBody = stripUnsafeKeysDeep(req.body);
    if (!isPlainJsonObject(safeBody)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
      return;
    }
    const prompt = typeof safeBody.prompt === 'string' ? safeBody.prompt.trim() : '';
    if (prompt.length < 1 || prompt.length > MAX_AI_GAME_PROMPT_CHARS) {
      res.status(400).json({
        error: `Prompt is required and must be 1-${MAX_AI_GAME_PROMPT_CHARS} characters.`,
        code: 'INVALID_PROMPT',
      });
      return;
    }
    const dimension: AiGameDimension =
      safeBody.dimension === '2D' || safeBody.dimension === '3D' || safeBody.dimension === '2.5D'
        ? safeBody.dimension
        : '2.5D';
    const artStyle =
      typeof safeBody.artStyle === 'string' && /^[a-z0-9_]{2,40}$/i.test(safeBody.artStyle.trim())
        ? safeBody.artStyle.trim()
        : 'anime_cel';
    const existingHtml = typeof safeBody.existingHtml === 'string' ? safeBody.existingHtml.trim() : '';
    const refinementPrompt = typeof safeBody.refinementPrompt === 'string' ? safeBody.refinementPrompt.trim() : '';
    const isRefine = Boolean(existingHtml && refinementPrompt);
    if (existingHtml && Buffer.byteLength(existingHtml, 'utf8') > MAX_AI_GAME_EXISTING_HTML_BYTES) {
      res.status(400).json({ error: 'Existing game HTML exceeds maximum allowed size.', code: 'EXISTING_HTML_TOO_LARGE' });
      return;
    }
    if (refinementPrompt.length > MAX_AI_GAME_REFINE_CHARS) {
      res.status(400).json({ error: `Refinement prompt must be <= ${MAX_AI_GAME_REFINE_CHARS} characters.`, code: 'REFINE_PROMPT_TOO_LONG' });
      return;
    }
    const requestedVersion =
      typeof safeBody.version === 'number' && Number.isSafeInteger(safeBody.version) && safeBody.version >= 1 && safeBody.version <= 999
        ? safeBody.version
        : 1;
    const gameId =
      typeof safeBody.gameId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(safeBody.gameId)
        ? safeBody.gameId
        : `aigame_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
    const wantsStream =
      safeBody.stream === true || String(req.headers.accept ?? '').includes('text/event-stream');

    const gameProviderCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (gameProviderCtx.aborted) return;
    const ai = getGeminiClient(undefined, gameProviderCtx.env);
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to generate custom AI games.',
        code: 'GEMINI_NOT_CONFIGURED',
      });
      return;
    }
    const budget = await consumeServerUpstreamBudget(!gameProviderCtx.usedPersonalCredential);
    if (!budget.allowed) {
      res.setHeader('Retry-After', String(budget.retryAfterSec));
      res.status(429).json({
        error: 'Hourly server AI budget exceeded. Please retry later.',
        code: 'AI_UPSTREAM_BUDGET_EXCEEDED',
      });
      return;
    }
    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '3');
      res.status(503).json({ error: 'AI game generator queue is busy. Retry shortly.', code: 'AI_QUEUE_BUSY' });
      return;
    }

    const model = 'gemini-helium';
    // Fresh creative salt per new game; refinements preserve the existing game's identity.
    const variationSalt = isRefine ? undefined : randomBytes(8).toString('hex');
    const systemInstruction = buildAiGameSystemInstruction({
      dimension,
      artStyle,
      ...(isRefine ? { existingHtml } : {}),
    });
    const userPrompt = buildAiGameUserPrompt({
      prompt,
      dimension,
      artStyle,
      ...(variationSalt ? { variationSalt } : {}),
      ...(isRefine ? { existingHtml, refinementPrompt } : {}),
    });

    const abortController = new AbortController();
    const abortOnClose = () => {
      if (!res.writableEnded) abortController.abort();
    };
    res.once('close', abortOnClose);

    const writeSse = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const startedAt = Date.now();
    try {
      if (wantsStream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        writeSse('status', {
          phase: isRefine ? 'refining' : 'generating',
          message: isRefine ? 'Applying your updates to the live game…' : `Crafting custom ${dimension} game with Gemini…`,
          model,
        });
      }

      const runGenerationPass = async (inputText: string): Promise<string> => {
        if (!wantsStream) {
          const interaction = await withTimeout(
            ai.interactions.create({
              model,
              input: inputText,
              system_instruction: systemInstruction,
              generation_config: { thinking_level: 'low' },
              store: false,
            }),
            150_000,
            'ai-game-generate',
          );
          return interaction.output_text ?? '';
        }

        const stream = await ai.interactions.create({
          model,
          input: inputText,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          stream: true,
          store: false,
        });
        let fullText = '';
        let lastEmitAt = 0;
        for await (const event of stream) {
          if (abortController.signal.aborted) break;
          if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
            fullText += event.delta.text;
            const now = Date.now();
            if (now - lastEmitAt >= 140) {
              lastEmitAt = now;
              writeSse('progress', {
                chars: fullText.length,
                bytes: Buffer.byteLength(fullText, 'utf8'),
                elapsedMs: now - startedAt,
              });
            }
          }
        }
        return fullText;
      };

      let rawText = await runGenerationPass(userPrompt);
      if (abortController.signal.aborted) return;

      if (wantsStream) {
        writeSse('status', { phase: 'validating', message: 'Hardening & validating playable HTML5 bundle…', model });
      }
      let extracted = extractHtmlDocument(rawText);
      let hardened = injectSandboxCspAndHardening(extracted);
      let validation = validateGeneratedGameHtml(hardened);

      // Single targeted repair attempt if first draft was incomplete or missed required game markup.
      if (!validation.ok && !abortController.signal.aborted && !validation.issues.some((i) => i.startsWith('HTML_TOO_LARGE:'))) {
        if (wantsStream) {
          writeSse('status', { phase: 'repairing', message: 'Polishing HTML5 structure for instant play…', model });
        }
        const repairPrompt = [
          `Your previous draft failed validation: ${validation.issues.join(', ')}.`,
          `Return the COMPLETE, fixed, self-contained HTML5 game document starting with <!DOCTYPE html> and ending with </html>.`,
          `Original generation brief (preserve the exact concept, dimension, art direction and creative variation signal): ${userPrompt}`,
          `Draft excerpt (end): ${extracted.slice(-2_000)}`,
        ].join('\n\n');
        rawText = await runGenerationPass(repairPrompt);
        if (abortController.signal.aborted) return;
        extracted = extractHtmlDocument(rawText);
        hardened = injectSandboxCspAndHardening(extracted);
        validation = validateGeneratedGameHtml(hardened);
      }

      if (!validation.ok) {
        const msg = `Generated game failed validation (${validation.issues.join(', ')}). Please retry.`;
        if (wantsStream) {
          writeSse('error', { error: msg, code: 'GAME_VALIDATION_FAILED', issues: validation.issues });
          res.end();
        } else {
          res.status(502).json({ error: msg, code: 'GAME_VALIDATION_FAILED', issues: validation.issues });
        }
        return;
      }

      const gamePkg = buildAiGamePackage({
        id: gameId,
        prompt,
        dimension,
        artStyle,
        html: validation.html,
        model,
        version: isRefine ? requestedVersion + 1 : requestedVersion,
      });

      if (wantsStream) {
        writeSse('game', { game: gamePkg, elapsedMs: Date.now() - startedAt });
        res.end();
      } else {
        res.json({ game: gamePkg, elapsedMs: Date.now() - startedAt });
      }
    } catch (err) {
      if (abortController.signal.aborted && res.writableEnded) return;
      const errMsg = sanitizeSafeErrorMessage(err, 'Upstream AI game generation failed.');
      const status = /429|RESOURCE_EXHAUSTED|quota/i.test(errMsg) ? 429 : /403|401|API_KEY_INVALID|PERMISSION_DENIED/i.test(errMsg) ? 403 : 502;
      const code = status === 429 ? 'AI_RATE_LIMITED' : status === 403 ? 'AI_AUTH_ERROR' : 'AI_GAME_GEN_FAILED';
      serverLogStore.append({
        severity: 'warning',
        category: 'integration',
        code: 'AI.GAME_GEN_ERROR',
        message: 'AI game generation request failed.',
        fields: { status, code, dimension, isRefine },
      }, 'server');
      if (wantsStream) {
        if (!res.headersSent) {
          res.status(status).json({ error: errMsg, code });
        } else {
          writeSse('error', { error: errMsg, code });
          res.end();
        }
      } else {
        res.status(status).json({ error: errMsg, code });
      }
    } finally {
      res.removeListener('close', abortOnClose);
      release();
    }
  });

  app.post('/api/images/generate', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
      return;
    }
    const body = req.body;
    const prompt = boundedString(body.prompt, '', 8_192);
    if (!prompt.trim()) {
      res.status(400).json({ error: 'A non-empty image prompt is required.', code: 'IMAGE_PROMPT_REQUIRED' });
      return;
    }
    const seed = normalizeFiniteSeed(body.seed, 2026);
    const rawSalt = typeof body.variationSalt === 'number' ? body.variationSalt : body.salt;
    const salt = typeof rawSalt === 'number' && Number.isFinite(rawSalt)
      ? (Math.floor(rawSalt) >>> 0)
      : allocateVariationSalt();
    const providerRaw = typeof body.provider === 'string' ? body.provider : 'local-fast-raster';
    const allowedProviders: ImageProviderId[] = ['auto', 'local-fast-raster', 'stable-diffusion-webui', 'comfyui', 'cloudflare-workers-ai', 'huggingface', 'stability-ai', 'pollinations-ai'];
    if (!allowedProviders.includes(providerRaw as ImageProviderId)) {
      res.status(400).json({ error: 'Unsupported image generation provider.', code: 'IMAGE_PROVIDER_UNSUPPORTED' });
      return;
    }
    const provider = providerRaw as ImageProviderId;
    const imageProviderCtx = await resolveScopedRequestProviderContext(req, res, [
      'CLOUDFLARE_API_TOKEN',
      'CLOUDFLARE_ACCOUNT_ID',
      'STABILITY_API_KEY',
      'HF_TOKEN',
    ]);
    if (imageProviderCtx.aborted) return;
    const requestEnv = imageProviderCtx.env;

    const imageCredentialProvider = req.get('x-mungil-image-provider');
    const imageKeyHeader = req.get('x-mungil-image-key');
    const imageAccountHeader = req.get('x-mungil-image-account');
    let imageCredentials: { provider: 'cloudflare-workers-ai' | 'stability-ai' | 'huggingface'; apiKey: string; accountId?: string } | undefined;
    if (imageCredentialProvider || imageKeyHeader || imageAccountHeader) {
      if (!imageCredentialProvider || !imageKeyHeader ||
          (imageCredentialProvider !== 'cloudflare-workers-ai' && imageCredentialProvider !== 'stability-ai' && imageCredentialProvider !== 'huggingface') ||
          imageCredentialProvider !== provider) {
        res.status(400).json({ error: 'Image credentials must match the selected hosted image provider.', code: 'IMAGE_CREDENTIAL_PROVIDER_MISMATCH' });
        return;
      }
      if (imageKeyHeader.trim().length < 9 || imageKeyHeader.length > 512 || hasHeaderControlChars(imageKeyHeader)) {
        res.status(400).json({ error: 'Image API key must contain 9-512 characters without control characters.', code: 'IMAGE_API_KEY_INVALID' });
        return;
      }
      if (imageAccountHeader !== undefined && !isValidAccountIdentifier(imageAccountHeader)) {
        res.status(400).json({ error: 'Image provider account ID format is invalid.', code: 'IMAGE_ACCOUNT_ID_INVALID' });
        return;
      }
      if (imageCredentialProvider === 'cloudflare-workers-ai' &&
          !(imageAccountHeader || requestEnv.CLOUDFLARE_ACCOUNT_ID?.trim())) {
        res.status(400).json({ error: 'Cloudflare image generation requires an account ID.', code: 'IMAGE_ACCOUNT_ID_REQUIRED' });
        return;
      }
      if ((imageCredentialProvider === 'stability-ai' || imageCredentialProvider === 'huggingface') && imageAccountHeader) {
        res.status(400).json({ error: `${imageCredentialProvider === 'huggingface' ? 'Hugging Face' : 'Stability AI'} does not use an account ID.`, code: 'IMAGE_ACCOUNT_ID_UNEXPECTED' });
        return;
      }
      imageCredentials = {
        provider: imageCredentialProvider,
        apiKey: imageKeyHeader.trim(),
        ...(imageAccountHeader ? { accountId: imageAccountHeader.trim() } : {}),
      };
    }
    const size = body.size === 128 ? 128 : 64;
    const synthesized = buildBackendDescriptivePrompt({ ...body, prompt, seed, variationSalt: salt }, prompt);
    const imagePrompt = synthesized.descriptivePrompt.replace(/\s+\|\s+Target:.*$/i, '').trim();

    if (provider !== 'local-fast-raster') {
      const hasHostedServerImageProvider = getConfiguredProvidersForTask('image-generation', requestEnv).some((entry) =>
        entry.id !== 'local-fast-raster' &&
        !(provider === 'auto' && requestEnv.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false' &&
          (entry.id === 'pollinations-ai' || entry.id === 'stability-ai')),
      );
      if (!imageCredentials?.apiKey && !imageProviderCtx.usedPersonalCredential && hasHostedServerImageProvider) {
        const budget = await consumeServerUpstreamBudget(true);
        if (!budget.allowed) {
          res.setHeader('Retry-After', String(budget.retryAfterSec));
          res.status(429).json({
            error: 'Hourly server image generation budget exceeded. Supply a provider API key or use local-fast-raster.',
            code: 'IMAGE_UPSTREAM_BUDGET_EXCEEDED',
          });
          return;
        }
      }

      const release = aiConcurrencyGuard.tryAcquire();
      if (!release) {
        res.setHeader('Retry-After', '3');
        res.status(503).json({
          error: 'Image generation queue is busy. Retry shortly or select local-fast-raster.',
          code: 'IMAGE_QUEUE_BUSY',
        });
        return;
      }
      const imageAbort = new AbortController();
      const abortImageOnClose = () => {
        if (!res.writableEnded) imageAbort.abort();
      };
      res.once('close', abortImageOnClose);
      try {
        const generated = await generateImageWithProvider({
          provider,
          prompt: imagePrompt,
          promptProfile: ['image', 'sprite', 'texture'].includes(String(body.promptProfile)) ? body.promptProfile as 'image' | 'sprite' | 'texture' : undefined,
          negativePrompt: boundedString(body.negativePrompt, '', 8_192),
          seed,
          variationSalt: synthesized.variationSalt,
          model: boundedString(body.model, '', 160) || undefined,
          width: clampFiniteNumber(body.width, 256, 2048, size * 8),
          height: clampFiniteNumber(body.height, 256, 2048, size * 8),
          steps: clampFiniteNumber(body.steps, 1, 100, 28),
          cfgScale: clampFiniteNumber(body.cfgScale, 0, 30, 7),
          sampler: boundedString(body.sampler, 'DPM++ 2M', 80),
          scheduler: boundedString(body.scheduler, 'karras', 80),
          denoise: clampFiniteNumber(body.denoise, 0, 1, 1),
          guidanceScale: clampFiniteNumber(body.guidanceScale, 0, 30, 7),
          aspectRatio: boundedString(body.aspectRatio, '1:1', 16),
          stylePreset: boundedString(body.stylePreset, '', 80),
          signal: imageAbort.signal,
        }, requestEnv, fetch, imageCredentials);
        let mpak7Key: string | null = null;
        let cacheWarning: string | undefined;
        try {
          mpak7Key = cacheExternalGeneratedImage({
            dataUrl: generated.dataUrl,
            prompt,
            provider: generated.provider,
            model: generated.model,
            seed: generated.seed,
            variationSalt: synthesized.variationSalt,
            width: generated.width,
            height: generated.height,
          });
        } catch (cacheError) {
          cacheWarning = sanitizeSafeErrorMessage(
            cacheError instanceof Error ? cacheError.message : 'MPAK7_CACHE_FAILED',
            'MPAK7_CACHE_FAILED',
            200,
          );
        }
        res.status(201).json({
          id: `img_${generated.seed.toString(36)}_${synthesized.variationSalt.toString(36)}`,
          prompt,
          descriptivePrompt: imagePrompt,
          width: generated.width,
          height: generated.height,
          seed: generated.seed,
          baseSeed: seed,
          salt: synthesized.variationSalt,
          variationSalt: synthesized.variationSalt,
          dataUrl: generated.dataUrl,
          mpak7Key,
          cacheWarning,
          mimeType: generated.mimeType,
          byteLength: generated.byteLength,
          sha256: generated.sha256,
          verificationStatus: generated.verificationStatus ?? 'artifact-validated',
          ...(generated.skippedProviders ? { skippedProviders: generated.skippedProviders } : {}),
          provider: generated.provider,
          model: generated.model,
          appliedParameters: generated.appliedParameters,
          ignoredParameters: generated.ignoredParameters,
          finishReason: generated.finishReason,
          variantSignature: synthesized.variantSignature,
          creativeAngle: synthesized.creativeAngle,
          editsApplied: [],
        });
        return;
      } catch (error) {
        if (imageAbort.signal.aborted && res.writableEnded) return;
        const rawMessage = error instanceof Error ? error.message : 'IMAGE_GENERATION_FAILED';
        const isConfigOrUnavailable = rawMessage.includes('NOT_CONFIGURED') ||
          rawMessage.includes('NO_IMAGE_PROVIDER_SUCCEEDED') ||
          rawMessage.includes('IMAGE_PROVIDER_UNSUPPORTED');
        res.status(imageAbort.signal.aborted ? 499 : isConfigOrUnavailable ? 503 : 502).json({
          error: sanitizeSafeErrorMessage(rawMessage, 'IMAGE_GENERATION_FAILED', 240),
          code: 'IMAGE_PROVIDER_FAILED',
          requestedProvider: provider,
          fallback: 'Select local-fast-raster explicitly to use the offline procedural renderer.',
        });
        return;
      } finally {
        res.removeListener('close', abortImageOnClose);
        release();
      }
    }

    const principal = res.locals.authPrincipal as AuthenticatedPrincipal | undefined;
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const forged = createForgedImageFromPrompt({ prompt: imagePrompt, seed, salt: synthesized.variationSalt, size, context: synthesized.context });
    const forgedBytes = Uint8Array.from(Buffer.from(forged.dataUrl.split(',')[1] ?? '', 'base64'));
    const forgedFmt = forged.dataUrl.startsWith('data:image/svg+xml') ? 'svg' as const : 'png' as const;
    const forgedSha256 = await computeBytesSha256Hex(forgedBytes);
    const forgedInspect = inspectGenerationArtifactStructureSync(forgedFmt, forgedBytes, forgedSha256 ?? '');
    if (!forgedInspect.ok || !forgedSha256) {
      res.status(500).json({ error: 'Local procedural image verification failed.', code: 'LOCAL_IMAGE_VERIFICATION_FAILED' });
      return;
    }
    trimOldestEntriesBeforeInsert(imageSessions, MAX_IMAGE_SESSION_ENTRIES);
    imageSessions.set(forged.id, { owner: principal, asset: forged });
    res.status(201).json({
      id: forged.id,
      prompt: forged.prompt,
      width: forged.width,
      height: forged.height,
      styleId: forged.styleId,
      seed: forged.seed,
      salt: forged.salt,
      variationSalt: forged.salt,
      dataUrl: forged.dataUrl,
      mimeType: forged.dataUrl.slice(5, forged.dataUrl.indexOf(';')) || 'image/png',
      byteLength: forgedInspect.byteLength,
      sha256: forgedSha256,
      verificationStatus: 'artifact-validated',
      mpak7Key: forged.mpak7Key,
      provider: 'local-fast-raster',
      model: 'loomis-v7-procedural',
      editsApplied: forged.editsApplied,
      paletteHex: forged.paletteHex,
      variantSignature: forged.variantSignature,
      creativeAngle: forged.creativeAngle,
      silhouetteLabel: forged.silhouetteLabel,
    });
  });

  app.post('/api/images/edit', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const body = req.body;
    const id = boundedString(body.id, '', 64);
    const op = validateImageEditOp(body.op ?? 'outline_boost');
    if (!op) {
      res.status(400).json({ error: 'Unsupported image edit operation.' });
      return;
    }
    const principal = res.locals.authPrincipal as AuthenticatedPrincipal | undefined;
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const existingRecord = id ? imageSessions.get(id) : undefined;
    if (existingRecord && !canAccessOwnedResource(existingRecord.owner, principal)) {
      res.status(404).json({ error: 'Image session not found.' });
      return;
    }
    const existing = existingRecord?.asset;
    const source =
      existing ||
      createForgedImageFromPrompt({
        prompt: boundedString(body.prompt, 'Guardian Spirit', 240),
        seed: normalizeFiniteSeed(body.seed, 2026),
      });

    const updated = editForgedImage(source, op, {
      tintHex: sanitizeHexColor(body.tintHex, '#38bdf8'),
      amount: clampFiniteNumber(body.amount, 0.05, 3.0, op === 'brightness_contrast' ? 1.18 : 0.34),
    });
    if (!imageSessions.has(updated.id)) {
      trimOldestEntriesBeforeInsert(imageSessions, MAX_IMAGE_SESSION_ENTRIES);
    }
    imageSessions.set(updated.id, { owner: existingRecord?.owner ?? principal, asset: updated });

    res.json({
      id: updated.id,
      prompt: updated.prompt,
      width: updated.width,
      height: updated.height,
      styleId: updated.styleId,
      seed: updated.seed,
      salt: updated.salt,
      dataUrl: updated.dataUrl,
      mpak7Key: updated.mpak7Key,
      provider: updated.provider,
      editsApplied: updated.editsApplied,
      paletteHex: updated.paletteHex,
    });
  });

  app.post('/api/images/gemini', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
      return;
    }
    const body = req.body;
    const rawPrompt = boundedString(body.prompt, '', 4_000);
    if (!rawPrompt.trim()) {
      res.status(400).json({ error: 'A non-empty prompt is required.', code: 'IMAGE_PROMPT_REQUIRED' });
      return;
    }
    const mode = body.mode === 'edit' || body.mode === 'remove_bg' ? body.mode : 'create';
    const model =
      body.model === 'gemini-nano-banana-3' || body.model === 'gemini-nano-banana-2.1'
        ? 'gemini-nano-banana-3'
        : 'gemini-3.1-flash-lite-image';
    const allowedAspects = ['1:1', '16:9', '9:16', '4:3', '3:4'] as const;
    const aspectRatio = allowedAspects.includes(body.aspectRatio as (typeof allowedAspects)[number])
      ? (body.aspectRatio as (typeof allowedAspects)[number])
      : '1:1';
    const allowedSizes = ['512', '1K', '2K', '4K'] as const;
    const requestedSize = allowedSizes.includes(body.imageSize as (typeof allowedSizes)[number])
      ? (body.imageSize as (typeof allowedSizes)[number])
      : '1K';
    const imageSize = model === 'gemini-nano-banana-3' && requestedSize === '512' ? '1K' : requestedSize;
    const transparentBackground = body.transparentBackground === true || mode === 'remove_bg';

    const sourceImageBase64 = typeof body.sourceImageBase64 === 'string' ? body.sourceImageBase64.trim() : '';
    const sourceMimeType = body.sourceMimeType === 'image/jpeg' || body.sourceMimeType === 'image/webp'
      ? body.sourceMimeType
      : 'image/png';
    if (sourceImageBase64) {
      if (sourceImageBase64.length > 3_200_000 || !/^[A-Za-z0-9+/=]+$/.test(sourceImageBase64)) {
        res.status(400).json({ error: 'Source image payload must be valid base64 under 3 MB.', code: 'SOURCE_IMAGE_INVALID' });
        return;
      }
      if (!imageMatchesDeclaredMime(sourceImageBase64, sourceMimeType)) {
        res.status(400).json({ error: 'Source image bytes do not match the declared MIME type.', code: 'SOURCE_IMAGE_SIGNATURE_MISMATCH' });
        return;
      }
    } else if (mode !== 'create') {
      res.status(400).json({ error: 'Edit/remove_bg mode requires a source image.', code: 'SOURCE_IMAGE_REQUIRED' });
      return;
    }

    if (body.referenceImages !== undefined && !Array.isArray(body.referenceImages)) {
      res.status(400).json({ error: 'Reference images must be an array.', code: 'IMAGE_REFERENCE_INVALID' });
      return;
    }
    const rawReferenceImages: unknown[] = Array.isArray(body.referenceImages) ? body.referenceImages : [];
    if (rawReferenceImages.length > 4) {
      res.status(400).json({ error: 'At most four reference images are allowed.', code: 'IMAGE_REFERENCE_LIMIT_EXCEEDED' });
      return;
    }
    const referenceImages: Array<{ imageBase64: string; mimeType: string }> = [];
    for (const item of rawReferenceImages) {
      if (!isPlainJsonObject(item) || typeof item.imageBase64 !== 'string' ||
          (item.mimeType !== 'image/png' && item.mimeType !== 'image/jpeg' && item.mimeType !== 'image/webp')) {
        res.status(400).json({ error: 'Reference image MIME type or payload is unsupported.', code: 'IMAGE_REFERENCE_MIME_UNSUPPORTED' });
        return;
      }
      const imageBase64 = item.imageBase64.trim();
      if (!imageBase64 || imageBase64.length > 3_200_000 || !/^[A-Za-z0-9+/=]+$/.test(imageBase64)) {
        res.status(400).json({ error: 'Reference image payload must be valid base64 under 3 MB.', code: 'IMAGE_REFERENCE_INVALID' });
        return;
      }
      if (!imageMatchesDeclaredMime(imageBase64, item.mimeType)) {
        res.status(400).json({ error: 'Reference image bytes do not match the declared MIME type.', code: 'IMAGE_REFERENCE_SIGNATURE_MISMATCH' });
        return;
      }
      referenceImages.push({ imageBase64, mimeType: item.mimeType });
    }
    if (referenceImages.length > 0 && model !== 'gemini-nano-banana-3') {
      res.status(400).json({ error: 'The selected Gemini image model does not support reference images.', code: 'IMAGE_REFERENCE_MODEL_UNSUPPORTED' });
      return;
    }

    const geminiImageCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (geminiImageCtx.aborted) return;
    const requestEnv = geminiImageCtx.env;
    const ai = getGeminiClient(undefined, requestEnv);
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Configure GEMINI_API_KEY or select local-fast-raster.',
        code: 'GEMINI_API_KEY_NOT_CONFIGURED',
      });
      return;
    }

    const budget = await consumeServerUpstreamBudget(!geminiImageCtx.usedPersonalCredential);
    if (!budget.allowed) {
      res.setHeader('Retry-After', String(budget.retryAfterSec));
      res.status(429).json({
        error: 'Hourly server AI budget exceeded. Retry later or use local-fast-raster.',
        code: 'IMAGE_UPSTREAM_BUDGET_EXCEEDED',
      });
      return;
    }

    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '3');
      res.status(503).json({ error: 'Gemini image queue is busy.', code: 'IMAGE_QUEUE_BUSY' });
      return;
    }

    try {
      const seed = normalizeFiniteSeed(body.seed, 2026);
      const requestedSalt = typeof body.variationSalt === 'number' &&
        Number.isSafeInteger(body.variationSalt) && body.variationSalt >= 0
        ? body.variationSalt >>> 0
        : null;
      const salt = requestedSalt ?? allocateVariationSalt();
      const rawPromptWithBg = transparentBackground && mode !== 'remove_bg'
        ? `${rawPrompt}. Isolate subject on a clean transparent background without backdrop clutter.`
        : rawPrompt;
      // The prior route allocated a salt but never conditioned Gemini on it.
      // Keep create runs reproducible from (prompt, seed, salt), and preserve edit identity.
      const creativePlan = mode === 'create'
        ? buildCreativeVariationPlan({ prompt: rawPromptWithBg, seed, variationIndex: salt })
        : null;
      const variationBrief = creativePlan
        ? formatCreativeVariationBrief(creativePlan, { includeConstraints: true })
        : '';

      const imageProfile = mode === 'remove_bg' ? 'image-background-removal'
        : mode === 'edit' ? 'image-edit' : 'image';
      const instructionPrompt = buildMungilProductionPrompt(imageProfile, {
        title: mode === 'remove_bg' ? 'Game asset background removal' : mode === 'edit' ? 'Game asset image edit' : 'Game asset image generation',
        purpose: mode === 'remove_bg'
          ? 'Precisely isolate the supplied game subject on transparency.'
          : mode === 'edit'
            ? 'Apply only the requested image edit while preserving source identity.'
            : 'Create a coherent game-ready visual asset.',
        brief: rawPromptWithBg,
        targetFormat: aspectRatio + ' aspect ratio, ' + imageSize,
        constraints: [
          ...(typeof body.camera === 'string' && body.camera.trim()
            ? ['Camera direction: ' + boundedString(body.camera, '', 96) + '.']
            : []),
          ...(typeof body.lens === 'string' && body.lens.trim()
            ? ['Lens direction: ' + boundedString(body.lens, '', 96) + '.']
            : []),
          ...(typeof body.focalLengthMm === 'number' && Number.isFinite(body.focalLengthMm) &&
              body.focalLengthMm >= 1 && body.focalLengthMm <= 1_000
            ? [String(Math.round(body.focalLengthMm)) + 'mm focal length.']
            : []),
          ...(typeof body.aperture === 'string' && /^[A-Za-z0-9./_-]{1,16}$/.test(body.aperture.trim())
            ? ['Aperture: ' + body.aperture.trim() + '.']
            : []),
          ...(sourceImageBase64 ? ['Use the attached source image as the visual reference and preserve all unrequested details.'] : []),
          ...(referenceImages.length ? ['Use every attached reference image to guide subject identity, materials, palette and style while preserving the written brief.'] : []),
          ...(transparentBackground ? ['Return a clean transparent background with accurate alpha edges.'] : []),
          ...(variationBrief ? [
            `Creative variation ID: ${creativePlan!.variantSignature}.`,
            `Deterministic variation direction: ${variationBrief}.`,
            'Treat the variation direction as art direction only. Preserve the exact requested subject, action, identity, required objects and explicit constraints. Do not substitute the subject or add unrelated props.',
          ] : []),
          'Do not add text, logos, watermarks or unrelated objects unless explicitly requested.',
        ],
      });

      const contentParts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
      if (sourceImageBase64) {
        contentParts.push({ inlineData: { data: sourceImageBase64, mimeType: sourceMimeType } });
      }
      for (const reference of referenceImages) {
        contentParts.push({ inlineData: { data: reference.imageBase64, mimeType: reference.mimeType } });
      }
      contentParts.push({ text: instructionPrompt });

      const geminiImgAbort = new AbortController();
      const abortGeminiImgOnClose = () => {
        if (!res.writableEnded) geminiImgAbort.abort();
      };
      res.once('close', abortGeminiImgOnClose);
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [{ role: 'user', parts: contentParts }],
            config: {
              abortSignal: geminiImgAbort.signal,
              ...(mode === 'create'
                ? {
                    imageConfig: {
                      aspectRatio,
                      ...(model === 'gemini-nano-banana-3' ? { imageSize } : {}),
                    },
                  }
                : {}),
            },
          }),
          60_000,
          'gemini-image'
        );

        let imgData: string | undefined;
        let imgMime = 'image/png';
        let notesText = '';
        for (const part of response.candidates?.[0]?.content?.parts ?? []) {
          if ((part as { thought?: boolean }).thought) continue;
          if (part.inlineData?.data && !imgData) {
            imgData = part.inlineData.data;
            imgMime = (part.inlineData.mimeType || 'image/png').split(';')[0]!.trim().toLowerCase();
          } else if (typeof part.text === 'string' && !notesText) {
            notesText = part.text;
          }
        }

        if (!imgData) {
          res.status(502).json({
            error: 'Gemini returned no image output bytes.',
            code: 'GEMINI_EMPTY_IMAGE_OUTPUT',
          });
          return;
        }

        const rawImageBytes = Uint8Array.from(Buffer.from(imgData, 'base64'));
        const imageSha256 = await computeBytesSha256Hex(rawImageBytes);
        const requestedFallbackDim = imageSize === '4K' ? 4096 : imageSize === '2K' ? 2048 : imageSize === '1K' ? 1024 : 512;
        let verifiedWidth = requestedFallbackDim;
        let verifiedHeight = requestedFallbackDim;
        if (imgMime === 'image/png' || imgMime === 'image/webp') {
          const check = inspectGenerationArtifactStructureSync(imgMime === 'image/png' ? 'png' : 'webp', rawImageBytes, imageSha256 ?? '');
          if (!check.ok || !check.metrics.width || !check.metrics.height) {
            res.status(502).json({
              error: check.ok ? 'Gemini image missing pixel dimensions.' : (check.details ?? 'Gemini image failed container verification.'),
              code: 'GEMINI_IMAGE_VERIFICATION_FAILED',
            });
            return;
          }
          verifiedWidth = check.metrics.width;
          verifiedHeight = check.metrics.height;
        } else if (imgMime === 'image/jpeg' || imgMime === 'image/jpg') {
          imgMime = 'image/jpeg';
          const jpegCheck = inspectJpegDimensions(rawImageBytes);
          if (!jpegCheck.ok) {
            res.status(502).json({
              error: jpegCheck.details,
              code: 'GEMINI_IMAGE_VERIFICATION_FAILED',
            });
            return;
          }
          verifiedWidth = jpegCheck.width;
          verifiedHeight = jpegCheck.height;
        } else {
          res.status(502).json({
            error: `Gemini returned unsupported image MIME type ${imgMime}.`,
            code: 'GEMINI_IMAGE_VERIFICATION_FAILED',
          });
          return;
        }

        const dataUrl = `data:${imgMime};base64,${imgData}`;
        let mpak7Key: string | null = null;
        try {
          mpak7Key = cacheExternalGeneratedImage({
            dataUrl,
            prompt: rawPrompt,
            provider: 'google-genai',
            model,
            seed,
            variationSalt: salt,
            width: verifiedWidth,
            height: verifiedHeight,
          });
        } catch {
          mpak7Key = null;
        }

        res.status(201).json({
          id: `gem_img_${seed.toString(36)}_${salt.toString(36)}`,
          mode,
          prompt: rawPrompt,
          model,
          provider: 'google-genai',
          aspectRatio,
          imageSize,
          width: verifiedWidth,
          height: verifiedHeight,
          mimeType: imgMime,
          byteLength: rawImageBytes.byteLength,
          sha256: imageSha256,
          verificationStatus: 'artifact-validated',
          seed,
          variationSalt: salt,
          ...(creativePlan ? { variantSignature: creativePlan.variantSignature } : {}),
          dataUrl,
          mpak7Key,
          notes: notesText,
        });
      } finally {
        res.removeListener('close', abortGeminiImgOnClose);
      }
    } catch (error) {
      if (res.writableEnded) return;
      const rawMsg = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      const cleaned = sanitizeSafeErrorMessage(
        rawMsg.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[redacted-key]'),
        'Gemini image request failed. Check your GEMINI_API_KEY tier/quota or use Instant Pixel Forge offline.',
        240,
      );
      const isQuotaOrPaidTier = /PERMISSION_DENIED|RESOURCE_EXHAUSTED|billing|paid|quota|403|429/i.test(cleaned);
      res.status(isQuotaOrPaidTier ? 403 : 502).json({
        error: isQuotaOrPaidTier
          ? 'Gemini image models require a billing-enabled GEMINI_API_KEY in Settings > Secrets (or switch to Instant Pixel Forge offline).'
          : cleaned,
        code: 'GEMINI_IMAGE_FAILED',
      });
    } finally {
      release();
    }
  });

  app.get('/api/ai/video/files/:fileId/download', async (req: Request, res: Response) => {
    const fileId = req.params.fileId;
    const signature = typeof req.query.sig === 'string' ? req.query.sig : '';
    const expiresAt = typeof req.query.exp === 'string' && /^\d{9,12}$/.test(req.query.exp)
      ? Number(req.query.exp) : 0;
    const videoDownloadCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (videoDownloadCtx.aborted) return;
    const secret = videoProxySecret(videoDownloadCtx.env);
    const ownerScope = principalScopeForResponse(res);
    if (!ownerScope || !isValidMungilVideoFileId(fileId) ||
        !verifyMungilVideoFileSignature(fileId, signature, secret, expiresAt, ownerScope)) {
      res.status(404).json({ error: 'Video asset not found.' });
      return;
    }
    const apiKey = videoDownloadCtx.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({ error: 'Gemini video media access is not configured.' });
      return;
    }

    const range = req.get('range');
    if (range && (range.length > 128 || !/^bytes=\d*-\d*(?:,\d*-\d*)*$/.test(range))) {
      res.status(416).end();
      return;
    }

    const controller = new AbortController();
    const abortOnDisconnect = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.once('close', abortOnDisconnect);
    try {
      const providerUrl = new URL(
        'https://generativelanguage.googleapis.com/v1beta/files/' + encodeURIComponent(fileId) + ':download?alt=media',
      );
      let requestUrl = providerUrl;
      let upstream: Awaited<ReturnType<typeof fetch>>;
      for (let redirectCount = 0; ; redirectCount += 1) {
        upstream = await fetch(requestUrl, {
          method: 'GET',
          headers: {
            ...(requestUrl.origin === providerUrl.origin ? { 'x-goog-api-key': apiKey } : {}),
            ...(range ? { Range: range } : {}),
          },
          // Never let fetch forward the provider API key across an unchecked redirect.
          redirect: 'manual',
          signal: controller.signal,
        });
        if (![301, 302, 303, 307, 308].includes(upstream.status)) break;

        const nextUrl = resolveTrustedMungilVideoRedirect(upstream.headers.get('location'), requestUrl.href);
        await upstream.body?.cancel().catch(() => undefined);
        if (!nextUrl || redirectCount >= 3) {
          res.status(502).json({ error: 'The provider returned an unsafe or excessive video redirect.' });
          return;
        }
        requestUrl = nextUrl;
      }
      if (!upstream.ok) {
        res.status(upstream.status === 404 || upstream.status === 410 ? 404 : 502).json({
          error: 'The provider video is not available for download.',
        });
        return;
      }
      if (!upstream.body) {
        res.status(502).json({ error: 'The provider returned an empty video stream.' });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
      res.setHeader('Content-Disposition', 'inline; filename="mungil-video.mp4"');
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      await pipeline(Readable.from(upstream.body as unknown as AsyncIterable<Uint8Array>), res);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (!res.headersSent) res.status(502).json({ error: 'Unable to stream the provider video.' });
      else res.destroy(error instanceof Error ? error : undefined);
    } finally {
      res.removeListener('close', abortOnDisconnect);
    }
  });

  const principalScopeForResponse = (res: Response): string | null => {
    const principal = res.locals.authPrincipal as AuthenticatedPrincipal | undefined;
    if (!principal || !principal.subject) return null;
    return `${principal.kind}:${principal.subject}`;
  };

  const videoProxySecret = (env: Record<string, string | undefined> = process.env) =>
    process.env.MUNGIL_VIDEO_PROXY_SECRET?.trim() ||
    process.env.MUNGIL_API_TOKEN?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    env.GEMINI_API_KEY?.trim() ||
    '';

  app.get('/api/ai/video/jobs/:jobId', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    const interactionId = req.params.jobId;
    const signature = typeof req.query.sig === 'string' ? req.query.sig : '';
    const rawExpiry = typeof req.query.exp === 'string' ? req.query.exp : '';
    const expiresAt = rawExpiry.length >= 9 && rawExpiry.length <= 12 && /^\d+$/.test(rawExpiry) ? Number(rawExpiry) : 0;
    const videoJobCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (videoJobCtx.aborted) return;
    const proxySecret = videoProxySecret(videoJobCtx.env);
    const ownerScope = principalScopeForResponse(res);
    if (!ownerScope || !isValidMungilVideoFileId(interactionId) ||
        !verifyMungilVideoJobSignature(interactionId, signature, proxySecret, expiresAt, ownerScope)) {
      res.status(404).json({ error: 'Video job not found.', code: 'VIDEO_JOB_NOT_FOUND' });
      return;
    }
    const ai = getGeminiClient('v1beta', videoJobCtx.env);
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured.', code: 'GEMINI_API_KEY_NOT_CONFIGURED' });
      return;
    }
    try {
      const interaction = await ai.interactions.get(interactionId);
      const status = String(interaction.status ?? 'unknown').toLowerCase();
      const metadata = { id: interactionId, model: MUNGIL_VIDEO_MODEL_ID, provider: 'gemini-interactions', status };
      if (status === 'idle' || status === 'queued' || status === 'in_progress' || status === 'requires_action' || status === 'requires_continuation') {
        res.status(202).json(metadata);
        return;
      }
      if (status === 'failed' || status === 'cancelled' || status === 'incomplete' || status === 'budget_exceeded') {
        const errors = (interaction as unknown as { errors?: Array<{ message?: string; code?: string }> }).errors;
        const message = Array.isArray(errors) && errors.length
          ? sanitizeSafeErrorMessage(errors[0]?.message || errors[0]?.code || 'Gemini video generation did not complete.', 'Gemini video generation did not complete.', 200)
          : 'Gemini video generation did not complete.';
        res.status(status === 'cancelled' ? 410 : status === 'budget_exceeded' ? 429 : 502).json({ ...metadata, error: message, code: 'GEMINI_VIDEO_' + status.toUpperCase() });
        return;
      }

      let videoData = interaction.output_video?.data;
      let videoUri = interaction.output_video?.uri;
      let videoMime = interaction.output_video?.mime_type || 'video/mp4';
      if (!videoData && !videoUri && Array.isArray(interaction.steps)) {
        for (let index = interaction.steps.length - 1; index >= 0; index -= 1) {
          const step = interaction.steps[index] as { type?: string; content?: Array<{ type?: string; data?: string; uri?: string; mime_type?: string }> };
          if (step.type !== 'model_output' || !Array.isArray(step.content)) continue;
          const block = step.content.find((item) => item.type === 'video' && Boolean(item.data || item.uri));
          if (block) { videoData = block.data; videoUri = block.uri; videoMime = block.mime_type || 'video/mp4'; break; }
        }
      }

      let signedVideoUri: string | null = null;
      let byteLength = videoData ? Buffer.byteLength(videoData, 'base64') : 0;
      if (videoUri) {
        const fileId = videoUri.split('/files/')[1]?.split(/[/:?#]/, 1)[0] ?? '';
        if (isValidMungilVideoFileId(fileId)) {
          const reference = ownerScope ? signMungilVideoFileId(fileId, proxySecret, ownerScope) : null;
          if (!reference) { res.status(503).json({ ...metadata, error: 'Video media signing is not configured.', code: 'VIDEO_PROXY_SECRET_NOT_CONFIGURED' }); return; }
          const info = await ai.files.get({ name: 'files/' + fileId });
          const fileInfo = info as unknown as { state?: string; sizeBytes?: string | number; size_bytes?: string | number };
          const fileState = String(fileInfo.state ?? '').toUpperCase();
          if (fileState === 'FAILED') { res.status(502).json({ ...metadata, error: 'Gemini video file processing failed.', code: 'GEMINI_VIDEO_FILE_FAILED' }); return; }
          if (fileState !== 'ACTIVE') { res.status(202).json({ ...metadata, status: 'processing_media' }); return; }
          const sizeValue = fileInfo.sizeBytes ?? fileInfo.size_bytes;
          byteLength = typeof sizeValue === 'number' ? Math.max(0, Math.floor(sizeValue))
            : typeof sizeValue === 'string' && /^\d+$/.test(sizeValue) ? Number(sizeValue) : 0;
          signedVideoUri = '/api/ai/video/files/' + encodeURIComponent(fileId) + '/download?exp=' + String(reference.expiresAt) + '&sig=' + encodeURIComponent(reference.signature);
        }
      }
      if (!signedVideoUri && !videoData) {
        res.status(502).json({ ...metadata, error: 'Gemini returned no usable video media reference.', code: 'GEMINI_EMPTY_VIDEO_OUTPUT' });
        return;
      }
      let inlineVideoSha256: string | null = null;
      if (!signedVideoUri && videoData) {
        if (videoData.length > 48 * 1024 * 1024) {
          res.status(502).json({ ...metadata, error: 'Gemini returned inline video data above the bounded browser fallback limit; URI delivery is required for this output size.', code: 'GEMINI_VIDEO_INLINE_TOO_LARGE' });
          return;
        }
        const rawVideoBytes = Uint8Array.from(Buffer.from(videoData, 'base64'));
        const videoCheck = inspectVideoContainerBytes(videoMime, rawVideoBytes);
        if (!videoCheck.ok) {
          res.status(502).json({ ...metadata, error: videoCheck.details, code: 'GEMINI_VIDEO_VERIFICATION_FAILED' });
          return;
        }
        byteLength = videoCheck.byteLength;
        inlineVideoSha256 = await computeBytesSha256Hex(rawVideoBytes);
      }
      res.status(200).json({
        ...metadata,
        status: 'completed',
        mimeType: videoMime,
        dataUrl: !signedVideoUri && videoData ? 'data:' + videoMime + ';base64,' + videoData : null,
        videoUri: signedVideoUri,
        byteLength,
        ...(inlineVideoSha256 ? { sha256: inlineVideoSha256, verificationStatus: 'artifact-validated' } : { verificationStatus: 'uri-staged' }),
        notes: interaction.output_text ?? '',
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      const cleaned = sanitizeSafeErrorMessage(rawMessage.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[redacted-key]'), 'Unable to retrieve Gemini video job status.', 220);
      res.status(/404|NOT_FOUND/i.test(cleaned) ? 404 : 502).json({ error: cleaned, code: 'GEMINI_VIDEO_JOB_LOOKUP_FAILED' });
    }
  });

  app.post('/api/ai/video/jobs/:jobId/cancel', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    const interactionId = req.params.jobId;
    const signature = typeof req.query.sig === 'string' ? req.query.sig : '';
    const rawExpiry = typeof req.query.exp === 'string' ? req.query.exp : '';
    const expiresAt = rawExpiry.length >= 9 && rawExpiry.length <= 12 && /^\d+$/.test(rawExpiry) ? Number(rawExpiry) : 0;
    const videoCancelCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (videoCancelCtx.aborted) return;
    const ownerScope = principalScopeForResponse(res);
    if (!ownerScope || !isValidMungilVideoFileId(interactionId) ||
        !verifyMungilVideoJobSignature(interactionId, signature, videoProxySecret(videoCancelCtx.env), expiresAt, ownerScope)) {
      res.status(404).json({ error: 'Video job not found.', code: 'VIDEO_JOB_NOT_FOUND' });
      return;
    }
    const ai = getGeminiClient('v1beta', videoCancelCtx.env);
    if (!ai) { res.status(503).json({ error: 'Gemini API key is not configured.', code: 'GEMINI_API_KEY_NOT_CONFIGURED' }); return; }
    try {
      const interaction = await ai.interactions.cancel(interactionId);
      res.json({ id: interactionId, status: String(interaction.status ?? 'cancelled').toLowerCase() });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      res.status(502).json({ error: sanitizeSafeErrorMessage(rawMessage, 'Gemini could not cancel this video job.', 180), code: 'GEMINI_VIDEO_CANCEL_FAILED' });
    }
  });

  app.post('/api/ai/video', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    if (!isPlainJsonObject(req.body)) { res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' }); return; }
    const body = req.body;
    const validation = normalizeMungilVideoRequest({ ...body, prompt: body.prompt ?? body.sourceText });
    if (!validation.ok) { res.status(400).json({ error: validation.error, code: validation.code }); return; }
    const request = validation.value;
    const duration = request.durationSec + 's';
    if (request.sourceImageBase64 && request.sourceMimeType &&
        !imageMatchesDeclaredMime(request.sourceImageBase64, request.sourceMimeType)) {
      res.status(400).json({ error: 'Source image bytes do not match the declared PNG, JPEG, or WebP MIME type.', code: 'VIDEO_SOURCE_IMAGE_SIGNATURE_MISMATCH' });
      return;
    }
    if (request.endImageBase64 && request.endImageMimeType &&
        !imageMatchesDeclaredMime(request.endImageBase64, request.endImageMimeType)) {
      res.status(400).json({ error: 'Ending image bytes do not match the declared PNG, JPEG, or WebP MIME type.', code: 'VIDEO_END_IMAGE_SIGNATURE_MISMATCH' });
      return;
    }
    for (const reference of request.referenceImages ?? []) {
      if (!imageMatchesDeclaredMime(reference.imageBase64, reference.mimeType)) {
        res.status(400).json({ error: 'Reference image bytes do not match the declared PNG, JPEG, or WebP MIME type.', code: 'VIDEO_REFERENCE_IMAGE_SIGNATURE_MISMATCH' });
        return;
      }
    }
    const videoCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (videoCtx.aborted) return;
    const ai = getGeminiClient('v1beta', videoCtx.env);
    if (!ai) { res.status(503).json({ error: 'Gemini API key is not configured on the server.', code: 'GEMINI_API_KEY_NOT_CONFIGURED' }); return; }
    const budget = await consumeServerUpstreamBudget(!videoCtx.usedPersonalCredential);
    if (!budget.allowed) { res.setHeader('Retry-After', String(budget.retryAfterSec)); res.status(429).json({ error: 'Hourly server AI budget exceeded. Please retry later.', code: 'VIDEO_UPSTREAM_BUDGET_EXCEEDED' }); return; }
    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) { res.setHeader('Retry-After', '5'); res.status(503).json({ error: 'Video generation queue is busy. Retry shortly.', code: 'VIDEO_QUEUE_BUSY' }); return; }
    try {
      const interaction = await ai.interactions.create({
        model: MUNGIL_VIDEO_MODEL_ID,
        input: toGeminiOmniVideoInput(request),
        background: true,
        store: true,
        stream: false,
        response_format: { type: 'video', delivery: 'uri', aspect_ratio: request.aspectRatio, duration, resolution: request.resolution },
      }, { timeout: 25_000 });
      if (typeof interaction.id !== 'string' || !interaction.id) { res.status(502).json({ error: 'Gemini did not return a trackable video job ID.', code: 'GEMINI_VIDEO_JOB_ID_MISSING' }); return; }
      const ownerScope = principalScopeForResponse(res);
      if (!ownerScope) { res.status(401).json({ error: 'Authentication required.', code: 'AUTHENTICATION_REQUIRED' }); return; }
      const reference = signMungilVideoJobId(interaction.id, videoProxySecret(videoCtx.env), ownerScope);
      if (!reference) { res.status(503).json({ error: 'Video job signing is not configured.', code: 'VIDEO_JOB_SECRET_NOT_CONFIGURED' }); return; }
      const jobUri = '/api/ai/video/jobs/' + encodeURIComponent(interaction.id) + '?exp=' + String(reference.expiresAt) + '&sig=' + encodeURIComponent(reference.signature);
      res.status(202).json({
        id: interaction.id, model: MUNGIL_VIDEO_MODEL_ID, provider: 'gemini-interactions',
        status: String(interaction.status ?? 'in_progress').toLowerCase(), jobUri,
        contentKind: request.contentKind, aspectRatio: request.aspectRatio, duration, resolution: request.resolution,
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      const cleaned = sanitizeSafeErrorMessage(rawMessage.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[redacted-key]'), 'Video job could not be submitted. Check Gemini Omni access and project quota.', 240);
      const isQuotaOrPaidTier = /PERMISSION_DENIED|RESOURCE_EXHAUSTED|billing|paid|quota|403|429/i.test(cleaned);
      res.status(isQuotaOrPaidTier ? 403 : 502).json({ error: isQuotaOrPaidTier ? 'Gemini video generation requires a billing-enabled GEMINI_API_KEY in Settings > Secrets.' : cleaned, code: 'GEMINI_VIDEO_SUBMIT_FAILED' });
    } finally { release(); }
  });

  app.post('/api/ai/music', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'MUSIC_INVALID_BODY' });
      return;
    }
    const validation = normalizeMungilMusicRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error, code: validation.code });
      return;
    }
    const request = validation.value;
    if (request.sourceImageBase64 && request.sourceMimeType) {
      const prefix = Buffer.from(request.sourceImageBase64.slice(0, 40), 'base64');
      const isPng = request.sourceMimeType === 'image/png' && prefix.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const isJpeg = request.sourceMimeType === 'image/jpeg' && prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff;
      const isWebp = request.sourceMimeType === 'image/webp' && prefix.toString('ascii', 0, 4) === 'RIFF' && prefix.toString('ascii', 8, 12) === 'WEBP';
      if (!isPng && !isJpeg && !isWebp) {
        res.status(400).json({ error: 'Reference image bytes do not match the declared PNG, JPEG, or WebP MIME type.', code: 'MUSIC_SOURCE_IMAGE_SIGNATURE_MISMATCH' });
        return;
      }
    }

    const musicCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (musicCtx.aborted) return;
    const ai = getGeminiClient(undefined, musicCtx.env);
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.', code: 'GEMINI_API_KEY_NOT_CONFIGURED' });
      return;
    }

    const budget = await consumeServerUpstreamBudget(!musicCtx.usedPersonalCredential);
    if (!budget.allowed) {
      res.setHeader('Retry-After', String(budget.retryAfterSec));
      res.status(429).json({ error: 'Hourly server AI budget exceeded. Please retry later.', code: 'MUSIC_UPSTREAM_BUDGET_EXCEEDED' });
      return;
    }

    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '5');
      res.status(503).json({ error: 'Music generation queue is busy. Retry shortly.', code: 'MUSIC_QUEUE_BUSY' });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120_000);
    timeoutId.unref?.();
    const abortOnDisconnect = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.once('close', abortOnDisconnect);

    try {
      const responseStream = await ai.models.generateContentStream({
        model: request.model,
        contents: toLyriaMusicContents(request),
        config: { abortSignal: controller.signal },
      });

      const collected = await collectLyriaStreamResult(responseStream as unknown as AsyncIterable<LyriaStreamChunkLike>);
      if (!collected.ok) {
        res.status(502).json({ error: collected.error, code: collected.code });
        return;
      }
      const audioCheck = inspectAudioContainerBytes(collected.mimeType, collected.audioBytes);
      if (!audioCheck.ok) {
        res.status(502).json({ error: audioCheck.details, code: 'GEMINI_MUSIC_VERIFICATION_FAILED' });
        return;
      }
      const audioSha256 = await computeBytesSha256Hex(collected.audioBytes);

      const audioBase64 = Buffer.from(
        collected.audioBytes.buffer,
        collected.audioBytes.byteOffset,
        collected.audioBytes.byteLength,
      ).toString('base64');

      res.status(201).json({
        id: `lyria_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`,
        model: request.model,
        provider: 'google-genai',
        mode: request.mode,
        mimeType: collected.mimeType,
        audioDataUrl: `data:${collected.mimeType};base64,${audioBase64}`,
        byteLength: collected.audioBytes.byteLength,
        sha256: audioSha256,
        verificationStatus: 'artifact-validated',
        lyrics: collected.lyrics,
        prompt: request.prompt,
      });
    } catch (error) {
      if (controller.signal.aborted && res.writableEnded) return;
      const rawMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      const cleaned = sanitizeSafeErrorMessage(
        rawMessage.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[redacted-key]'),
        'Music generation failed. Check your GEMINI_API_KEY tier/quota and try again.',
        240,
      );
      const isQuotaOrPaidTier = /PERMISSION_DENIED|RESOURCE_EXHAUSTED|billing|paid|quota|403|429/i.test(cleaned);
      res.status(isQuotaOrPaidTier ? 403 : 502).json({
        error: isQuotaOrPaidTier
          ? 'Lyria music generation requires a billing-enabled GEMINI_API_KEY in Settings > Secrets.'
          : cleaned,
        code: 'GEMINI_MUSIC_FAILED',
      });
    } finally {
      clearTimeout(timeoutId);
      res.removeListener('close', abortOnDisconnect);
      release();
    }
  });

  app.post('/api/ai/playable-world/session', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    const parsed = normalizePlayableWorldRequest(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error, code: parsed.code });
      return;
    }

    const worldCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (worldCtx.aborted) return;
    const ai = getGeminiClient('v1beta', worldCtx.env);
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Use Offline Interactive World or configure GEMINI_API_KEY.',
        code: 'GEMINI_API_KEY_NOT_CONFIGURED',
      });
      return;
    }

    const budget = await consumeServerUpstreamBudget(!worldCtx.usedPersonalCredential);
    if (!budget.allowed) {
      res.setHeader('Retry-After', String(budget.retryAfterSec));
      res.status(429).json({
        error: 'Hourly server AI budget exceeded. Use Offline Interactive World or retry later.',
        code: 'PLAYABLE_WORLD_UPSTREAM_BUDGET_EXCEEDED',
      });
      return;
    }

    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '5');
      res.status(503).json({ error: 'Playable world session queue is busy. Retry shortly.', code: 'PLAYABLE_WORLD_QUEUE_BUSY' });
      return;
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const interactionsApi = ai.interactions as any;
      const interaction = await withTimeout(
        interactionsApi.create({
          model: GENIE_WORLD_MODEL_ID,
          api_version: 'v1beta',
        }) as Promise<{ id?: string }>,
        30_000,
        'genie4-create-interaction'
      );
      if (!interaction?.id) {
        res.status(502).json({ error: 'Genie 4 returned an empty interaction ID.', code: 'GENIE_WORLD_EMPTY_INTERACTION' });
        return;
      }

      const tokenRes = await withTimeout(
        interactionsApi.authTokens.create(interaction.id, {
          api_version: 'v1beta',
        }) as Promise<{ auth_token?: string; authToken?: string }>,
        15_000,
        'genie4-auth-token'
      );
      const authToken = tokenRes?.auth_token || tokenRes?.authToken;
      if (!authToken) {
        res.status(502).json({ error: 'Genie 4 failed to issue an ephemeral auth token.', code: 'GENIE_WORLD_EMPTY_TOKEN' });
        return;
      }

      res.status(201).json({
        interactionId: interaction.id,
        authToken,
        model: GENIE_WORLD_MODEL_ID,
        maxSessionSeconds: MAX_GENIE_SESSION_SECONDS,
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      const cleaned = sanitizeSafeErrorMessage(
        rawMessage.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[redacted-key]'),
        'Genie 4 session creation failed. Use Offline Interactive World or check GEMINI_API_KEY access.',
        240
      );
      const isQuotaOrPaidTier = /PERMISSION_DENIED|RESOURCE_EXHAUSTED|billing|paid|quota|not found|403|429/i.test(cleaned);
      res.status(isQuotaOrPaidTier ? 403 : 502).json({
        error: isQuotaOrPaidTier
          ? 'Genie 4 requires a paid-tier GEMINI_API_KEY with Genie 4 access enabled. Offline Interactive World remains ready.'
          : cleaned,
        code: 'GENIE_WORLD_SESSION_FAILED',
      });
    } finally {
      release();
    }
  });

  // --- Gemini Decisions API (`gemini-decision-1`: Sort, Score & Decide) ---
  app.post('/api/ai/decisions', async (req: Request, res: Response) => {
    if (rejectRemoteAiInOfflineMode(res)) return;
    const validated = validateDecisionRequest(req.body);
    if (!validated.ok) {
      res.status(validated.status).json({ error: validated.error, code: 'DECISION_REQUEST_INVALID' });
      return;
    }

    const decisionCtx = await resolveScopedRequestProviderContext(req, res, ['GEMINI_API_KEY']);
    if (decisionCtx.aborted) return;
    const ai = getGeminiClient('v1beta', decisionCtx.env);
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        code: 'GEMINI_API_KEY_NOT_CONFIGURED',
      });
      return;
    }

    const budget = await consumeServerUpstreamBudget(!decisionCtx.usedPersonalCredential);
    if (!budget.allowed) {
      res.setHeader('Retry-After', String(budget.retryAfterSec));
      res.status(429).json({ error: 'Hourly server AI budget exceeded.', code: 'DECISION_BUDGET_EXCEEDED' });
      return;
    }

    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({ error: 'Decisions evaluation queue is busy. Retry shortly.', code: 'DECISION_QUEUE_BUSY' });
      return;
    }

    try {
      const decisionsClient = ai.decisions as unknown as {
        create: (params: {
          model: string;
          input: unknown;
          questions: Record<string, unknown>;
        }) => Promise<{
          answers?: Record<string, unknown>;
          prompt_feedback?: { block_reason?: string; block_reason_message?: string };
          usage?: Record<string, unknown>;
        }>;
      };

      const rawResp = await withTimeout(
        decisionsClient.create({
          model: DECISION_MODEL_ID,
          input: validated.request.input,
          questions: validated.request.questions,
        }),
        AI_REQUEST_TIMEOUT_MS,
        'gemini-decision-1',
      );

      if (rawResp?.prompt_feedback?.block_reason) {
        res.status(400).json({
          error: rawResp.prompt_feedback.block_reason_message || `Input blocked by safety filter (${rawResp.prompt_feedback.block_reason}).`,
          code: 'DECISION_SAFETY_BLOCKED',
        });
        return;
      }

      if (!rawResp || !rawResp.answers || typeof rawResp.answers !== 'object') {
        res.status(502).json({
          error: 'Gemini Decisions API returned an empty answers payload.',
          code: 'DECISION_EMPTY_RESPONSE',
        });
        return;
      }

      const normalized = normalizeDecisionResponse(rawResp, validated.request.questions);
      res.status(200).json({
        ok: true,
        ...normalized,
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
      const cleaned = sanitizeSafeErrorMessage(
        rawMessage.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[redacted-key]'),
        'Gemini Decisions API request failed.',
        240,
      );
      const status = /safety|blocked|invalid|400/i.test(cleaned)
        ? 400
        : /PERMISSION_DENIED|RESOURCE_EXHAUSTED|quota|403|429/i.test(cleaned)
          ? 403
          : 502;
      res.status(status).json({ error: cleaned, code: 'DECISION_API_FAILED' });
    } finally {
      release();
    }
  });

  // --- Canonical v1 Schema & Prompt-to-Production Compiler ---
  app.post('/api/canonical/validate', (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const candidate = isPlainJsonObject(req.body.envelope) ? req.body.envelope : req.body;
    const validation = validateCanonicalV1Envelope(candidate);
    res.status(validation.ok ? 200 : 422).json({
      ok: validation.ok,
      contractVersion: CANONICAL_CONTRACT_VERSION,
      errors: validation.errors,
    });
  });

  app.post('/api/ai/compile-production', (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const promptCheck = validateGenerationPrompt(req.body.prompt);
    if (!promptCheck.ok) {
      res.status(promptCheck.status).json({ error: promptCheck.error });
      return;
    }
    const context = sanitizeGenerationContext(req.body.generationContext);
    const seed = normalizeFiniteSeed(req.body.seed, 2026);
    const platform = typeof req.body.platform === 'string' && req.body.platform.trim()
      ? req.body.platform.trim()
      : 'android';
    const promptDirector = isPlainJsonObject(req.body.promptDirector) && validatePromptDirectorPackage(req.body.promptDirector)
      ? (req.body.promptDirector as unknown as ReturnType<typeof buildPromptDirectorPackageFallback>)
      : buildPromptDirectorPackageFallback(promptCheck.prompt, context);

    const compiled = compilePromptToCanonicalProject({
      prompt: promptCheck.prompt,
      seed,
      platform,
      promptDirector,
    });
    const schedule = computeProductionSchedule(compiled.production.promptTasks);
    res.status(200).json({
      ok: compiled.canonicalValidation.ok,
      status: compiled.production.status,
      production: compiled.production,
      schedule,
      canonicalEnvelope: compiled.canonicalEnvelope,
      canonicalValidation: compiled.canonicalValidation,
    });
  });

  // --- OAuth 2.1 Authorization Server + Google OpenID Connect (MCP & Studio) ---
  const sendOAuthStoreUnavailable = (res: Response, asHtml = false): void => {
    if (asHtml) {
      res.status(503).type('html').send(renderOAuthCallbackHtml(false, 'Authentication service is temporarily unavailable.'));
      return;
    }
    res.status(503).json({
      error: 'temporarily_unavailable',
      error_description: 'OAuth storage is temporarily unavailable.',
    });
  };

  app.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/api/mcp'], (_req: Request, res: Response) => {
    res.json(mcpOAuth.getProtectedResourceMetadata(resolveOAuthIssuer()));
  });

  app.get(['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration'], (_req: Request, res: Response) => {
    res.json(mcpOAuth.getAuthorizationServerMetadata(resolveOAuthIssuer()));
  });

  app.get(['/oauth/jwks', '/.well-known/jwks.json'], async (_req: Request, res: Response) => {
    try {
      res.json(await mcpOAuth.getJwks());
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ error: 'server_error', error_description: 'Unable to publish JWKS.' });
    }
  });

  app.post('/oauth/register', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'invalid_client_metadata', error_description: 'JSON object required.' });
      return;
    }
    try {
      const result = await mcpOAuth.registerClient({
        clientName: req.body.client_name,
        redirectUris: req.body.redirect_uris,
        tokenEndpointAuthMethod: req.body.token_endpoint_auth_method,
        scope: req.body.scope,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error, error_description: result.errorDescription });
        return;
      }
      res.status(201).json(result.client);
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ error: 'server_error', error_description: 'Client registration failed.' });
    }
  });

  app.get('/oauth/authorize', async (req: Request, res: Response) => {
    const issuer = resolveOAuthIssuer();
    let check: Awaited<ReturnType<McpOAuthAuthorizationServer['validateAuthorizeRequest']>>;
    let session: Awaited<ReturnType<McpOAuthAuthorizationServer['getSession']>>;
    try {
      check = await mcpOAuth.validateAuthorizeRequest(
        {
          responseType: req.query.response_type,
          clientId: req.query.client_id,
          redirectUri: req.query.redirect_uri,
          codeChallenge: req.query.code_challenge,
          codeChallengeMethod: req.query.code_challenge_method,
          state: req.query.state,
          scope: req.query.scope,
          nonce: req.query.nonce,
          resource: req.query.resource,
        },
        issuer,
      );
      if (!check.ok) {
        res.status(400).json({ error: check.error, error_description: check.errorDescription });
        return;
      }

      const cookies = parseCookieHeader(req.get('cookie'));
      session = await mcpOAuth.getSession(cookies[OAUTH_SESSION_COOKIE_NAME]);
      if (session) {
        const code = await mcpOAuth.issueAuthorizationCode(check.auth, session.user, issuer, {
          sessionId: session.sessionId,
        });
        const target = new URL(check.auth.redirectUri);
        target.searchParams.set('code', code);
        target.searchParams.set('state', check.auth.state);
        res.redirect(302, target.toString());
        return;
      }
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ error: 'server_error', error_description: 'Authorization request failed.' });
      return;
    }

    let googleReq: Awaited<ReturnType<McpOAuthAuthorizationServer['createGoogleOidcAuthRequest']>>;
    try {
      googleReq = await mcpOAuth.createGoogleOidcAuthRequest({
        fallbackPort: PORT,
        pendingMcpAuth: check.auth,
      });
    } catch {
      sendOAuthStoreUnavailable(res);
      return;
    }
    if (!googleReq.ok) {
      res.status(503).json({
        error: 'google_oidc_not_configured',
        error_description: googleReq.error,
      });
      return;
    }

    // A 256-bit one-time nonce; the server retains only its SHA-256 digest and expires it after ten minutes.
    // codeql[js/clear-text-storage-of-sensitive-data]
    res.cookie(OAUTH_STATE_COOKIE_NAME, googleReq.cookieNonce, {
      path: '/auth/callback',
      maxAge: 600_000,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
    });
    res.redirect(302, googleReq.url);
  });

  const extractOAuthClientCreds = (req: Request): { clientId: string; clientSecret?: string } => {
    const body = isPlainJsonObject(req.body) ? req.body : {};
    let clientId = typeof body.client_id === 'string' ? body.client_id.trim() : '';
    let clientSecret = typeof body.client_secret === 'string' ? body.client_secret : undefined;
    const authHeader = req.get('authorization');
    if (authHeader && /^Basic\s+/i.test(authHeader)) {
      const decoded = Buffer.from(authHeader.replace(/^Basic\s+/i, '').trim(), 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      if (idx > 0) {
        clientId = decodeURIComponent(decoded.slice(0, idx));
        clientSecret = decodeURIComponent(decoded.slice(idx + 1));
      }
    }
    return { clientId, clientSecret };
  };

  app.post('/oauth/token', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'invalid_request', error_description: 'Request body required.' });
      return;
    }
    const grantType = typeof req.body.grant_type === 'string' ? req.body.grant_type : '';
    const { clientId, clientSecret } = extractOAuthClientCreds(req);
    const issuer = resolveOAuthIssuer();

    try {
      if (grantType === 'authorization_code') {
        const code = typeof req.body.code === 'string' ? req.body.code : '';
        const redirectUri = typeof req.body.redirect_uri === 'string' ? req.body.redirect_uri : '';
        const codeVerifier = typeof req.body.code_verifier === 'string' ? req.body.code_verifier : '';
        const exchanged = await mcpOAuth.exchangeAuthorizationCode({
          code,
          clientId,
          clientSecret,
          redirectUri,
          codeVerifier,
          issuer,
        });
        if (!exchanged.ok) {
          res.status(exchanged.status).json({ error: exchanged.error, error_description: exchanged.errorDescription });
          return;
        }
        res.status(200).json(exchanged.tokens);
        return;
      }

      if (grantType === 'refresh_token') {
        const refreshToken = typeof req.body.refresh_token === 'string' ? req.body.refresh_token : '';
        const scope = typeof req.body.scope === 'string' ? req.body.scope : undefined;
        const refreshed = await mcpOAuth.refreshAccessToken({
          refreshToken,
          clientId,
          clientSecret,
          scope,
          issuer,
        });
        if (!refreshed.ok) {
          res.status(refreshed.status).json({ error: refreshed.error, error_description: refreshed.errorDescription });
          return;
        }
        res.status(200).json(refreshed.tokens);
        return;
      }
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ error: 'server_error', error_description: 'Token issuance failed.' });
      return;
    }

    res.status(400).json({ error: 'unsupported_grant_type', error_description: 'Use authorization_code or refresh_token.' });
  });

  app.post('/oauth/revoke', async (req: Request, res: Response) => {
    const body = isPlainJsonObject(req.body) ? req.body : {};
    const { clientId, clientSecret } = extractOAuthClientCreds(req);
    try {
      if (clientId) {
        const auth = await mcpOAuth.authenticateClient(clientId, clientSecret);
        if (!auth.ok) {
          res.status(401).json({ error: 'invalid_client' });
          return;
        }
      }
      const token = typeof body.token === 'string' ? body.token : '';
      if (token) await mcpOAuth.revokeToken(token);
      res.status(200).json({ revoked: true });
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ error: 'server_error', error_description: 'Token revocation failed.' });
    }
  });

  app.post('/oauth/introspect', async (req: Request, res: Response) => {
    const body = isPlainJsonObject(req.body) ? req.body : {};
    const token = typeof body.token === 'string' ? body.token : '';
    try {
      res.status(200).json(await mcpOAuth.introspectToken(token, resolveOAuthIssuer()));
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ error: 'server_error', error_description: 'Token introspection failed.' });
    }
  });

  app.get('/oauth/userinfo', async (req: Request, res: Response) => {
    const issuer = resolveOAuthIssuer();
    const bearer = extractBearerToken(req.get('authorization'));
    if (!bearer) {
      res.setHeader('WWW-Authenticate', mcpOAuth.buildWwwAuthenticateHeader(issuer, { error: 'invalid_token' }));
      res.status(401).json({ error: 'invalid_token' });
      return;
    }
    try {
      const verified = await mcpOAuth.verifyAccessToken(bearer, { expectedIssuer: issuer });
      if (!verified.ok) {
        res.setHeader('WWW-Authenticate', mcpOAuth.buildWwwAuthenticateHeader(issuer, { error: verified.error }));
        res.status(verified.status).json({ error: verified.error });
        return;
      }
      res.json({
        sub: verified.claims.sub,
        email: verified.claims.email,
        name: verified.claims.name,
        scope: verified.claims.scope,
      });
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ error: 'server_error', error_description: 'Userinfo lookup failed.' });
    }
  });

  app.post('/oauth/rotate', requireApiToken, async (req: Request, res: Response) => {
    const body = isPlainJsonObject(req.body) ? req.body : {};
    const action = typeof body.action === 'string' ? body.action : 'rotate_signing_key';
    const graceWindowMs = typeof body.graceWindowMs === 'number' && Number.isFinite(body.graceWindowMs)
      ? Math.max(0, Math.min(3_600_000, body.graceWindowMs))
      : undefined;

    try {
      if (action === 'rotate_client_secret') {
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';
        const rotated = await mcpOAuth.rotateClientCredentials(clientId, { graceWindowMs });
        if (!rotated.ok) {
          res.status(404).json({ ok: false, error: rotated.error });
          return;
        }
        res.json({ action, ...rotated });
        return;
      }

      const rotated = await mcpOAuth.rotateSigningKeys(graceWindowMs);
      res.json({ ok: true, action: 'rotate_signing_key', ...rotated });
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      const message = error instanceof Error ? error.message : 'Rotation failed.';
      res.status(409).json({ ok: false, error: message });
    }
  });

  app.get('/api/auth/google/url', async (_req: Request, res: Response) => {
    let googleReq: Awaited<ReturnType<McpOAuthAuthorizationServer['createGoogleOidcAuthRequest']>>;
    try {
      googleReq = await mcpOAuth.createGoogleOidcAuthRequest({ fallbackPort: PORT });
    } catch {
      res.status(503).json({ ok: false, error: 'Google login storage is temporarily unavailable.', code: 'OAUTH_STORAGE_UNAVAILABLE' });
      return;
    }
    if (!googleReq.ok) {
      res.status(503).json({ ok: false, error: googleReq.error, code: 'GOOGLE_OIDC_NOT_CONFIGURED' });
      return;
    }
    // A 256-bit one-time nonce; the server retains only its SHA-256 digest and expires it after ten minutes.
    // codeql[js/clear-text-storage-of-sensitive-data]
    res.cookie(OAUTH_STATE_COOKIE_NAME, googleReq.cookieNonce, {
      path: '/auth/callback',
      maxAge: 600_000,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
    });
    res.json({
      ok: true,
      url: googleReq.url,
      state: googleReq.state,
      redirectUri: googleReq.redirectUri,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    res.clearCookie(OAUTH_STATE_COOKIE_NAME, {
      path: '/auth/callback',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
    });
    const rawError = typeof req.query.error === 'string' ? req.query.error.trim() : '';
    if (rawError) {
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, rawError));
      return;
    }
    const cookies = parseCookieHeader(req.get('cookie'));
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    try {
      const done = await mcpOAuth.completeGoogleCallback({
        code,
        state,
        cookieNonce: cookies[OAUTH_STATE_COOKIE_NAME],
        fallbackPort: PORT,
      });
      if (!done.ok) {
        res.status(400).type('html').send(renderOAuthCallbackHtml(false, done.error));
        return;
      }
      // The cookie carries only a 256-bit random opaque lookup key; the user/session record stays server-side.
      // codeql[js/clear-text-storage-of-sensitive-data]
      res.cookie(OAUTH_SESSION_COOKIE_NAME, done.sessionId, {
        path: '/',
        maxAge: OAUTH_SESSION_TTL_MS,
        httpOnly: true,
        secure: true,
        sameSite: 'none',
      });
      if (done.pendingMcpAuth) {
        const issuer = resolveOAuthIssuer();
        const mcpCode = await mcpOAuth.issueAuthorizationCode(done.pendingMcpAuth, done.user, issuer, {
          sessionId: done.sessionId,
        });
        const redirectTarget = new URL(done.pendingMcpAuth.redirectUri);
        redirectTarget.searchParams.set('code', mcpCode);
        redirectTarget.searchParams.set('state', done.pendingMcpAuth.state);
        res.redirect(302, redirectTarget.toString());
        return;
      }
      res.status(200).type('html').send(renderOAuthCallbackHtml(true));
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res, true);
        return;
      }
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Google token exchange failed.'));
    }
  });

  app.get('/api/auth/status', async (req: Request, res: Response) => {
    const cookies = parseCookieHeader(req.get('cookie'));
    try {
      const session = await mcpOAuth.getSession(cookies[OAUTH_SESSION_COOKIE_NAME]);
      const issuer = resolveOAuthIssuer();
      const activeKey = await mcpOAuth.getActiveSigningKey();
      res.json({
        ok: true,
        authenticated: Boolean(session),
        googleOidcConfigured: mcpOAuth.isGoogleOidcConfigured(),
        redirectUri: getGoogleOidcRedirectUri(PORT),
        issuer,
        jwksUri: `${issuer}/oauth/jwks`,
        activeKid: activeKey.kid,
        user: session
          ? {
              sub: session.user.sub,
              email: session.user.email,
              name: session.user.name,
              picture: session.user.picture ?? null,
              provider: session.user.provider,
            }
          : null,
      });
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        res.status(503).json({
          ok: false,
          authenticated: false,
          error: 'OAuth storage is temporarily unavailable.',
          code: 'OAUTH_STORAGE_UNAVAILABLE',
        });
        return;
      }
      res.status(500).json({ ok: false, authenticated: false, error: 'Failed to load authentication status.' });
    }
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    const origin = req.get('origin');
    const originAllowed =
      isAllowedCookieMutationOrigin(origin, PORT) ||
      Boolean(origin && backendAllowedOrigins.includes(origin));
    if (!originAllowed) {
      res.status(403).json({ error: 'Forbidden: valid Origin required for cookie-authenticated logout.' });
      return;
    }
    const cookies = parseCookieHeader(req.get('cookie'));
    try {
      await mcpOAuth.deleteSession(cookies[OAUTH_SESSION_COOKIE_NAME]);
      res.clearCookie(OAUTH_SESSION_COOKIE_NAME, {
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'none',
      });
      res.status(200).json({ ok: true, authenticated: false });
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) {
        sendOAuthStoreUnavailable(res);
        return;
      }
      res.status(500).json({ ok: false, error: 'Logout failed.' });
    }
  });

  const mcpSessions = new McpSessionStore();

  app.post('/api/mcp', (req: Request, res: Response) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Content-Type must be application/json.' });
      return;
    }

    const oauthClaims = (req as Request & { mcpOAuthClaims?: VerifiedMcpAccessToken }).mcpOAuthClaims;
    const requestedMethod = isPlainJsonObject(req.body) && typeof req.body.method === 'string'
      ? req.body.method
      : '';
    if (oauthClaims && requestedMethod) {
      const reqScope = resolveMcpRequiredScope(requestedMethod);
      if (reqScope && !oauthClaims.scopes.includes(reqScope)) {
        const issuer = resolveOAuthIssuer();
        res.setHeader(
          'WWW-Authenticate',
          mcpOAuth.buildWwwAuthenticateHeader(issuer, { error: 'insufficient_scope', scope: reqScope }),
        );
        res.status(403).json({
          jsonrpc: '2.0',
          id: isPlainJsonObject(req.body) ? (req.body.id ?? null) : null,
          error: { code: -32003, message: `Insufficient OAuth scope (${reqScope} required).` },
        });
        return;
      }
    }

    res.setHeader('Vary', 'Accept, MCP-Protocol-Version, Mcp-Session-Id');
    // The 2026-07-28 lifecycle is stateless and uses per-request metadata.
    // Route it before legacy header/session negotiation; keep older handshakes intact.
    if (isModernMcpCandidate(req.body, req.get('mcp-protocol-version'))) {
      const modern = handleModernMcpHttpRequest(req.body, {
        accept: req.get('accept'),
        protocolVersion: req.get('mcp-protocol-version'),
        method: req.get('mcp-method'),
        name: req.get('mcp-name'),
        sessionId: req.get('mcp-session-id'),
      });
      if (modern.status === 200 || modern.status === 202) {
        res.setHeader('MCP-Protocol-Version', '2026-07-28');
      }
      if (modern.status === 202) {
        res.status(202).end();
        return;
      }
      res.status(modern.status).json(modern.body ?? {});
      return;
    }

    if (!validateMcpAcceptHeader(req.get('accept'))) {
      res.status(406).json({ error: 'Accept header must permit application/json.' });
      return;
    }
    const rawProtoHeader = req.get('mcp-protocol-version');
    const protoCheck = validateMcpProtocolHeader(rawProtoHeader);
    if (!protoCheck.ok) {
      res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: protoCheck.reason } });
      return;
    }

    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request: JSON object required.' } });
      return;
    }
    const body = req.body;
    const isInitialize = body.method === 'initialize';
    const incomingSessionId = req.get('mcp-session-id');
    if (incomingSessionId !== undefined && hasHeaderControlChars(incomingSessionId)) {
      res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Malformed Mcp-Session-Id header.' } });
      return;
    }
    let activeProtocolVersion: '2024-11-05' | '2025-03-26' | '2025-11-25' = protoCheck.version;
    if (incomingSessionId !== undefined && !isInitialize) {
      const existingSession = mcpSessions.validate(incomingSessionId);
      if (!existingSession) {
        res.status(404).json({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32004, message: 'MCP session not found or expired.' },
        });
        return;
      }
      if (rawProtoHeader !== undefined && protoCheck.version !== existingSession.protocolVersion) {
        res.status(400).json({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32600, message: 'MCP-Protocol-Version header conflicts with active session version.' },
        });
        return;
      }
      activeProtocolVersion = existingSession.protocolVersion;
      res.setHeader('Mcp-Session-Id', existingSession.id);
      res.setHeader('MCP-Protocol-Version', existingSession.protocolVersion);
    }

    const reply = handleMcpJsonRpc(body as Parameters<typeof handleMcpJsonRpc>[0], { protocolVersion: activeProtocolVersion });
    if (!reply) {
      res.status(202).end();
      return;
    }

    if (isInitialize && reply.result && typeof reply.result === 'object') {
      const resultObj = reply.result as { protocolVersion?: string };
      const negotiated = validateMcpProtocolHeader(resultObj.protocolVersion);
      if (negotiated.ok) {
        const created = mcpSessions.create(negotiated.version);
        res.setHeader('Mcp-Session-Id', created.id);
        res.setHeader('MCP-Protocol-Version', created.protocolVersion);
      }
    }
    res.json(reply);
  });


  app.post('/api/meta/mcp', async (req: Request, res: Response) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Content-Type must be application/json.' });
      return;
    }
    if (!validateMcpAcceptHeader(req.get('accept'))) {
      res.status(406).json({ error: 'Accept header must permit application/json.' });
      return;
    }
    const protocolHeader = req.get('mcp-protocol-version');
    const protocol = validateMcpProtocolHeader(protocolHeader);
    if (!protocol.ok && protocolHeader !== undefined) {
      res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: protocol.reason } });
      return;
    }
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
      return;
    }
    const headerMetaKey = req.get('x-meta-api-key');
    if (headerMetaKey !== undefined && (hasHeaderControlChars(headerMetaKey) || headerMetaKey.trim().length < 8 || headerMetaKey.trim().length > 512)) {
      res.status(400).json({ error: 'Meta API key header is malformed.' });
      return;
    }
    const apiKey = headerMetaKey?.trim() ||
      process.env.META_MODEL_API_KEY?.trim() ||
      process.env.META_API_KEY?.trim() ||
      process.env.MODEL_API_KEY?.trim() ||
      '';
    if (apiKey.length < 8 || apiKey.length > 512) {
      res.status(503).json({ error: 'Meta Model API credential is not configured on the server.' });
      return;
    }
    try {
      const reply = await handleMetaMcpMessage(req.body, apiKey);
      if (req.body.method === 'initialize' && reply && isPlainJsonObject(reply.result) && typeof reply.result.protocolVersion === 'string') {
        res.setHeader('MCP-Protocol-Version', reply.result.protocolVersion);
      }
      if (!reply) {
        res.status(202).end();
        return;
      }
      const encoded = JSON.stringify(reply);
      if (Buffer.byteLength(encoded, 'utf8') > 256 * 1024) {
        res.status(413).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Response payload too large.' } });
        return;
      }
      res.status(200).json(reply);
    } catch {
      res.status(502).json({ error: 'Meta MCP request failed.' });
    }
  });

  app.delete('/api/mcp', (req: Request, res: Response) => {
    res.setHeader('Vary', 'Accept, MCP-Protocol-Version, Mcp-Session-Id');
    const rawProto = req.get('mcp-protocol-version');
    if (rawProto !== undefined) {
      if (rawProto.trim() === '2026-07-28') {
        res.status(400).json({ error: 'MCP 2026-07-28 is stateless and does not use DELETE sessions.' });
        return;
      }
      const protoCheck = validateMcpProtocolHeader(rawProto);
      if (!protoCheck.ok) {
        res.status(400).json({ error: protoCheck.reason });
        return;
      }
    }
    const incomingSessionId = req.get('mcp-session-id');
    if (!incomingSessionId || !incomingSessionId.trim() || hasHeaderControlChars(incomingSessionId)) {
      res.status(400).json({ error: 'Valid Mcp-Session-Id header is required to terminate an MCP session.' });
      return;
    }
    const deleted = mcpSessions.delete(incomingSessionId);
    if (!deleted) {
      res.status(404).json({ error: 'MCP session not found or already terminated.' });
      return;
    }
    res.status(200).json({ ok: true, terminated: true });
  });

  app.get('/api/mcp', (_req: Request, res: Response) => {
    res.setHeader('Vary', 'Accept, MCP-Protocol-Version, Mcp-Session-Id');
    res.setHeader('Allow', 'POST, DELETE');
    res.status(405).json({ error: 'Method Not Allowed: server-initiated SSE streams are disabled.' });
  });

  // Normalize parser failures and avoid returning parser internals or stack traces.
  const safeRequestErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const details = err && typeof err === 'object'
      ? err as { type?: unknown; status?: unknown }
      : {};
    if (details.type === 'entity.too.large' || details.status === 413) {
      res.status(413).json({ error: 'Request body is too large.' });
      return;
    }
    if (details.type === 'encoding.unsupported' || details.type === 'charset.unsupported' || details.status === 415) {
      res.status(415).json({ error: 'Request content encoding or media type is not supported.' });
      return;
    }
    if (details.type === 'entity.parse.failed' || details.status === 400) {
      res.status(400).json({ error: 'Request body is invalid.' });
      return;
    }
    serverLogStore.append({
      severity: 'error',
      category: 'runtime',
      code: 'SERVER.INTERNAL_ERROR',
      message: err instanceof Error ? err.name : 'InternalServerError',
    }, 'server');
    res.status(500).json({ error: 'Internal server error.' });
  };
  app.use(safeRequestErrorHandler);

  if (options.serveFrontend !== false) {
    const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);
    if (isProd) {
    // The SPA fallback serves the application shell and must not bypass the
    // same process-local request budget applied to API endpoints.
    app.use(staticAssetRateLimit);
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  return app;
}

async function startServer(): Promise<void> {
  const app = await createApp();
  const host = process.env.HOST?.trim() || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  const server = app.listen(PORT, host, () => {
    console.log(`[Mungil Engine] Server listening on http://${host}:${PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const setDraining = app.locals.setDraining as ((draining: boolean) => void) | undefined;
    setDraining?.(true);
    console.log(`[Mungil Engine] Received ${signal}, draining connections...`);

    // Leave time for in-flight requests to finish before the platform's
    // termination deadline. Only force-close sockets after the drain window.
    let forcedClose = false;
    const forceTimer = setTimeout(() => {
      forcedClose = true;
      console.error('[Mungil Engine] HTTP drain timed out; force-closing remaining connections.');
      server.closeAllConnections();
    }, 8_000);
    forceTimer.unref();

    server.close((error) => {
      clearTimeout(forceTimer);
      if (error) {
        console.error('[Mungil Engine] HTTP drain failed:', error);
        process.exit(1);
        return;
      }
      if (forcedClose) {
        console.error('[Mungil Engine] Shutdown completed only after forced connection closure.');
        process.exit(1);
        return;
      }
      console.log('[Mungil Engine] HTTP drain completed.');
      // Exit explicitly so unrelated SDK timers/handles cannot stall termination.
      process.exit(0);
    });

    // Call after server.close() to avoid a race with newly accepted sockets.
    server.closeIdleConnections();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('[Mungil Engine] Failed to start server:', err);
    process.exit(1);
  });
}
