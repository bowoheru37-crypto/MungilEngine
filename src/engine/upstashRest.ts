/** Shared connection contract for every Upstash Redis REST-backed store. */
import { isValidPrintableAsciiSecret } from './runtime/core.ts';
export interface UpstashRestConnectionOptions {
  url: string;
  token: string;
}

export interface UpstashRestConnection {
  readonly url: string;
  readonly token: string;
}

/** Shared HTTPS endpoint validator used by both stores and environment audits. */
export function isValidUpstashRestUrlFormat(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

/** Shared bearer-token contract used by every Upstash REST store and environment audit. */
export function isValidUpstashRestTokenFormat(raw: string): boolean {
  return isValidPrintableAsciiSecret(raw);
}

/** Build the identical bounded, non-redirecting REST POST used by every Upstash store. */
export function createUpstashRestRequest(
  command: unknown[] | string,
  token: string,
  timeoutMs: number,
): RequestInit {
  return {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: typeof command === 'string' ? command : JSON.stringify(command),
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
  };
}

/** Normalize and validate the common HTTPS endpoint and bearer-token contract once. */
export function resolveUpstashRestConnection(
  options: UpstashRestConnectionOptions,
  label = 'Upstash Redis REST',
): UpstashRestConnection {
  if (!isValidUpstashRestUrlFormat(options.url)) {
    try {
      new URL(options.url);
    } catch {
      throw new TypeError(`${label} URL is invalid.`);
    }
    throw new TypeError(`${label} URL must be HTTPS without credentials, query or fragment.`);
  }

  const parsed = new URL(options.url);
  if (!isValidUpstashRestTokenFormat(options.token)) {
    throw new TypeError(`${label} token is invalid.`);
  }

  return {
    url: parsed.toString().replace(/\/$/, ''),
    token: options.token.trim(),
  };
}
