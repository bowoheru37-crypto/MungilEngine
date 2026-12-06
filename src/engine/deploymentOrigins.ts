/**
 * Build an exact Origin allow-list from trusted deployment configuration.
 *
 * Never derive browser trust from the incoming Host or forwarded-host headers:
 * those values can be attacker-controlled in DNS-rebinding scenarios.
 */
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
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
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
