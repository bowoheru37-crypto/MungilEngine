/**
 * Shared safe DOM export/download helpers (browser-guarded).
 */
export function triggerBlobDownload(
  filename: string,
  data: BlobPart,
  mime: string,
  revokeDelayMs = 1500
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (typeof window !== 'undefined') {
    window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
  } else {
    setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
  }
}
