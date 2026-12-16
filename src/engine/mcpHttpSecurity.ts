function generateSessionUuid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error('Cryptographic RNG unavailable for MCP session creation.');
}

export const MCP_LEGACY_PROTOCOL_VERSION = '2024-11-05';
export const MCP_LATEST_PROTOCOL_VERSION = '2025-11-25';
export const MCP_SUPPORTED_PROTOCOL_VERSIONS = [
  '2024-11-05',
  '2025-03-26',
  '2025-11-25',
] as const;

export type McpSupportedProtocolVersion = (typeof MCP_SUPPORTED_PROTOCOL_VERSIONS)[number];
const MCP_SUPPORTED_VERSION_SET = new Set<string>(MCP_SUPPORTED_PROTOCOL_VERSIONS);

export interface McpSessionRecord {
  id: string;
  protocolVersion: McpSupportedProtocolVersion;
  createdAtMs: number;
  lastSeenMs: number;
}

/**
 * Negotiate MCP protocol version during `initialize`.
 * - Preserves legacy `'2024-11-05'` when `requestedVersion` is omitted.
 * - Echoes `requestedVersion` when it is a supported handshake-era revision.
 * - Counter-offers the latest supported handshake revision for modern or unknown versions.
 * - The stateless modern lifecycle is selected separately through `server/discover` and per-request metadata.
 */
export function negotiateMcpProtocolVersion(
  requestedVersion: unknown
): { ok: true; version: McpSupportedProtocolVersion } | { ok: false; reason: string } {
  if (requestedVersion === undefined) {
    return { ok: true, version: MCP_LEGACY_PROTOCOL_VERSION };
  }
  if (typeof requestedVersion !== 'string' || !requestedVersion.trim() || requestedVersion.length > 64) {
    return { ok: false, reason: 'protocolVersion must be a non-empty bounded string.' };
  }
  const trimmed = requestedVersion.trim();
  if (MCP_SUPPORTED_VERSION_SET.has(trimmed)) {
    return { ok: true, version: trimmed as McpSupportedProtocolVersion };
  }
  return { ok: true, version: MCP_LATEST_PROTOCOL_VERSION };
}

/** Validate optional `MCP-Protocol-Version` HTTP header on post-initialize requests. */
export function validateMcpProtocolHeader(
  headerValue: string | undefined
): { ok: true; version: McpSupportedProtocolVersion } | { ok: false; reason: string } {
  if (headerValue === undefined) {
    return { ok: true, version: MCP_LEGACY_PROTOCOL_VERSION };
  }
  const trimmed = headerValue.trim();
  if (!trimmed || !MCP_SUPPORTED_VERSION_SET.has(trimmed)) {
    return { ok: false, reason: 'Unsupported MCP-Protocol-Version header.' };
  }
  return { ok: true, version: trimmed as McpSupportedProtocolVersion };
}

