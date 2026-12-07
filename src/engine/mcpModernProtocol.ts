import { handleMcpJsonRpc } from './mcpRouter.ts';

export const MCP_MODERN_PROTOCOL_VERSION = '2026-07-28';
export const MCP_MODERN_SERVER_INFO = {
  name: 'mungil-engine-mcp',
  version: '7.1.0',
} as const;

const PROTOCOL_VERSION_META_KEY = 'io.modelcontextprotocol/protocolVersion';
const CLIENT_CAPABILITIES_META_KEY = 'io.modelcontextprotocol/clientCapabilities';
const CLIENT_INFO_META_KEY = 'io.modelcontextprotocol/clientInfo';
const SERVER_INFO_META_KEY = 'io.modelcontextprotocol/serverInfo';

export interface ModernMcpHttpHeaders {
  accept?: string;
  protocolVersion?: string;
  method?: string;
  name?: string;
  sessionId?: string;
}

export interface ModernMcpHttpResult {
  status: 200 | 202 | 400 | 404 | 406;
  body?: Record<string, unknown>;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.values(Object.getOwnPropertyDescriptors(value)).every((descriptor) =>
    Object.prototype.hasOwnProperty.call(descriptor, 'value'),
  );
}

function isValidRequestId(value: unknown): value is string | number {
  return typeof value === 'string' ||
    (typeof value === 'number' && Number.isSafeInteger(value));
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data ? { data } : {}) },
  };
}

function hasBothModernAcceptTypes(value: string | undefined): boolean {
  if (!value) return false;
  const mediaTypes = value.split(',').map((entry) =>
    entry.split(';', 1)[0]?.trim().toLowerCase(),
  );
  return mediaTypes.includes('application/json') && mediaTypes.includes('text/event-stream');
}

function decodeHeaderValue(value: string | undefined): string | null {
  if (typeof value !== 'string' || value.length === 0 ||
    value.includes('\r') || value.includes('\n') || value.includes('\0')) return null;
  const prefix = '=?base64?';
  const suffix = '?=';
  const hasPrefix = value.startsWith(prefix);
  const hasSuffix = value.endsWith(suffix);
  if (hasPrefix || hasSuffix) {
    if (!hasPrefix || !hasSuffix) return null;
    const encoded = value.slice(prefix.length, -suffix.length);
    if (!encoded || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) return null;
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.toString('base64') !== encoded) return null;
    const decoded = bytes.toString('utf8');
    if (!Buffer.from(decoded, 'utf8').equals(bytes)) return null;
    return decoded;
  }
  // Plain header values must be visible ASCII without surrounding whitespace.
  if (value.trim() !== value || [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x21 || code > 0x7e;
  })) return null;
  // The sentinel is reserved and must be encoded even when used literally.
  return value;
}
function getRequestId(message: Record<string, unknown>): string | number | null {
  return Object.prototype.hasOwnProperty.call(message, 'id') && isValidRequestId(message.id)
    ? message.id
    : null;
}

export function isModernMcpCandidate(message: unknown, protocolVersionHeader?: string): boolean {
  if (protocolVersionHeader?.startsWith('2026-')) return true;
  if (!isPlainRecord(message)) return false;
  if (message.method === 'server/discover') return true;
  const params = message.params;
  if (!isPlainRecord(params) || !isPlainRecord(params._meta)) return false;
  return Object.prototype.hasOwnProperty.call(params._meta, PROTOCOL_VERSION_META_KEY);
}

function invalid(
  status: 400 | 406,
  id: string | number | null,
  code: number,
  message: string,
  data?: Record<string, unknown>,
): ModernMcpHttpResult {
  return { status, body: jsonRpcError(id, code, message, data) };
}

/**
 * Handles the stateless 2026-07-28 JSON-over-HTTP core. It deliberately does not
 * create or validate protocol sessions; legacy handshakes stay on the old route.
 */
