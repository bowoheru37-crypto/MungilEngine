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

/** Resolve a backend route against an optional externally configured base URL. */
export function resolveBackendUrl(route: string, baseUrl = configuredBaseUrl): string {
  if (
    !route.startsWith('/') ||
    route.startsWith('//') ||
    route.includes('\\') ||
    route.split('/').some((segment) => segment === '.' || segment === '..')
  ) {
    throw new TypeError('Backend route must be an absolute application path.');
  }
  const normalizedBase = normalizeBackendBaseUrl(baseUrl);
  if (!normalizedBase) return route;
  const base = new URL(normalizedBase);
  return new URL(route.slice(1), base.toString().replace(/\\/?$/, '/')).toString();
}

export function backendUrl(route: string): string {
  return resolveBackendUrl(route);
}

/** Fetch wrapper used by every browser-facing backend integration. */
export function backendFetch(route: string, init?: RequestInit): Promise<Response> {
  return fetch(backendUrl(route), init);
}

export function getBackendConfiguration(): { mode: 'same-origin' | 'external'; baseUrl: string } {
  const baseUrl = normalizeBackendBaseUrl(configuredBaseUrl);\n  return { mode: baseUrl ? 'external' : 'same-origin', baseUrl };
}
