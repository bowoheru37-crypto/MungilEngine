# Engine Technical Contracts

This document collects binary, language, simulation, asset and renderer contracts that were previously scattered across RUN-specific documents.

## 1. Mungil language and executable formats

### Separate formats — never conflate them

- Legacy bytecode is a 16-bit instruction-word format with its own compiler, verifier and interpreter.
- MBIN2 is the custom 32-bit register-VM instruction container. Its textual assembly DSL is not x86/ARM machine assembly.
- The typed .mg frontend has bounded lexing/parsing, type checks (i32, q8, bool, void), capability gates and deterministic Typed IR optimization. It lowers supported operations to MBIN2 and is checked against a reference evaluator.
- MPAK7 is an asset package/compression format, not executable code.
- MNG1 is a world/save format, not bytecode.
- WebAssembly is a separate sandboxed target and is not identical to MBIN2.

### MBIN2 v2 wire layout

| Offset | Width | Field | Encoding |
|---:|---:|---|---|
| 0 | 5 bytes | Magic | ASCII MBIN2 |
| 5 | 2 bytes | Instruction count | unsigned 16-bit, big-endian |
| 7 | count × 4 | Instructions | unsigned 32-bit words, little-endian |
| 7 + count × 4 | 4 bytes | Checksum | FNV-1a 32-bit, little-endian |

The instruction count is capped at 512. Assembly source is bounded to 65,536 UTF-16 code units. The register VM exposes 16 registers and 64 words of sandbox memory. The decoder requires an exact-length input and matching checksum. The verifier validates opcodes, reserved bits, registers, memory and jump targets. Execution uses a finite gas/step budget and trap results.

The legacy 16-bit path is retained as a separately versioned compatibility format. Compilation is atomic: malformed source must not expose a partial executable stream. Do not silently reinterpret legacy opcodes through MBIN2.

### Typed .mg status and future work

Implemented foundations (`MUNGIL_LANG_VERSION = '0.2.0'` in `src/engine/mungilLang.ts`) include:
- **Frontend & Lexer/Parser**: source bound 65,536 characters, token bound 4,096, AST depth 32, AST node bound 2,048; line (`//`, `#`) and multi-line (`/* ... */`, `MGL006`) comments; decimal, hex (`0x..`), binary (`0b..`), numeric underscore separators (`1_000`), and Q8.8 fixed-point literals (`1.5q`, `-0.25q`); unary (`-`, `!`, `~`), full arithmetic/bitwise/shift/comparison/logical operators (`+`, `-`, `*`, `*q`, `/`, `%`, `&`, `|`, `^`, `<<`, `>>`, comparisons, `&&`, `||`), compound assignments (`+=`, `-=`, `*=`, `/=`, `%=`, `&=`, `|=`, `^=`, `<<=`, `>>=`), and `while`/`loop`/`break`/`continue` (`MGL037` outside loop) plus compile-time zero-divisor rejection (`MGL036`).
- **Intrinsics & Capability Sandbox**: `sinq`, `cosq`, `mulq`, `lerpq`, `min`, `max`, `clamp`, `abs`, `to_q8`, `from_q8`, plus capability-gated `emit`, `spawn3d`, `roty`, and `mem_load`/`mem_store` (constant 0..63 slots for both MBIN2/WAT; dynamic `i32` slots checked at runtime on Typed IR/WAT with `TRAP_MEM_OOB`).
- **Typed IR Verifier, Optimizer & Targets**: fail-closed structural `verifyTypedIr` (capability vs intrinsic audit, register/slot/label bounds, cycle checks), `optimizeTypedIr` (copy-alias forwarding, constant folding, algebraic identities, unreachable-code and fallthrough-jump pruning), deterministic `evaluateTypedIr` oracle, `lowerTypedIrToAssembly` (with straight-line compaction + MBIN2 14-register linear scan), and deterministic gas-metered `lowerTypedIrToWat` (`TRAP_DIV_ZERO` + `INT_MIN / -1` WASM overflow safety + embedded `SIN_Q8_LUT` + `$pc` `br_table` dispatch).
- **Zero-GC Register VM & Developer Workbench**: `src/engine/bytecode.ts` adds zero-allocation `computeWordsChecksumHex`, `RegisterVmScratchState` + `runRegisterVmReuse` for steady per-frame mobile loops, hex immediate parsing (`#0x..`), and `disassembleMungilBinary`; `DeveloperToolsPanel.tsx` integrates a local `Mungil Lang` workbench (`.mg` and `.mgasm` compilation, presets, Typed IR / Disassembly / WAT inspection, and sandboxed VM execution). The current type set is `i32`, `q8`, `bool`, and `void`; imports, structs, enums, vector types, native LLVM/machine-code output, and JIT remain future work.

