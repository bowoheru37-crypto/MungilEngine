/** Shared connection contract for every Upstash Redis REST-backed store. */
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

/** Shared bearer-token contract: 16-512 printable non-whitespace ASCII characters. */
export function isValidUpstashRestTokenFormat(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  const token = raw.trim();
  return token.length >= 16 && token.length <= 512 && /^[!-~]+$/.test(token);
}

/** Normalize and validate the common HTTPS endpoint and bearer-token contract once. */
export function resolveUpstashRestConnection(
  options: UpstashRestConnectionOptions,
  label = 'Upstash Redis REST',
): UpstashRestConnection {
  if (!isValidUpstashRestUrlFormat(options.url)) {
    let parsed: URL;
    try {
      parsed = new URL(options.url);
    } catch {
      throw new TypeError(`${label} URL is invalid.`);
    }
    if (parsed.protocol !== 'https:') {
      throw new TypeError(`${label} URL must be HTTPS without credentials, query or fragment.`);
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
