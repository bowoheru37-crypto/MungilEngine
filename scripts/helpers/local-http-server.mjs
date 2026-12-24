import net from 'node:net';

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

export async function waitForReady(
  baseUrl,
  child,
  getLogs,
  timeoutMs = 15_000,
  exitMessage = 'Server exited early',
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) {
      throw new Error(`${exitMessage} (${child.exitCode}).\n${getLogs()}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health/ready`, { cache: 'no-store' });
      if (response.status === 200) return;
    } catch {
      // The server is still booting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health/ready.\n${getLogs()}`);
}