On Android, Studio Lab routes through the bounded `ai.mungil.engine.legacy.BytecodeVm`; `ai.mungil.engine.BytecodeVm` provides synchronized RLE/legacy verification alongside `Mbin2RegisterVm` (and `RegisterVmScratchState`) implementing MBIN2 decode/verify and deterministic 32-bit Register VM execution parity with `src/engine/bytecode.ts` (`app/src/test/java/ai/mungil/engine/Mbin2RegisterVmTest.kt`; Android Gradle CI execution remains `NEEDS VERIFICATION` outside this Web Node container).

## 2. Portable C99 core

Portable C99 sources live under portable-core/. The native C99 implementation is the scalar reference; it avoids heap allocation, global mutable state and platform APIs in the fixed-capacity core.

Documented foundations include:

- fixed-capacity world/entity handles and deterministic fixed-step scheduling;
- bounded MNG1 v2 save/load with CRC32 and legacy v1 compatibility fixtures;
- bounded RLE decoding and portable collision primitives;
- Vec3, quaternion and Mat4 operations;
- AABB3 validation/intersection;
- generation-checked bounded 3D scene hierarchy;
- ray/AABB, ray/triangle and frustum/AABB queries;
- native GCC/Clang tests with address/undefined sanitizers and a narrow Emscripten adapter.

### 3D math conventions

- Matrix storage is column-major; vectors are column vectors.
- World is right-handed, +Y up.
- Perspective clip-space depth is OpenGL [-1,+1].
- Scalar C99 is the reference path; no platform SIMD assumption.
- Inputs are checked for null pointers, non-finite values, degenerate cases and representable outputs.
- Output parameters are committed only after successful validation.
- Finite nonzero subnormal vectors/quaternions normalize; exact zero remains invalid.
- Quaternion multiplication is the raw Hamilton product; normalization is explicit.

### Scene hierarchy

The portable 3D hierarchy defaults to 128 nodes and is configurable up to 256. Handles contain slot and generation; stale handles fail. Parent cycles, self-parenting, invalid parents and deletion with live children are rejected. World transforms use parent-world × local-matrix composition. Updates use bounded temporary arrays and publish only if all nodes resolve. The hierarchy does not serialize its C struct layout directly and does not itself provide rendering, physics or Android JNI.

### Geometry queries

The portable query layer includes ray/AABB slab intersection, two-sided Möller–Trumbore ray/triangle, six-plane frustum extraction and frustum/AABB intersection. It uses bounded scalar computation and deterministic miss outputs. Boundary semantics are explicit: ray/AABB and frustum touching count as intersection; 2D AABB strict-overlap semantics are a separate contract.

## 3. Save and compression formats

### MNG1 v2

The portable save format has a versioned header, exact payload length, simulation tick and CRC32 integrity checks. Validation covers record counts/indices, duplicate slots, generation counters, reserved bits and trailing bytes. Deserialization validates the complete payload before mutating the destination world. The earlier v1 format is retained only as an explicit migration/compatibility path with fixture coverage.

CRC32 and FNV-1a detect accidental corruption; neither proves publisher authenticity. Authenticity requires a signed or authenticated provenance mechanism.

### MPAK7 and RLE

Asset package decoding must validate magic/version, declared sizes, checksums, decompression ratio, output caps and exact consumed lengths. RLE rejects zero/invalid runs, malformed pairs and expansion beyond its hard output bound. Asset decompression must never share an opcode namespace or decoder with the instruction VM.

## 4. Mesh and renderer contracts

### MGB3 / MSH1 CPU mesh import

