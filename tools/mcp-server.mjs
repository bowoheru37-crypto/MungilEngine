#!/usr/bin/env node
/**
 * Mungil Engine V7 — Unified MCP Stdio Server.
 * Delegates strictly to `src/engine/mcpRouter.ts` so stdio and HTTP share one
 * canonical 11-tool catalog, JSON-Schema runtime validator, and execution engine.
 */
import readline from 'node:readline';

const MAX_STDIO_LINE_BYTES = 1024 * 1024;

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

async function loadCanonicalRouter() {
  try {
    const { register } = await import('tsx/esm/api');
    register();
    const router = await import('../src/engine/mcpRouter.ts');
    return router.handleMcpJsonRpc;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unable to load canonical MCP router';
    return (msg) => {
      if (msg && typeof msg === 'object' && Object.prototype.hasOwnProperty.call(msg, 'id')) {
        return {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          error: { code: -32603, message: `Canonical MCP router unavailable: ${reason}`.slice(0, 200) },
        };
      }
      return null;
    };
  }
}

const handleMcpJsonRpc = await loadCanonicalRouter();
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
let negotiatedProtocolVersion = '2024-11-05';

rl.on('line', (line) => {
  if (Buffer.byteLength(line, 'utf8') > MAX_STDIO_LINE_BYTES) {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Message exceeds 1 MiB limit' } });
    return;
  }
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } });
    return;
  }

  const reply = handleMcpJsonRpc(msg, {
    protocolVersion: negotiatedProtocolVersion,
    transportMode: 'stdio',
  });
  if (
    msg &&
    typeof msg === 'object' &&
    !Array.isArray(msg) &&
    msg.method === 'initialize' &&
    reply &&
    typeof reply === 'object' &&
    reply.result &&
    typeof reply.result === 'object' &&
    typeof reply.result.protocolVersion === 'string'
  ) {
    negotiatedProtocolVersion = reply.result.protocolVersion;
  }
  if (reply !== null) {
    send(reply);
  }
});
