import 'dotenv/config';
import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { isMcpOriginAllowed } from './src/engine/mcpHttpSecurity';
import { buildDeploymentOriginAllowList } from './src/engine/deploymentOrigins';
import {
  boundedString,
  createInFlightGate,
  MAX_GENERATION_IN_FLIGHT,
  MAX_GUIDE_IN_FLIGHT,
  MAX_IMAGE_IN_FLIGHT,
  MAX_MCP_IN_FLIGHT,
  MAX_GENERATION_PROMPT_CHARS,
  MAX_GENERATION_STORE_ENTRIES,
  MAX_IMAGE_SESSION_ENTRIES,
  MAX_MCP_HTTP_BODY_BYTES,
  MAX_GENERATION_HTTP_BODY_BYTES,
  MAX_GUIDE_HTTP_BODY_BYTES,
  MAX_IMAGE_HTTP_BODY_BYTES,
  trimOldestEntriesBeforeInsert,
  validateGenerationPrompt,
  sanitizeGenerationContext,
  isImageForgeEditOperation,
  isValidImageTintHex,
  isValidImageEditAmount,
} from './src/engine/serverSafety';

const PORT = Number(process.env.PORT || 3000);
const GEMINI_HTTP_TIMEOUT_MS = 20_000;
const GEMINI_MAX_OUTPUT_TOKENS = 256;
const DIST_DIR = path.resolve(process.cwd(), 'dist');
// Resolve the build directory once at process initialization, not while registering request routes.
const HAS_PRODUCTION_BUILD = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);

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

function buildBackendDescriptivePrompt(body: Record<string, unknown>): string {
  const prompt = boundedString(body.prompt, 'Bowo Lantern Guardian', MAX_GENERATION_PROMPT_CHARS);
  const ctx = sanitizeGenerationContext(body.generationContext) ?? {};

  const perspective = boundedString(ctx.CameraPerspective, 'side_scrolling_2_5d', 128);
  const artStyle = boundedString(ctx.ArtStyle, 'pixel_art', 128);
  const skillMovement = boundedString(ctx.SkillMovement, 'dash_slash', 128);
  const behavioralStyle = boundedString(ctx.BehavioralStyle, 'heroic_guardian', 128);
  const dressStyle = boundedString(ctx.DressStyle, 'traveler_cloak', 128);
  const hairStyle = boundedString(ctx.HairStyle, 'windswept_short', 128);
  const dimensionMode = boundedString(ctx.DimensionMode, '2.5D', 128);

  return [
    `Subject: ${prompt}`,
    `Dimension: ${dimensionMode}`,
    `CameraPerspective: ${perspective}`,
    `ArtStyle: ${artStyle}`,
    `SkillMovement: ${skillMovement}`,
    `BehavioralStyle: ${behavioralStyle}`,
    `DressStyle: ${dressStyle}`,
    `HairStyle: ${hairStyle}`,
    'Target: Itel A70 Forward-Mobile (<=35 draw calls, 1024px ASTC atlas, 10-slot material ramp, crisp readable silhouette)',
  ].join(' | ');
}

let geminiClient: GoogleGenAI | null | undefined;