The CPU mesh path validates container header, asset type, flags, payload length and CRC before validating MSH1 layout, vertex encoding, counts, stride, byte sizes, finite Float32 attributes, quantization bounds and index ranges. Caller-owned staging capacities are checked before copying. Import runs on a worker; compressed mesh data is rejected unless a matching decompressor is registered. This is bounded CPU staging, not a full GPU mesh streaming path.

### Renderer submission

Renderer3D uses bounded command submission, validated handles, copied matrices and compatible adjacent-command batching. Graphics backends execute on their owning context thread:

- **Web Three.js / WebGL2 Nature World (`src/engine/natureShaders.ts`, `src/engine/proceduralPbrTextures.ts`, `SandboxViewport.tsx`, `Bowo3DViewport.tsx`)**:
  - Multi-biome `MeshStandardMaterial.onBeforeCompile` terrain shader (`applyPhotorealisticTerrainShader`, v2) injects `vNatureWorldPos`/`vNatureWorldNormal`, linear-calibrated moss/granite slope stratification, crevice cavity AO (`uCavityStrength`), and wet shoreline roughness (`0.20`).
  - Water shader (`applyAnimatedWaterShader`, v2) displaces along normalized surface normal (`normalize(objectNormal)` -> `waterUpLocal`) in world coordinates (`wPrePos`) so rotated planes (mesh-level or geometry-level `rotateX`) compute accurate wave crests, analytical wave gradients (`perturbedWaterN`), Fresnel sky reflections, sun glints, and shallow turquoise surf foam.
  - Procedural zero-network PBR `DataTexture` generator (`createGroundNaturePbrTextureSet`) emits calibrated `SRGBColorSpace` albedo and linear `NoColorSpace` tangent-normal + roughness maps with GPU-capped anisotropy (`<= 4`) and deterministic disposal.
  - GPU wind-sway foliage (`applyFoliageWindShader`, `USE_INSTANCING` compatible), single-draw-call instanced meadow tufts (`buildInstancedMeadowTuftsSpec`), drifting cloud deck (`<= 28` instances), atmospheric Rayleigh/Mie sky dome, ground-aware sightline camera anti-clipping (`computeGroundAwareCameraPosition`), high-tier gated `EffectComposer`/`UnrealBloomPass`, single-mount `Bowo3DViewport` style/Eco hot-swapping, and `afterDraw` software-WebGL pacing.
- **Android GLES 3.0 (`app/src/main/java/ai/mungil/engine/Gles3RenderBackend.kt`, `Gles3ShaderContract.kt`)**:
  - Retains full backwards-compatibility with flat unlit position-only meshes (`uploadPositionMesh` + `createFlatMaterial`) while adding an opt-in lit PBR + atmospheric hemisphere/fog GLSL 300 es program (`uploadLitMesh` interleaved 24-byte `pos3+norm3`, `createPbrMaterial`, `setEnvironmentLighting`). Mismatched mesh/material pairs fail closed back to the flat shader to avoid attribute stride faults. Android Gradle JVM/device execution of `Gles3RenderBackendContractTest.kt` remains `NEEDS VERIFICATION` outside the Web Node container.

Do not claim full glTF extension parity, Vulkan/WebGPU, hardware instancing on Android GLES3, GPU skinning on Android GLES3, or physical-device thermal/FPS benchmarks unless an actual physical-device test run is executed and published.

### Target budgets are not benchmark results

The renderer acceptance matrix sets engineering targets for a low-end profile (for example 30 FPS, CPU/GPU frame budgets, capped draw calls, bounded entity snapshots and process memory). These values are goals to measure, not achieved metrics. Publish p50/p95/p99 frame time, GPU timing, allocation, heap, thermal and device information from actual hardware before claiming performance.

## 5. Asset import and archive trust boundary

- Treat every archive, file name, metadata field, decoder output and external URI as untrusted.
- Reject traversal, absolute paths, drive/stream syntax, symlinks, duplicate/case-conflicting names, encrypted/unsupported records, malformed headers and expansion bombs.
- Enforce compressed bytes, entry count, per-file expanded bytes, total expanded bytes, compression ratio, decoded dimensions and media duration before committing.
- Validate file signatures and structural format; extensions alone do not establish content type.
- Parse to temporary staging and commit atomically. Rejection must leave existing project/asset state unchanged.
- Restrict byte-based GLB preview to embedded resources; do not allow the loader to fetch arbitrary local, remote or relative sidecars.
- Keep unknown formats opaque; do not execute arbitrary scripts, shader sources or project callbacks from imported archives.

