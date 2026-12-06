import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { diversifyConceptPrompt } from './src/engine/conceptDiversifier';
import {
  MAX_PROMPT_DIRECTOR_PROMPT_CHARS,
  PROMPT_DIRECTOR_JSON_SCHEMA,
  PROMPT_DIRECTOR_MODEL,
  PROMPT_DIRECTOR_SYSTEM_PROMPT,
  extractMetaResponseText,
  validatePromptDirectorPackage,
} from './src/engine/promptDirector';
import type { ForgedImageAsset } from './src/engine/imageForge';
import {
  isMcpOriginAllowed,
  McpSessionStore,
  validateMcpAcceptHeader,
  validateMcpProtocolHeader,
} from './src/engine/mcpHttpSecurity';
import { stripUnsafeKeysDeep } from './src/engine/runtime/core';
import {
  AI_REQUEST_TIMEOUT_MS,
  BoundedConcurrencyGuard,
  boundedString,
  buildApiSecurityHeaders,
  clampFiniteNumber,
  isPlainJsonObject,
  MAX_AI_CONCURRENCY,
  MAX_GENERATION_HTTP_BODY_BYTES,
  MAX_GENERATION_PROMPT_CHARS,
  MAX_GENERATION_STORE_ENTRIES,
  MAX_GUIDE_HTTP_BODY_BYTES,
  MAX_IMAGE_HTTP_BODY_BYTES,
  MAX_IMAGE_SESSION_ENTRIES,
  MAX_MCP_HTTP_BODY_BYTES,
  normalizeFiniteSeed,
  sanitizeHexColor,
  SlidingWindowRateLimiter,
  trimOldestEntriesBeforeInsert,
  validateGenerationId,
  validateGenerationPrompt,
  validateGuideQuestion,
  validateImageEditOp,
  verifyApiBearerToken,
  withTimeout,
} from './src/engine/serverSafety';

const rawPort = Number(process.env.PORT || 3000);
const PORT = Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

interface GenerationJobRecord {
  id: string;
  kind: 'sprite' | 'blueprint' | 'guide' | 'audio';
  status: 'completed' | 'failed';
  prompt: string;
  descriptivePrompt: string;
  provider: string;
  model: string;
  createdAt: string;
  result: Record<string, unknown>;
}

const generationStore = new Map<string, GenerationJobRecord>();

function extractClientKey(req: Request): string {
  const ip = typeof req.ip === 'string' && req.ip ? req.ip : req.socket?.remoteAddress || 'local';
  return ip.slice(0, 96);
}

function createRateLimitMiddleware(limiter: SlidingWindowRateLimiter) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = limiter.check(extractClientKey(req));
    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    res.setHeader('X-RateLimit-Reset', String(result.resetAfterSec));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait before retrying.',
        retryAfterSec: result.retryAfterSec,
      });
      return;
    }
    next();
  };
}

