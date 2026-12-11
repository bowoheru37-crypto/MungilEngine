# MungilEngine — Production Continuation Prompt

Use the repository's current checked-out state as the source of truth. Continue development of `bowoheru37-crypto/MungilEngine` until it meets the production-readiness gates below. Do not merely produce a plan: inspect, implement, test, document, commit and verify each safe, cohesive milestone.

## Initial synchronization

1. Fetch the latest repository state, current branch and HEAD SHA. Inspect the open procedural-art PR and its latest exact-head CI.
2. Inspect `README`, architecture/roadmap documents, Mungil Language and Typed IR, MBIN2 v2, assembly compiler/disassembler, WASM Host ABI v1, C99 backend, Android API 21 configuration, procedural drawing/humanoid/material/texture/render/export code, tests and workflows.
3. Reconcile this prompt with actual code. Mark every item implemented, partial, missing, blocked or obsolete. Never infer implementation from documentation alone.
4. Keep the existing PR draft unless its full release/merge criteria are met and explicit authorization to merge is present.

## Architecture lock

Maintain one ecosystem:
`Mungil source → canonical Typed IR v1 → verifier/optimizer → MBIN2 v2 + register VM | WASM/WAT + Host ABI v1 | C99`.
Assembly remains a round-trippable view of the existing instruction set. TypeScript and Kotlin are adapters, not independent language/runtime implementations. Reuse existing renderer, geometry, material, asset, scheduler and diagnostics owners. No parallel DSL/parser/AST/IR/VM/ISA/ABI or duplicated service registries.

Preserve Mungil v1, Typed IR v1 semantics, MBIN2 v2, WASM Host ABI v1 and Android minSdk 21. Any proposed breaking change must be versioned and accompanied by migration and conformance tests. Keep API 21 and low-end ARM support as hard design constraints.

## Ordered engineering programme

### Gate 0 — Exact-state audit and CI stabilization
- Establish the actual head SHA and exact-head web, Android, API 21, CodeQL, dependency-review and deployment workflow results.
- Inspect failed/pending job steps and logs. Fix root causes, not symptoms. Re-run affected workflows.
- Run format, lint, typecheck, unit, integration, Android build/instrumentation and security checks using repository scripts.
- Record baseline benchmark and artifact sizes before optimization.

### Gate 1 — Mungil toolchain conformance
- Audit source parser/typechecker, canonical Typed IR, verifier, optimizer, MBIN2 encoder/decoder/VM, assembly round-trip, WAT/WASM and C99 backend contracts.
- Build a shared conformance corpus covering arithmetic, fixed-point/numeric behavior, control flow, geometry primitives, memory bounds, capability rejection, gas exhaustion, malformed input and deterministic replay.
- For each declared common feature, compare Typed IR reference execution with MBIN2 VM, validated/executed WASM and compiled C99. Report unsupported target features explicitly; never label code generation as runtime parity.
- Current C99 backend is bounded to 128 i32 register slots per function. Add a liveness-aware register reuse strategy or a separately justified bounded spill model; preserve the existing cap until stack/resource analysis and conformance tests prove a safe change.
- Add reproducible C99 compilation with strict warnings and ASan/UBSan where supported. Validate WASM with the repository's validator/runtime.
- Ensure assembly disassembly/reassembly preserves instruction words and rejects malformed programs safely.

### Gate 2 — Canonical geometry and math foundation
- Inspect existing math, geometry, CAD and rendering modules before adding anything.
- Define and test canonical scalar/fixed-point policy, vectors, matrices, quaternions, transforms, bounds, rays, planes, curves/splines, mesh indices, normals, tangents, UVs and coordinate conventions.
- Define overflow, NaN/infinity, precision, determinism and error semantics.
- Expose supported operations through the existing Mungil standard library and Typed IR, then lower from that same IR to MBIN2, WASM and C99.
- Avoid duplicating math kernels in the procedural generator. Add benchmarks and differential tests.

