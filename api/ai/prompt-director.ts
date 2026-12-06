import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_PROMPT_DIRECTOR_PROMPT_CHARS, validatePromptDirectorPackage } from '../../src/engine/promptDirector';
import { generateStructuredPrompt } from '../../src/engine/aiPromptRouter';
import { stripUnsafeKeysDeep } from '../../src/engine/runtime/core';
import {
  BoundedConcurrencyGuard,
  boundedString,
  clampFiniteNumber,
  isPlainJsonObject,
  MAX_AI_CONCURRENCY,
  isProductionApiTokenConfigured,
  SlidingWindowRateLimiter,
  verifyApiBearerToken,
} from '../../src/engine/serverSafety';

type PromptRequest = IncomingMessage & { method?: string; body?: unknown };

const limiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 12 });
const concurrency = new BoundedConcurrencyGuard(Math.min(MAX_AI_CONCURRENCY, 3));
const BODY_LIMIT_BYTES = 32 * 1024;
const TIMEOUT_MS = 45_000;

function sendJson(res: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  for (const [name, val] of Object.entries(headers)) res.setHeader(name, val);
  res.end(JSON.stringify(value));
}

function clientKey(req: PromptRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : '';
  const address = firstForwarded || req.socket?.remoteAddress || 'unknown';
  return address.slice(0, 96);
}

function getMetaApiKey(): string | null {
  const key = process.env.MODEL_API_KEY?.trim() || process.env.mungil_production_meta?.trim();
  return key || null;
}

/** Vercel Node Function equivalent of POST /api/ai/prompt-director in the Express dev server. */
export default async function handler(req: PromptRequest, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' }, { Allow: 'POST' });
    return;
  }

  if (!isProductionApiTokenConfigured(process.env.MUNGIL_API_TOKEN, process.env.NODE_ENV)) {
    sendJson(res, 503, { error: 'API authentication is not configured.' });
    return;
  }
  if (!verifyApiBearerToken(req.headers.authorization, process.env.MUNGIL_API_TOKEN)) {
    sendJson(res, 401, { error: 'Unauthorized: valid Bearer token required.' }, { 'WWW-Authenticate': 'Bearer realm="mungil-engine"' });
    return;
  }

  const rate = limiter.check(clientKey(req));
  res.setHeader('X-RateLimit-Limit', String(rate.limit));
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  res.setHeader('X-RateLimit-Reset', String(rate.resetAfterSec));
  if (!rate.allowed) {
    sendJson(res, 429, { error: 'Rate limit exceeded. Please wait before retrying.', retryAfterSec: rate.retryAfterSec }, { 'Retry-After': String(rate.retryAfterSec) });
    return;
  }

  let body: unknown = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body) as unknown; } catch {
      sendJson(res, 400, { error: 'Malformed JSON request body.', code: 'INVALID_BODY' });
      return;
    }
  }
  if (!isPlainJsonObject(body)) {
    sendJson(res, 400, { error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
    return;
  }

  let encodedBody = '';
  try { encodedBody = JSON.stringify(body); } catch {
    sendJson(res, 400, { error: 'Request body must be JSON serializable.', code: 'INVALID_BODY' });
    return;
  }
  if (new TextEncoder().encode(encodedBody).byteLength > BODY_LIMIT_BYTES) {
    sendJson(res, 413, { error: 'Request payload too large.', code: 'BODY_TOO_LARGE' });
    return;
  }

  const safeBody = stripUnsafeKeysDeep(body);
  if (!isPlainJsonObject(safeBody)) {
    sendJson(res, 400, { error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
    return;
  }
  const rawPrompt = typeof safeBody.prompt === 'string' ? safeBody.prompt.trim() : '';
  if (!rawPrompt || rawPrompt.length > MAX_PROMPT_DIRECTOR_PROMPT_CHARS) {
    sendJson(res, 400, { error: 'Prompt is required and must be 1-4000 characters.', code: 'INVALID_PROMPT' });
    return;
  }

  const release = concurrency.tryAcquire();
  if (!release) {
    sendJson(res, 503, { error: 'AI prompt director queue is busy. Retry shortly.', code: 'AI_QUEUE_BUSY' }, { 'Retry-After': '3' });
    return;
  }

  const contextSource = isPlainJsonObject(safeBody.generationContext) ? safeBody.generationContext : {};
  const generationContext = {
    DimensionMode: boundedString(contextSource.DimensionMode, '2.5D', 16),
    CameraPerspective: boundedString(contextSource.CameraPerspective, 'side_scrolling', 64),
    ArtStyle: boundedString(contextSource.ArtStyle, 'pixel_art', 64),
    SkillMovement: boundedString(contextSource.SkillMovement, 'dash_slash', 64),
    BehavioralStyle: boundedString(contextSource.BehavioralStyle, 'heroic_guardian', 64),
    DressStyle: boundedString(contextSource.DressStyle, 'traveler_cloak', 120),
    HairStyle: boundedString(contextSource.HairStyle, 'windswept_short', 120),
    ColorMood: boundedString(contextSource.ColorMood, 'cinematic readable contrast', 120),
  };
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

  const inputContext = {
    project: 'Mungil Engine game project',
    userPrompt: rawPrompt,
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
    outputIntent: 'Build a coherent production prompt package for gameplay, scenes, images, 3D assets, animation, VFX, music, ambience, voice direction and event-based sound effects. Keep all prompts copy-ready and internally consistent.',
  };

  try {
    const generated = await generateStructuredPrompt(
      inputContext,
      (text) => {
        try { return validatePromptDirectorPackage(JSON.parse(text) as unknown); }
        catch { return false; }
      },
    );
    if (!generated) {
      sendJson(res, 503, {
        error: 'No configured AI text provider completed a valid prompt package. Configure at least one provider and check its quota/model access.',
        code: 'AI_PROVIDERS_UNAVAILABLE',
      }, { 'Retry-After': '10' });
      return;
    }

    const parsed = JSON.parse(generated.text) as unknown;
    sendJson(res, 200, {
      provider: generated.provider,
      model: generated.model,
      result: parsed,
      localContext: { analysisProvided: true, knowledgeItemsUsed: localKnowledge.length },
    });
  } finally {
    release();
  }
}
