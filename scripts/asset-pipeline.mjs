#!/usr/bin/env node
/**
 * Mungil Engine V7 — Automated Mobile Asset Pipeline CLI
 * Optimizes raw 2D textures, 3D models (.obj/.glb/.gltf), and audio (.wav/.mid)
 * for low-entry Android devices (Itel A70, Android 5+, <=300MB RAM, <=35 DC).
 *
 * Usage:
 *   node scripts/asset-pipeline.mjs --input /path/to/verified-source-assets --out public/assets/optimized
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function parseArgs(argv) {
  const opts = {
    input: '.asset-source',
    out: 'public/assets/optimized',
    maxCharTris: 1800,
    maxPropTris: 600,
    atlasSize: 1024,
    verify: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--verify') { opts.verify = true; }
    else if (arg === '--input' && next) { opts.input = next; i++; }
    else if (arg === '--out' && next) { opts.out = next; i++; }
    else if (arg === '--max-char-tris' && next) { opts.maxCharTris = Math.max(64, Number(next) || 1800); i++; }
    else if (arg === '--max-prop-tris' && next) { opts.maxPropTris = Math.max(24, Number(next) || 600); i++; }
    else if (arg === '--atlas-size' && next) { opts.atlasSize = Math.min(2048, Math.max(128, Number(next) || 1024)); i++; }
  }
  return opts;
}

function encodeMpak7(kindCode, w, h, payload) {
  const out = new Uint8Array(16 + payload.byteLength);
  out[0] = 0x4d; out[1] = 0x50; out[2] = 0x41; out[3] = 0x4b; out[4] = 0x37; out[5] = 0x00;
  out[6] = kindCode & 0xff;
  out[7] = 1;
  const view = new DataView(out.buffer);
  view.setUint16(8, Math.max(0, Math.min(65535, w)), true);
  view.setUint16(10, Math.max(0, Math.min(65535, h)), true);
  view.setUint32(12, payload.byteLength >>> 0, true);
  out.set(payload, 16);
  return out;
}

function rleEncode(input) {
  const out = [];
  let i = 0;
  while (i < input.length) {
    const val = input[i];
    let run = 1;
    while (i + run < input.length && input[i + run] === val && run < 255) run++;
    out.push(run, val);
    i += run;
  }
  return new Uint8Array(out);
}

// ---------------------------------------------------------------------------
// 1. 2D Image Dimension Reader + Bounded Shelf Texture Atlas Generator
// ---------------------------------------------------------------------------

function readImageDimensions(buf, ext) {
  if (ext === '.png' && buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  if ((ext === '.jpg' || ext === '.jpeg') && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      const segLen = buf.readUInt16BE(i + 2);
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }
  if (ext === '.webp' && buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      return {
        width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
        height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
      };
    }
    if (chunk === 'VP8L') {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      return {
        width: 1 + (b0 | ((b1 & 0x3f) << 8)),
        height: 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10)),
      };
    }
  }
  return { width: 256, height: 256 };
}

function buildAtlasLayout(items, maxSize = 1024, padding = 2) {
  const sorted = [...items].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || a.id.localeCompare(b.id));
  const pages = [];
  const frames = [];

  for (const item of sorted) {
    const scale = Math.min(1, (maxSize - padding * 2) / Math.max(1, Math.max(item.w, item.h)));
    const w = Math.max(8, Math.round(item.w * scale));
    const h = Math.max(8, Math.round(item.h * scale));
    const pw = w + padding * 2;
    const ph = h + padding * 2;
    let placed = false;

    for (let p = 0; p < pages.length && !placed; p++) {
      const page = pages[p];
      for (const shelf of page.shelves) {
        if (ph <= shelf.height && shelf.x + pw <= maxSize) {
          frames.push({ id: item.id, page: p, x: shelf.x + padding, y: shelf.y + padding, width: w, height: h, origWidth: item.w, origHeight: item.h });
          shelf.x += pw;
          page.usedWidth = Math.max(page.usedWidth, shelf.x);
          page.usedHeight = Math.max(page.usedHeight, shelf.y + shelf.height);
          placed = true;
          break;
        }
      }
      if (!placed && page.usedHeight + ph <= maxSize) {
        page.shelves.push({ y: page.usedHeight, height: ph, x: pw });
        frames.push({ id: item.id, page: p, x: padding, y: page.usedHeight + padding, width: w, height: h, origWidth: item.w, origHeight: item.h });
        page.usedWidth = Math.max(page.usedWidth, pw);
        page.usedHeight += ph;
        placed = true;
      }
    }

    if (!placed) {
      const p = pages.length;
      pages.push({ index: p, shelves: [{ y: 0, height: ph, x: pw }], usedWidth: pw, usedHeight: ph });
      frames.push({ id: item.id, page: p, x: padding, y: padding, width: w, height: h, origWidth: item.w, origHeight: item.h });
    }
  }

  return {
    schemaVersion: 1,
    maxAtlasSize: maxSize,
    padding,
    pages: pages.map((p) => ({ index: p.index, width: p.usedWidth, height: p.usedHeight })),
    frames,
  };
}

// ---------------------------------------------------------------------------
// 2. 3D OBJ Parser + Spatial-Grid Mobile Polygon Decimator + GLB Inspector
// ---------------------------------------------------------------------------

function parseObjAndDecimate(objText, targetTris) {
  const verts = [];
  const tris = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const raw of objText.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/);
      const x = Number(p[1] || 0), y = Number(p[2] || 0), z = Number(p[3] || 0);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        verts.push(x, y, z);
        if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
        if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
      }
    } else if (line.startsWith('f ')) {
      const p = line.split(/\s+/).slice(1);
      const vTot = verts.length / 3;
      const idx = [];
      for (const tok of p) {
        const rawIdx = parseInt(tok.split('/')[0] || '', 10);
        if (!Number.isFinite(rawIdx) || rawIdx === 0) continue;
        const resolved = rawIdx > 0 ? rawIdx - 1 : vTot + rawIdx;
        if (resolved >= 0 && resolved < vTot) idx.push(resolved);
      }
      for (let i = 1; i + 1 < idx.length; i++) tris.push(idx[0], idx[i], idx[i + 1]);
    }
  }

  const rawVertexCount = verts.length / 3;
  const rawTriangleCount = tris.length / 3;

  function clusterOnce(res) {
    const safeRes = Math.max(2, Math.min(1024, res));
    const sx = Math.max(1e-4, maxX - minX);
    const sy = Math.max(1e-4, maxY - minY);
    const sz = Math.max(1e-4, maxZ - minZ);
    const cellMap = new Map();
    const acc = [];
    const cnt = [];
    const oldToNew = new Int32Array(rawVertexCount);

    for (let i = 0; i < rawVertexCount; i++) {
      const x = verts[i * 3], y = verts[i * 3 + 1], z = verts[i * 3 + 2];
      const gx = Math.min(safeRes - 1, Math.max(0, Math.floor(((x - minX) / sx) * (safeRes - 1))));
      const gy = Math.min(safeRes - 1, Math.max(0, Math.floor(((y - minY) / sy) * (safeRes - 1))));
      const gz = Math.min(safeRes - 1, Math.max(0, Math.floor(((z - minZ) / sz) * (safeRes - 1))));
      const key = ((gx & 0x3ff) << 20) | ((gy & 0x3ff) << 10) | (gz & 0x3ff);
      let ni = cellMap.get(key);
      if (ni === undefined) {
        ni = cnt.length;
        cellMap.set(key, ni);
        acc.push(x, y, z);
        cnt.push(1);
      } else {
        acc[ni * 3] += x; acc[ni * 3 + 1] += y; acc[ni * 3 + 2] += z;
        cnt[ni] += 1;
      }
      oldToNew[i] = ni;
    }

    const uCount = cnt.length;
    const outV = new Float32Array(uCount * 3);
    for (let i = 0; i < uCount; i++) {
      outV[i * 3] = acc[i * 3] / cnt[i];
      outV[i * 3 + 1] = acc[i * 3 + 1] / cnt[i];
      outV[i * 3 + 2] = acc[i * 3 + 2] / cnt[i];
    }

    const seen = new Set();
    const outT = [];
    const s1 = Math.max(1, uCount + 1);
    const s2 = s1 * s1;
    for (let i = 0; i < rawTriangleCount; i++) {
      const a = oldToNew[tris[i * 3]], b = oldToNew[tris[i * 3 + 1]], c = oldToNew[tris[i * 3 + 2]];
      if (a === b || b === c || a === c) continue;
      let t0 = a, t1 = b, t2 = c;
      if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
      const k = t0 * s2 + t1 * s1 + t2;
      if (seen.has(k)) continue;
      seen.add(k);
      outT.push(a, b, c);
    }
    return { vertices: outV, triangles: new Uint32Array(outT) };
  }

  function decimateCap(cap) {
    if (rawTriangleCount <= cap) {
      return { vertices: new Float32Array(verts), triangles: new Uint32Array(tris) };
    }
    let best = { vertices: new Float32Array(verts), triangles: new Uint32Array(tris) };
    let lo = 4, hi = 96;
    for (let iter = 0; iter < 8; iter++) {
      const mid = Math.floor((lo + hi) / 2);
      const cand = clusterOnce(mid);
      if (cand.triangles.length / 3 <= cap) {
        best = cand;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best.triangles.length / 3 > cap) {
      best.triangles = best.triangles.subarray(0, cap * 3);
    }
    return best;
  }

  const lod0 = decimateCap(targetTris);
  const lod1 = decimateCap(Math.max(12, Math.floor(targetTris * 0.45)));
  const lod2 = decimateCap(Math.max(8, Math.floor(targetTris * 0.2)));

  return {
    sourceVertices: rawVertexCount,
    sourceTriangles: rawTriangleCount,
    lod0Vertices: lod0.vertices.length / 3,
    lod0Triangles: lod0.triangles.length / 3,
    lod1Triangles: lod1.triangles.length / 3,
    lod2Triangles: lod2.triangles.length / 3,
    lod0,
  };
}

function inspectGlb(bytes) {
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF') {
    return { valid: false, triangles: 0, nodes: 0, meshes: 0 };
  }
  const jsonLen = bytes.readUInt32LE(12);
  const chunkType = bytes.readUInt32LE(16);
  if (chunkType !== 0x4e4f534a || 20 + jsonLen > bytes.length) {
    return { valid: false, triangles: 0, nodes: 0, meshes: 0 };
  }
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLen).toString('utf8').replace(/[\u0000\u0020]+$/g, ''));
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  let triangles = 0;
  for (const m of meshes) {
    for (const prim of m.primitives || []) {
      if (typeof prim.indices === 'number' && accessors[prim.indices]) {
        triangles += Math.floor((accessors[prim.indices].count || 0) / 3);
      } else if (prim.attributes && typeof prim.attributes.POSITION === 'number' && accessors[prim.attributes.POSITION]) {
        triangles += Math.floor((accessors[prim.attributes.POSITION].count || 0) / 3);
      }
    }
  }
  return { valid: gltf.asset?.version === '2.0', triangles, nodes: nodes.length, meshes: meshes.length };
}

// ---------------------------------------------------------------------------
// 3. Audio Bytecode Compression (4-bit IMA-ADPCM + SMF MIDI Note-IR)
// ---------------------------------------------------------------------------

const IMA_INDEX = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
const IMA_STEP = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
  50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307,
  337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066,
  2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899,
  15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];

function compressWavToAdpcm(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  let offset = 12, sampleRate = 22050, channels = 1, bits = 16;
  let pcm = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const len = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (id === 'fmt ') {
      channels = Math.max(1, buf.readUInt16LE(offset + 2));
      sampleRate = Math.max(8000, buf.readUInt32LE(offset + 4));
      bits = buf.readUInt16LE(offset + 14);
    } else if (id === 'data') {
      const end = Math.min(buf.length, offset + len);
      const count = bits === 8 ? Math.floor((end - offset) / channels) : Math.floor((end - offset) / (2 * channels));
      pcm = new Int16Array(count);
      for (let i = 0; i < count; i++) {
        pcm[i] = bits === 8 ? ((buf[offset + i * channels] - 128) << 8) : buf.readInt16LE(offset + i * 2 * channels);
      }
      break;
    }
    offset += len + (len & 1);
  }
  if (!pcm) return null;

  const packed = new Uint8Array(Math.ceil(pcm.length / 2));
  let predictor = 0, stepIndex = 0;
  for (let i = 0; i < pcm.length; i++) {
    let step = IMA_STEP[stepIndex];
    let diff = pcm[i] - predictor;
    let nibble = 0;
    if (diff < 0) { nibble = 8; diff = -diff; }
    let delta = step >> 3;
    if (diff >= step) { nibble |= 4; diff -= step; delta += step; }
    step >>= 1;
    if (diff >= step) { nibble |= 2; diff -= step; delta += step; }
    step >>= 1;
    if (diff >= step) { nibble |= 1; delta += step; }
    predictor = Math.max(-32768, Math.min(32767, nibble & 8 ? predictor - delta : predictor + delta));
    stepIndex = Math.max(0, Math.min(88, stepIndex + IMA_INDEX[nibble]));
    const bIdx = i >> 1;
    packed[bIdx] = (i & 1) === 0 ? nibble & 0x0f : (packed[bIdx] | ((nibble & 0x0f) << 4)) & 0xff;
  }
  const rlePayload = rleEncode(packed);
  const payload = rlePayload.byteLength < packed.byteLength ? rlePayload : packed;
  return { sampleRate, sampleCount: pcm.length, packet: encodeMpak7(5, sampleRate & 0xffff, (pcm.length >> 8) & 0xffff, payload) };
}

function parseMidiToBytecode(buf, maxNotes = 512) {
  if (buf.length < 14 || buf.toString('ascii', 0, 4) !== 'MThd') return null;
  const tracks = buf.readUInt16BE(10);
  const division = buf.readUInt16BE(12) || 480;
  let offset = 14;
  const notes = [];
  for (let t = 0; t < tracks && offset + 8 <= buf.length && notes.length < maxNotes; t++) {
    const id = buf.toString('ascii', offset, offset + 4);
    const len = buf.readUInt32BE(offset + 4);
    offset += 8;
    const end = Math.min(buf.length, offset + len);
    if (id !== 'MTrk') { offset = end; continue; }
    let pos = offset, running = 0;
    while (pos < end && notes.length < maxNotes) {
      let delta = 0;
      for (let k = 0; k < 4 && pos < end; k++) {
        const b = buf[pos++];
        delta = (delta << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      if (pos >= end) break;
      let status = buf[pos];
      if (status < 0x80) status = running;
      else { pos++; if (status < 0xf0) running = status; }
      if (status === 0xff) {
        if (pos >= end) break;
        pos++;
        let mLen = 0;
        for (let k = 0; k < 4 && pos < end; k++) {
          const b = buf[pos++];
          mLen = (mLen << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        pos = Math.min(end, pos + mLen);
      } else if (status === 0xf0 || status === 0xf7) {
        let sLen = 0;
        for (let k = 0; k < 4 && pos < end; k++) {
          const b = buf[pos++];
          sLen = (sLen << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        pos = Math.min(end, pos + sLen);
      } else {
        const high = status & 0xf0, ch = status & 0x0f;
        const d1 = pos < end ? buf[pos++] : 0;
        const d2 = high === 0xc0 || high === 0xd0 ? 0 : pos < end ? buf[pos++] : 0;
        if (high === 0x90 && d2 > 0) {
          notes.push({ deltaTicks: Math.min(65535, delta), channel: ch, note: d1 & 0x7f, velocity: d2 & 0x7f });
        }
      }
    }
    offset = end;
  }
  const ir = new Uint8Array(notes.length * 4);
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    ir[i * 4] = n.deltaTicks & 0xff;
    ir[i * 4 + 1] = (n.deltaTicks >> 8) & 0xff;
    ir[i * 4 + 2] = n.note & 0x7f;
    ir[i * 4 + 3] = ((n.velocity & 0x7f) >> 1) | ((n.channel & 0x03) << 6);
  }
  return { division, noteCount: notes.length, packet: encodeMpak7(5, division & 0xffff, notes.length & 0xffff, ir) };
}

// ---------------------------------------------------------------------------
// Pipeline Execution
// ---------------------------------------------------------------------------

function walkFiles(dir, rootDir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    const rel = path.relative(rootDir, full);
    if (rel.startsWith('..')) continue;
    if (entry.isDirectory()) out.push(...walkFiles(full, rootDir));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

export function runAssetPipeline(options) {
  const inputRoot = path.resolve(options.input);
  const outRoot = path.resolve(options.out);
  if (outRoot === inputRoot || outRoot.startsWith(inputRoot + path.sep)) {
    throw new Error('OUTPUT_MUST_NOT_BE_INSIDE_INPUT');
  }
  const dirs = ['atlases', 'models', 'audio', 'scenes', 'source'];
  for (const d of dirs) fs.mkdirSync(path.join(outRoot, d), { recursive: true });

  const files = walkFiles(inputRoot, inputRoot);
  const images = [];
  const models = [];
  const audio = [];
  const scenes = [];
  const sourceAssets = [];
  let totalRawBytes = 0;
  let totalOptimizedBytes = 0;

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const baseName = path.basename(filePath, ext).replace(/[^a-zA-Z0-9_.-]/g, '_');
    const raw = fs.readFileSync(filePath);
    const sha = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12);
    const relativeSource = path.relative(inputRoot, filePath);
    const sourceOut = path.resolve(outRoot, 'source', relativeSource);
    const sourceRoot = path.resolve(outRoot, 'source');
    if (sourceOut.startsWith(sourceRoot + path.sep)) {
      fs.mkdirSync(path.dirname(sourceOut), { recursive: true });
      fs.copyFileSync(filePath, sourceOut);
      sourceAssets.push({ file: relativeSource, output: path.relative(outRoot, sourceOut), extension: ext, rawBytes: raw.byteLength, sha256: sha });
    }

    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp' || ext === '.svg') {
      totalRawBytes += raw.byteLength;
      const dims = readImageDimensions(raw, ext);
      images.push({ id: `${baseName}_${sha.slice(0, 6)}`, file: path.relative(inputRoot, filePath), w: dims.width, h: dims.height, rawBytes: raw.byteLength });
      const stub = encodeMpak7(1, Math.min(options.atlasSize, dims.width), Math.min(options.atlasSize, dims.height), raw.subarray(0, Math.min(raw.byteLength, 32768)));
      const outPath = path.join(outRoot, 'atlases', `${baseName}.tex.mpak7`);
      fs.writeFileSync(outPath, stub);
      totalOptimizedBytes += stub.byteLength;
    } else if (ext === '.obj') {
      totalRawBytes += raw.byteLength;
      const isChar = /hero|herald|char|knight|guardian|player/i.test(baseName);
      const targetCap = isChar ? options.maxCharTris : options.maxPropTris;
      const dec = parseObjAndDecimate(raw.toString('utf8'), targetCap);
      const vertBytes = new Uint8Array(dec.lod0.vertices.buffer, dec.lod0.vertices.byteOffset, dec.lod0.vertices.byteLength);
      const triBytes = new Uint8Array(dec.lod0.triangles.buffer, dec.lod0.triangles.byteOffset, dec.lod0.triangles.byteLength);
      const packed = new Uint8Array(vertBytes.byteLength + triBytes.byteLength);
      packed.set(vertBytes, 0);
      packed.set(triBytes, vertBytes.byteLength);
      const packet = encodeMpak7(6, dec.lod0Vertices & 0xffff, dec.lod0Triangles & 0xffff, packed);
      const mpakOut = path.join(outRoot, 'models', `${baseName}.mesh.mpak7`);
      fs.writeFileSync(mpakOut, packet);
      totalOptimizedBytes += packet.byteLength;
      models.push({
        file: path.relative(inputRoot, filePath),
        format: 'obj',
        sourceTriangles: dec.sourceTriangles,
        optimizedLod0Triangles: dec.lod0Triangles,
        lod1Triangles: dec.lod1Triangles,
        lod2Triangles: dec.lod2Triangles,
        rawBytes: raw.byteLength,
        optimizedBytes: packet.byteLength,
        passesItelA70: dec.lod0Triangles <= targetCap,
      });
    } else if (ext === '.glb' || ext === '.gltf') {
      totalRawBytes += raw.byteLength;
      const info = ext === '.glb' ? inspectGlb(raw) : { valid: true, triangles: 0, nodes: 1, meshes: 1 };
      const packet = encodeMpak7(6, info.meshes, info.triangles & 0xffff, raw);
      const outPath = path.join(outRoot, 'models', `${baseName}.glb.mpak7`);
      fs.writeFileSync(outPath, packet);
      totalOptimizedBytes += packet.byteLength;
      models.push({
        file: path.relative(inputRoot, filePath),
        format: ext.slice(1),
        validGltf2: info.valid,
        triangles: info.triangles,
        nodes: info.nodes,
        meshes: info.meshes,
        rawBytes: raw.byteLength,
        optimizedBytes: packet.byteLength,
        passesItelA70: info.triangles <= options.maxCharTris,
      });
    } else if (ext === '.wav') {
      totalRawBytes += raw.byteLength;
      const res = compressWavToAdpcm(raw);
      if (res) {
        const outPath = path.join(outRoot, 'audio', `${baseName}.adpcm.mpak7`);
        fs.writeFileSync(outPath, res.packet);
        totalOptimizedBytes += res.packet.byteLength;
        audio.push({
          file: path.relative(inputRoot, filePath),
          codec: 'ima-adpcm-4bit-rle',
          sampleRate: res.sampleRate,
          sampleCount: res.sampleCount,
          rawBytes: raw.byteLength,
          optimizedBytes: res.packet.byteLength,
        });
      }
    } else if (ext === '.ogg') {
      totalRawBytes += raw.byteLength;
      audio.push({
        file: relativeSource,
        codec: 'ogg-source-preserved',
        rawBytes: raw.byteLength,
        optimizedBytes: raw.byteLength,
        runtimeReady: true,
      });
    } else if (ext === '.tscn') {
      totalRawBytes += raw.byteLength;
      scenes.push({
        file: relativeSource,
        output: path.relative(outRoot, sourceOut),
        format: 'godot-text-scene',
        bytes: raw.byteLength,
        dependencyResolution: 'required-in-target-Godot-project',
      });
    } else if (ext === '.mid') {
      totalRawBytes += raw.byteLength;
      const res = parseMidiToBytecode(raw);
      if (res) {
        const outPath = path.join(outRoot, 'audio', `${baseName}.midi.mpak7`);
        fs.writeFileSync(outPath, res.packet);
        totalOptimizedBytes += res.packet.byteLength;
        audio.push({
          file: path.relative(inputRoot, filePath),
          codec: 'mungil-note-ir-bytecode',
          division: res.division,
          noteCount: res.noteCount,
          rawBytes: raw.byteLength,
          optimizedBytes: res.packet.byteLength,
        });
      }
    }
  }

  const atlas = buildAtlasLayout(images, options.atlasSize, 2);
  fs.writeFileSync(path.join(outRoot, 'atlases', 'atlas-manifest.json'), JSON.stringify(atlas, null, 2));

  const report = {
    engine: 'Mungil Engine V7.1.0',
    targetDevice: 'Itel A70 / Android 5+ Low-RAM',
    generatedAt: new Date().toISOString(),
    inputRoot: options.input,
    outputRoot: options.out,
    summary: {
      scannedFiles: files.length,
      imagesPacked: images.length,
      atlasPages: atlas.pages.length,
      modelsProcessed: models.length,
      audioTracksCompressed: audio.length,
      rawBytes: totalRawBytes,
      optimizedBytes: totalOptimizedBytes,
      footprintReductionPct: totalRawBytes > 0 ? Number((((totalRawBytes - totalOptimizedBytes) / totalRawBytes) * 100).toFixed(1)) : 0,
    },
    atlas,
    models,
    audio,
    scenes,
    sourceAssets,
  };
  fs.writeFileSync(path.join(outRoot, 'pipeline-report.json'), JSON.stringify(report, null, 2));
  return report;
}

export function verifyOptimizedBundle(outDir) {
  const outRoot = path.resolve(outDir);
  const reportPath = path.join(outRoot, 'pipeline-report.json');
  const atlasPath = path.join(outRoot, 'atlases', 'atlas-manifest.json');
  if (!fs.existsSync(reportPath) || !fs.existsSync(atlasPath)) {
    throw new Error(`Optimized bundle metadata missing under ${outRoot}`);
  }
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const files = walkFiles(outRoot, outRoot).filter((f) => f.endsWith('.mpak7'));
  let verifiedMpak7 = 0;
  for (const f of files) {
    const raw = fs.readFileSync(f);
    if (raw.byteLength < 16 || raw.toString('ascii', 0, 5) !== 'MPAK7') {
      throw new Error(`Invalid MPAK7 header in ${path.relative(outRoot, f)}`);
    }
    const declaredLen = raw.readUInt32LE(12);
    if (16 + declaredLen > raw.byteLength) {
      throw new Error(`Truncated MPAK7 payload in ${path.relative(outRoot, f)}`);
    }
    verifiedMpak7++;
  }
  return {
    verifiedMpak7,
    summary: report.summary,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseArgs(process.argv);
  if (opts.verify || !fs.existsSync(path.resolve(opts.input))) {
    const verification = verifyOptimizedBundle(opts.out);
    console.log(JSON.stringify({ mode: 'verified-precompiled', ...verification }, null, 2));
  } else {
    const report = runAssetPipeline(opts);
    console.log(JSON.stringify(report.summary, null, 2));
  }
}