### Gate 3 — Procedural drawing and 3D asset quality
- Extend the existing art pipeline and preserve seed/variation determinism and explicit prompt constraints.
- Improve geometry/topology, face landmarks, facial planes, hands, feet, body proportions, pose mechanics, hair curves/grooming, garment panels and accessories as independently testable stages.
- Replace fragile color-based semantic material classification with stable semantic IDs/masks and UV/material regions.
- Improve PBR base-color/normal/roughness/metalness/AO and physically plausible material response with correct color spaces, deterministic textures and explicit resource disposal.
- Add lighting, camera, shadows, renderer quality tiers and memory-aware LOD.
- Keep stylized and lightweight modes functional. High-quality modes must degrade explicitly on low-end devices.
- Validate visual output with curated licensed references, objective geometry/material checks and documented human review. Never promise photorealism without visual acceptance evidence.

### Gate 4 — Export and runtime
- Test browser-side GLB export in a real browser with DOM canvas and texture encoding. Re-import exported GLB using an independent parser/consumer and validate meshes, materials, textures, transforms, skeletons, animations and bounds.
- Validate PNG/EXR and other declared formats; verify color spaces, metadata and deterministic output where promised.
- Test runtime loading, resource lifetime, cancellation, context loss, malformed assets and graceful failure.
- Validate WASM sandbox/host calls and MBIN2 execution under bounded fuel, memory, stack and output budgets.

### Gate 5 — Android API 21 and low-end device acceptance
- Keep `minSdk 21`. Audit every dependency manifest, bytecode/API reference, native ABI and resource qualifier.
- Guard post-API-21 APIs with verifier-safe fallbacks. Keep GLES3 optional; ensure supported GLES2/Canvas fallback behavior.
- Run API 21 debug and minified-release install/launch and instrumentation as available.
- Validate ARMv7 and ARM64 packaging, JNI loading, graphics/audio/input/storage/network/lifecycle paths.
- Profile representative low-end physical devices: cold start, APK/AAB size, peak PSS, allocation/frame, CPU/GPU, frame pacing, thermal/battery behavior, audio underruns and long-session stability.
- Document device matrix and known limitations; emulator smoke alone is not full device acceptance.

### Gate 6 — Security, reliability and operations
- Threat-model parser/compiler/VM, imported assets, archive handling, network access, plugins/MCP, AI provider routes, storage and update mechanisms.
- Enforce least-privilege capabilities, bounded inputs/resources, path/MIME validation, SSRF protections, secret isolation, authorization and audit logging.
- Review dependency vulnerabilities, licenses, provenance, lockfiles, SBOM and reproducible build inputs.
- Test crash recovery, backup/restore, data migration, rollback, observability, telemetry privacy, rate limits and graceful degradation.
- Add operational runbooks for release, rollback, incident response and compatibility support.

### Gate 7 — Release candidate and production decision
- Run the full exact-head CI and all applicable conformance/acceptance suites.
- Produce reproducible release artifacts and checksums using the approved signing/secret process. Never expose signing keys.
- Publish compatibility matrix, supported feature matrix, performance baselines, known limitations, upgrade/migration guide and operator documentation.
- Resolve all critical/high issues or document an explicitly approved risk exception.
- Provide a release-readiness report with evidence links. Do not mark production-ready if any mandatory gate is missing.
- Do not merge or publish a release without explicit authorization.

## Execution rules

For each milestone:
1. State the exact baseline SHA and acceptance criteria.
2. Inspect current owners and tests; implement the smallest cohesive patch.
3. Add regression, boundary, invalid-input, determinism, parity and performance tests as relevant.
4. Update architecture/API docs and release notes.
5. Run checks locally/through repository scripts; then push and inspect CI for the exact new SHA.
6. Fix failures and repeat until green or clearly blocked.
7. Commit with a descriptive message and keep the PR draft.
8. Report changed files, commit SHA, test commands/results, CI links, residual risks and the next milestone.

Do not fabricate command output, CI success, visual validation, hardware tests, benchmarks or support claims. Separate facts from assumptions. If a dependency, tool or physical device is unavailable, create a precise blocked item and continue with independent safe work.

## Immediate next action

Start at Gate 0. Verify the current branch and exact-head CI for the latest commit, inspect any pending/failed jobs and fix them. Then inspect the current procedural kernel and geometry standard-library surface. Continue with the smallest missing, testable cross-target geometry primitive from the canonical Typed IR, proving parity through the existing MBIN2/WASM/C99 pathways before expanding the API.