function buildBackendDescriptivePrompt(body: Record<string, unknown>, rawPromptOverride?: string): {
  descriptivePrompt: string;
  variantSignature: string;
  creativeAngle: string;
} {
  const prompt = rawPromptOverride ?? boundedString(body.prompt, 'Bowo Lantern Guardian', MAX_GENERATION_PROMPT_CHARS);
  const ctx = (body.generationContext && typeof body.generationContext === 'object' && !Array.isArray(body.generationContext)
    ? body.generationContext
    : {}) as Record<string, unknown>;

  const perspective = boundedString(ctx.CameraPerspective, 'side_scrolling_2_5d', 128);
  const artStyle = boundedString(ctx.ArtStyle, 'pixel_art', 128);
  const skillMovement = boundedString(ctx.SkillMovement, 'dash_slash', 128);
  const behavioralStyle = boundedString(ctx.BehavioralStyle, 'heroic_guardian', 128);
  const dressStyle = boundedString(ctx.DressStyle, 'traveler_cloak', 128);
  const hairStyle = boundedString(ctx.HairStyle, 'windswept_short', 128);
  const dimensionMode = boundedString(ctx.DimensionMode, '2.5D', 128);
  const seed = normalizeFiniteSeed(body.seed, 2026);
  const salt = typeof body.variationSalt === 'number' && Number.isFinite(body.variationSalt)
    ? (Math.floor(body.variationSalt) >>> 0)
    : undefined;

  const diversification = diversifyConceptPrompt({
    prompt,
    seed,
    variationSalt: salt ?? 0,
  });

  const descriptivePrompt = [
    `Subject: ${prompt}`,
    `Dimension: ${dimensionMode}`,
    `CameraPerspective: ${perspective}`,
    `ArtStyle: ${artStyle}`,
    `SkillMovement: ${skillMovement}`,
    `BehavioralStyle: ${behavioralStyle}`,
    `DressStyle: ${dressStyle}`,
    `HairStyle: ${hairStyle}`,
    `CreativeLens: ${diversification.creativeLens.lensName}`,
    `SilhouetteCraft: ${diversification.silhouette.label}`,
    `HarmonicMood: ${diversification.harmonicTriad.label}`,
    `BiomeTwist: ${diversification.environmentTwist.biomeName}`,
    'Target: Itel A70 Forward-Mobile (<=35 draw calls, 1024px ASTC atlas, 10-slot material ramp, crisp readable silhouette)',
  ].join(' | ');

  return {
    descriptivePrompt,
    variantSignature: diversification.variantSignature,
    creativeAngle: diversification.creativeAngle,
  };
}