function getGeminiClient(): GoogleGenAI | null {
  if (geminiClient !== undefined) return geminiClient;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  geminiClient = apiKey
    ? new GoogleGenAI({
        apiKey,
        httpOptions: {
          timeout: GEMINI_HTTP_TIMEOUT_MS,
          retryOptions: { attempts: 1 },
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      })
    : null;
  return geminiClient;
}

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

export interface CreateAppOptions { serveFrontend?: boolean; }

// Trust only deployment configuration, never the request Host/X-Forwarded-Host headers.
const PLATFORM_ALLOWED_ORIGINS = buildDeploymentOriginAllowList([
  process.env.PUBLIC_APP_ORIGIN,
  process.env.VERCEL_URL,
  process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined,
]);

export async function createApp(options: CreateAppOptions = {}): Promise<express.Express> {
  const app = express();
  // Cross-origin backend switching is opt-in; first-party origins come from trusted deployment configuration.
  app.use((req: Request, res: Response, next) => {
    const origin = req.get('origin');
    if (!origin) {
      next();
      return;
    }
    const allowedOrigins = [PLATFORM_ALLOWED_ORIGINS, process.env.BACKEND_ALLOWED_ORIGINS]
      .filter(Boolean)
      .join(',');
    const allowed = isMcpOriginAllowed(origin, allowedOrigins);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden: Origin is not allowed.' });
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api/mcp', (req: Request, res: Response, next) => {
    const mcpAllowedOrigins = [PLATFORM_ALLOWED_ORIGINS, process.env.MCP_ALLOWED_ORIGINS]
      .filter(Boolean)
      .join(',');
    if (!isMcpOriginAllowed(req.get('origin'), mcpAllowedOrigins)) {
      res.status(403).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Forbidden: Origin is not allowed.' } });
      return;
    }
    next();
  });
  // Reject excess work before JSON parsing so queued requests do not allocate parser buffers.
  app.use('/api/mcp', createInFlightMiddleware(MAX_MCP_IN_FLIGHT));
  app.use('/v1/generations', createInFlightMiddleware(MAX_GENERATION_IN_FLIGHT));
  app.use('/api/ai/guide', createInFlightMiddleware(MAX_GUIDE_IN_FLIGHT));
  app.use('/api/images', createInFlightMiddleware(MAX_IMAGE_IN_FLIGHT));

  app.use('/api/mcp', express.json({ limit: MAX_MCP_HTTP_BODY_BYTES, inflate: false }));
  app.use('/v1/generations', express.json({ limit: MAX_GENERATION_HTTP_BODY_BYTES, inflate: false }));
  app.use('/api/ai/guide', express.json({ limit: MAX_GUIDE_HTTP_BODY_BYTES, inflate: false }));
  app.use('/api/images', express.json({ limit: MAX_IMAGE_HTTP_BODY_BYTES, inflate: false }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      engine: 'Mungil Engine V7',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/v1/generations', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const promptValidation = validateGenerationPrompt(body.prompt);
    if (!promptValidation.ok) {
      res.status(promptValidation.status).json({ error: promptValidation.error });
      return;
    }
    const rawPrompt = promptValidation.prompt;

    const kindRaw = typeof body.kind === 'string' ? body.kind : 'sprite';
    const kind: GenerationJobRecord['kind'] =
      kindRaw === 'blueprint' || kindRaw === 'guide' || kindRaw === 'audio' ? kindRaw : 'sprite';

    const descriptivePrompt = buildBackendDescriptivePrompt(body);
    const id = `gen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    const ai = getGeminiClient();
    let aiNotes = '';
    let provider = 'local-deterministic-forge';
    let model = 'mungil-loomis-v7';

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            `You are the Mungil Engine AI Director for low-end mobile (Itel A70, 3GB RAM, <=35 draw calls).`,
            `Refine and summarize a compact 3-bullet game design & asset spec for: ${descriptivePrompt}`,
          ].join('\n'),
          config: { maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS, automaticContinuation: false },
        });
        aiNotes = (response.text || '').trim();
        provider = 'google-genai';
        model = 'gemini-4-hydrogen';
      } catch {
        console.warn('[Mungil Engine] Gemini generation failed; using local fallback.');
        aiNotes = 'Fallback local synthesis (upstream provider unavailable).';
      }
    } else {
      aiNotes = 'Synthesized locally via Mungil Loomis V6 + 12-Layer Engine Pipeline (no external key required).';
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
    const id = String(req.params.id || '');
    const found = generationStore.get(id);
    if (!found) {
      res.status(404).json({ error: 'Generation job not found.' });
      return;
    }
    res.json(found);
  });

  app.post('/api/ai/guide', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    if (!question) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }

    const ai = getGeminiClient();
    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            'You are Qolbu AI Guide inside Mungil Engine (Zero-GC SoA ECS, MPAK7 300MB LRU, 15Hz AI, Itel A70 <=35 draw calls, Physics Presets Bouncy/Heavy/Ghost/Slippery, GenerationContext 2D/2.5D/3D). Answer concisely in 2-4 practical sentences.',
            `User question: ${question.slice(0, 400)}`,
          ].join('\n'),
          config: { maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS, automaticContinuation: false },
        });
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
        // Upstream transient error (e.g. 503 high demand): fall back deterministically to offline Qolbu MCP
      }
    }

    res.json({
      provider: 'local-qolbu-mcp',
      model: 'mungil-mcp-guide-v7',
      answer:
        'Mungil Engine runs a fixed-timestep Zero-GC loop (15Hz AI decimation, UniformSpatialGrid broadphase, MPAK7 280MB/300MB LRU cache) tuned for Itel A70 (30 FPS, <=35 draw calls). Use Forge AI to diversify sprites via GenerationContext, or open Inspector & Save to apply Bouncy/Heavy/Ghost/Slippery presets.',
    });
  });

  // Fast, high-volume zero-paid-key Text-to-Image Create & Edit Forge endpoints
  const imageSessions = new Map<string, ReturnType<typeof Object>>();
  const {
    createForgedImageFromPrompt,
    editForgedImage,
  } = await import('./src/engine/imageForge');
  const { handleMcpJsonRpc } = await import('./src/engine/mcpRouter');

  app.post('/api/images/generate', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt.trim().slice(0, 240) : 'Guardian Spirit';
    const seed = typeof body.seed === 'number' && Number.isFinite(body.seed) ? body.seed : 2026;
    const size = body.size === 128 ? 128 : 64;
    const context = sanitizeGenerationContext(body.generationContext);

    const forged = createForgedImageFromPrompt({
      prompt,
      seed,
      size,
      context,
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
    });
  });

  app.post('/api/images/edit', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id : '';
    const opValue = body.op ?? 'outline_boost';
    if (!isImageForgeEditOperation(opValue)) {
      res.status(400).json({ error: 'Unsupported image edit operation.' });
      return;
    }
    if (body.tintHex !== undefined && !isValidImageTintHex(body.tintHex)) {
      res.status(400).json({ error: 'Tint color must be a 3- or 6-digit hexadecimal RGB value.' });
      return;
    }
    if (body.amount !== undefined && !isValidImageEditAmount(body.amount)) {
      res.status(400).json({ error: 'Image edit amount must be a finite number between 0 and 3.' });
      return;
    }
    const op = opValue;
    const existing = imageSessions.get(id) as Parameters<typeof editForgedImage>[0] | undefined;
    const source =
      existing ||
      createForgedImageFromPrompt({
        prompt: typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt.trim() : 'Guardian Spirit',
        seed: typeof body.seed === 'number' ? body.seed : 2026,
      });

    const updated = editForgedImage(source, op as Parameters<typeof editForgedImage>[1], {
      tintHex: typeof body.tintHex === 'string' ? body.tintHex : undefined,
      amount: typeof body.amount === 'number' ? body.amount : undefined,
    });
    // Unknown IDs create a new session; bound that path too to prevent unbounded Map growth/OOM.
    if (!existing) {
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

  app.post('/api/mcp', (req: Request, res: Response) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Content-Type must be application/json.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const reply = handleMcpJsonRpc(body as Parameters<typeof handleMcpJsonRpc>[0]);
    if (!reply) {
      res.status(204).end();
      return;
    }
    res.json(reply);
  });

  if (options.serveFrontend !== false) {
    if (HAS_PRODUCTION_BUILD) {
      app.use(express.static(DIST_DIR));
      // Serve the SPA entry through Express's static middleware, not a filesystem-reading route handler.
      const serveIndex = express.static(DIST_DIR);
      app.use((req: Request, res: Response, next) => {
        const originalUrl = req.url;
        req.url = '/index.html';
        serveIndex(req, res, (err?: unknown) => {
          req.url = originalUrl;
          next(err);
        });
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

  const safeRequestErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const details = err && typeof err === 'object'
      ? err as { type?: unknown; status?: unknown }
      : {};
    if (details.type === 'entity.too.large' || details.status === 413) {
      res.status(413).json({ error: 'Request body is too large.' });
      return;
    }
    if (details.type === 'entity.parse.failed' || details.status === 400) {
      res.status(400).json({ error: 'Request body is invalid.' });
      return;
    }
    if (details.type === 'encoding.unsupported' || details.status === 415) {
      res.status(415).json({ error: 'Request content encoding or media type is not supported.' });
      return;
    }
    console.error('[Mungil Engine] Request failed.');
    res.status(500).json({ error: 'Internal server error.' });
  };
  app.use(safeRequestErrorHandler);

  return app;
}

async function startServer(): Promise<void> {
  const app = await createApp();
  const host = process.env.HOST?.trim() || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  app.listen(PORT, host, () => {
    console.log(`[Mungil Engine] Server listening on http://${host}:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('[Mungil Engine] Failed to start server:', err);
    process.exit(1);
  });
}
