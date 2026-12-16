import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Local-only HTTPS Upstash fixture. It does not emulate Redis atomicity. */
export async function startMockUpstashRestServer(token) {
  if (typeof token !== 'string' || Buffer.byteLength(token, 'utf8') < 16) throw new TypeError('Mock Upstash token must be at least 16 bytes.');
  const dir = mkdtempSync(path.join(tmpdir(), 'mungil-mock-upstash-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  try {
    execFileSync('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-subj','/CN=127.0.0.1','-days','1','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost'], { stdio: 'ignore' });
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(`Could not create local HTTPS fixture certificate: ${error instanceof Error ? error.message : 'openssl failed'}`);
  }
  const server = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (req, res) => {
    if (req.method !== 'POST') { res.writeHead(405); res.end(); return; }
    if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401); res.end(); return; }
    let raw = '';
    for await (const chunk of req) {
      raw += chunk.toString();
      if (Buffer.byteLength(raw, 'utf8') > 64 * 1024) { res.writeHead(413); res.end(); return; }
    }
    let command;
    try { command = JSON.parse(raw); } catch { res.writeHead(400); res.end(); return; }
    let result;
    if (Array.isArray(command) && command[0] === 'PING') result = 'PONG';
    else if (Array.isArray(command) && command[0] === 'EVAL') {
      const windowMs = Number(command[4]);
      result = [1, Number.isSafeInteger(windowMs) && windowMs >= 0 ? windowMs : 60_000];
    } else { res.writeHead(400); res.end(); return; }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ result }));
  });
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Mock Upstash server did not bind to TCP port.');
    return {
      url: `https://127.0.0.1:${address.port}`,
      caFile: cert,
      close: () => new Promise((resolve, reject) => server.close((error) => { rmSync(dir, { recursive: true, force: true }); error ? reject(error) : resolve(); })),
    };
  } catch (error) {
    server.close(); rmSync(dir, { recursive: true, force: true }); throw error;
  }
}
