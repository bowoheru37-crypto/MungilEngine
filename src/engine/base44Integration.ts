import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { isProductionApiTokenConfigured, verifyApiBearerToken } from './serverSafety.js';

const DEFAULT_BASE_URL = 'https://mungil-game-forge.base44.app/api';
const MAX_TITLE = 48;
const MAX_BLUEPRINT_BYTES = 96 * 1024;
const MAX_UPSTREAM_RESPONSE_BYTES = 12 * 1024 * 1024;
const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

type JsonObject = Record<string, unknown>;

function isRecord(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function boundedText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text && text.length <= max ? text : undefined;
}

function boundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function validateProjectPayload(raw: unknown): { ok: true; value: JsonObject } | { ok: false; code: string } {
  if (!isRecord(raw)) return { ok: false, code: 'INVALID_PROJECT_BODY' };
  const title = boundedText(raw.title, MAX_TITLE);
  if (!title) return { ok: false, code: 'INVALID_PROJECT_TITLE' };
  if (!isRecord(raw.blueprint)) return { ok: false, code: 'INVALID_PROJECT_BLUEPRINT' };
  let blueprintBytes = 0;
  try { blueprintBytes = Buffer.byteLength(JSON.stringify(raw.blueprint), 'utf8'); } catch { return { ok: false, code: 'INVALID_PROJECT_BLUEPRINT' }; }
  if (blueprintBytes > MAX_BLUEPRINT_BYTES) return { ok: false, code: 'PROJECT_BLUEPRINT_TOO_LARGE' };

  const genres = new Set(['arena', 'harvest']);
  const dimensions = new Set(['2d', '2.5d', '3d']);
  const styles = new Set(['neon', 'pixel', 'clay', 'vapor', 'mono']);
  const genre = typeof raw.genre === 'string' && genres.has(raw.genre) ? raw.genre : 'arena';
  const dimension = typeof raw.dimension === 'string' && dimensions.has(raw.dimension) ? raw.dimension : '2.5d';
  const artStyle = typeof raw.artStyle === 'string' && styles.has(raw.artStyle) ? raw.artStyle : 'pixel';
  const value: JsonObject = {
    title,
    genre,
    dimension,
    artStyle,
    difficulty: boundedNumber(raw.difficulty, 1, 5, 3),
    blueprint: raw.blueprint,
    is_public: raw.is_public === true,
  };
  const tagline = boundedText(raw.tagline, 180);
  const prompt = boundedText(raw.prompt, 8_192);
  if (tagline) value.tagline = tagline;
  if (prompt) value.prompt = prompt;
  return { ok: true, value };
}

function validateScorePayload(raw: unknown): { ok: true; value: JsonObject } | { ok: false; code: string } {
  if (!isRecord(raw)) return { ok: false, code: 'INVALID_SCORE_BODY' };
  const projectId = boundedText(raw.project_id, 128);
  if (!projectId || !PROJECT_ID_PATTERN.test(projectId)) return { ok: false, code: 'INVALID_PROJECT_ID' };
  if (typeof raw.score !== 'number' || !Number.isFinite(raw.score) || raw.score < 0 || raw.score > 1_000_000_000) {
    return { ok: false, code: 'INVALID_SCORE' };
  }
  const value: JsonObject = { project_id: projectId, score: Math.floor(raw.score) };
  if (typeof raw.wave === 'number' && Number.isFinite(raw.wave)) value.wave = Math.floor(boundedNumber(raw.wave, 0, 1_000_000, 0));
  const playerName = boundedText(raw.player_name, 24);
  const device = boundedText(raw.device, 48);
  if (playerName) value.player_name = playerName;
  if (device) value.device = device;
  return { ok: true, value };
}

