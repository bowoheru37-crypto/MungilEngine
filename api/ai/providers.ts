import type { IncomingMessage, ServerResponse } from 'node:http';
import { getAiProviderRegistry, isAiTask, getConfiguredProvidersForTask } from '../../src/engine/aiProviderRegistry';
import { isProductionApiTokenConfigured, SlidingWindowRateLimiter, verifyApiBearerToken } from '../../src/engine/serverSafety';

type ProviderRequest = IncomingMessage & { method?: string; query?: Record<string, unknown> };

const limiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 });

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(JSON.stringify(value));
}

/** Reports configured provider metadata only. Never returns credentials or guessed live quota. */
export default function handler(req: ProviderRequest, res: ServerResponse): void {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }
  if (!isProductionApiTokenConfigured(process.env.MUNGIL_API_TOKEN, process.env.NODE_ENV)) {
    sendJson(res, 503, { error: 'API authentication is not configured.' });
    return;
  }
  if (!verifyApiBearerToken(req.headers.authorization, process.env.MUNGIL_API_TOKEN)) {
    sendJson(res, 401, { error: 'Unauthorized: valid Bearer token required.' });
    return;
  }

  // Use the socket peer only; do not trust caller-supplied forwarding headers here.
  const rate = limiter.check(req.socket?.remoteAddress || 'unknown');
  res.setHeader('X-RateLimit-Limit', String(rate.limit));
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  res.setHeader('X-RateLimit-Reset', String(rate.resetAfterSec));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    sendJson(res, 429, { error: 'Rate limit exceeded. Please wait before retrying.', retryAfterSec: rate.retryAfterSec });
    return;
  }

  const taskRaw = typeof req.query?.task === 'string' ? req.query.task : '';
  if (taskRaw && !isAiTask(taskRaw)) {
    sendJson(res, 400, { error: 'Unsupported task. Use text, coding, vision, image-generation, speech-to-text, text-to-speech or realtime-audio.' });
    return;
  }

  const providers = getAiProviderRegistry();
  const validTask = isAiTask(taskRaw) ? taskRaw : undefined;
  const configuredForTask = validTask ? getConfiguredProvidersForTask(validTask) : [];
  sendJson(res, 200, {
    ok: true,
    registryVersion: 1,
    task: taskRaw || null,
    providers,
    configuredForTask: configuredForTask.map((provider) => provider.id),
    quotaStatus: 'not-probed',
    note: 'Configured means a server-side credential is present. Live quota and model availability must be checked with the upstream provider.',
  });
}
