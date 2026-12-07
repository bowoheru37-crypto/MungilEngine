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
 * - Echoes `requestedVersion` when supported.
 * - Rejects the 2026 stateless protocol on this legacy initialize/session endpoint.
 * - Proposes the latest implemented legacy revision for other valid non-supported strings.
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
  if (trimmed === '2026-07-28') {
    return { ok: false, reason: 'MCP 2026-07-28 is stateless and has no initialize/session handshake; it is not supported by this legacy endpoint.' };
  }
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

/** Validate Streamable HTTP `Accept` header for JSON-RPC POST requests. */
export function validateMcpAcceptHeader(acceptHeader: string | undefined): boolean {
  if (acceptHeader === undefined || !acceptHeader.trim()) return true;
  const lower = acceptHeader.toLowerCase();
  return lower.includes('application/json') || lower.includes('*/*');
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
