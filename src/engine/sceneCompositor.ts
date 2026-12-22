import * as THREE from "three";
import { preflightGltf } from "./gltfPreflight.ts";
import { ensureGlbBinaryFileReaderSupport } from "./gltfExportSupport.ts";
import {
  buildConstructiveDrawingPlan,
  type ConstructiveDrawingPlan,
} from "./constructiveDrawing.ts";
import {
  computeBytesSha256Hex,
  inspectGenerationArtifactStructureSync,
} from "./generationContracts.ts";
import { encodeRgbaToCrispDataUrl } from "./imageForge.ts";
import {
  createProceduralPbrSurfaceMaps,
  type ProceduralSurfaceProfile,
} from "./proceduralSurfaceMaterials.ts";
import {
  renderProceduralScene,
  type ProceduralSceneSpec,
  type ProceduralStyleProfile,
} from "./artStyleFilter.ts";
import { updateCamera2D, type Camera2DState } from "./runtime/camera2d.ts";
import type { TileLayer2D, Tilemap2D } from "./runtime/tilemap2d.ts";

export type SceneObjectKind =
  | "tree"
  | "building"
  | "rock"
  | "lantern"
  | "platform"
  | "crystal"
  | "waterfall";
export type SceneLayerKind =
  | "sky"
  | "far-background"
  | "midground"
  | "play-space"
  | "foreground"
  | "atmosphere";
