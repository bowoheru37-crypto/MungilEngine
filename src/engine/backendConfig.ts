import { isLocalOrPrivateHostname } from './runtime/core.ts';
import { userProviderKeyVault } from './userProviderKeys.ts';

/**
 * Single source of truth for browser-to-backend URLs and automatic primary->backup failover.
 * VITE_BACKEND_URL and VITE_FAILOVER_BACKEND_URL are public routing configuration, never secrets.
 * Remote backends must use HTTPS; HTTP is limited to local/private development hosts.
 */
const configuredEnv = (
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {}
);
const configuredBaseUrl = (configuredEnv.VITE_BACKEND_URL ?? '').trim();
const configuredFailoverUrl = (configuredEnv.VITE_FAILOVER_BACKEND_URL ?? '').trim();

export const DEFAULT_FAILOVER_COOLDOWN_MS = 30_000;
export const DEFAULT_FAILOVER_TIMEOUT_MS = 8_000;

export interface BackendFailoverState {
  activeTarget: 'primary' | 'backup';
  failoverCount: number;
  lastFailoverAtMs: number | null;
  lastError: string | null;
}

const failoverState: BackendFailoverState = {
  activeTarget: 'primary',
  failoverCount: 0,
  lastFailoverAtMs: null,
  lastError: null,
};

function isLocalOrPrivateHost(hostname: string): boolean {
  return isLocalOrPrivateHostname(hostname, false);
}

function normalizeBackendBaseUrl(value: string, label = 'VITE_BACKEND_URL'): string {
  if (!value) return '';
  let parsed: URL;
  try { parsed = new URL(value); }
  catch { throw new Error(`${label} must be an absolute HTTP(S) URL.`); }
  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    parsed.username !== '' || parsed.password !== '' || parsed.search !== '' || parsed.hash !== ''
  ) {
    throw new Error(`${label} must use HTTP(S) and must not contain credentials, query, or fragment.`);
  }
  if (parsed.protocol === 'http:' && !isLocalOrPrivateHost(parsed.hostname)) {
    throw new Error(`${label} must use HTTPS for remote hosts.`);
  }
  const rawPath = value.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/, 1)[0] ?? '';
  for (const segment of rawPath.split('/')) {
    let decoded: string;
    try { decoded = decodeURIComponent(segment); }
    catch { throw new Error(`${label} contains malformed path encoding.`); }
    if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      throw new Error(`${label} contains an unsafe path segment.`);
    }
  }
  return parsed.toString().replace(/\/+$/, '');
}

/** Resolve a backend route against an optional externally configured base URL. */
export function resolveBackendUrl(route: string, baseUrl = configuredBaseUrl, label = 'VITE_BACKEND_URL'): string {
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
  const normalizedBase = normalizeBackendBaseUrl(baseUrl, label);
  if (!normalizedBase) return route;
  const base = new URL(normalizedBase);
  return new URL(route.slice(1), base.toString().replace(/\/?$/, '/')).toString();
}

export function backendUrl(route: string): string {
  return resolveBackendUrl(route);
}

export function isFailoverStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 529);
}

export function resetBackendFailoverState(): void {
  failoverState.activeTarget = 'primary';
  failoverState.failoverCount = 0;
  failoverState.lastFailoverAtMs = null;
  failoverState.lastError = null;
}

export function getBackendFailoverState(): Readonly<BackendFailoverState> {
  return { ...failoverState };
}

export interface FailoverFetchOptions {
  primaryBaseUrl?: string;
  failoverBaseUrl?: string;
  cooldownMs?: number;
  timeoutMs?: number;
  nowMs?: () => number;
  fetchImpl?: typeof fetch;
}