## 6. WebAssembly adapter

The portable-core WASM facade exposes an opaque world pointer and a narrow ABI. JavaScript receives handles and scalar coordinates/velocities rather than arbitrary C pointers. The current adapter uses ABI version 1 and save format version 2. Its documented profile uses a fixed 16 MiB initial memory with memory growth disabled, no pthreads/DOM/filesystem support and deterministic disposal. Save output copies are made only when explicitly requested. This ABI is not a general VM or game export format.


## 7. MCP protocol compatibility

The current HTTP dispatcher implements the legacy initialize/session path. Its explicitly supported legacy revisions are `2024-11-05`, `2025-03-26` and `2025-11-25`. Unknown well-formed revisions negotiate to the latest implemented legacy revision (`2025-11-25`). The `2026-07-28` stateless protocol is not supported by this route and must not be advertised as a legacy initialize version.

The modern 2026 protocol removes the `initialize`/`initialized` exchange and `Mcp-Session-Id`; every request carries its own `_meta`. `server/discover` is an optional capability-discovery RPC, not a required handshake. It is not equivalent to the existing `McpSessionStore`. Full Streamable HTTP GET/SSE/DELETE/cancellation semantics are not established by the current JSON-RPC POST path. Do not claim complete modern MCP or complete Streamable HTTP conformance until official fixtures and cross-client tests pass.

References:
- https://blog.modelcontextprotocol.io/posts/2026-07-28/
- https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions
- https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28

## 8. Backend authentication and browser-origin boundary

API bearer-token verification uses fixed-width `timingSafeEqual`, and production token configuration is checked fail-closed for token-protected routes. `requireBrowserOrApiToken` now restricts `Referer`-only fallback strictly to `GET`/`HEAD` requests; state-changing `POST` requests must carry an allow-listed `Origin` header or valid Bearer token (except explicit local `NODE_ENV=development` zero-config fallback when `MUNGIL_API_TOKEN` is unset). Anonymous browser calls that consume server-configured AI/image keys are capped per-process via `BoundedUpstreamAiBudget` (`MUNGIL_UPSTREAM_AI_HOURLY_CAP`), alongside `BoundedConcurrencyGuard` and sanitized error outputs. Process-local budgets do not coordinate across distributed serverless instances, and Origin checks remain a CSRF control rather than user authentication; hosted production deployments should add identity/session authentication or edge billing controls. Express client-IP resolution trusts exactly one Vercel edge hop (the Vercel platform overwrites `X-Forwarded-For`) and defaults to zero trusted hops on other hosts; `MUNGIL_TRUST_PROXY_HOPS` may override this only for a known proxy topology. This improves per-IP rate-limit key accuracy but does not authenticate callers or provide distributed quotas.

References:
- https://cheatsheetseries.owasp.org/cheatsheets/CORS_Security_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- https://wiki.owasp.org/images/d/d4/OWASP_Application_Security_Verification_Standard_4.0-en.pdf

## 9. Asset registry memory boundary

The Asset Workshop UI now uses `listRegisteredAssetMetadata()`, which iterates an IndexedDB cursor and returns metadata without retaining binary payloads. `getRegisteredAssetBytes()` loads one selected/downloaded asset on demand. `saveRegisteredAssets()` scans existing entries with a cursor, derives stored sizes from actual byte lengths, and validates relative paths, MIME/category, duplicate paths, batch count, per-file size and exact `size === bytes.byteLength`. The UI keeps metadata in React state and only the selected preview blob. Low-memory devices use stricter ZIP import limits and selected export is capped to half the expanded-byte budget to reduce overlapping input/output allocations.

The legacy `listRegisteredAssets()` API remains for compatibility and is deprecated; it still calls `getAll()` and materializes every blob if external callers use it. New UI and runtime code must use metadata listing plus on-demand byte retrieval. Dedicated tests cover metadata-only listing, one-blob retrieval, upsert accounting, deletion, path traversal, duplicate paths, size spoofing and correction of legacy size metadata.


## 10. Prompt generation and image-provider contract

### Canonical GenerationContext