export interface SceneObjectPlan {
  readonly id: string;
  readonly kind: SceneObjectKind;
  readonly layer: SceneLayerKind;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly seed: number;
  readonly construction: ConstructiveDrawingPlan;
  readonly material: ProceduralSurfaceProfile;
}
export interface SceneCompositionOptions {
  readonly prompt: string;
  readonly seed: number;
  readonly width?: number;
  readonly height?: number;
  readonly artStyle?:
    | "pixel_art"
    | "retro_8bit"
    | "anime_cel"
    | "clay_pastel"
    | "cyberpunk_neon"
    | "dark_gothic"
    | "flat_vector"
    | "watercolor_hand"
    | "isometric_tactical"
    | "lowpoly_3d"
    | "semi_realistic_pbr"
    | "retro_raycast";
  readonly tileSize?: number;
}
export interface SceneComposition {
  readonly schemaVersion: 1;
  readonly prompt: string;
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  readonly objects: readonly SceneObjectPlan[];
  readonly layers: readonly SceneLayerKind[];
  readonly tilemap: Tilemap2D;
  readonly tileAtlasRgba: Uint8ClampedArray;
  readonly tileAtlasWidth: number;
  readonly tileAtlasHeight: number;
  readonly camera: Camera2DState;
  readonly cameraBounds: Readonly<{
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }>;
  readonly materialProfiles: readonly ProceduralSurfaceProfile[];
  readonly constructionMethods: readonly string[];
  readonly warnings: readonly string[];
}
export interface SceneGlbArtifact {
  readonly format: "glb";
  readonly bytes: Uint8Array;
  readonly byteLength: number;
  readonly sha256: string;
  readonly meshCount: number;
  readonly materialCount: number;
  readonly verificationStatus: "artifact-validated";
}
export interface SceneArtifact {
  readonly format: "png" | "svg";
  readonly bytes: Uint8Array;
  readonly byteLength: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly verificationStatus: "artifact-validated";
}
const MAX_SCENE_PIXELS = 589_824;
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
const hash = (seed: number, n: number) => {
  let x = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 0x1_0000_0000;
};
function styleProfile(
  style: SceneCompositionOptions["artStyle"],
): ProceduralStyleProfile {
  if (
    style === "pixel_art" ||
    style === "retro_8bit" ||
    style === "retro_raycast"
  )
    return "pixel";
  if (style === "watercolor_hand") return "watercolor";
  if (style === "flat_vector") return "vector";
  if (style === "semi_realistic_pbr" || style === "lowpoly_3d")
    return "realistic-nature";
  return "painterly";
}
function sceneSubject(prompt: string): ProceduralSceneSpec["subject"] {
  if (/beach|coast|ocean|shore|pantai|laut/i.test(prompt)) return "beach";
  if (/forest|jungle|woods|hutan|rimba/i.test(prompt)) return "forest";
  if (/mountain|highland|volcano|gunung|pegunungan/i.test(prompt))
    return "mountain";
  if (/abstract|dreamscape|surreal/i.test(prompt)) return "abstract";
  return "landscape";
}
function inferSceneArtStyle(
  prompt: string,
): SceneCompositionOptions["artStyle"] | undefined {
  if (/watercolor|watercolour|wash/i.test(prompt)) return "watercolor_hand";
  if (/pixel art|pixel-art|8.?bit|16.?bit/i.test(prompt)) return "pixel_art";
  if (/flat vector|vector art|cel.?shad|anime|manga/i.test(prompt))
    return "anime_cel";
  if (/cyberpunk|neon noir/i.test(prompt)) return "cyberpunk_neon";
  if (/photoreal|photographic|realistic|pbr|cinematic realism/i.test(prompt))
    return "semi_realistic_pbr";
  if (/low.?poly/i.test(prompt)) return "lowpoly_3d";
  return undefined;
}
function sceneMood(prompt: string): NonNullable<ProceduralSceneSpec["mood"]> {
  if (/sunset|sunrise|warm|golden|hangat/i.test(prompt)) return "warm";
  if (/night|moon|ice|frost|cold|blue|malam|dingin/i.test(prompt))
    return "cool";
  if (/dark|storm|dramatic|gothic|gelap|badai/i.test(prompt)) return "dramatic";
  return "neutral";
}
function blendPixel(
  out: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  color: readonly [number, number, number],
  alpha = 1,
): void {
  if (x < 0 || y < 0 || x >= width) return;
  const i = (y * width + x) * 4,
    a = clamp(alpha, 0, 1);
  out[i] = Math.round(out[i]! * (1 - a) + color[0] * a);
  out[i + 1] = Math.round(out[i + 1]! * (1 - a) + color[1] * a);
  out[i + 2] = Math.round(out[i + 2]! * (1 - a) + color[2] * a);
  out[i + 3] = 255;
}
function rect(
  out: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: readonly [number, number, number],
  alpha = 1,
): void {
  for (
    let py = clamp(Math.floor(y), 0, height);
    py < clamp(Math.ceil(y + h), 0, height);
    py++
  )
    for (
      let px = clamp(Math.floor(x), 0, width);
      px < clamp(Math.ceil(x + w), 0, width);
      px++
    )
      blendPixel(out, width, px, py, color, alpha);
}
function ellipse(
  out: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: readonly [number, number, number],
  alpha = 1,
): void {
  for (
    let y = clamp(Math.floor(cy - ry), 0, height);
    y < clamp(Math.ceil(cy + ry), 0, height);
    y++
  )
    for (
      let x = clamp(Math.floor(cx - rx), 0, width);
      x < clamp(Math.ceil(cx + rx), 0, width);
      x++
    ) {
      const dx = (x - cx) / Math.max(1, rx),
        dy = (y - cy) / Math.max(1, ry);
      if (dx * dx + dy * dy <= 1) blendPixel(out, width, x, y, color, alpha);
    }
}
function triangle(
  out: Uint8ClampedArray,
  width: number,
  height: number,
  a: readonly [number, number],
  b: readonly [number, number],
  c: readonly [number, number],
  color: readonly [number, number, number],
): void {
  const edge = (
    p: readonly [number, number],
    q: readonly [number, number],
    x: number,
    y: number,
  ) => (x - p[0]) * (q[1] - p[1]) - (y - p[1]) * (q[0] - p[0]);
  for (
    let y = clamp(Math.floor(Math.min(a[1], b[1], c[1])), 0, height);
    y < clamp(Math.ceil(Math.max(a[1], b[1], c[1])), 0, height);
    y++
  )
    for (
      let x = clamp(Math.floor(Math.min(a[0], b[0], c[0])), 0, width);
      x < clamp(Math.ceil(Math.max(a[0], b[0], c[0])), 0, width);
      x++
    ) {
      const p = edge(a, b, x, y),
        q = edge(b, c, x, y),
        r = edge(c, a, x, y);
      if ((p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0))
        blendPixel(out, width, x, y, color);
    }
}
function drawObject(
  out: Uint8ClampedArray,
  width: number,
  height: number,
  object: SceneObjectPlan,
): void {
  const x = object.x * width,
    y = object.y * height,
    s = object.scale * Math.min(width, height);
  if (object.kind === "tree") {
    rect(
      out,
      width,
      height,
      x - s * 0.045,
      y - s * 0.08,
      s * 0.09,
      s * 0.3,
      [88, 62, 43],
    );
    ellipse(
      out,
      width,
      height,
      x,
      y - s * 0.1,
      s * 0.2,
      s * 0.22,
      [39, 105, 67],
    );
    ellipse(
      out,
      width,
      height,
      x - s * 0.13,
      y + s * 0.02,
      s * 0.14,
      s * 0.17,
      [30, 86, 57],
    );
    ellipse(
      out,
      width,
      height,
      x + s * 0.13,
      y + s * 0.02,
      s * 0.14,
      s * 0.17,
      [52, 126, 72],
    );
  } else if (object.kind === "building") {
    rect(
      out,
      width,
      height,
      x - s * 0.2,
      y - s * 0.24,
      s * 0.4,
      s * 0.48,
      [112, 103, 99],
    );
    triangle(
      out,
      width,
      height,
      [x - s * 0.25, y - s * 0.24],
      [x, y - s * 0.46],
      [x + s * 0.25, y - s * 0.24],
      [72, 59, 68],
    );
    rect(
      out,
      width,
      height,
      x - s * 0.035,
      y + s * 0.02,
      s * 0.07,
      s * 0.22,
      [42, 47, 60],
    );
    rect(
      out,
      width,
      height,
      x - s * 0.14,
      y - s * 0.12,
      s * 0.07,
      s * 0.08,
      [179, 212, 221],
    );
    rect(
      out,
      width,
      height,
      x + s * 0.07,
      y - s * 0.12,
      s * 0.07,
      s * 0.08,
      [179, 212, 221],
    );
  } else if (object.kind === "rock") {
    triangle(
      out,
      width,
      height,
      [x - s * 0.18, y + s * 0.12],
      [x - s * 0.08, y - s * 0.18],
      [x + s * 0.12, y - s * 0.1],
      [104, 112, 120],
    );
    triangle(
      out,
      width,
      height,
      [x - s * 0.18, y + s * 0.12],
      [x + s * 0.12, y - s * 0.1],
      [x + s * 0.2, y + s * 0.12],
      [76, 83, 93],
    );
  } else if (object.kind === "lantern") {
    rect(
      out,
      width,
      height,
      x - s * 0.025,
      y - s * 0.3,
      s * 0.05,
      s * 0.3,
      [61, 57, 55],
    );
    rect(
      out,
      width,
      height,
      x - s * 0.11,
      y - s * 0.2,
      s * 0.22,
      s * 0.18,
      [255, 194, 93],
    );
    ellipse(
      out,
      width,
      height,
      x,
      y - s * 0.11,
      s * 0.16,
      s * 0.16,
      [255, 187, 74],
      0.16,
    );
  } else if (object.kind === "platform") {
    rect(
      out,
      width,
      height,
      x - s * 0.25,
      y - s * 0.06,
      s * 0.5,
      s * 0.12,
      [88, 103, 112],
    );
    rect(
      out,
      width,
      height,
      x - s * 0.25,
      y - s * 0.1,
      s * 0.5,
      s * 0.04,
      [153, 169, 163],
    );
  } else if (object.kind === "crystal") {
    triangle(
      out,
      width,
      height,
      [x, y - s * 0.32],
      [x - s * 0.13, y + s * 0.12],
      [x + s * 0.14, y + s * 0.12],
      [79, 207, 226],
    );
    triangle(
      out,
      width,
      height,
      [x, y - s * 0.32],
      [x + s * 0.14, y + s * 0.12],
      [x + s * 0.06, y - s * 0.02],
      [151, 244, 246],
    );
  } else {
    rect(
      out,
      width,
      height,
      x - s * 0.08,
      y - s * 0.42,
      s * 0.16,
      s * 0.42,
      [77, 166, 208],
      0.78,
    );
    for (let i = 0; i < 4; i++)
      ellipse(
        out,
        width,
        height,
        x + (i - 1.5) * s * 0.08,
        y - s * 0.18,
        s * 0.09,
        s * 0.2,
        [130, 213, 236],
        0.35,
      );
  }
}
function makeTilemap(
  width: number,
  height: number,
  tileSize: number,
  seed: number,
): Tilemap2D {
  const cols = Math.ceil(width / tileSize),
    rows = Math.ceil(height / tileSize);
  const solid = new Array<number>(cols * rows).fill(0),
    decor = new Array<number>(cols * rows).fill(0),
    hazard = new Array<number>(cols * rows).fill(0);
  const floorRow = Math.max(1, rows - 4);
  for (let col = 0; col < cols; col++) {
    const row = clamp(
      floorRow + Math.floor(hash(seed, col) * 3) - 1,
      1,
      rows - 2,
    );
    for (let y = row; y < rows; y++) solid[y * cols + col] = y === row ? 1 : 2;
    if (col > 2 && col < cols - 3 && hash(seed ^ 0xabc, col) > 0.93)
      decor[(row - 1) * cols + col] = 5;
    if (col > 4 && col < cols - 4 && hash(seed ^ 0xdef, col) > 0.975)
      hazard[(rows - 2) * cols + col] = 6;
  }
  const layers: TileLayer2D[] = [
    {
      id: "scene-ground",
      tiles: solid,
      visible: true,
      opacity: 1,
      collidable: true,
    },
    {
      id: "scene-decoration",
      tiles: decor,
      visible: true,
      opacity: 0.9,
      collidable: false,
      parallaxX: 0.9,
      parallaxY: 1,
    },
    {
      id: "scene-hazards",
      tiles: hazard,
      visible: true,
      opacity: 1,
      collidable: false,
      hazard: true,
    },
  ];
  return {
    width: cols,
    height: rows,
    tileWidth: tileSize,
    tileHeight: tileSize,
    atlasColumns: 4,
    atlasRows: 2,
    layers,
  };
}
function makeTileAtlas(tileSize: number): Uint8ClampedArray {
  const width = tileSize * 4,
    height = tileSize * 2,
    out = new Uint8ClampedArray(width * height * 4);
  const colors: readonly (readonly [number, number, number])[] = [
    [75, 101, 83],
    [91, 88, 83],
    [48, 74, 66],
    [112, 119, 126],
    [65, 137, 95],
    [235, 113, 59],
    [230, 71, 84],
    [68, 180, 206],
  ];
  for (let tile = 0; tile < 8; tile++) {
    const ox = (tile % 4) * tileSize,
      oy = Math.floor(tile / 4) * tileSize,
      color = colors[tile]!;
    for (let y = 0; y < tileSize; y++)
      for (let x = 0; x < tileSize; x++) {
        const noise = (hash(tile * 1009 + x, y) - 0.5) * 20,
          edge = y < 3 ? 1.14 : 1,
          i = ((oy + y) * width + ox + x) * 4;
        out[i] = clamp(color[0] * edge + noise, 0, 255);
        out[i + 1] = clamp(color[1] * edge + noise, 0, 255);
        out[i + 2] = clamp(color[2] * edge + noise, 0, 255);
        out[i + 3] = 255;
      }
  }
  return out;
}
function buildObjects(prompt: string, seed: number): SceneObjectPlan[] {
  const lower = prompt.toLowerCase(),
    kinds: SceneObjectKind[] = [];
  if (
    /castle|temple|village|city|ruin|building|house|tower|fortress|kota|desa|candi|kastil/i.test(
      lower,
    )
  )
    kinds.push("building", "building");
  if (/forest|jungle|woods|hutan|rimba|tree|trees/i.test(lower))
    kinds.push("tree", "tree", "tree", "tree");
  else kinds.push("rock", "rock");
  if (/waterfall|river|lake|water|stream|air terjun|sungai|danau/i.test(lower))
    kinds.push("waterfall");
  if (/crystal|magic|arcane|fantasy|kristal|sihir/i.test(lower))
    kinds.push("crystal");
  if (/lantern|village|temple|sanctum|night|lampu|lentera/i.test(lower))
    kinds.push("lantern", "lantern");
  kinds.push("platform");
  const prompts: Record<SceneObjectKind, string> = {
    tree: "botanical tree trunk branching canopy foliage negative space",
    building:
      "architectural environment building facade roof doorway windows structural massing",
    rock: "natural boulder rock formation planar facets",
    lantern: "functional metal lantern emissive glass frame",
    platform: "gameplay platform stone ledge ground contact",
    crystal: "fantasy crystal cluster translucent faceted geometry",
    waterfall: "waterfall flowing water vertical translucent stream",
  };
  return kinds.slice(0, 48).map((kind, index) => {
    const x = 0.12 + hash(seed, index * 7 + 1) * 0.76,
      y =
        kind === "building"
          ? 0.63
          : kind === "tree"
            ? 0.7
            : kind === "platform"
              ? 0.78
              : 0.76;
    const construction = buildConstructiveDrawingPlan(
      prompts[kind],
      (seed + index * 7919) >>> 0,
    );
    const material: ProceduralSurfaceProfile =
      kind === "lantern" || kind === "crystal"
        ? "metal"
        : kind === "waterfall"
          ? "neutral"
          : kind === "tree"
            ? "stone"
            : "stone";
    const layer: SceneLayerKind =
      kind === "tree" || kind === "building"
        ? "midground"
        : kind === "lantern" || kind === "crystal"
          ? "foreground"
          : "play-space";
    return {
      id: "scene-" + kind + "-" + (index + 1),
      kind,
      layer,
      x,
      y,
      scale: 0.12 + hash(seed ^ 0x77, index) * 0.12,
      seed: (seed + index * 7919) >>> 0,
      construction,
      material,
    };
  });
}
export function composeProceduralScene(
  input: SceneCompositionOptions,
): SceneComposition {
  if (
    !input ||
    typeof input.prompt !== "string" ||
    input.prompt.trim().length === 0 ||
    input.prompt.length > 16_384
  )
    throw new TypeError("SCENE_PROMPT_INVALID");
  if (
    !Number.isSafeInteger(input.seed) ||
    input.seed < 0 ||
    input.seed > 0xffffffff
  )
    throw new RangeError("SCENE_SEED_INVALID");
  const width = input.width ?? 640,
    height = input.height ?? 360,
    tileSize = input.tileSize ?? 32;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 64 ||
    height < 64 ||
    width > 768 ||
    height > 768 ||
    width * height > MAX_SCENE_PIXELS
  )
    throw new RangeError("SCENE_DIMENSIONS_OUT_OF_RANGE");
  if (!Number.isSafeInteger(tileSize) || tileSize < 8 || tileSize > 64)
    throw new RangeError("SCENE_TILE_SIZE_OUT_OF_RANGE");
  const seed = input.seed >>> 0,
    style = styleProfile(input.artStyle ?? inferSceneArtStyle(input.prompt));
  const background = renderProceduralScene({
    width,
    height,
    scene: {
      subject: sceneSubject(input.prompt),
      seed,
      mood: sceneMood(input.prompt),
      horizon: 0.58,
    },
    style,
  });
  const rgba = new Uint8ClampedArray(background.rgba),
    objects = buildObjects(input.prompt, seed);
  const sorted = [...objects].sort(
    (a, b) =>
      (a.layer === "midground" ? 0 : a.layer === "play-space" ? 1 : 2) -
      (b.layer === "midground" ? 0 : b.layer === "play-space" ? 1 : 2),
  );
  for (const object of sorted) drawObject(rgba, width, height, object);
  const tilemap = makeTilemap(width, height, tileSize, seed),
    tileAtlasWidth = tileSize * 4,
    tileAtlasHeight = tileSize * 2;
  const tileAtlasRgba = makeTileAtlas(tileSize);
  const cameraBounds = {
    minX: 0,
    minY: 0,
    maxX: tilemap.width * tileSize,
    maxY: tilemap.height * tileSize,
  };
  const camera = updateCamera2D(
    { x: 0, y: 0, zoom: 1 },
    { x: cameraBounds.maxX / 2, y: cameraBounds.maxY / 2 },
    1 / 60,
    {
      viewportWidth: width,
      viewportHeight: height,
      smoothingSpeed: 0,
      bounds: cameraBounds,
    },
  );
  const constructionMethods = [
    ...new Set(objects.flatMap((object) => object.construction.masterMethods)),
  ];
  return {
    schemaVersion: 1,
    prompt: input.prompt,
    seed,
    width,
    height,
    rgba,
    objects: sorted,
    layers: [
      "sky",
      "far-background",
      "midground",
      "play-space",
      "foreground",
      "atmosphere",
    ],
    tilemap,
    tileAtlasRgba,
    tileAtlasWidth,
    tileAtlasHeight,
    camera,
    cameraBounds,
    materialProfiles: [...new Set(objects.map((object) => object.material))],
    constructionMethods,
    warnings: [
      "Deterministic procedural scene compositor; online model inference is not used.",
      "Material maps are generated on demand by the canonical PBR material factory.",
      "Visual quality must be checked on target devices before production acceptance.",
    ],
  };
}
export function createSceneMaterialMaps(
  composition: SceneComposition,
  size = 128,
): ReturnType<typeof createProceduralPbrSurfaceMaps>[] {
  return composition.materialProfiles.map((profile, index) =>
    createProceduralPbrSurfaceMaps({
      profile,
      seed: (composition.seed + index * 104729) >>> 0,
      size,
    }),
  );
}
export async function compileSceneArtifact(
  composition: SceneComposition,
): Promise<SceneArtifact> {
  const dataUrl = encodeRgbaToCrispDataUrl(
      composition.width,
      composition.height,
      composition.rgba,
      "continuous",
    ),
    comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("SCENE_ENCODER_DATA_URL_INVALID");
  const format = dataUrl.startsWith("data:image/png") ? "png" : "svg",
    encoded = dataUrl.slice(comma + 1);
  const binary =
    typeof Buffer !== "undefined"
      ? Buffer.from(encoded, "base64")
      : Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  const bytes = new Uint8Array(binary),
    sha256 = await computeBytesSha256Hex(bytes);
  if (!sha256) throw new Error("SCENE_ARTIFACT_HASH_UNAVAILABLE");
  const inspection = inspectGenerationArtifactStructureSync(
    format,
    bytes,
    sha256,
  );
  if (!inspection.ok)
    throw new Error("SCENE_ARTIFACT_REJECTED:" + inspection.error);
  return {
    format,
    bytes,
    byteLength: bytes.byteLength,
    sha256,
    width: composition.width,
    height: composition.height,
    verificationStatus: "artifact-validated",
  };
}

