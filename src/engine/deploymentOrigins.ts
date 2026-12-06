/**
 * Build an exact Origin allow-list from trusted deployment configuration.
 *
 * Never derive browser trust from the incoming Host or forwarded-host headers:
 * those values can be attacker-controlled in DNS-rebinding scenarios.
 */
function isLocalHttpHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true;
  const octets = host.split('.').map(Number);
  if (octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
    return octets[0] === 10 || octets[0] === 127 ||
      (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
      (octets[0] === 192 && octets[1] === 168);
  }
  return host.startsWith('fc') || host.startsWith('fd');
}

export function buildDeploymentOriginAllowList(candidates: readonly (string | undefined)[]): string {
  const origins = new Set<string>();
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (!value) continue;

    const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(value);
    const absolute = hasScheme ? value : `https://${value}`;
    try {
      const parsed = new URL(absolute);
      if (
        (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocalHttpHost(parsed.hostname))) &&
        parsed.username === '' &&
        parsed.password === '' &&
        !parsed.hostname.includes('*') &&
        parsed.hostname.toLowerCase() !== 'null' &&
        parsed.pathname === '/' &&
        parsed.search === '' &&
        parsed.hash === ''
      ) {
        origins.add(parsed.origin);
      }
    } catch {
      // Invalid deployment configuration is ignored; it never broadens the allow-list.
    }
  }
  return [...origins].join(',');
}