export function handleModernMcpHttpRequest(
  message: unknown,
  headers: ModernMcpHttpHeaders,
): ModernMcpHttpResult {
  if (!isPlainRecord(message) || message.jsonrpc !== '2.0' ||
    typeof message.method !== 'string' || !message.method.trim()) {
    return invalid(400, getRequestId(isPlainRecord(message) ? message : {}), -32600, 'Invalid Request');
  }

  const id = getRequestId(message);
  if (Object.prototype.hasOwnProperty.call(message, 'id') && id === null) {
    return invalid(400, null, -32600, 'Invalid Request');
  }
  if (!hasBothModernAcceptTypes(headers.accept)) {
    return invalid(406, id, -32600, 'Accept must include application/json and text/event-stream.');
  }
  if (headers.sessionId !== undefined) {
    return invalid(400, id, -32020, 'Mcp-Session-Id is not used by the stateless MCP protocol.');
  }
  if (!isPlainRecord(message.params)) {
    return invalid(400, id, -32602, 'Invalid params: modern MCP metadata is required.');
  }

  const metadata = message.params._meta;
  if (!isPlainRecord(metadata)) {
    return invalid(400, id, -32602, 'Invalid params: request _meta is required.');
  }
  const requestedVersion = metadata[PROTOCOL_VERSION_META_KEY];
  if (typeof requestedVersion !== 'string' || requestedVersion.length > 64) {
    return invalid(400, id, -32602, 'Invalid params: protocol version metadata is required.');
  }
  if (headers.protocolVersion !== requestedVersion) {
    return invalid(400, id, -32020, 'Header mismatch: MCP-Protocol-Version must match request _meta.');
  }
  if (requestedVersion !== MCP_MODERN_PROTOCOL_VERSION) {
    return invalid(400, id, -32022, 'Unsupported protocol version.', {
      supported: [MCP_MODERN_PROTOCOL_VERSION],
      requested: requestedVersion,
    });
  }
  if (!isPlainRecord(metadata[CLIENT_CAPABILITIES_META_KEY])) {
    return invalid(400, id, -32602, 'Invalid params: clientCapabilities must be a JSON object.');
  }
  const clientInfo = metadata[CLIENT_INFO_META_KEY];
  if (clientInfo !== undefined &&
    (!isPlainRecord(clientInfo) ||
      typeof clientInfo.name !== 'string' || !clientInfo.name.trim() ||
      typeof clientInfo.version !== 'string' || !clientInfo.version.trim())) {
    return invalid(400, id, -32602, 'Invalid params: clientInfo must contain name and version strings.');
  }

  if (typeof headers.method !== 'string' || headers.method !== message.method ||
    !/^[A-Za-z][A-Za-z0-9]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)+$/.test(headers.method)) {
    return invalid(400, id, -32020, 'Header mismatch: Mcp-Method must match the request method.');
  }

  const params = message.params;
  const methodRequiresName = message.method === 'tools/call' ||
    message.method === 'resources/read' || message.method === 'prompts/get';
  if (methodRequiresName) {
    const bodyName = message.method === 'resources/read' ? params.uri : params.name;
    const headerName = decodeHeaderValue(headers.name);
    if (typeof bodyName !== 'string' || !bodyName ||
      headerName === null || headerName !== bodyName) {
      return invalid(400, id, -32020, 'Header mismatch: Mcp-Name must match the corresponding request parameter.');
    }
  } else if (headers.name !== undefined) {
    const headerName = decodeHeaderValue(headers.name);
    if (headerName === null) {
      return invalid(400, id, -32020, 'Invalid Mcp-Name header value.');
    }
  }

  if (message.method === 'server/discover') {
    if (id === null) return { status: 202 };
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          resultType: 'complete',
          supportedVersions: [
            MCP_MODERN_PROTOCOL_VERSION,
            '2025-11-25',
            '2025-03-26',
            '2024-11-05',
          ],
          capabilities: { tools: {} },
          _meta: { [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO },
          ttlMs: 0,
          cacheScope: 'private',
        },
      },
    };
  }

  if (message.method !== 'tools/list' && message.method !== 'tools/call') {
    if (id === null) return { status: 202 };
    return invalid(404, id, -32601, 'Method not found');
  }

  const reply = handleMcpJsonRpc(message);
  if (!reply) return { status: 202 };
  if (reply.error && isPlainRecord(reply.error) && reply.error.code === -32601) {
    return { status: 404, body: reply };
  }
  if (!isPlainRecord(reply.result)) {
    return { status: 400, body: reply };
  }
  const result = {
    ...reply.result,
    resultType: 'complete',
    _meta: {
      ...(isPlainRecord(reply.result._meta) ? reply.result._meta : {}),
      [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO,
    },
    ...(message.method === 'tools/list' ? { ttlMs: 0, cacheScope: 'private' } : {}),
  };
  return { status: 200, body: { ...reply, result } };
}