function sceneColor(profile: ProceduralSurfaceProfile): number {
  switch (profile) {
    case "skin":
      return 0xd49a78;
    case "cloth":
      return 0x536f9b;
    case "leather":
      return 0x65402d;
    case "metal":
      return 0x9ca8b5;
    case "hair":
      return 0x29232a;
    case "stone":
      return 0x777b83;
    default:
      return 0x78946b;
  }
}

/** Export a semantic 3D environment using the canonical scene plans and GLB preflight. */
export async function compileSceneGlb(
  composition: SceneComposition,
): Promise<SceneGlbArtifact> {
  if (
    !composition ||
    !Array.isArray(composition.objects) ||
    composition.objects.length > 256
  ) {
    throw new TypeError("SCENE_GLB_COMPOSITION_INVALID");
  }
  const root = new THREE.Group();
  root.name = "MungilEnvironment";
  root.userData = {
    schemaVersion: 1,
    seed: composition.seed,
    source: "mungil-procedural-scene",
  };
  const materials = new Map<
    ProceduralSurfaceProfile,
    THREE.MeshStandardMaterial
  >();
  const materialFor = (profile: ProceduralSurfaceProfile) => {
    let material = materials.get(profile);
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color: sceneColor(profile),
        roughness:
          profile === "metal" ? 0.28 : profile === "stone" ? 0.92 : 0.76,
        metalness: profile === "metal" ? 0.82 : 0.02,
      });
      material.name = "Mungil_" + profile;
      material.userData = {
        proceduralProfile: profile,
        seed: composition.seed,
      };
      materials.set(profile, material);
    }
    return material;
  };
  const worldWidth = 24;
  const worldDepth = 14;
  const terrainGeometry = new THREE.PlaneGeometry(
    worldWidth,
    worldDepth,
    48,
    28,
  );
  const positions = terrainGeometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      z = positions.getY(i);
    const wave =
      Math.sin(x * 0.42 + composition.seed * 0.0001) * 0.24 +
      Math.cos(z * 0.58 + composition.seed * 0.0002) * 0.18;
    positions.setZ(i, wave);
  }
  terrainGeometry.rotateX(-Math.PI / 2);
  terrainGeometry.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeometry, materialFor("stone"));
  terrain.name = "Terrain";
  terrain.userData = { semanticKind: "terrain", collisionLayer: "ground" };
  terrain.position.y = -0.25;
  root.add(terrain);

  for (const object of composition.objects) {
    const group = new THREE.Group();
    group.name = object.id;
    group.userData = {
      semanticKind: object.kind,
      depthLayer: object.layer,
      constructionMethods: object.construction.masterMethods,
      materialProfile: object.material,
      seed: object.seed,
    };
    const material = materialFor(object.material);
    const add = (
      geometry: THREE.BufferGeometry,
      name: string,
      y: number,
      scale = 1,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.y = y;
      mesh.scale.setScalar(scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    const scale = Math.max(0.25, Math.min(3.5, object.scale));
    switch (object.kind) {
      case "tree":
        add(new THREE.CylinderGeometry(0.12, 0.2, 1.4, 7), "Trunk", 0.7, scale);
        add(new THREE.ConeGeometry(0.9, 2.4, 7), "Canopy", 2.25, scale);
        break;
      case "building":
        add(new THREE.BoxGeometry(1.8, 1.5, 1.5), "BuildingMass", 0.75, scale);
        add(new THREE.ConeGeometry(1.45, 0.9, 4), "Roof", 1.95, scale);
        break;
      case "rock":
        add(new THREE.DodecahedronGeometry(0.75, 1), "Rock", 0.55, scale);
        break;
      case "lantern":
        add(
          new THREE.BoxGeometry(0.55, 0.75, 0.55),
          "LanternHousing",
          0.65,
          scale,
        );
        add(new THREE.OctahedronGeometry(0.28, 1), "LanternCore", 0.65, scale);
        break;
      case "platform":
        add(
          new THREE.BoxGeometry(2.4, 0.35, 1.5),
          "GameplayPlatform",
          0.2,
          scale,
        );
        break;
      case "crystal":
        add(new THREE.OctahedronGeometry(0.8, 1), "Crystal", 0.9, scale);
        break;
      case "waterfall":
        add(new THREE.PlaneGeometry(1.5, 2.8), "WaterfallSurface", 1.4, scale);
        break;
    }
    const x = (object.x / Math.max(1, composition.width) - 0.5) * worldWidth;
    const z = (object.y / Math.max(1, composition.height) - 0.5) * worldDepth;
    group.position.set(x, 0, z);
    root.add(group);
  }

  ensureGlbBinaryFileReaderSupport();
  try {
    const { GLTFExporter } =
      await import("three/examples/jsm/exporters/GLTFExporter.js");
    const exporter = new GLTFExporter();
    const exported = await exporter.parseAsync(root, {
      binary: true,
      trs: true,
      onlyVisible: true,
    });
    if (!(exported instanceof ArrayBuffer))
      throw new Error("SCENE_GLB_BINARY_REQUIRED");
    const bytes = new Uint8Array(exported);
    const report = preflightGltf(bytes);
    if (!report.ok || report.stats.meshes < 1 || report.stats.materials < 1) {
      throw new Error(
        "SCENE_GLB_PREFLIGHT_FAILED:" +
          (report.issues[0]?.code ?? "EMPTY_SCENE"),
      );
    }
    const sha256 = await computeBytesSha256Hex(bytes);
    if (!sha256) throw new Error("SCENE_GLB_HASH_UNAVAILABLE");
    const inspection = inspectGenerationArtifactStructureSync(
      "glb",
      bytes,
      sha256,
    );
    if (!inspection.ok)
      throw new Error("SCENE_GLB_ARTIFACT_REJECTED:" + inspection.error);
    return {
      format: "glb",
      bytes,
      byteLength: bytes.byteLength,
      sha256,
      meshCount: report.stats.meshes,
      materialCount: report.stats.materials,
      verificationStatus: "artifact-validated",
    };
  } finally {
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    for (const material of materials.values()) material.dispose();
  }
}