function getMetaModelApiKey(): string | null {
  // Prefer the documented variable; retain the existing Vercel secret name as a server-only alias.
  const key = process.env.MODEL_API_KEY?.trim() || process.env.mungil_production_meta?.trim();
  return key || null;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  const secHeaders = buildApiSecurityHeaders();
  app.use((_req: Request, res: Response, next: NextFunction) => {
    for (const [header, val] of Object.entries(secHeaders)) {
      res.setHeader(header, val);
    }
    next();
  });

  const generationLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 });
  const guideLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 });
  const promptDirectorLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 12 });
  const imageLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 120 });
  const mcpLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 120 });
  const aiConcurrencyGuard = new BoundedConcurrencyGuard(MAX_AI_CONCURRENCY);

  const noStoreMiddleware = (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  const requireOptionalApiToken = (req: Request, res: Response, next: NextFunction) => {
    if (!verifyApiBearerToken(req.get('authorization'), process.env.MUNGIL_API_TOKEN)) {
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

  app.use('/api/mcp', noStoreMiddleware, (req: Request, res: Response, next: NextFunction) => {
    if (!isMcpOriginAllowed(req.get('origin'), process.env.MCP_ALLOWED_ORIGINS)) {
      res.status(403).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Forbidden: Origin is not allowed.' } });
      return;
    }
    next();
  });
  app.use('/api/mcp', requireOptionalApiToken, createRateLimitMiddleware(mcpLimiter), express.json({ limit: MAX_MCP_HTTP_BODY_BYTES }), sanitizeJsonBody);
  app.use('/v1/generations', noStoreMiddleware, requireOptionalApiToken, createRateLimitMiddleware(generationLimiter), express.json({ limit: MAX_GENERATION_HTTP_BODY_BYTES }), sanitizeJsonBody);
  app.use('/api/ai/guide', noStoreMiddleware, requireOptionalApiToken, createRateLimitMiddleware(guideLimiter), express.json({ limit: MAX_GUIDE_HTTP_BODY_BYTES }), sanitizeJsonBody);
  app.use('/api/ai/prompt-director', noStoreMiddleware, requireOptionalApiToken, createRateLimitMiddleware(promptDirectorLimiter), express.json({ limit: '32kb' }), sanitizeJsonBody);
  app.use('/api/images', noStoreMiddleware, requireOptionalApiToken, createRateLimitMiddleware(imageLimiter), express.json({ limit: MAX_IMAGE_HTTP_BODY_BYTES }), sanitizeJsonBody);
  app.use('/api/health', noStoreMiddleware);
  app.use(express.json({ limit: '128kb' }), sanitizeJsonBody);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      engine: 'Mungil Engine V7',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      metaModelApiConfigured: Boolean(getMetaModelApiKey()),
      timestamp: new Date().toISOString(),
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
    const kind: GenerationJobRecord['kind'] =
      kindRaw === 'blueprint' || kindRaw === 'guide' || kindRaw === 'audio' ? kindRaw : 'sprite';

    const { descriptivePrompt, variantSignature, creativeAngle } = buildBackendDescriptivePrompt(body, rawPrompt);
    const id = `gen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    const ai = getGeminiClient();
    let aiNotes = '';
    let provider = 'local-deterministic-forge';
    let model = 'mungil-loomis-v7';

    if (ai) {
      const release = aiConcurrencyGuard.tryAcquire();
      if (!release) {
        res.setHeader('Retry-After', '2');
        res.status(503).json({ error: 'Upstream AI director queue saturated. Retry shortly.' });
        return;
      }
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [
              `You are the Mungil Engine AI Director for low-end mobile (Itel A70, 3GB RAM, <=35 draw calls).`,
              `Refine and summarize a compact 3-bullet game design & asset spec for: ${descriptivePrompt}`,
            ].join('\n'),
          }),
          AI_REQUEST_TIMEOUT_MS,
          'generation'
        );
        aiNotes = (response.text || '').trim();
        provider = 'google-genai';
        model = 'gemini-4-hydrogen';
      } catch {
        aiNotes = `Fallback local synthesis [${variantSignature}]: ${creativeAngle}`;
      } finally {
        release();
      }
    } else {
      aiNotes = `Synthesized locally [${variantSignature}]: ${creativeAngle}`;
    }

    const record: GenerationJobRecord = {
      id,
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
    res.status(201).json(record);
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
    res.json(found);
  });

  app.post('/api/ai/guide', async (req: Request, res: Response) => {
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

    const ai = getGeminiClient();
    if (ai) {
      const release = aiConcurrencyGuard.tryAcquire();
      if (!release) {
        res.setHeader('Retry-After', '2');
        res.status(503).json({ error: 'Upstream AI guide queue saturated. Retry shortly.' });
        return;
      }
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [
              'You are Qolbu AI Guide inside Mungil Engine (Zero-GC SoA ECS, MPAK7 300MB LRU, 15Hz AI, Itel A70 <=35 draw calls, Physics Presets Bouncy/Heavy/Ghost/Slippery, GenerationContext 2D/2.5D/3D). Answer concisely in 2-4 practical sentences.',
              `User question: ${question.slice(0, 400)}`,
            ].join('\n'),
          }),
          AI_REQUEST_TIMEOUT_MS,
          'guide'
        );
        const text = (response.text || '').trim();
        if (text) {
          res.json({
            provider: 'google-genai',
            model: 'gemini-4-hydrogen',
            answer: text,
          });
          return;
        }
      } catch {
        // Upstream transient error or timeout: fall back deterministically to offline Qolbu MCP
      } finally {
        release();
      }
    }

    res.json({
      provider: 'local-qolbu-mcp',
      model: 'mungil-mcp-guide-v7',
      answer:
        'Mungil Engine runs a fixed-timestep Zero-GC loop (15Hz AI decimation, UniformSpatialGrid broadphase, MPAK7 280MB/300MB LRU cache) tuned for Itel A70 (30 FPS, <=35 draw calls). Use Forge AI to diversify sprites via GenerationContext, or open Inspector & Save to apply Bouncy/Heavy/Ghost/Slippery presets.',
    });
  });

  app.post('/api/ai/prompt-director', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_BODY' });
      return;
    }
    const body = req.body;
    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!rawPrompt || rawPrompt.length > MAX_PROMPT_DIRECTOR_PROMPT_CHARS) {
      res.status(400).json({
        error: 'Prompt is required and must be 1-4000 characters.',
        code: 'INVALID_PROMPT',
      });
      return;
    }

    const apiKey = getMetaModelApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'Meta Model API is not configured. Add MODEL_API_KEY to the server environment.',
        code: 'META_MODEL_API_KEY_MISSING',
      });
      return;
    }

    const release = aiConcurrencyGuard.tryAcquire();
    if (!release) {
      res.setHeader('Retry-After', '3');
      res.status(503).json({ error: 'AI prompt director queue is busy. Retry shortly.', code: 'AI_QUEUE_BUSY' });
      return;
    }

    const contextSource = isPlainJsonObject(body.generationContext) ? body.generationContext : {};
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

    const analysisSource = isPlainJsonObject(body.localAnalysis) ? body.localAnalysis : {};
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

    const localKnowledge = Array.isArray(body.localKnowledge)
      ? body.localKnowledge.slice(0, 6).flatMap((entry) => {
          if (!isPlainJsonObject(entry)) return [];
          const title = boundedString(entry.title, '', 120);
          const content = boundedString(entry.content, '', 900);
          if (!title || !content) return [];
          return [{ title, content, tags: Array.isArray(entry.tags)
            ? entry.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 8).map((tag) => boundedString(tag, '', 32)).filter(Boolean)
            : [] }];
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
        targetDevice: 'Itel A70 class / entry-level Android',
        frameRate: 30,
        drawCallsMax: 35,
        trianglesPerFrameMax: 44000,
        assetCacheMbMax: 300,
        textureAtlasEdgeMaxPx: 1024,
        touchTargetMinPx: 44,
      },
      outputIntent: 'Build a coherent production prompt package for gameplay, scenes, images, 3D assets, animation, VFX, music, ambience, voice direction and event-based sound effects. Keep all prompts copy-ready and internally consistent.',
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);
    try {
      const upstream = await fetch('https://api.meta.ai/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: PROMPT_DIRECTOR_MODEL,
          reasoning: { effort: 'high' },
          max_output_tokens: 6500,
          stream: false,
          text: {
            format: {
              type: 'json_schema',
              name: 'mungil_game_prompt_package',
              strict: true,
              schema: PROMPT_DIRECTOR_JSON_SCHEMA,
            },
          },
          input: [
            {
              role: 'developer',
              content: [{ type: 'input_text', text: PROMPT_DIRECTOR_SYSTEM_PROMPT }],
            },
            {
              role: 'user',
              content: [{ type: 'input_text', text: JSON.stringify(inputContext) }],
            },
          ],
        }),
      });

      if (!upstream.ok) {
        // Do not relay provider response bodies, which may contain internal diagnostics.
        res.status(upstream.status === 429 ? 503 : 502).json({
          error: upstream.status === 429
            ? 'Meta Model API rate limit reached. Retry after a short pause.'
            : 'Meta Model API could not complete the prompt generation request.',
          code: upstream.status === 429 ? 'META_RATE_LIMITED' : 'META_UPSTREAM_ERROR',
        });
        return;
      }

      const payload = await upstream.json() as unknown;
      const outputText = extractMetaResponseText(payload);
      if (!outputText) {
        res.status(502).json({ error: 'Meta Model API returned no structured text output.', code: 'META_EMPTY_OUTPUT' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(outputText);
      } catch {
        res.status(502).json({ error: 'Meta Model API returned invalid JSON despite the structured-output contract.', code: 'META_INVALID_JSON' });
        return;
      }
      if (!validatePromptDirectorPackage(parsed)) {
        res.status(502).json({ error: 'Generated prompt package failed local schema validation.', code: 'PROMPT_PACKAGE_SCHEMA_FAILED' });
        return;
      }

      res.json({
        provider: 'meta-model-api',
        model: PROMPT_DIRECTOR_MODEL,
        result: parsed,
        localContext: {
          analysisProvided: true,
          knowledgeItemsUsed: localKnowledge.length,
          localValidation: 'passed',
        },
        generation: {
          endpoint: '/v1/responses',
          structuredOutput: true,
          reasoningEffort: 'high',
        },
      });
    } catch (error) {
      const aborted = error instanceof Error && error.name === 'AbortError';
      res.status(aborted ? 504 : 502).json({
        error: aborted
          ? 'Meta Model API prompt generation timed out. Try a shorter brief or lower reasoning cost.'
          : 'Meta Model API request failed before a valid prompt package was produced.',
        code: aborted ? 'META_REQUEST_TIMEOUT' : 'META_REQUEST_FAILED',
      });
    } finally {
      clearTimeout(timeout);
      release();
    }
  });

  // Fast, high-volume zero-paid-key Text-to-Image Create & Edit Forge endpoints
  const imageSessions = new Map<string, ForgedImageAsset>();
  const {
    createForgedImageFromPrompt,
    editForgedImage,
  } = await import('./src/engine/imageForge');
  const { handleMcpJsonRpc } = await import('./src/engine/mcpRouter');

  app.post('/api/images/generate', async (req: Request, res: Response) => {
    if (!isPlainJsonObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const body = req.body;
    const prompt = boundedString(body.prompt, 'Guardian Spirit', 240);
    const seed = normalizeFiniteSeed(body.seed, 2026);
    const salt = typeof body.salt === 'number' && Number.isFinite(body.salt) ? (Math.floor(body.salt) >>> 0) : undefined;
    const size = body.size === 128 ? 128 : 64;
    const context = isPlainJsonObject(body.generationContext) ? body.generationContext : undefined;

    const forged = createForgedImageFromPrompt({
      prompt,
      seed,
      salt,
      size,
      context: context as never,
    });

    trimOldestEntriesBeforeInsert(imageSessions, MAX_IMAGE_SESSION_ENTRIES);
    imageSessions.set(forged.id, forged);

    res.status(201).json({
      id: forged.id,
      prompt: forged.prompt,
      width: forged.width,
      height: forged.height,
      styleId: forged.styleId,
      seed: forged.seed,
      salt: forged.salt,
      dataUrl: forged.dataUrl,
      mpak7Key: forged.mpak7Key,
      provider: forged.provider,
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
    const existing = id ? imageSessions.get(id) : undefined;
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
    imageSessions.set(updated.id, updated);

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

  const mcpSessions = new McpSessionStore();

  app.post('/api/mcp', (req: Request, res: Response) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Content-Type must be application/json.' });
      return;
    }
    if (!validateMcpAcceptHeader(req.get('accept'))) {
      res.status(406).json({ error: 'Accept header must permit application/json.' });
      return;
    }
    const protoCheck = validateMcpProtocolHeader(req.get('mcp-protocol-version'));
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
      res.setHeader('Mcp-Session-Id', existingSession.id);
      res.setHeader('MCP-Protocol-Version', existingSession.protocolVersion);
    }

    const reply = handleMcpJsonRpc(body as Parameters<typeof handleMcpJsonRpc>[0]);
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

  app.delete('/api/mcp', (req: Request, res: Response) => {
    const incomingSessionId = req.get('mcp-session-id');
    if (!incomingSessionId || !incomingSessionId.trim()) {
      res.status(400).json({ error: 'Mcp-Session-Id header is required to terminate an MCP session.' });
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
    res.setHeader('Allow', 'POST, DELETE');
    res.status(405).json({ error: 'Method Not Allowed: server-initiated SSE streams are disabled.' });
  });

  // Malformed JSON / unexpected API error handler (never leak stack traces)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 413) {
      res.status(413).json({ error: 'Request payload too large.' });
      return;
    }
    if (req.path.startsWith('/api/') || req.path.startsWith('/v1/')) {
      res.status(500).json({ error: 'Internal server error.' });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);
  if (isProd) {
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

  const host = process.env.HOST?.trim() || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  app.listen(PORT, host, () => {
    console.log(`[Mungil Engine] Server listening on http://${host}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Mungil Engine] Failed to start server:', err);
  process.exit(1);
});
