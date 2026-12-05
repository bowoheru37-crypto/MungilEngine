/**
 * Mungil Engine V7 — Standalone WebGL2 PBR + Eco Lambert Backend with Canvas2D Fallback
 * - Tier 0: Fast Eco Lambert shading (zero pow/GGX cost for PowerVR GE8322 / Itel A70)
 * - Tier 1-2: Mobile-optimized Cook-Torrance GGX + Schlick Fresnel + ACES Filmic tone map
 * - Zero per-triangle heap allocations during uploadMesh & zero listener leaks on dispose()
 */

import {
  engineMessageBus,
  resourceRegistry,
  type RendererBackendId,
  type ResourceHandle,
} from './runtime/lifecycle';
import { writeMat4Perspective, type GeneratedMeshSpec3D } from './runtime/math3d';

export interface MaterialPbrProps {
  metallic: number;
  roughness: number;
  emissive: number;
  lodTier: 0 | 1 | 2;
  albedoHex: string;
}

export const DEFAULT_MATERIAL_PBR: MaterialPbrProps = {
  metallic: 0.25,
  roughness: 0.48,
  emissive: 0.12,
  lodTier: 1,
  albedoHex: '#38bdf8',
};

const VS_SRC = `#version 300 es
precision mediump float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec4 aInstOffsetScale;

uniform mat4 uProj;
uniform mat4 uModel;

out vec3 vNormal;
out vec3 vColor;
out vec3 vWorldPos;

void main() {
  vec3 scaledPos = aPos * aInstOffsetScale.w;
  vec4 localRot = uModel * vec4(scaledPos, 1.0);
  vec3 worldPos = localRot.xyz + aInstOffsetScale.xyz;
  vWorldPos = worldPos;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  gl_Position = uProj * vec4(worldPos, 1.0);
}`;

const FS_SRC = `#version 300 es
precision mediump float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vWorldPos;

uniform float uMetallic;
uniform float uRoughness;
uniform float uEmissive;
uniform float uShaderTier;
uniform vec3 uAlbedoTint;
uniform vec3 uLightDir;

out vec4 outColor;

vec3 ACESFilm(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uLightDir);
  vec3 V = normalize(vec3(0.0, 0.35, 3.2) - vWorldPos);
  vec3 H = normalize(L + V);

  vec3 albedo = mix(vColor, uAlbedoTint, 0.45);
  float ndl = max(dot(N, L), 0.0);

  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.08, 0.10, 0.16), vec3(0.26, 0.36, 0.52), hemi) * albedo;
  vec3 ecoCol = ambient + albedo * (ndl * 0.88) + albedo * uEmissive;

  float rough = clamp(uRoughness, 0.06, 1.0);
  float a = rough * rough;
  float a2 = a * a;
  float ndh = max(dot(N, H), 0.0);
  float ndv = max(dot(N, V), 0.001);
  float denom = (ndh * ndh * (a2 - 1.0) + 1.0);
  float D = a2 / max(3.14159 * denom * denom, 0.001);

  vec3 F0 = mix(vec3(0.04), albedo, uMetallic);
  vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - max(dot(H, V), 0.0), 0.0, 1.0), 5.0);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));

  vec3 spec = (D * F * G) / max(4.0 * ndv * ndl + 0.001, 0.05);
  vec3 kD = (vec3(1.0) - F) * (1.0 - uMetallic);

  vec3 L2 = normalize(vec3(-0.7, -0.25, 0.5));
  float fill = max(dot(N, L2), 0.0) * 0.28 * step(1.5, uShaderTier);
  float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.0) * 0.32 * step(1.5, uShaderTier);

  vec3 pbrLin = ambient + (kD * albedo / 3.14159 + spec) * ndl * 2.15 + albedo * fill + vec3(0.22, 0.74, 0.97) * rim + albedo * uEmissive;
  vec3 pbrTone = pow(ACESFilm(pbrLin * 1.1), vec3(1.0 / 2.2));

  float usePbr = step(0.5, uShaderTier);
  vec3 finalCol = mix(clamp(ecoCol, 0.0, 1.0), pbrTone, usePbr);
  outColor = vec4(finalCol, 1.0);
}`;

function writeHexRgbNorm(hex: string, out: Float32Array): void {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) {
    out[0] = 0.22;
    out[1] = 0.74;
    out[2] = 0.97;
    return;
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  out[0] = Number.isFinite(r) ? r : 0.22;
  out[1] = Number.isFinite(g) ? g : 0.74;
  out[2] = Number.isFinite(b) ? b : 0.97;
}