function mapProjectDocumentToBase44(raw: unknown, metadata: { prompt?: unknown; tagline?: unknown; genre?: unknown; difficulty?: unknown } = {}): JsonObject | null {
  if (!isRecord(raw)) return null;
  const title = boundedText(raw.title, MAX_TITLE);
  if (!title) return null;
  const renderMode = typeof raw.renderMode === 'string' ? raw.renderMode.toLowerCase() : '2.5d';
  const style = typeof raw.styleId === 'string' ? raw.styleId.toLowerCase() : 'pixel';
  const genreText = typeof metadata.genre === 'string' ? metadata.genre.toLowerCase() : '';
  const genre = /harvest|farm|craft|survival/.test(genreText) ? 'harvest' : 'arena';
  const artStyle = style.includes('clay') ? 'clay'
    : style.includes('neon') || style.includes('cyber') ? 'neon'
    : style.includes('vapor') ? 'vapor'
    : style.includes('mono') || style.includes('minimal') ? 'mono'
    : 'pixel';
  const dimension = renderMode === '3d' ? '3d' : renderMode === '2d' ? '2d' : '2.5d';
  const blueprint = {
    schema: 'mungil-project-document/v1',
    projectDocument: raw,
  };
  return {
    title,
    ...(boundedText(metadata.tagline, 180) ? { tagline: boundedText(metadata.tagline, 180) } : {}),
    ...(boundedText(metadata.prompt, 8_192) ? { prompt: boundedText(metadata.prompt, 8_192) } : {}),
    genre,
    dimension,
    artStyle,
    difficulty: boundedNumber(metadata.difficulty, 1, 5, 3),
    blueprint,
    is_public: false,
  };
}

function getBaseUrl(): string {
  const configured = process.env.BASE44_API_BASE_URL?.trim() || DEFAULT_BASE_URL;
  let url: URL;
  try { url = new URL(configured); } catch { throw new Error('BASE44_INVALID_BASE_URL'); }
  if (url.protocol !== 'https:' && process.env.NODE_ENV === 'production') throw new Error('BASE44_HTTPS_REQUIRED');
  if (url.username || url.password || url.search || url.hash) throw new Error('BASE44_INVALID_BASE_URL');
  return url.toString().replace(/\/$/, '');
}

export async function readBoundedResponseText(response: Response, maxBytes = MAX_UPSTREAM_RESPONSE_BYTES): Promise<string> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new RangeError('maxBytes must be a positive safe integer.');
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('BASE44_RESPONSE_TOO_LARGE');
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('BASE44_RESPONSE_TOO_LARGE');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

async function callBase44(path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  const token = process.env.BASE44_PERSONAL_ACCESS_TOKEN?.trim();
  if (!token) throw new Error('BASE44_NOT_CONFIGURED');
  const url = new URL(getBaseUrl() + path);
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(8_000),
    headers: {
      Accept: 'application/json',
      Authorization: 'Bearer ' + token,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const text = await readBoundedResponseText(response);
  let body: unknown = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = null; }
  }
  if (!response.ok) {
    const error = new Error('BASE44_UPSTREAM_ERROR');
    Object.assign(error, { status: response.status });
    throw error;
  }
  return { status: response.status, body };
}

function sendFailure(res: Response, error: unknown): void {
  const code = error instanceof Error ? error.message : 'BASE44_REQUEST_FAILED';
  if (code === 'BASE44_NOT_CONFIGURED') {
    res.status(503).json({ error: 'Base44 integration is not configured.', code });
    return;
  }
  if (code === 'BASE44_RESPONSE_TOO_LARGE') {
    res.status(502).json({ error: 'Base44 response exceeded the configured size limit.', code });
    return;
  }
  if (code === 'BASE44_HTTPS_REQUIRED' || code === 'BASE44_INVALID_BASE_URL') {
    res.status(503).json({ error: 'Base44 integration configuration is invalid.', code: 'BASE44_CONFIGURATION_INVALID' });
    return;
  }
  if (code === 'BASE44_UPSTREAM_ERROR') {
    const status = isRecord(error) && typeof error.status === 'number' ? error.status : 502;
    res.status(status >= 400 && status < 500 ? status : 502).json({ error: 'Base44 rejected the request.', code });
    return;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    res.status(504).json({ error: 'Base44 request timed out.', code: 'BASE44_TIMEOUT' });
    return;
  }
  res.status(502).json({ error: 'Base44 request failed.', code: 'BASE44_REQUEST_FAILED' });
}

function requireGatewayToken(req: Request, res: Response, next: NextFunction): void {
  const expected = process.env.MUNGIL_API_TOKEN;
  if (!isProductionApiTokenConfigured(expected, process.env.NODE_ENV) ||
      !verifyApiBearerToken(req.get('authorization'), expected)) {
    res.setHeader('WWW-Authenticate', 'Bearer realm="mungil-base44"');
    res.status(401).json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' });
    return;
  }
  next();
}

