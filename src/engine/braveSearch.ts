export const BRAVE_SEARCH_MAX_RESPONSE_BYTES = 1_048_576;
const BRAVE_SEARCH_MAX_ERROR_BYTES = 16_384;

export interface BraveSearchResult {
  title: string;
  url: string;
  description: string;
  age?: string;
  language?: string;
}

export interface BraveSearchResponse {
  query: string;
  provider: 'brave-search';
  results: BraveSearchResult[];
  moreResultsAvailable: boolean;
}

export class BraveSearchError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly retryAfterSec: number;

  constructor(message: string, status: number, code: string, retryable: boolean, retryAfterSec = 1) {
    super(message);
    this.name = 'BraveSearchError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSec = Math.min(60, Math.max(1, Math.floor(retryAfterSec)));
  }
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Read a JSON body with a hard byte ceiling. Content-Length is only an early
 * rejection hint; the streamed byte count remains authoritative when absent
 * or when an upstream server lies about the header.
 */
async function readBoundedJson(response: Response, maxBytes: number): Promise<unknown> {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new BraveSearchError(
      'Brave Search returned an oversized response.',
      502,
      'UPSTREAM_RESPONSE_TOO_LARGE',
      false,
    );
  }

  if (!response.body) {
    throw new Error('Brave Search response body is empty.');
  }
  const reader = response.body.getReader();
  // A single bounded allocation avoids retaining an attacker-controlled number
  // of tiny stream chunks in a second array.
  const bytes = new Uint8Array(maxBytes);
  let totalBytes = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      if (item.value.byteLength > maxBytes - totalBytes) {
        await reader.cancel().catch(() => undefined);
        throw new BraveSearchError(
          'Brave Search returned an oversized response.',
          502,
          'UPSTREAM_RESPONSE_TOO_LARGE',
          false,
        );
      }
      bytes.set(item.value, totalBytes);
      totalBytes += item.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, totalBytes));
  return JSON.parse(text) as unknown;
}

export async function searchBraveWeb(
  query: string,
  options: {
    apiKey?: string;
    count?: number;
    country?: string;
    searchLang?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<BraveSearchResponse> {
  const normalizedQuery = query.trim();
  if (!normalizedQuery || normalizedQuery.length > 600 || normalizedQuery.split(/\s+/).length > 75) {
    throw new BraveSearchError('Query must contain 1–600 characters and at most 75 words.', 400, 'INVALID_QUERY', false);
  }

  const apiKey = options.apiKey?.trim();
  if (!apiKey) throw new BraveSearchError('Brave Search is not configured.', 503, 'PROVIDER_NOT_CONFIGURED', false);
  if (apiKey.length > 4096 || /[\r\n]/.test(apiKey)) {
    throw new BraveSearchError('Brave Search credential is invalid.', 503, 'PROVIDER_NOT_CONFIGURED', false);
  }

  const count = Number.isInteger(options.count) ? Math.min(20, Math.max(1, options.count!)) : 8;
  const country = (options.country ?? 'ID').trim().toUpperCase();
  const searchLang = (options.searchLang ?? 'id').trim().toLowerCase();
  if (!/^[A-Z]{2}$/.test(country) || !/^[a-z]{2,3}(?:-[a-z]{2})?$/.test(searchLang)) {
    throw new BraveSearchError('Search locale is invalid.', 400, 'INVALID_LOCALE', false);
  }

  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', normalizedQuery);
  url.searchParams.set('count', String(count));
  url.searchParams.set('country', country);
  url.searchParams.set('search_lang', searchLang);
  url.searchParams.set('safesearch', 'moderate');
  url.searchParams.set('text_decorations', 'false');

  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
      signal: AbortSignal.timeout(Math.min(15_000, Math.max(1_000, options.timeoutMs ?? 8_000))),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new BraveSearchError(
      timedOut ? 'Brave Search timed out.' : 'Brave Search is temporarily unreachable.',
      503,
      timedOut ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
      true,
    );
  }

  if (!response.ok) {
    let code = 'UPSTREAM_ERROR';
    try {
      const payload = await readBoundedJson(response, BRAVE_SEARCH_MAX_ERROR_BYTES) as { error?: { code?: unknown } };
      if (typeof payload.error?.code === 'string') code = payload.error.code.slice(0, 80);
    } catch { /* Do not expose upstream error bodies. */ }
    const retryable = response.status >= 500 || (response.status === 429 && code === 'RATE_LIMITED');
    const resetHeader = response.headers.get('X-RateLimit-Reset')?.split(',')[0]?.trim();
    const resetSeconds = resetHeader && /^[0-9]+$/.test(resetHeader) ? Number(resetHeader) : 1;
    const message = response.status === 401 || response.status === 403
      ? 'Brave Search credential is inactive or unauthorized.'
      : response.status === 429 && code === 'QUOTA_LIMITED'
        ? 'Brave Search monthly quota is exhausted.'
        : retryable
          ? 'Brave Search is temporarily unavailable or rate limited.'
          : 'Brave Search rejected the request.';
    throw new BraveSearchError(message, response.status, code, retryable, resetSeconds);
  }

  let payload: {
    web?: { results?: Array<Record<string, unknown>> };
    query?: { more_results_available?: boolean };
  };
  try {
    payload = await readBoundedJson(response, BRAVE_SEARCH_MAX_RESPONSE_BYTES) as typeof payload;
  } catch (error) {
    if (error instanceof BraveSearchError) throw error;
    throw new BraveSearchError('Brave Search returned an invalid response.', 502, 'INVALID_UPSTREAM_RESPONSE', true);
  }

  const rawResults = Array.isArray(payload.web?.results) ? payload.web.results : [];
  const results = rawResults.slice(0, count).flatMap((item) => {
    const resultUrl = safeHttpUrl(item.url);
    if (!resultUrl) return [];
    const title = typeof item.title === 'string' ? item.title.slice(0, 500) : '';
    const description = typeof item.description === 'string' ? item.description.slice(0, 2_000) : '';
    if (!title && !description) return [];
    return [{
      title: title || resultUrl,
      url: resultUrl,
      description,
      ...(typeof item.age === 'string' ? { age: item.age.slice(0, 100) } : {}),
      ...(typeof item.language === 'string' ? { language: item.language.slice(0, 20) } : {}),
    }];
  });

  return {
    query: normalizedQuery,
    provider: 'brave-search',
    results,
    moreResultsAvailable: payload.query?.more_results_available === true,
  };
}
