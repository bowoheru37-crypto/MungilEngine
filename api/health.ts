import type { IncomingMessage, ServerResponse } from 'node:http';

type HealthRequest = IncomingMessage & { method?: string };

function json(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(JSON.stringify(value));
}

/**
 * Public liveness endpoint. Deliberately reports no provider or credential
 * configuration state; operational secrets/configuration are not public health data.
 */
export default function handler(req: HealthRequest, res: ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    json(res, 405, { error: 'Method Not Allowed' });
    return;
  }
  json(res, 200, {
    ok: true,
    engine: 'Mungil Engine V7',
  });
}
