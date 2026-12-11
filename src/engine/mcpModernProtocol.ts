import {
  completeMcpArgument,
  getMcpPrompt,
  handleMcpJsonRpc,
  hasOnlyDataProperties,
  isBoundedJsonData,
  isPlainRecord,
  MCP_ENGINE_PROMPTS,
  MCP_ENGINE_RESOURCES,
  readMcpResource,
} from './mcpRouter.ts';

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

const ACCEPT_TOKEN_PATTERN = /^[!#$%&'*+.^_\x60|~0-9a-z-]+$/i;
const ACCEPT_QUALITY_PATTERN = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/;

function splitAcceptHeader(value: string, separator: ',' | ';'): string[] | null {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  let escaped = false;

  for (const character of value) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }
    if (quoted && character === '\\') {
      current += character;
      escaped = true;
      continue;
    }
    if (character === '"') quoted = !quoted;
    if (!quoted && character === separator) {
      parts.push(current);
      current = '';
      continue;
    }
    current += character;
  }

  if (quoted || escaped) return null;
  parts.push(current);
  return parts;
}

function isValidAcceptParameterValue(value: string): boolean {
  if (ACCEPT_TOKEN_PATTERN.test(value)) return true;
  if (value.length < 2 || value[0] !== '"' || value[value.length - 1] !== '"') return false;

  for (let index = 1; index < value.length - 1; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x5c) {
      index += 1;
      const escaped = value.charCodeAt(index);
      if (index >= value.length - 1 || escaped < 0x20 || escaped > 0x7e) return false;
      continue;
    }
    if (code === 0x22 || code < 0x20 || code > 0x7e) return false;
  }
  return true;
}

interface ParsedAcceptRange {
  type: string;
  subtype: string;
  quality: number;
}

function parseAcceptRanges(value: string | undefined): ParsedAcceptRange[] | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 8_192 ||
    /[\r\n\0]/.test(value)) return null;

  const rawRanges = splitAcceptHeader(value, ',');
  if (!rawRanges) return null;

  const parsed: ParsedAcceptRange[] = [];
  const seenMediaRanges = new Set<string>();

  for (const rawRange of rawRanges) {
    const parts = splitAcceptHeader(rawRange, ';');
    if (!parts || parts.length === 0) return null;

    const mediaType = (parts.shift() ?? '').trim().toLowerCase();
    const slash = mediaType.indexOf('/');
    if (slash <= 0 || slash !== mediaType.lastIndexOf('/')) return null;

    const type = mediaType.slice(0, slash);
    const subtype = mediaType.slice(slash + 1);
    if (!ACCEPT_TOKEN_PATTERN.test(type) || !ACCEPT_TOKEN_PATTERN.test(subtype) ||
      (type.includes('*') && type !== '*') ||
      (subtype.includes('*') && subtype !== '*') ||
      (type === '*' && subtype !== '*')) return null;

    const normalizedRange = type + '/' + subtype;
    if (seenMediaRanges.has(normalizedRange)) return null;
    seenMediaRanges.add(normalizedRange);

    const parameterNames = new Set<string>();
    let quality = 1;
    for (const rawParameter of parts) {
      const parameter = rawParameter.trim();
      const equals = parameter.indexOf('=');
      if (equals <= 0 || equals === parameter.length - 1) return null;

      const name = parameter.slice(0, equals).trim().toLowerCase();
      const parameterValue = parameter.slice(equals + 1).trim();
      if (!ACCEPT_TOKEN_PATTERN.test(name) || !parameterValue || parameterNames.has(name)) return null;
      parameterNames.add(name);

      if (name === 'q') {
        if (!ACCEPT_QUALITY_PATTERN.test(parameterValue)) return null;
        quality = Number(parameterValue);
      } else if (!isValidAcceptParameterValue(parameterValue)) {
        return null;
      }
    }

    parsed.push({ type, subtype, quality });
  }

  return parsed;
}

