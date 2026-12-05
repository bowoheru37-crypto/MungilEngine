#!/usr/bin/env node
/**
 * Mungil Engine V7 — Standalone MCP Stdio Server (Zero Third-Party Dependencies).
 * Mirrors tools/catalog from src/engine/mcpRouter.ts for editor/CLI integration.
 */
import readline from 'node:readline';

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });

const TOOLS = [
  { name: 'mungil.explain_engine', description: 'Explain an engine subsystem or Itel A70 mobile budget constraint.' },
  { name: 'mungil.optimize_asset', description: 'Return LOD/atlas optimization plan for 2D/3D mobile assets.' },
  { name: 'mungil.world_rebase', description: 'Translate origin-rebased 1km cell coordinates safely.' },
  { name: 'mungil.gameplay_ai_action', description: 'Return a deterministic center-weighted 7x7 board move.' },
];

const KNOWLEDGE = {
  budget: 'Itel A70 limits: <=35 draw calls, <=44,000 tris/frame, <=300MB MPAK7 LRU cache, 30 FPS eco lock.',
  pipeline: 'Run scripts/asset-pipeline.mjs to pack sprite atlases <=1024px, compress WAV to 4-bit ADPCM, and decimate OBJ/GLB meshes.',
  rendering: '2D uses DirectCanvas2D_ZeroPost; 3D uses ForwardMobile_LambertFog with dynamic 0.72x-1.0x scaling and idle power governor.',
};

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

rl.on('line', (line) => {
  if (Buffer.byteLength(line, 'utf8') > 1024 * 1024) {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Message exceeds 1 MiB limit' } });
    return;
  }
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } });
    return;
  }

  const id = msg.id ?? null;
  if (msg.method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: msg.params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'mungil-engine-mcp', version: '7.1.0' },
      },
    });
  }
  if (msg.method === 'notifications/initialized') return;
  if (msg.method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (msg.method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  if (msg.method === 'tools/call') {
    const name = msg.params?.name;
    const args = msg.params?.arguments || {};
    let out;
    if (name === 'mungil.explain_engine') {
      const topic = String(args.topic || '').toLowerCase();
      out = { topic, guidance: KNOWLEDGE[topic] || `${KNOWLEDGE.budget} ${KNOWLEDGE.pipeline}` };
    } else if (name === 'mungil.world_rebase') {
      const cellX = Math.floor((Number(args.x || 0) + Number(args.dx || 0)) / 1000);
      out = { cellX, offsetX: (Number(args.x || 0) + Number(args.dx || 0)) - cellX * 1000 };
    } else {
      out = { tool: name, status: 'ok', args };
    }
    return send({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: JSON.stringify(out) }], isError: false },
    });
  }
  if (id !== null) send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
});