Use the `GenerationContext` type from `src/engine/types.ts`. The canonical enum sets, bounded sanitizer and strict external-input validator live in `src/engine/generationContext.ts`; HTTP routes, MCP tools, PromptDirector schemas and image adapters must consume these shared definitions:

- `CameraPerspective`: `side_scrolling | top_down | isometric | first_person | third_person | portrait_bust | orthographic_2_5d`.
- `ArtStyle`: the canonical `ArtStyle` union in `types.ts`.
- `SkillMovement`: the canonical `SkillMovement` union in `types.ts`.
- `BehavioralStyle`: the canonical `BehavioralStyle` union in `types.ts`.
- `DressStyle`, `HairStyle`, and optional `ColorMood`: bounded strings.
- `DimensionMode`: `2D | 2.5D | 3D`.

Never cast untrusted request JSON to `GenerationContext`. Use `sanitizeGenerationContext` for bounded normalization and `validateGenerationContextInput` for strict external-tool validation; do not maintain provider- or route-specific copies of the enum lists. Local raster generation and hosted image providers must consume the same sanitized context and the same enriched prompt.

### PromptDirectorPackage

`src/engine/promptDirector.ts` is the authoritative structured output contract. The required top-level sections are:

- `title`, `conceptSummary`, `designPillars`;
- `gameplay`: genre, player fantasy and goal, win/loss conditions, core loop, mechanics, controls, difficulty curve, feedback/game feel, progression, replayability, accessibility and acceptance criteria;
- `recommendedSettings`: dimension, camera, art style, movement, behavior, dress, hair and color mood;
- `visual`: art direction, palette, lighting, camera, composition, negative prompt, asset prompts, animation prompts and VFX prompts;
- `audio`: music, ambience, voice, mix and event-based SFX;
- `scenes`, `technicalOptimization`, `productionChecklist`, `assumptions`, and `openQuestions`.

The JSON Schema is strict: unknown properties are rejected, required keys must be present, and the local validator remains authoritative after every provider response. Do not treat a provider's successful HTTP status as a valid prompt package. The full field types, bounds and enums live in `promptDirector.ts`.

### Text provider routing

Supported provider IDs are `meta-model-api`, `lm-studio`, `google-gemini`, `groq`, `cloudflare-workers-ai`, and `openrouter`.

- `auto` uses only server-configured provider credentials and follows the bounded fallback order.
- `lm-studio` uses the official `@lmstudio/sdk` (`v2.1.0`) client over `ws:` / `wss:` with clean OpenAI-compatible HTTP fallback (`GET /v1/models`, `POST /v1/chat/completions`, `POST /v1/embeddings`) when connecting to `http:` / `https:` endpoints that do not expose LM Studio WebSocket RPC.
- LM Studio endpoint origins (`LM_STUDIO_WS_URL`, `LM_STUDIO_BASE_URL`, or per-session `X-Mungil-AI-Endpoint`) reject embedded credentials, queries, paths, link-local metadata addresses (`169.254.0.0/16`), unspecified/multicast addresses, and plain HTTP/loopback/private-LAN targets on hosted deployments (`VERCEL=1` or production without explicit insecure-local opt-in). Private LAN access in local development requires explicit opt-in (`LM_STUDIO_ALLOW_PRIVATE_NETWORK=true` or request opt-in).
- Additional bounded backend routes (`/api/ai/lm-studio/probe`, `/models/load`, `/models/unload`, `/complete` with SSE cancellation, `/tokenize`, `/embeddings`) share the Origin/token gate, rate limiter, concurrency guard, `256 KiB` response cap, and `8,192` token output ceiling.
- Explicit provider selection is request-scoped. User-supplied keys and LM Studio session endpoints are held in the Generator Studio component's React memory only and sent in request headers; they are not written to localStorage, project records or API responses.
- When a server-side key is used, browser model overrides are restricted to the configured/default model and safe provider allow-list. Custom model IDs require a per-session user-supplied key.
- Provider responses are streamed under a 256 KiB response cap, parsed, and passed through the local schema validator. The 24-second provider budget is shared across configured attempts; a single-provider request is capped at 20 seconds.
- On Android, `LmStudioProvider.kt` and `HybridGamePlanner.kt` remain optional and execute off the main thread (`Dispatchers.IO`); `LocalAiCore` Tier 0 remains authoritative offline.
- Provider registry status means configured, not live-verified. A live test requires a valid credential (or reachable LM Studio daemon) and an actual upstream request.