function splitHeaderOutsideQuotes(value: string, separator: ',' | ';'): string[] | null {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  let escaped = false;
  for (const ch of value) {
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (quoted && ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === separator) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (quoted || escaped) return null;
  parts.push(current);
  return parts;
}

/** Validate Streamable HTTP `Accept` header for JSON-RPC POST requests. */
export function validateMcpAcceptHeader(acceptHeader: string | undefined): boolean {
  if (acceptHeader === undefined || !acceptHeader.trim()) return true;
  // Bound parsing work even when this helper is called outside the HTTP server.
  if (acceptHeader.length > 8_192 || /[\r\n\0]/.test(acceptHeader)) return false;

  const tokenPattern = /^[!#$%&'*+.^_`|~0-9a-z-]+$/i;
  const rawRanges = splitHeaderOutsideQuotes(acceptHeader, ',');
  if (!rawRanges) return false;

  let bestSpecificity = -1;
  let bestQuality = 0;

  for (const rawRange of rawRanges) {
    const splitParts = splitHeaderOutsideQuotes(rawRange, ';');
    if (!splitParts || splitParts.length === 0) return false;
    const [rawMediaType, ...parameters] = splitParts;
    const mediaType = rawMediaType?.trim().toLowerCase();
    if (!mediaType) return false;

    const slash = mediaType.indexOf('/');
    if (slash <= 0 || slash !== mediaType.lastIndexOf('/')) return false;
    const type = mediaType.slice(0, slash);
    const subtype = mediaType.slice(slash + 1);
    if (!tokenPattern.test(type) || !tokenPattern.test(subtype) ||
      (type === '*' && subtype !== '*')) return false;

    let quality = 1;
    let hasQuality = false;
    for (const rawParameter of parameters) {
      const parameter = rawParameter.trim();
      const equals = parameter.indexOf('=');
      if (equals <= 0 || equals === parameter.length - 1) return false;
      const name = parameter.slice(0, equals).trim().toLowerCase();
      const value = parameter.slice(equals + 1).trim();
      if (!tokenPattern.test(name) || !value) return false;
      if (name === 'q') {
        // RFC quality values have at most three decimal places.
        if (hasQuality || !/^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(value)) return false;
        quality = Number(value);
        hasQuality = true;
      }
    }

    let specificity = -1;
    if (type === 'application' && subtype === 'json') specificity = 2;
    else if (type === 'application' && subtype === '*') specificity = 1;
    else if (type === '*' && subtype === '*') specificity = 0;

    // A more-specific exclusion (q=0) overrides a permissive wildcard.
    if (specificity > bestSpecificity) {
      bestSpecificity = specificity;
      bestQuality = quality;
    } else if (specificity === bestSpecificity) {
      bestQuality = Math.max(bestQuality, quality);
    }
  }

  return bestSpecificity >= 0 && bestQuality > 0;
}

/** Bounded LRU + TTL cryptographic session store for MCP Streamable HTTP (`Mcp-Session-Id`). */
export class McpSessionStore {
  readonly maxSessions: number;
  readonly ttlMs: number;
  private readonly sessions = new Map<string, McpSessionRecord>();

  constructor(options: { maxSessions?: number; ttlMs?: number } = {}) {
    const cap = options.maxSessions ?? 256;
    const ttl = options.ttlMs ?? 30 * 60 * 1000;
    if (!Number.isSafeInteger(cap) || cap < 1) {
      throw new RangeError('maxSessions must be a positive safe integer.');
    }
    if (!Number.isFinite(ttl) || ttl < 1000) {
      throw new RangeError('ttlMs must be >= 1000ms.');
    }
    this.maxSessions = cap;
    this.ttlMs = Math.floor(ttl);
  }

  get size(): number {
    return this.sessions.size;
  }

  private pruneExpired(nowMs: number): void {
    for (const [id, rec] of this.sessions) {
      if (nowMs - rec.lastSeenMs >= this.ttlMs) {
        this.sessions.delete(id);
      }
    }
  }

  create(protocolVersion: McpSupportedProtocolVersion, nowMs = Date.now()): McpSessionRecord {
    this.pruneExpired(nowMs);
    while (this.sessions.size >= this.maxSessions) {
      const oldest = this.sessions.keys().next();
      if (oldest.done) break;
      this.sessions.delete(oldest.value);
    }
    const id = generateSessionUuid();
    const record: McpSessionRecord = {
      id,
      protocolVersion,
      createdAtMs: nowMs,
      lastSeenMs: nowMs,
    };
    this.sessions.set(id, record);
    return record;
  }

  validate(sessionId: string | undefined, nowMs = Date.now()): McpSessionRecord | null {
    if (typeof sessionId !== 'string') return null;
    const trimmed = sessionId.trim();
    if (!/^[a-zA-Z0-9-]{16,96}$/.test(trimmed)) return null;
    const found = this.sessions.get(trimmed);
    if (!found) return null;
    if (nowMs - found.lastSeenMs >= this.ttlMs) {
      this.sessions.delete(trimmed);
      return null;
    }
    // Refresh LRU order & timestamp
    this.sessions.delete(trimmed);
    found.lastSeenMs = nowMs;
    this.sessions.set(trimmed, found);
    return found;
  }

  delete(sessionId: string | undefined): boolean {
    if (typeof sessionId !== 'string') return false;
    return this.sessions.delete(sessionId.trim());
  }

  clear(): void {
    this.sessions.clear();
  }
}

/**
 * Strict Origin allow-list for browser-facing MCP HTTP requests.
 *
 * Requests without an Origin header are non-browser/server-to-server traffic and
 * remain subject to the deployment's authentication and network controls.
 * Browser Origins are denied unless explicitly listed; do not derive trust from
 * Host or forwarded headers because that is insufficient against DNS rebinding.
 */
export function isMcpOriginAllowed(
  originHeader: string | undefined,
  configuredAllowedOrigins: string | undefined
): boolean {
  if (originHeader === undefined) return true;
  const origin = originHeader.trim();
  if (!origin || origin === 'null') return false;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  if (
    (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') ||
    parsedOrigin.username !== '' ||
    parsedOrigin.password !== '' ||
    parsedOrigin.origin !== origin
  ) {
    return false;
  }

  const allowed = (configuredAllowedOrigins ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  return allowed.some((entry) => {
    try {
      const parsedAllowed = new URL(entry);
      return (
        (parsedAllowed.protocol === 'http:' || parsedAllowed.protocol === 'https:') &&
        parsedAllowed.username === '' &&
        parsedAllowed.password === '' &&
        parsedAllowed.origin === entry &&
        parsedAllowed.origin === parsedOrigin.origin
      );
    } catch {
      return false;
    }
  });
}

/**
 * Canonicalizes an untrusted HTTP `Host` header value for DNS-rebinding defense.
 * Strips an RFC 3986 trailing root DNS dot, validates strict host[:port] syntax,
 * and rejects control chars, whitespace, userinfo, and path suffixes.
 */
export function normalizeMcpHost(rawHost: string | undefined): string | null {
  if (typeof rawHost !== 'string') return null;
  const trimmed = rawHost.trim();
  if (
    !trimmed ||
    trimmed.length > 255 ||
    /[\u0000-\u0020\u007f/@\\?#]/.test(trimmed)
  ) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(`http://${trimmed}`);
  } catch {
    return null;
  }
  if (parsed.username !== '' || parsed.password !== '' || parsed.pathname !== '/') {
    return null;
  }
  const hostname = parsed.hostname.replace(/\.+$/, '').toLowerCase();
  if (!hostname) return null;
  return parsed.port ? `${hostname}:${parsed.port}` : hostname;
}

/**
 * Validates HTTP `Host` header strictly against explicit allowed hostnames / host:port entries.
 * Fails closed when the allow-list is empty or malformed.
 */
export function isAllowedMcpHost(
  hostHeader: string | undefined,
  allowedHosts: string | readonly string[] | undefined
): boolean {
  const normalizedHeader = normalizeMcpHost(hostHeader);
  if (!normalizedHeader) return false;
  const entries = Array.isArray(allowedHosts)
    ? allowedHosts
    : typeof allowedHosts === 'string'
      ? allowedHosts.split(',')
      : [];
  for (const entry of entries) {
    if (typeof entry !== 'string') continue;
    const normalizedEntry = normalizeMcpHost(entry);
    if (normalizedEntry && normalizedEntry === normalizedHeader) {
      return true;
    }
  }
  return false;
}

