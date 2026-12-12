# Procedural PBR Surface Maps

## Scope

The procedural surface-map module produces deterministic CPU-side Three.js `DataTexture` resources. It generates four maps from a bounded seed and material profile:

- Base color (sRGB).
- Tangent-space normal (linear data).
- Roughness (linear data).
- Metalness (linear data).

Supported semantic profiles are `neutral`, `skin`, `cloth`, `leather`, `metal`, `hair` and `stone`. These profiles control procedural frequency/relief response; they do not replace authored albedo, UVs, geometry, or a physically calibrated material library.

## Resource and determinism contract

- Texture dimensions are clamped to 32–256 pixels per side.
- Seed and scalar inputs are validated; non-finite values are rejected.
- Noise is deterministic and periodic; no ambient random source, network, canvas or browser API is used.
- A fixed seed, size and profile produce byte-identical channel data.
- Peak typed-array storage is approximately 2.25 MiB at the maximum 256×256 size: four RGBA `Uint8Array` maps (1 MiB total) plus five `Float32Array` working fields (1.25 MiB). This excludes Three.js object overhead and any renderer/driver upload copies.
- The caller owns all returned textures and must call `dispose()`; disposal is idempotent.
- This module creates data textures only. It does not automatically attach maps to generated models or claim visual parity across WebGL/GLES backends.

## API

`createProceduralPbrSurfaceMaps({ seed, size, profile, roughness, metalness, reliefStrength })`

The returned object contains `baseColorMap`, `normalMap`, `roughnessMap`, `metalnessMap`, normalized metadata and `dispose()`.

## Maturity

The module is a tested asset-generation primitive. Automatic material assignment, UV/semantic-region mapping, browser GLB export and physical low-end-device performance measurements remain separate acceptance work under the asset/runtime roadmap.
