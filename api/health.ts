import type { IncomingMessage, ServerResponse } from 'node:http';

type HealthRequest = IncomingMessage & { method?: string };

function json(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(value));
}

/** Vercel Node Function health endpoint; reports configuration presence only, never secret values. */
export default function handler(req: HealthRequest, res: ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    json(res, 405, { error: 'Method Not Allowed' });
    return;
  }
  json(res, 200, {
    ok: true,
    engine: 'Mungil Engine V7',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    metaModelApiConfigured: Boolean(
      process.env.MODEL_API_KEY?.trim() || process.env.mungil_production_meta?.trim()
    ),
    timestamp: new Date().toISOString(),
  });
}
