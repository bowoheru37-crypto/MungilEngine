export interface ViewportBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function isValidViewportBounds(viewport: ViewportBounds | null | undefined): viewport is ViewportBounds {
  return Boolean(
    viewport &&
    Number.isFinite(viewport.left) &&
    Number.isFinite(viewport.right) &&
    Number.isFinite(viewport.top) &&
    Number.isFinite(viewport.bottom) &&
    viewport.left <= viewport.right &&
    viewport.top <= viewport.bottom
  );
}

export function isRectInViewportCoords(
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  left: number,
  right: number,
  top: number,
  bottom: number,
  margin = 32
): boolean {
  if (
    !Number.isFinite(rx) ||
    !Number.isFinite(ry) ||
    !Number.isFinite(rw) ||
    !Number.isFinite(rh) ||
    !Number.isFinite(left) ||
    !Number.isFinite(right) ||
    !Number.isFinite(top) ||
    !Number.isFinite(bottom) ||
    !Number.isFinite(margin) ||
    rw < 0 ||
    rh < 0 ||
    left > right ||
    top > bottom
  ) {
    return false;
  }
  return (
    rx + rw >= left - margin &&
    rx <= right + margin &&
    ry + rh >= top - margin &&
    ry <= bottom + margin
  );
}

export function isRectInViewport(
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  viewport: ViewportBounds,
  margin = 32
): boolean {
  if (!isValidViewportBounds(viewport)) return false;
  return isRectInViewportCoords(
    rx,
    ry,
    rw,
    rh,
    viewport.left,
    viewport.right,
    viewport.top,
    viewport.bottom,
    margin
  );
}

export function isCircleInViewportCoords(
  cx: number,
  cy: number,
  radius: number,
  left: number,
  right: number,
  top: number,
  bottom: number,
  margin = 32
): boolean {
  if (
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    !Number.isFinite(radius) ||
    !Number.isFinite(left) ||
    !Number.isFinite(right) ||
    !Number.isFinite(top) ||
    !Number.isFinite(bottom) ||
    !Number.isFinite(margin) ||
    radius < 0 ||
    left > right ||
    top > bottom
  ) {
    return false;
  }
  const extent = radius + margin;
  return (
    cx + extent >= left &&
    cx - extent <= right &&
    cy + extent >= top &&
    cy - extent <= bottom
  );
}

export function isCircleInViewport(
  cx: number,
  cy: number,
  radius: number,
  viewport: ViewportBounds,
  margin = 32
): boolean {
  if (!isValidViewportBounds(viewport)) return false;
  return isCircleInViewportCoords(
    cx,
    cy,
    radius,
    viewport.left,
    viewport.right,
    viewport.top,
    viewport.bottom,
    margin
  );
}

export function isPointInViewportCoords(
  px: number,
  py: number,
  left: number,
  right: number,
  top: number,
  bottom: number,
  margin = 32
): boolean {
  if (
    !Number.isFinite(px) ||
    !Number.isFinite(py) ||
    !Number.isFinite(left) ||
    !Number.isFinite(right) ||
    !Number.isFinite(top) ||
    !Number.isFinite(bottom) ||
    !Number.isFinite(margin) ||
    left > right ||
    top > bottom
  ) {
    return false;
  }
  return (
    px >= left - margin &&
    px <= right + margin &&
    py >= top - margin &&
    py <= bottom + margin
  );
}

export function isPointInViewport(
  px: number,
  py: number,
  viewport: ViewportBounds,
  margin = 32
): boolean {
  if (!isValidViewportBounds(viewport)) return false;
  return isPointInViewportCoords(
    px,
    py,
    viewport.left,
    viewport.right,
    viewport.top,
    viewport.bottom,
    margin
  );
}