export function createBase44Router(): Router {
  const router = express.Router();
  router.use(rateLimit({
    windowMs: 60_000,
    limit: 40,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ipv6Subnet: 56,
  }));
  // This connector is intentionally server-to-server: browser Origin trust is not user identity.
  router.use(requireGatewayToken);

  router.get('/status', (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.BASE44_PERSONAL_ACCESS_TOKEN?.trim()),
      appIdConfigured: Boolean(process.env.BASE44_APP_ID?.trim()),
      entities: ['GameProject', 'RunScore'],
      userEntityExposed: false,
    });
  });

  router.get('/projects', async (req, res) => {
    const limit = Math.floor(boundedNumber(Number(req.query.limit), 1, 100, 30));
    const skip = Math.floor(boundedNumber(Number(req.query.skip), 0, 1_000_000, 0));
    const params = new URLSearchParams({ limit: String(limit), skip: String(skip), sort_by: '-updated_date' });
    try {
      const result = await callBase44('/entities/GameProject?' + params.toString());
      res.status(200).json(result.body);
    } catch (error) { sendFailure(res, error); }
  });

  router.post('/projects', async (req, res) => {
    const mapped = mapProjectDocumentToBase44(req.body?.blueprint ?? req.body?.projectDocument ?? req.body, {
      prompt: req.body?.prompt,
      tagline: req.body?.tagline,
      genre: req.body?.genre,
      difficulty: req.body?.difficulty,
    });
    const validated = validateProjectPayload(mapped ?? req.body);
    if (!validated.ok) {
      res.status(400).json({ error: 'Invalid GameProject payload.', code: validated.code });
      return;
    }
    const payload = validated.value;
    try {
      const result = await callBase44('/entities/GameProject', { method: 'POST', body: JSON.stringify(payload) });
      res.status(201).json(result.body);
    } catch (error) { sendFailure(res, error); }
  });

  router.get('/projects/:id', async (req, res) => {
    if (!PROJECT_ID_PATTERN.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid project ID.', code: 'INVALID_PROJECT_ID' });
      return;
    }
    try {
      const result = await callBase44('/entities/GameProject/' + encodeURIComponent(req.params.id));
      res.status(200).json(result.body);
    } catch (error) { sendFailure(res, error); }
  });

  router.put('/projects/:id', async (req, res) => {
    if (!PROJECT_ID_PATTERN.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid project ID.', code: 'INVALID_PROJECT_ID' });
      return;
    }
    const validated = validateProjectPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: 'Invalid GameProject payload.', code: validated.code });
      return;
    }
    try {
      const result = await callBase44('/entities/GameProject/' + encodeURIComponent(req.params.id), {
        method: 'PUT',
        body: JSON.stringify(validated.value),
      });
      res.status(200).json(result.body);
    } catch (error) { sendFailure(res, error); }
  });

  router.delete('/projects/:id', async (req, res) => {
    if (!PROJECT_ID_PATTERN.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid project ID.', code: 'INVALID_PROJECT_ID' });
      return;
    }
    try {
      const result = await callBase44('/entities/GameProject/' + encodeURIComponent(req.params.id), { method: 'DELETE' });
      res.status(200).json(result.body);
    } catch (error) { sendFailure(res, error); }
  });

  router.post('/scores', async (req, res) => {
    const validated = validateScorePayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: 'Invalid RunScore payload.', code: validated.code });
      return;
    }
    try {
      const result = await callBase44('/entities/RunScore', { method: 'POST', body: JSON.stringify(validated.value) });
      res.status(201).json(result.body);
    } catch (error) { sendFailure(res, error); }
  });

  router.get('/scores', async (req, res) => {
    const projectId = boundedText(req.query.project_id, 128);
    if (!projectId || !PROJECT_ID_PATTERN.test(projectId)) {
      res.status(400).json({ error: 'project_id is required.', code: 'INVALID_PROJECT_ID' });
      return;
    }
    const limit = Math.floor(boundedNumber(Number(req.query.limit), 1, 100, 20));
    const skip = Math.floor(boundedNumber(Number(req.query.skip), 0, 1_000_000, 0));
    const params = new URLSearchParams({
      q: JSON.stringify({ project_id: projectId }),
      limit: String(limit),
      skip: String(skip),
      sort_by: '-score',
    });
    try {
      const result = await callBase44('/entities/RunScore?' + params.toString());
      res.status(200).json(result.body);
    } catch (error) { sendFailure(res, error); }
  });

  return router;
}

export { mapProjectDocumentToBase44, validateProjectPayload, validateScorePayload };
