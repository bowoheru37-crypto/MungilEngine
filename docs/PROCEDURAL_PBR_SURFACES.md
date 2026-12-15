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
- Peak typed-array storage is approximately 1.25 MiB at the maximum 256×256 size: four RGBA `Uint8Array` maps (1 MiB total) plus one `Float32Array` height field (0.25 MiB) and small precomputed per-axis/per-cell octave tables. This excludes Three.js object overhead and any renderer/driver upload copies.
- The caller owns all returned textures and must call `dispose()`; disposal is idempotent.
- Creation of the four `DataTexture` objects is transactional: if a later texture allocation throws, all earlier successfully-created textures are disposed before the error is rethrown. Deterministic fault-injection regression tests force a later factory to throw, verify cleanup of every earlier resource, verify that one disposer throwing does not prevent later cleanup, and verify that the original allocation error remains the propagated failure. Successful resources remain caller-owned until explicitly disposed. This protects partial allocation failure inside one profile; callers remain responsible for disposing successfully returned map sets.
- The map primitive itself does not infer semantic regions. The canonical humanoid generator attaches four profiles (skin, cloth, hair and metal) for `realistic` / `semi_realistic` styles. It classifies generated triangles by nearest average vertex-colour swatch and writes contiguous material groups. This is deterministic palette-based segmentation, not an authored semantic UV mask or a general importer/material-assignment system.
- The humanoid generator allocates map sets only after mesh generation and structural validation succeeds; its returned `dispose()` releases geometry/material resources and all map sets. Texture attachment is not evidence of visual parity across WebGL/GLES backends.

## API

`createProceduralPbrSurfaceMaps({ seed, size, profile, roughness, metalness, reliefStrength })`

The returned object contains `baseColorMap`, `normalMap`, `roughnessMap`, `metalnessMap`, normalized metadata and `dispose()`.

## Maturity

The module is a tested asset-generation primitive, and automatic semantic material assignment is implemented for the generated humanoid path described above. Remaining acceptance includes authored region masks and general-model assignment, UV/tangent and seam-quality analysis, browser GLB texture export/round-trip, renderer visual parity and physical low-end-device CPU/GPU/frame-time measurements. A procedural texture being attached is not evidence of photoreal quality.


### Humanoid aggregate typed-array budget

The four-profile humanoid path retains four RGBA maps per profile (base color, normal, roughness and metalness) for skin, cloth, hair and metal. At the current tier resolutions this is approximately:

| Tier | Resolution | Retained map bytes (all four profiles) |
|---|---:|---:|
| Mobile | 64×64 | 0.25 MiB |
| Hero | 128×128 | 1.00 MiB |
| Cinematic | 192×192 | 2.25 MiB |

During creation of one profile, one Float32 height field is also live. At 192×192 this adds about 0.14 MiB at the peak, before Three.js object overhead, allocator behavior and renderer/driver upload copies. The figures are typed-array estimates, not measured total heap or GPU residency. Physical low-end Android profiling is still required before declaring these tiers production-safe.