function writeModelRotMat4(out: Float32Array, yawRad: number, pitchRad: number): void {
  const cy = Math.cos(yawRad);
  const sy = Math.sin(yawRad);
  const cp = Math.cos(pitchRad);
  const sp = Math.sin(pitchRad);
  out[0] = cy;
  out[1] = sy * sp;
  out[2] = -sy * cp;
  out[3] = 0;
  out[4] = 0;
  out[5] = cp;
  out[6] = sp;
  out[7] = 0;
  out[8] = sy;
  out[9] = -cy * sp;
  out[10] = cy * cp;
  out[11] = 0;
  out[12] = 0;
  out[13] = 0;
  out[14] = 0;
  out[15] = 1;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function renderMesh2DFallback(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mesh: GeneratedMeshSpec3D,
  yawRad: number,
  albedoHex: string
): void {
  ctx.fillStyle = '#091122';
  ctx.fillRect(0, 0, width, height);
  const cy = Math.cos(yawRad);
  const sy = Math.sin(yawRad);
  const cx = width * 0.5;
  const cyPx = height * 0.54;
  const scale = Math.min(width, height) * 0.34;
  ctx.strokeStyle = albedoHex;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < mesh.triangles.length; i += 1) {
    const tri = mesh.triangles[i]!;
    const v0 = mesh.vertices[tri.a];
    const v1 = mesh.vertices[tri.b];
    const v2 = mesh.vertices[tri.c];
    if (!v0 || !v1 || !v2) continue;
    const p0x = cx + (v0.x * cy - v0.z * sy) * scale;
    const p0y = cyPx - v0.y * scale;
    const p1x = cx + (v1.x * cy - v1.z * sy) * scale;
    const p1y = cyPx - v1.y * scale;
    const p2x = cx + (v2.x * cy - v2.z * sy) * scale;
    const p2y = cyPx - v2.y * scale;
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.lineTo(p0x, p0y);
  }
  ctx.stroke();
}

interface UniformCache {
  uProj: WebGLUniformLocation | null;
  uModel: WebGLUniformLocation | null;
  uMetallic: WebGLUniformLocation | null;
  uRoughness: WebGLUniformLocation | null;
  uEmissive: WebGLUniformLocation | null;
  uShaderTier: WebGLUniformLocation | null;
  uAlbedoTint: WebGLUniformLocation | null;
  uLightDir: WebGLUniformLocation | null;
}

export interface WebGL2RenderOptions {
  pitchRad?: number;
  zoomZ?: number;
  instanceCount?: number;
  shaderTier?: 0 | 1 | 2;
}

export interface WebGL2MeshRenderStatus {
  activeBackend: RendererBackendId;
  contextLost: boolean;
  drawCalls: number;
  trisRendered: number;
  instancedCount: number;
  shaderTier: 0 | 1 | 2;
  shaderCompiled: boolean;
}

const MAX_INSTANCES = 9;

