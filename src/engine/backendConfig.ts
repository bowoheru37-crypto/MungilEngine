/**
 * Single source of truth for browser-to-backend URLs.
 * VITE_BACKEND_URL is public routing configuration, never a secret.
 * Remote backends must use HTTPS; HTTP is limited to local/private development hosts.
 */
const configuredBaseUrl = (
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_BACKEND_URL ?? ''
).trim();

function isLocalOrPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '::1' || host.endsWith('.localhost')) return true;
  const octets = host.split('.').map(Number);
  if (octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
    return octets[0] === 10 || octets[0] === 127 ||
      (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
      (octets[0] === 192 && octets[1] === 168) ||
      (octets[0] === 169 && octets[1] === 254);
  }
  return host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:');
}

function normalizeBackendBaseUrl(value: string): string {
  if (!value) return '';
  let parsed: URL;
  try { parsed = new URL(value); }
  catch { throw new Error('VITE_BACKEND_URL must be an absolute HTTP(S) URL.'); }
  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    parsed.username !== '' || parsed.password !== '' || parsed.search !== '' || parsed.hash !== ''
  ) {
    throw new Error('VITE_BACKEND_URL must use HTTP(S) and must not contain credentials, query, or fragment.');
  }
  if (parsed.protocol === 'http:' && !isLocalOrPrivateHost(parsed.hostname)) {
    throw new Error('VITE_BACKEND_URL must use HTTPS for remote hosts.');
  }
  const rawPath = value.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/, 1)[0] ?? '';
  for (const segment of rawPath.split('/')) {
    let decoded: string;
    try { decoded = decodeURIComponent(segment); }
    catch { throw new Error('VITE_BACKEND_URL contains malformed path encoding.'); }
    if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      throw new Error('VITE_BACKEND_URL contains an unsafe path segment.');
    }
  }
  return parsed.toString().replace(/\/+$/, '');
}

/** Resolve a backend route against an optional externally configured base URL. */
export function resolveBackendUrl(route: string, baseUrl = configuredBaseUrl): string {
  const rawPath = route.split(/[?#]/, 1)[0] ?? '';
  if (!route.startsWith('/') || route.startsWith('//') || route.includes('\\') ||
      rawPath.split('/').some((segment) => {
        try {
          const decoded = decodeURIComponent(segment);
          return decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\');
        } catch {
          return true;
        }
      })) {
    throw new TypeError('Backend route must be a safe absolute application path.');
  }
  const normalizedBase = normalizeBackendBaseUrl(baseUrl);
  if (!normalizedBase) return route;
  const base = new URL(normalizedBase);
  return new URL(route.slice(1), base.toString().replace(/\/?$/, '/')).toString();
}

export function backendUrl(route: string): string {
  return resolveBackendUrl(route);
}

/** Fetch wrapper used by browser-facing backend integrations. */
export function backendFetch(route: string, init?: RequestInit): Promise<Response> {
  return fetch(backendUrl(route), init);
}

export function getBackendConfiguration(): { mode: 'same-origin' | 'external'; baseUrl: string } {
  const baseUrl = normalizeBackendBaseUrl(configuredBaseUrl);
  return { mode: baseUrl ? 'external' : 'same-origin', baseUrl };
}