function mergeSignalWithTimeout(signal: AbortSignal | null | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  const timer = setTimeout(() => {
    controller.abort(new Error(`Backend request timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onParentAbort);
    },
  };
}

export type BackendAuthTokenProvider = (() => Promise<string | null>) | null;

let backendAuthTokenProvider: BackendAuthTokenProvider = null;

export function setBackendAuthTokenProvider(provider: BackendAuthTokenProvider): void {
  backendAuthTokenProvider = provider;
}

function isProtectedAppRoute(route: string): boolean {
  const cleanRoute = route.split('?', 1)[0] ?? '';
  return (
    cleanRoute.startsWith('/api/ai/') ||
    cleanRoute.startsWith('/api/images/') ||
    cleanRoute.startsWith('/v1/generations') ||
    cleanRoute.startsWith('/api/user/provider-vault')
  );
}

async function mergeUserAiRequestInit(route: string, init?: RequestInit): Promise<RequestInit | undefined> {
  const injected = userProviderKeyVault.buildHeadersForRoute(route);
  const injectedEntries = Object.entries(injected);
  const shouldAttachBearer = isProtectedAppRoute(route) && backendAuthTokenProvider !== null;
  if (injectedEntries.length === 0 && !shouldAttachBearer) return init;

  const headers = new Headers(init?.headers);
  for (const [name, value] of injectedEntries) {
    if (!headers.has(name)) {
      headers.set(name, value);
    }
  }
  if (shouldAttachBearer && backendAuthTokenProvider && !headers.has('authorization')) {
    const token = await backendAuthTokenProvider().catch(() => null);
    if (typeof token === 'string') {
      const trimmed = token.trim();
      if (trimmed.length > 0 && !/[\r\n\u0000-\u001f\u007f]/.test(trimmed)) {
        headers.set('Authorization', `Bearer ${trimmed}`);
      }
    }
  }
  return { ...init, headers };
}

/**
 * Execute a backend request against the primary target and automatically fail over
 * to the configured backup backend (for example Google Cloud Run when Vercel has an outage)
 * on network/timeout errors or 502/503/504/52x gateway responses.
 * Client/validation/auth rejections (4xx) never trigger failover.
 */
export async function fetchWithBackendFailover(
  route: string,
  init?: RequestInit,
  options: FailoverFetchOptions = {},
): Promise<Response> {
  const effectiveInit = await mergeUserAiRequestInit(route, init);
  const fetchFn = options.fetchImpl ?? fetch;
  const now = options.nowMs ? options.nowMs() : Date.now();
  const cooldownMs = Math.max(1_000, Math.min(300_000, options.cooldownMs ?? DEFAULT_FAILOVER_COOLDOWN_MS));
  const timeoutMs = Math.max(250, Math.min(60_000, options.timeoutMs ?? DEFAULT_FAILOVER_TIMEOUT_MS));

  const primaryUrl = resolveBackendUrl(
    route,
    options.primaryBaseUrl ?? configuredBaseUrl,
    'VITE_BACKEND_URL',
  );
  const rawFailoverBase = (options.failoverBaseUrl ?? configuredFailoverUrl).trim();
  const backupUrl = rawFailoverBase
    ? resolveBackendUrl(route, rawFailoverBase, 'VITE_FAILOVER_BACKEND_URL')
    : null;

  if (!backupUrl || backupUrl === primaryUrl) {
    return fetchFn(primaryUrl, effectiveInit);
  }

  const backupWarm =
    failoverState.activeTarget === 'backup' &&
    failoverState.lastFailoverAtMs !== null &&
    now - failoverState.lastFailoverAtMs < cooldownMs;

  const attemptOrder: Array<{ target: 'primary' | 'backup'; url: string }> = backupWarm
    ? [
        { target: 'backup', url: backupUrl },
        { target: 'primary', url: primaryUrl },
      ]
    : [
        { target: 'primary', url: primaryUrl },
        { target: 'backup', url: backupUrl },
      ];

  let lastGatewayResponse: Response | undefined;
  let lastError: unknown;

  for (const attempt of attemptOrder) {
    const timed = mergeSignalWithTimeout(effectiveInit?.signal, timeoutMs);
    try {
      const response = await fetchFn(attempt.url, {
        ...effectiveInit,
        signal: timed.signal,
      });
      timed.cleanup();
      if (!isFailoverStatus(response.status)) {
        if (attempt.target === 'primary') {
          failoverState.activeTarget = 'primary';
          failoverState.lastError = null;
        } else {
          failoverState.activeTarget = 'backup';
        }
        return response;
      }
      lastGatewayResponse = response;
      if (attempt.target === 'primary') {
        failoverState.activeTarget = 'backup';
        failoverState.failoverCount += 1;
        failoverState.lastFailoverAtMs = now;
        failoverState.lastError = `HTTP_${response.status}`;
      }
    } catch (err) {
      timed.cleanup();
      if (init?.signal?.aborted) {
        throw err;
      }
      lastError = err;
      if (attempt.target === 'primary') {
        failoverState.activeTarget = 'backup';
        failoverState.failoverCount += 1;
        failoverState.lastFailoverAtMs = now;
        failoverState.lastError = err instanceof Error ? err.message.slice(0, 120) : 'NETWORK_FAILURE';
      }
    }
  }

  if (lastGatewayResponse) return lastGatewayResponse;
  throw lastError instanceof Error ? lastError : new Error('All configured backend targets failed.');
}

/**
 * Execute a non-idempotent or long-running request exactly once against the
 * configured primary backend. It deliberately does not retry/fail over POST
 * requests because a timeout cannot prove the upstream did not accept the job.
 */
export async function backendFetchOnce(
  route: string,
  init?: RequestInit,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch; baseUrl?: string } = {},
): Promise<Response> {
  const effectiveInit = await mergeUserAiRequestInit(route, init);
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = Math.max(250, Math.min(60_000, Math.floor(options.timeoutMs ?? 25_000)));
  const url = resolveBackendUrl(route, options.baseUrl ?? configuredBaseUrl, 'VITE_BACKEND_URL');
  const timed = mergeSignalWithTimeout(effectiveInit?.signal, timeoutMs);
  try {
    return await fetchFn(url, { ...effectiveInit, signal: timed.signal });
  } finally {
    timed.cleanup();
  }
}

/** Fetch wrapper used by browser-facing backend integrations with automatic failover when configured. */
export function backendFetch(route: string, init?: RequestInit): Promise<Response> {
  return fetchWithBackendFailover(route, {
    ...init,
    credentials: init?.credentials ?? 'include',
  });
}

export async function probeBackendFailoverHealth(
  options: FailoverFetchOptions = {},
): Promise<{
  primary: { ok: boolean; status: number | null; url: string };
  backup: { ok: boolean; status: number | null; url: string } | null;
  activeTarget: 'primary' | 'backup';
}> {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = Math.max(250, Math.min(15_000, options.timeoutMs ?? 4_000));
  const primaryUrl = resolveBackendUrl('/api/health', options.primaryBaseUrl ?? configuredBaseUrl, 'VITE_BACKEND_URL');
  const rawFailover = (options.failoverBaseUrl ?? configuredFailoverUrl).trim();
  const backupUrl = rawFailover
    ? resolveBackendUrl('/api/health', rawFailover, 'VITE_FAILOVER_BACKEND_URL')
    : null;

  const probeOne = async (url: string): Promise<{ ok: boolean; status: number | null; url: string }> => {
    const timed = mergeSignalWithTimeout(undefined, timeoutMs);
    try {
      const res = await fetchFn(url, { method: 'GET', cache: 'no-store', signal: timed.signal });
      return { ok: res.ok, status: res.status, url };
    } catch {
      return { ok: false, status: null, url };
    } finally {
      timed.cleanup();
    }
  };

  const primary = await probeOne(primaryUrl);
  const backup = backupUrl && backupUrl !== primaryUrl ? await probeOne(backupUrl) : null;
  if (primary.ok) {
    failoverState.activeTarget = 'primary';
    failoverState.lastError = null;
  } else if (backup?.ok) {
    failoverState.activeTarget = 'backup';
    failoverState.lastFailoverAtMs = (options.nowMs ?? Date.now)();
  }
  return { primary, backup, activeTarget: failoverState.activeTarget };
}

export function getBackendConfiguration(): {
  mode: 'same-origin' | 'external' | 'failover';
  baseUrl: string;
  failoverUrl: string;
  activeTarget: 'primary' | 'backup';
} {
  const baseUrl = normalizeBackendBaseUrl(configuredBaseUrl, 'VITE_BACKEND_URL');
  const failoverUrl = normalizeBackendBaseUrl(configuredFailoverUrl, 'VITE_FAILOVER_BACKEND_URL');
  const mode = failoverUrl ? 'failover' : baseUrl ? 'external' : 'same-origin';
  return { mode, baseUrl, failoverUrl, activeTarget: failoverState.activeTarget };
}
