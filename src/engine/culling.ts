export interface ViewportBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function isRectInViewport(
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  viewport: ViewportBounds,
  margin = 32
): boolean {
  return (
    rx + rw >= viewport.left - margin &&
    rx <= viewport.right + margin &&
    ry + rh >= viewport.top - margin &&
    ry <= viewport.bottom + margin
  );
}
