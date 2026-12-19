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

### WebAssembly target and versioned host ABI

- The WAT backend emits Mungil Host ABI v1 by default, using the `mungil.v1` import namespace and an immutable `host_abi_version` global set to `1`. Imported functions are restricted to `emit`, `spawn3d`, and `roty`.
- The runtime preflights `WebAssembly.Module.imports()` and the memory/start sections before instantiation. It rejects unknown namespaces, unknown names, non-function imports, mixed v0/v1 imports, denied capabilities, namespace/version mismatches, and every WASM start section (which could run before fuel accounting).
- Generated linear memory is fixed at one 64 KiB page, covering the 64-word sandbox and the embedded Q8 lookup table. The runtime checks the memory section before instantiation, rejects shared/memory64/multiple/oversized memories, and bounds binary input to 2 MiB; only ABI v0 compatibility mode may accept a legacy one-page memory without a declared maximum.
- ABI v0 (`env`) remains an explicit compatibility target. The runtime accepts it by default for existing binaries; production callers can disable it with `allowLegacyEnv: false` and narrow imports with `allowedCapabilities`.
- WAT call-graph validation delegates to the Typed IR verifier's iterative bounded traversal; no recursive host-stack walk runs on untrusted Typed IR.

### Typed .mg status and future work

#### Deterministic arithmetic and evaluation contract — `mungil-semantics-v1`

This contract freezes the behavior already shared by the source compiler and execution targets:

- `i32` values use signed two's-complement 32-bit wraparound for addition, subtraction, multiplication, unary negation and left shifts. Bitwise shift counts use the low five bits.
- Signed division truncates toward zero; remainder follows the dividend's sign. Division or remainder by zero traps (`TRAP_DIV_ZERO`). The `INT_MIN / -1` edge wraps to `INT_MIN`, and `INT_MIN % -1` is zero.
- Positive decimal Q8.8 literals round to the nearest raw 1/256 unit, with exact half-way cases rounding up; unary negation is applied after literal conversion, giving ties away from zero for negative literals. Parsing uses decimal integer arithmetic over a nine-digit fractional prefix rather than binary floating-point.
- Q8.8 `*q` computes the signed 32-bit product followed by an arithmetic right shift of eight bits. It is not nearest rounding; negative fractional products therefore round toward negative infinity. `from_q8` uses the same signed arithmetic-shift interpretation.
- Expression operands, function arguments and statements evaluate left to right. Boolean `&&` and `||` are eager (not short-circuiting); both operands are evaluated in source order.
- No ambient random source is provided by this semantics version. Deterministic random behavior requires a future explicit, seed-locked capability.

Any change to these rules requires a new semantics version and matching Typed IR, MBIN2 and WASM golden tests. Legacy 16-bit and MBIN2 v2 wire contracts remain unchanged.


Implemented foundations (`MUNGIL_LANG_VERSION = '0.2.0'` in `src/engine/mungilLang.ts`) include:
- **Frontend & Lexer/Parser**: source bound 65,536 characters, token bound 4,096, AST depth 32, AST node bound 2,048; parser outputs are deeply runtime-frozen with readonly TypeScript node/array/span contracts; line (`//`, `#`) and multi-line (`/* ... */`, `MGL006`) comments; top-level `enum` declarations with qualified `Enum.Member` constant access (`MGL019`/`MGL020`/`MGL030`) and range operators (`..`, `..=`); decimal, hex (`0x..`), binary (`0b..`), numeric underscore separators (`1_000`), and Q8.8 fixed-point literals (`1.5q`, `-0.25q`); unary (`-`, `!`, `~`), full arithmetic/bitwise/shift/comparison/logical operators (`+`, `-`, `*`, `*q`, `/`, `%`, `&`, `|`, `^`, `<<`, `>>`, comparisons, `&&`, `||`), compound assignments (`+=`, `-=`, `*=`, `/=`, `%=`, `&=`, `|=`, `^=`, `<<=`, `>>=`), and counted `for ..` / `..=` loops (with `stepLabel` `continue` and constant-bound MBIN2 countdown lowering) alongside `while`/`loop`/`break`/`continue` (`MGL037` outside loop) plus compile-time zero-divisor rejection (`MGL036`) and non-`_` unused local variable warnings (`MGLW002`).
- **Intrinsics & Capability Sandbox**: `sinq`, `cosq`, `mulq`, `lerpq`, `min`, `max`, `clamp`, `abs`, `sign` (lowered identically across Typed IR, WASM, and 32-bit MBIN2 via arithmetic `MULQ` shifts), `to_q8`, `from_q8`, plus capability-gated `emit`, `spawn3d`, `roty`, and `mem_load`/`mem_store` (constant 0..63 slots for both MBIN2/WAT; dynamic `i32` slots checked at runtime on Typed IR/WAT with `TRAP_MEM_OOB`).
- **Typed IR Verifier, Optimizer & Targets**: fail-closed structural `verifyTypedIr` (capability vs intrinsic audit, register/slot/label bounds, cycle checks), `optimizeTypedIr` (copy-alias forwarding, constant folding, algebraic identities, unreachable-code and fallthrough-jump pruning), deterministic `evaluateTypedIr` oracle, `lowerTypedIrToAssembly` (with straight-line compaction + MBIN2 14-register linear scan), and deterministic gas-metered `lowerTypedIrToWat` (`TRAP_DIV_ZERO` + `INT_MIN / -1` WASM overflow safety + embedded `SIN_Q8_LUT` + `$pc` `br_table` dispatch).
- **Zero-GC Register VM & Developer Workbench**: `src/engine/bytecode.ts` adds zero-allocation `computeWordsChecksumHex`, `RegisterVmScratchState` + `runRegisterVmReuse` for steady per-frame mobile loops, hex immediate parsing (`#0x..`), and `disassembleMungilBinary`; `DeveloperToolsPanel.tsx` integrates a local `Mungil Lang` workbench (`.mg` and `.mgasm` compilation, presets including `enum_for_patrol`, Typed IR / Disassembly / WAT inspection, and sandboxed VM execution), verified by 64-sample seeded unoptimized-IR / optimized-IR / MBIN2-VM / WASM differential tests. The current type set is `i32`, `q8`, `bool`, and `void`; module imports, structs, vector types, native LLVM/machine-code output, and JIT remain future work.
- **Unified Cross-Domain Contracts (`src/engine/canonicalContracts.ts`)**: versioned validators for `CANONICAL_SIMULATION_PHASES` (`input -> ai -> physics -> scripts -> events -> render`), `CanonicalAudioBusContract`, `CanonicalSceneGraphContract` (finite coordinates, unique acyclic IDs, draw-call and triangle ceilings), and `CanonicalMungilProgramContract` (`mungil-ir-v1` capability whitelist, MBIN2 word cap, 64-word RAM bound, gas limit) execute under `verifyCrossSubsystemConformance`.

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