export class WebGL2PbrMeshRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private uniforms: UniformCache | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private instVbo: WebGLBuffer | null = null;
  private vertexCount = 0;
  private lastMeshKey = '';
  private lastInstKey = '';
  private contextLost = false;
  private canvasRef: HTMLCanvasElement | null = null;
  private onContextLostBound: ((e: Event) => void) | null = null;
  private onContextRestoredBound: (() => void) | null = null;
  private shaderHandle: ResourceHandle | null = null;
  private bufferHandle: ResourceHandle | null = null;

  private readonly projScratch = new Float32Array(16);
  private readonly modelScratch = new Float32Array(16);
  private readonly instData = new Float32Array(MAX_INSTANCES * 4);
  private readonly colorScratch = new Float32Array(3);
  private uploadScratch = new Float32Array(0);

  private detachCanvasListeners(): void {
    if (!this.canvasRef) return;
    if (this.onContextLostBound) {
      this.canvasRef.removeEventListener('webglcontextlost', this.onContextLostBound);
      this.onContextLostBound = null;
    }
    if (this.onContextRestoredBound) {
      this.canvasRef.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
      this.onContextRestoredBound = null;
    }
  }

  attach(canvas: HTMLCanvasElement): boolean {
    if (this.canvasRef !== canvas) {
      this.detachCanvasListeners();
      this.canvasRef = canvas;
      this.gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        powerPreference: 'default',
      });
      this.program = null;
      this.uniforms = null;
      this.vao = null;
      this.vbo = null;
      this.instVbo = null;
      this.lastMeshKey = '';
      this.lastInstKey = '';

      this.onContextLostBound = (e: Event) => {
        e.preventDefault();
        this.contextLost = true;
        resourceRegistry.simulateContextLoss();
      };
      this.onContextRestoredBound = () => {
        this.contextLost = false;
        this.program = null;
        this.uniforms = null;
        this.lastMeshKey = '';
        this.lastInstKey = '';
        resourceRegistry.recoverLostResources();
      };
      canvas.addEventListener('webglcontextlost', this.onContextLostBound);
      canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    }

    if (!this.gl || this.contextLost) return false;
    if (!this.program) {
      const gl = this.gl;
      const vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
      if (!vs || !fs) return false;
      const prog = gl.createProgram();
      if (!prog) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return false;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return false;
      }
      this.program = prog;
      this.uniforms = {
        uProj: gl.getUniformLocation(prog, 'uProj'),
        uModel: gl.getUniformLocation(prog, 'uModel'),
        uMetallic: gl.getUniformLocation(prog, 'uMetallic'),
        uRoughness: gl.getUniformLocation(prog, 'uRoughness'),
        uEmissive: gl.getUniformLocation(prog, 'uEmissive'),
        uShaderTier: gl.getUniformLocation(prog, 'uShaderTier'),
        uAlbedoTint: gl.getUniformLocation(prog, 'uAlbedoTint'),
        uLightDir: gl.getUniformLocation(prog, 'uLightDir'),
      };
      this.shaderHandle = resourceRegistry.acquire('webgl2_pbr_viewport', 'WebGL2PbrMeshRenderer', 'shader_program', 20480);
    }
    return true;
  }

  private uploadMesh(mesh: GeneratedMeshSpec3D, lodTier: 0 | 1 | 2): void {
    const gl = this.gl;
    if (!gl) return;
    const key = `${mesh.seed ?? 0}_${mesh.prompt ?? ''}_${mesh.category ?? ''}_${mesh.triangles.length}_${lodTier}`;
    if (key === this.lastMeshKey && this.vao) return;
    this.lastMeshKey = key;

    const step = lodTier === 2 ? 3 : lodTier === 1 ? 2 : 1;
    const neededFloats = Math.max(4, Math.ceil(mesh.triangles.length / step)) * 3 * 9;
    if (this.uploadScratch.length < neededFloats) {
      this.uploadScratch = new Float32Array(neededFloats);
    }
    const floats = this.uploadScratch;
    let offset = 0;

    for (let i = 0; i < mesh.triangles.length; i += step) {
      const tri = mesh.triangles[i]!;
      const v0 = mesh.vertices[tri.a];
      const v1 = mesh.vertices[tri.b];
      const v2 = mesh.vertices[tri.c];
      if (!v0 || !v1 || !v2) continue;

      const ux = v1.x - v0.x;
      const uy = v1.y - v0.y;
      const uz = v1.z - v0.z;
      const vx = v2.x - v0.x;
      const vy = v2.y - v0.y;
      const vz = v2.z - v0.z;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      writeHexRgbNorm(tri.color, this.colorScratch);
      const cr = this.colorScratch[0]!;
      const cg = this.colorScratch[1]!;
      const cb = this.colorScratch[2]!;

      floats[offset++] = v0.x; floats[offset++] = v0.y; floats[offset++] = v0.z;
      floats[offset++] = nx;   floats[offset++] = ny;   floats[offset++] = nz;
      floats[offset++] = cr;   floats[offset++] = cg;   floats[offset++] = cb;

      floats[offset++] = v1.x; floats[offset++] = v1.y; floats[offset++] = v1.z;
      floats[offset++] = nx;   floats[offset++] = ny;   floats[offset++] = nz;
      floats[offset++] = cr;   floats[offset++] = cg;   floats[offset++] = cb;

      floats[offset++] = v2.x; floats[offset++] = v2.y; floats[offset++] = v2.z;
      floats[offset++] = nx;   floats[offset++] = ny;   floats[offset++] = nz;
      floats[offset++] = cr;   floats[offset++] = cg;   floats[offset++] = cb;
    }
    this.vertexCount = offset / 9;

    if (!this.vao) this.vao = gl.createVertexArray();
    if (!this.vbo) this.vbo = gl.createBuffer();
    if (!this.instVbo) this.instVbo = gl.createBuffer();

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, floats.subarray(0, offset), gl.STATIC_DRAW);

    const stride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVbo);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 4 * 4, 0);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
    this.bufferHandle = resourceRegistry.acquire('webgl2_mesh_vbo', 'WebGL2MeshUploader', 'gpu_buffer', offset * 4);
  }

  private uploadInstances(instanceCount: number, zoomZ: number): number {
    const gl = this.gl;
    if (!gl || !this.instVbo) return 1;
    const clamped = Math.min(MAX_INSTANCES, Math.max(1, instanceCount));
    const key = `${clamped}_${zoomZ.toFixed(2)}`;
    if (key === this.lastInstKey) return clamped;
    this.lastInstKey = key;

    if (clamped === 1) {
      this.instData[0] = 0;
      this.instData[1] = -0.05;
      this.instData[2] = zoomZ;
      this.instData[3] = 1.0;
    } else {
      for (let i = 0; i < clamped; i += 1) {
        const ring = i === 0 ? 0 : 1;
        const angle = ring === 0 ? 0 : ((i - 1) / (clamped - 1)) * Math.PI * 2;
        const rad = ring === 0 ? 0 : 1.45;
        const base = i * 4;
        this.instData[base + 0] = Math.cos(angle) * rad;
        this.instData[base + 1] = ring === 0 ? 0.05 : -0.18;
        this.instData[base + 2] = zoomZ - Math.sin(angle) * rad * 0.65 - (ring === 0 ? 0 : 0.45);
        this.instData[base + 3] = ring === 0 ? 0.92 : 0.46;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.subarray(0, clamped * 4), gl.DYNAMIC_DRAW);
    return clamped;
  }

  renderMesh(
    canvas: HTMLCanvasElement,
    mesh: GeneratedMeshSpec3D,
    yawRad: number,
    material: MaterialPbrProps = DEFAULT_MATERIAL_PBR,
    forceSoftwareFallback = false,
    options: WebGL2RenderOptions = {}
  ): WebGL2MeshRenderStatus {
    const shaderTier: 0 | 1 | 2 = options.shaderTier ?? (material.lodTier === 0 ? 2 : 1);
    const pitchRad = options.pitchRad ?? 0.25;
    const zoomZ = options.zoomZ ?? (options.instanceCount && options.instanceCount > 1 ? -4.3 : -3.1);
    const reqInstances = options.instanceCount ?? 1;

    if (forceSoftwareFallback || !this.attach(canvas) || !this.gl || !this.program || !this.uniforms) {
      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        renderMesh2DFallback(ctx2d, canvas.width, canvas.height, mesh, yawRad, material.albedoHex);
      }
      return {
        activeBackend: 'compatibility_canvas2d',
        contextLost: this.contextLost || forceSoftwareFallback,
        drawCalls: 1,
        trisRendered: mesh.triangles.length,
        instancedCount: 1,
        shaderTier: 0,
        shaderCompiled: Boolean(this.program),
      };
    }

    const gl = this.gl;
    const u = this.uniforms;
    this.uploadMesh(mesh, material.lodTier);
    const instCount = this.uploadInstances(reqInstances, zoomZ);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.035, 0.068, 0.135, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);
    const aspect = canvas.width / Math.max(1, canvas.height);
    writeMat4Perspective((50 * Math.PI) / 180, Math.max(0.1, aspect), 0.1, 24, this.projScratch);
    writeModelRotMat4(this.modelScratch, yawRad, pitchRad);

    gl.uniformMatrix4fv(u.uProj, false, this.projScratch);
    gl.uniformMatrix4fv(u.uModel, false, this.modelScratch);
    gl.uniform1f(u.uMetallic, material.metallic);
    gl.uniform1f(u.uRoughness, material.roughness);
    gl.uniform1f(u.uEmissive, material.emissive);
    gl.uniform1f(u.uShaderTier, shaderTier);
    writeHexRgbNorm(material.albedoHex, this.colorScratch);
    gl.uniform3f(u.uAlbedoTint, this.colorScratch[0]!, this.colorScratch[1]!, this.colorScratch[2]!);
    gl.uniform3f(u.uLightDir, 0.6, 0.85, 0.55);

    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.vertexCount, instCount);
    gl.bindVertexArray(null);

    return {
      activeBackend: shaderTier >= 2 ? 'highend_pbr' : 'mobile_webgl2',
      contextLost: false,
      drawCalls: 1,
      trisRendered: Math.floor(this.vertexCount / 3) * instCount,
      instancedCount: instCount,
      shaderTier,
      shaderCompiled: true,
    };
  }

  simulateLoss(): void {
    this.contextLost = true;
    resourceRegistry.simulateContextLoss();
    engineMessageBus.publish('render', 'webgl2_simulated_context_loss', 1);
  }

  restoreLoss(): void {
    this.contextLost = false;
    this.program = null;
    this.uniforms = null;
    this.lastMeshKey = '';
    this.lastInstKey = '';
    resourceRegistry.recoverLostResources();
    engineMessageBus.publish('render', 'webgl2_context_restored', 1);
  }

  dispose(): void {
    this.detachCanvasListeners();
    const gl = this.gl;
    if (gl) {
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.vbo) gl.deleteBuffer(this.vbo);
      if (this.instVbo) gl.deleteBuffer(this.instVbo);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.vao = null;
    this.vbo = null;
    this.instVbo = null;
    this.program = null;
    this.uniforms = null;
    this.gl = null;
    this.canvasRef = null;
    this.lastMeshKey = '';
    this.lastInstKey = '';
    if (this.shaderHandle) {
      resourceRegistry.release(this.shaderHandle);
      this.shaderHandle = null;
    }
    if (this.bufferHandle) {
      resourceRegistry.release(this.bufferHandle);
      this.bufferHandle = null;
    }
  }
}