function acceptedQuality(
  ranges: ParsedAcceptRange[],
  targetType: string,
  targetSubtype: string,
): number {
  let bestSpecificity = -1;
  let bestQuality = 0;

  for (const range of ranges) {
    let specificity = -1;
    if (range.type === targetType && range.subtype === targetSubtype) specificity = 2;
    else if (range.type === targetType && range.subtype === '*') specificity = 1;
    else if (range.type === '*' && range.subtype === '*') specificity = 0;

    if (specificity > bestSpecificity) {
      bestSpecificity = specificity;
      bestQuality = range.quality;
    } else if (specificity === bestSpecificity) {
      bestQuality = Math.max(bestQuality, range.quality);
    }
  }

  return bestSpecificity < 0 ? 0 : bestQuality;
}

function hasBothModernAcceptTypes(value: string | undefined): boolean {
  const ranges = parseAcceptRanges(value);
  if (!ranges) return false;

  // The most-specific matching media range controls q, so q=0 cannot be
  // bypassed by a less-specific wildcard such as */*;q=1.
  return acceptedQuality(ranges, 'application', 'json') > 0 &&
    acceptedQuality(ranges, 'text', 'event-stream') > 0;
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
    return code !== 0x09 && code !== 0x20 && (code < 0x21 || code > 0x7e);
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
  status: 400 | 404 | 406,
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
  if (!isPlainRecord(message) || !hasOnlyDataProperties(message) || !isBoundedJsonData(message) ||
    message.jsonrpc !== '2.0' || typeof message.method !== 'string' || !message.method.trim()) {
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
    !/^[A-Za-z][A-Za-z0-9]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(headers.method)) {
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
          supportedVersions: [MCP_MODERN_PROTOCOL_VERSION],
          capabilities: { tools: {}, resources: {}, prompts: {}, completions: {} },
          _meta: { [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO },
          ttlMs: 0,
          cacheScope: 'private',
        },
      },
    };
  }

  if (message.method === 'resources/list') {
    if (id === null) return { status: 202 };
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          resultType: 'complete',
          resources: MCP_ENGINE_RESOURCES,
          ttlMs: 300000,
          cacheScope: 'public',
          _meta: { [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO },
        },
      },
    };
  }

  if (message.method === 'resources/read') {
    if (id === null) return { status: 202 };
    const resource = readMcpResource(params.uri, MCP_MODERN_PROTOCOL_VERSION);
    if (!resource.ok) {
      return { status: 200, body: jsonRpcError(id, -32602, resource.error, { uri: params.uri }) };
    }
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          resultType: 'complete',
          contents: [{
            uri: resource.uri,
            mimeType: resource.mimeType,
            text: resource.text,
          }],
          ttlMs: 300000,
          cacheScope: 'public',
          _meta: { [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO },
        },
      },
    };
  }

  if (message.method === 'prompts/list') {
    if (id === null) return { status: 202 };
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          resultType: 'complete',
          prompts: MCP_ENGINE_PROMPTS,
          ttlMs: 300000,
          cacheScope: 'public',
          _meta: { [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO },
        },
      },
    };
  }

  if (message.method === 'prompts/get') {
    if (id === null) return { status: 202 };
    const prompt = getMcpPrompt(params.name, params.arguments);
    if (!prompt.ok) {
      return {
        status: 200,
        body: jsonRpcError(id, -32602, prompt.error, prompt.notFound ? { name: params.name } : undefined),
      };
    }
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          resultType: 'complete',
          description: prompt.description,
          messages: prompt.messages,
          _meta: { [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO },
        },
      },
    };
  }

  if (message.method === 'completion/complete') {
    if (id === null) return { status: 202 };
    const completed = completeMcpArgument(params.ref, params.argument);
    if (!completed.ok) {
      return { status: 200, body: jsonRpcError(id, -32602, completed.error) };
    }
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          resultType: 'complete',
          completion: completed.completion,
          _meta: { [SERVER_INFO_META_KEY]: MCP_MODERN_SERVER_INFO },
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