### Image provider routing

Supported image provider IDs are `auto`, `local-fast-raster`, `stable-diffusion-webui`, `comfyui`, `cloudflare-workers-ai`, and `stability-ai`.

- The local raster adapter and hosted adapters use the same sanitized `GenerationContext`, enriched prompt and effective variation salt.
- Cloudflare Workers AI and Stability AI accept request-scoped credentials. ComfyUI and Stable Diffusion WebUI use server-side endpoint/workflow configuration.
- The provider adapter validates model IDs, request bounds, response MIME type, dimensions and image byte limits before caching.
- Successful hosted images are cached as MPAK7 texture assets. The API still returns a data URL as well as the cache key; this duplicates image bytes in transit and memory, so object-storage delivery/streaming remains a performance improvement.

### Variation and repeat avoidance

The base seed and variation salt are separate inputs. A fresh salt is allocated when the caller omits one. The concept diversifier may adjust the salt when a recent variant signature collides; the effective salt returned by the diversifier must be propagated to the image provider, local renderer, derived seed, cache metadata and response. Do not report the original client salt when a collision-adjusted salt was actually used.

### Security boundary and unresolved work

The browser-facing AI and image routes still use the existing Origin/Referer allow-list path in `requireBrowserOrApiToken`. Origin and Referer are not authentication; non-browser clients can forge them. This remains tracked by issue #110 and is not solved by request-scoped provider keys or per-process rate limits. Never place server provider keys or `MUNGIL_API_TOKEN` in browser code. Production deployment still requires real user/session authentication or an explicitly designed public-abuse-control model, distributed quotas and spend ceilings.


## 11. Compiler and bytecode conformance gates

The existing execution chain is authoritative: bounded `.mg` frontend → typed and verified IR → deterministic optimizer → register assembly → MBIN2 v2 → verified bounded Register VM. The legacy 16-bit bytecode remains a separate compatibility format. MPAK7 remains an asset package format; neither asset compression nor save serialization may share the executable opcode decoder.

The MBIN2 v2 wire layout is frozen: five-byte `MBIN2` magic, big-endian 16-bit instruction count, little-endian 32-bit instruction words, then a little-endian FNV-1a checksum over the preceding bytes. The current maximum is 512 instructions. The checksum detects accidental corruption only; it is not a signature, authentication tag or proof of publisher identity. Any incompatible header, metadata, ISA or signing change requires a separately versioned format and explicit migration policy. Never silently reinterpret v2 bytes.

Assembly compilation and typed lowering must fail closed: any parse, type, capability, register, opcode, operand, label, memory or verifier error yields no executable instruction stream. VM entry points must independently verify untrusted words and enforce the gas and memory budgets; successful source compilation is not a substitute for runtime verification.

The deterministic conformance suite uses fixed seeds and bounded generated programs to compare optimized and unoptimized Typed IR execution, compare the verified Register VM with the reference evaluator, and assert MBIN2 decode plus disassemble/reassemble byte stability. Generated inputs are deliberately small and deterministic so failures reproduce across supported Node versions. Extend this suite when changing arithmetic, fixed-point rounding, opcode encoding, optimizer rules, branch lowering, verifier policy or binary layout.

Required release gates:
- preserve frozen legacy 16-bit and MBIN2 v2 golden fixtures;
- source → AST/Typed IR → assembly → MBIN2 → VM parity for each supported operation;
- negative tests for malformed headers, exact-length mismatch, checksum mismatch, invalid opcodes/reserved bits, invalid branches, out-of-range memory and gas exhaustion;
- deterministic seeded property tests with no runtime-dependent randomness;
- exact-head Node 22/24/26 test, type-check, production build, Android JVM/Gradle and relevant security workflows;
- document unverified device/runtime checks explicitly; never infer mobile FPS, allocation or thermal performance from desktop CI.

The current language and ISA remain intentionally small. Add structs, enums, vectors, module imports, richer host APIs or new execution backends only through explicit versioned contracts, verifier support, cross-target fixtures and bounded resource accounting. Native code generation and JIT execution are not implied by the assembly DSL and are not enabled by this contract.
