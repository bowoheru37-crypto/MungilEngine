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
