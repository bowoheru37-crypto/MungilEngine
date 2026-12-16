import type { Request, Response } from 'express';
import { createApp } from '../server.ts';

let appPromise: ReturnType<typeof createApp> | undefined;

/**
 * Vercel Node.js catch-all function.
 * Express remains the single source of route behavior for local and hosted modes.
 */
export default async function handler(req: Request, res: Response): Promise<void> {
  const incomingUrl = req.url ?? '/';
  // /v1/* is kept as the public API contract; Vercel rewrites it through /api/v1/*.
  if (incomingUrl === '/api/v1' || incomingUrl.startsWith('/api/v1/')) {
    req.url = incomingUrl.replace(/^\/api\/v1(?=\/|\?|$)/, '/v1');
  }

  try {
    appPromise ??= createApp({ serveFrontend: false });
    const app = await appPromise;
    app(req, res);
  } catch {
    appPromise = undefined;
    if (!res.headersSent) {
      res.status(500).json({ error: 'Backend initialization failed.' });
    }
  }
}
