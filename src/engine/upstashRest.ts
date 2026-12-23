/** Shared connection contract for every Upstash Redis REST-backed store. */
export interface UpstashRestConnectionOptions {
  url: string;
  token: string;
}

export interface UpstashRestConnection {
  readonly url: string;
  readonly token: string;
}

/** Normalize and validate the common HTTPS endpoint and bearer-token contract once. */
export function resolveUpstashRestConnection(
  options: UpstashRestConnectionOptions,
  label = 'Upstash Redis REST',
): UpstashRestConnection {
  let parsed: URL;
  try {
    parsed = new URL(options.url);
  } catch {
    throw new TypeError(`${label} URL is invalid.`);
  }

  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new TypeError(`${label} URL must be HTTPS without credentials, query or fragment.`);
  }

  if (
    typeof options.token !== 'string' ||
    options.token.trim().length < 16 ||
    /[\r\n]/.test(options.token)
  ) {
    throw new TypeError(`${label} token is invalid.`);
  }

  return {
    url: parsed.toString().replace(/\/$/, ''),
    token: options.token.trim(),
  };
}
