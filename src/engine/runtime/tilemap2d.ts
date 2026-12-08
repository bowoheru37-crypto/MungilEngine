/**
 * Bounded Canvas2D tilemap renderer with visible-cell culling and parallax layers.
 * Tile ID 0 is empty; positive IDs are 1-based atlas cells in row-major order.
 */

export interface TileLayer2D {
  id: string;
  tiles: readonly number[];
  visible?: boolean;
  opacity?: number;
  offsetX?: number;
  offsetY?: number;
  parallaxX?: number;
  parallaxY?: number;
}

export interface Tilemap2D {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  atlasColumns: number;
  atlasRows: number;
  layers: readonly TileLayer2D[];
}

export interface TilemapRenderOptions2D {
  viewportWidth: number;
  viewportHeight: number;
  cameraX?: number;
  cameraY?: number;
  zoom?: number;
  maxCells?: number;
}

export interface TilemapRenderMetrics2D {
  drawCalls: number;
  renderedTiles: number;
  skippedTiles: number;
  visibleCells: number;
}

const finite = (n: number | undefined, fallback: number): number =>
  Number.isFinite(n) ? n as number : fallback;

function validMap(map: Tilemap2D, maxCells: number): boolean {
  return Number.isSafeInteger(map.width) && Number.isSafeInteger(map.height) &&
    map.width > 0 && map.height > 0 && map.width * map.height <= maxCells &&
    Number.isSafeInteger(map.tileWidth) && Number.isSafeInteger(map.tileHeight) &&
    map.tileWidth > 0 && map.tileHeight > 0 &&
    Number.isSafeInteger(map.atlasColumns) && Number.isSafeInteger(map.atlasRows) &&
    map.atlasColumns > 0 && map.atlasRows > 0 && Array.isArray(map.layers);
}

/**
 * Draws only cells intersecting the viewport. The caller owns image loading and
 * asset provenance; this function accepts an already-validated CanvasImageSource.
 */
export function renderTilemap2D(
  ctx: CanvasRenderingContext2D,
  map: Tilemap2D,
  atlas: CanvasImageSource,
  options: TilemapRenderOptions2D
): TilemapRenderMetrics2D {
  const empty = { drawCalls: 0, renderedTiles: 0, skippedTiles: 0, visibleCells: 0 };
  const maxCells = Number.isSafeInteger(options.maxCells) && (options.maxCells as number) > 0
    ? Math.min(options.maxCells as number, 1_000_000) : 1_000_000;
  if (!validMap(map, maxCells)) return empty;

  const viewportWidth = Math.max(1, finite(options.viewportWidth, 1));
  const viewportHeight = Math.max(1, finite(options.viewportHeight, 1));
  const zoom = Math.max(0.05, Math.min(8, finite(options.zoom, 1)));
  const cameraX = finite(options.cameraX, 0);
  const cameraY = finite(options.cameraY, 0);
  const atlasTileCount = map.atlasColumns * map.atlasRows;
  let drawCalls = 0;
  let renderedTiles = 0;
  let skippedTiles = 0;
  let visibleCells = 0;

  for (const layer of map.layers) {
    if (!layer || layer.visible === false || !Array.isArray(layer.tiles) ||
        layer.tiles.length !== map.width * map.height) continue;
    const parallaxX = finite(layer.parallaxX, 1);
    const parallaxY = finite(layer.parallaxY, 1);
    const offsetX = finite(layer.offsetX, 0);
    const offsetY = finite(layer.offsetY, 0);
    const worldLeft = cameraX * parallaxX - offsetX;
    const worldTop = cameraY * parallaxY - offsetY;
    const startCol = Math.max(0, Math.floor(worldLeft / map.tileWidth));
    const startRow = Math.max(0, Math.floor(worldTop / map.tileHeight));
    const endCol = Math.min(map.width, Math.ceil((worldLeft + viewportWidth / zoom) / map.tileWidth));
    const endRow = Math.min(map.height, Math.ceil((worldTop + viewportHeight / zoom) / map.tileHeight));
    if (endCol <= startCol || endRow <= startRow) continue;

    const opacity = Math.max(0, Math.min(1, finite(layer.opacity, 1)));
    ctx.save();
    ctx.globalAlpha = opacity;
    for (let row = startRow; row < endRow; row++) {
      for (let col = startCol; col < endCol; col++) {
        visibleCells += 1;
        const tileId = layer.tiles[row * map.width + col]!;
        if (!Number.isSafeInteger(tileId) || tileId < 0 || tileId > atlasTileCount) {
          skippedTiles += 1;
          continue;
        }
        if (tileId === 0) continue;
        const atlasIndex = tileId - 1;
        const sx = (atlasIndex % map.atlasColumns) * map.tileWidth;
        const sy = Math.floor(atlasIndex / map.atlasColumns) * map.tileHeight;
        const dx = (col * map.tileWidth + offsetX - cameraX * parallaxX) * zoom;
        const dy = (row * map.tileHeight + offsetY - cameraY * parallaxY) * zoom;
        try {
          ctx.drawImage(atlas, sx, sy, map.tileWidth, map.tileHeight,
            dx, dy, map.tileWidth * zoom, map.tileHeight * zoom);
          drawCalls += 1;
          renderedTiles += 1;
        } catch {
          skippedTiles += 1;
        }
      }
    }
    ctx.restore();
  }

  return { drawCalls, renderedTiles, skippedTiles, visibleCells };
}
