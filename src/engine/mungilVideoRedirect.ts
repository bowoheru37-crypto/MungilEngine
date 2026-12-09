/**
 * Validate redirects returned by the Google video-file download endpoint.
 *
 * The first provider request carries the server API key. Redirect targets must
 * remain on HTTPS Google media/API domains; callers must not forward provider
 * credentials to a different origin.
 */
const TRUSTED_GOOGLE_MEDIA_DOMAINS = [
  'googleapis.com',
  'googleusercontent.com',
  'googlevideo.com',
] as const;

export function resolveTrustedMungilVideoRedirect(
  location: string | null | undefined,
  currentUrl: string,
): URL | null {
  if (typeof location !== 'string' || location.length === 0 || location.length > 4_096) return null;

  let target: URL;
  try {
    target = new URL(location, currentUrl);
  } catch {
    return null;
  }

  const hostname = target.hostname.toLowerCase();
  const trustedHost = TRUSTED_GOOGLE_MEDIA_DOMAINS.some(
    (domain) => hostname === domain || hostname.endsWith('.' + domain),
  );
  if (
    target.protocol !== 'https:' ||
    !trustedHost ||
    target.username !== '' ||
    target.password !== '' ||
    (target.port !== '' && target.port !== '443')
  ) return null;

  target.hash = '';
  return target;
}
