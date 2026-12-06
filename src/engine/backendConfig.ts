/**
 * Single source of truth for browser-to-backend URLs.
 *
 * Leave VITE_BACKEND_URL empty to use the same-origin backend (Vercel by default).
 * Set it to an HTTPS origin/base path to move the API without changing callers.
 * This value is public configuration; never put secrets in VITE_* variables.
 */
const configuredBaseUrl = (
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_BACKEND_URL ?? ''
).trim();

function normalizeBackendBaseUrl(value: string): string {
  if (!value) return '';
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('VITE_BACKEND_URL must be an absolute HTTP(S) URL.');
  }
  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    throw new Error('VITE_BACKEND_URL must use HTTP(S) and must not contain credentials, query, or fragment.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

const backendBaseUrl = normalizeBackendBaseUrl(configuredBaseUrl);

/** Build a backend URL from a trusted application route, never from user input. */
export function backendUrl(route: string): string {
  if (
    !route.startsWith('/') ||
    route.startsWith('//') ||
    route.includes('\\') ||
    route.split('/').some((segment) => segment === '.' || segment === '..')
  ) {
    throw new TypeError('Backend route must be an absolute application path.');
  }
  if (!backendBaseUrl) return route;
  const base = new URL(backendBaseUrl);
  return new URL(route.slice(1), base.toString().replace(/\/?$/, '/')).toString();
}

/** Fetch wrapper used by every browser-facing backend integration. */
export function backendFetch(route: string, init?: RequestInit): Promise<Response> {
  return fetch(backendUrl(route), init);
}

export function getBackendConfiguration(): { mode: 'same-origin' | 'external'; baseUrl: string } {
  return { mode: backendBaseUrl ? 'external' : 'same-origin', baseUrl: backendBaseUrl };
}