`POST /api/mcp` supports two distinct dispatch paths without conflating their lifecycle rules:
1. **Modern stateless `2026-07-28` JSON POST core (`src/engine/mcpModernProtocol.ts`)**: validates plain-object/depth-bounded JSON payloads (`<= 12` nesting depth, rejecting JSON-RPC batch arrays), routes `server/discover`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, and `prompts/list`/`prompts/get`, stamps `MCP-Protocol-Version: 2026-07-28` on HTTP `200`/`202` replies, and exposes 10 bounded tools (including `mungil.verify_canonical_contract` and `mungil.compile_and_run_mungil`), 3 read-only JSON resources (`mungil://engine/capabilities`, `mungil://engine/canonical-contracts`, `mungil://engine/mungil-lang-spec`), and 2 prompt templates (`game_concept_to_blueprint`, `mungil_script_authoring`).
2. **Legacy stateful initialize/session route**: explicitly supports legacy revisions `2024-11-05`, `2025-03-26`, and `2025-11-25` via `McpSessionStore` and `Mcp-Session-Id` (negotiating unknown well-formed revisions to `2025-11-25`, never advertising `2026-07-28` as a legacy session protocol).

Full Streamable HTTP `GET` SSE framing, `Last-Event-ID` resumability, MRTR/`input_required` multi-step flows, and task cancellation remain unimplemented future work (#121). Do not claim complete Streamable HTTP conformance until official cross-client fixtures pass.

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

Supported image provider IDs are `auto`, `local-fast-raster`, `stable-diffusion-webui`, `comfyui`, `cloudflare-workers-ai`, `stability-ai`, `huggingface`, and `pollinations-ai`. Pollinations uses a server-only `sk_` secret, a single backend-configured model, and is excluded from automatic routing while `MUNGIL_AI_FREE_ONLY=true`.

- The local raster adapter and hosted adapters use the same sanitized `GenerationContext`, enriched prompt and effective variation salt.
- Cloudflare Workers AI and Stability AI accept request-scoped credentials. ComfyUI and Stable Diffusion WebUI use server-side endpoint/workflow configuration.
- The provider adapter validates model IDs, request bounds, response MIME type, dimensions and image byte limits before caching.
- Successful hosted images are cached as MPAK7 texture assets. The API still returns a data URL as well as the cache key; this duplicates image bytes in transit and memory, so object-storage delivery/streaming remains a performance improvement.

### Variation and repeat avoidance

The base seed and variation salt are separate inputs. A fresh salt is allocated when the caller omits one. The concept diversifier may adjust the salt when a recent variant signature collides; the effective salt returned by the diversifier must be propagated to the image provider, local renderer, derived seed, cache metadata and response. Do not report the original client salt when a collision-adjusted salt was actually used.

### Security boundary and unresolved work

The current mainline no longer treats Origin, Referer or Fetch Metadata as authentication. Route families use distinct server-verified principals:

- The shared browser/API middleware resolves the opaque MCP OAuth session cookie through the durable OAuth store, or falls back to the server-only `MUNGIL_API_TOKEN` bearer service principal. A missing/invalid session does not become authenticated merely because the request carries an allowed Origin or Referer. The API-token verifier has an explicit zero-config bypass only in `NODE_ENV=development` or `test`; production requires a strong configured server token.
- AI/media routes accept a verified Firebase ID-token bearer as a distinct `firebase-user` principal, a valid server API bearer as a service principal, or the shared OAuth session/service-token path where that route contract allows it. Invalid bearer tokens fail closed rather than falling back to cookie or development-open behavior.
- Provider Vault routes use the dedicated Firebase-only identity boundary; OAuth cookies and machine service tokens are not substitutes for the authenticated Firebase owner.
- Origin is checked as a CSRF boundary for cookie-authenticated state-changing requests. Referer and Fetch Metadata are not identity signals.

Regression coverage in `src/engine/serverHttp.integration.test.ts` asserts that Referer and Fetch Metadata alone cannot authorize protected reads, originless mutations are rejected, allowed Origin alone cannot authorize MCP, and authenticated OAuth subjects are isolated for image edit sessions. These source-level controls resolve the previously documented Origin/Referer-as-authentication flaw; they do not by themselves prove production deployment configuration or end-to-end user acceptance.

Remaining production gates tracked by issue #110 include a populated and reachable canonical shared Redis token, distributed multi-instance quota behavior, authenticated production smoke tests, provider spend ceilings and monitoring, and verified deployment readiness. Never place server provider keys or `MUNGIL_API_TOKEN` in browser code. Process-local budgets remain non-distributed and cannot be represented as DDoS protection.

## MBIN2 deterministic conformance tests

The canonical Web test command includes `src/game/mungilBytecodeProperty.test.ts`. Its seeded source fixtures compare the reference Typed IR evaluator with both unoptimized and optimized assembly after a real MBIN2 encode/decode round trip. This verifies the full lowering and container boundary rather than executing only the in-memory assembler instruction array.

The conformance suite also verifies bounded typed-array subviews, checksum rejection, wrong magic, truncated and trailing payloads, plus deterministic disassemble/reassemble byte identity. These checks establish format integrity and deterministic compatibility; they do not establish cryptographic authenticity or code-signing provenance.


## Mungil bounded multi-module resolution

The typed compiler accepts explicit top-level `import path.to.module` declarations after the optional `capability` declaration. Imports are open imports: declarations from the entry module's reachable dependency closure are linked into a shared unqualified symbol table. Duplicate function, constant or enum names across that closure are rejected rather than resolved by source order.

Use `compileMungilProject(moduleSources, entryModule, options)` for any source that declares imports. `compileMungilSource()` rejects imported modules so a single-file compile cannot silently skip dependency resolution. `allowedImports` is an exact module-name allowlist and defaults to deny all imports. Missing modules, disallowed imports, cycles, duplicate symbols, undeclared module-local capabilities and globally denied capabilities have distinct diagnostic codes.

The resolver uses iterative graph traversal and deterministic Kahn topological ordering (alphabetical tie-breaking), so module source order cannot change the linked function order. It applies fixed budgets: 64 module sources, 1 MiB aggregate source, 32 imports per module, 16 path segments, 128 characters per module identifier, 8,192 AST objects per module, and 65,536 AST objects across the whole project. The default project output is deterministic Typed IR; MBIN2 assembly is opt-in and is refused when the IR contains user-function call instructions because the legacy register assembler does not encode the call/return ABI. Intrinsics already supported by MBIN2 remain available.

The project linker reuses the existing parser, symbol/type checker, Typed IR lowering, optimizer, evaluator and WASM/MBIN2 backends. It does not alter the MBIN2 v2 wire format or legacy 16-bit bytecode.

## Mungil lexer v0.2: identifier and source-coordinate contract

The current `.mg` lexer uses a deliberately portable ASCII identifier grammar:

- Identifier: `[A-Za-z_][A-Za-z0-9_]{0,63}` (1–64 ASCII characters).
- Keywords are ASCII and case-sensitive. The lexer does not apply locale-sensitive case folding.
- Unicode code points are not accepted as code tokens. A non-ASCII code point outside a comment produces the stable `MGL007` diagnostic; this includes accented letters, combining marks, supplementary-plane letters and bidirectional control characters.
- Line and block comments may contain Unicode because comments are skipped as source text and do not create tokens.
- Source offsets and columns are measured in UTF-16 code units, matching JavaScript string indexing. Offsets are zero-based; line and column values are one-based. A supplementary-plane character occupies two code units.
- Diagnostics render rejected code points as uppercase `U+XXXX` / `U+XXXXXX` notation rather than echoing the raw character. This avoids terminal/UI ambiguity from control and bidirectional characters.

No Unicode normalization, locale folding or confusable-character equivalence is performed. This is intentional for deterministic identifiers across the TypeScript, Kotlin, WASM and C99 toolchains. Unicode identifiers require a separately versioned grammar, a pinned Unicode data version, normalization/collision policy, and cross-target golden fixtures; they must not be enabled implicitly.
