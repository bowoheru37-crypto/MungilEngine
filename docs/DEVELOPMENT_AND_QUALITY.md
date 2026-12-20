# Development, Verification and Quality

## 1. Toolchains

### Web / TypeScript

Use the lockfile-selected Node toolchain and install dependencies reproducibly.

    npm install --prefer-offline --no-package-lock --no-audit --no-fund
    npm test
    npm run lint
    npm run build

Asset optimization and source/security checks:

    npm run assets:optimize
    bash scripts/run-security-scan.sh
    bash scripts/run-static-analysis.sh

### Android

Current documented toolchain:

| Component | Version |
|---|---:|
| Gradle | 9.9.4 (pinned in Wrapper, Android CI and dependency graph submission) |
| Android Gradle Plugin | 9.1.1 |
| Kotlin Gradle Plugin | 2.2.21 |
| JDK | 17 |
| Android compile/target SDK | 36 |
| Android minimum SDK | 21 |

The repository includes checked-in Gradle Wrapper scripts and JAR. The Wrapper, Android CI and Gradle dependency graph submission are aligned at Gradle 9.9.4, with the official distribution SHA-256 pinned in `gradle-wrapper.properties`. AGP 9.1.1 requires Gradle 9.3.1 or newer. The full Android/API 21 matrix must pass on this exact update before the alignment is considered accepted. Required local tasks:

    ./gradlew :app:testDebugUnitTest --no-daemon
    ./gradlew :app:assembleDebug --no-daemon
    ./gradlew :app:assembleRelease --no-daemon
    ./gradlew :app:connectedDebugAndroidTest --no-daemon

API 21 emulator install/launch compatibility smoke and API 36 GLES3 instrumentation cover different slices. A green emulator job does not replace physical low-memory Android, ARMv7/ARM64, thermal, battery and long-session testing. GLES3 is capability-detected; API 21 does not imply GLES3 support on every device.

The canonical feature inventory and dependency order are maintained in [Mungil World Engine implementation roadmap](MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md).

### Portable C99

Portable Core CI builds with GCC and Clang, warnings enabled, plus AddressSanitizer/UndefinedBehaviorSanitizer and native tests. A local native build uses CMake:

    cmake -S portable-core -B portable-core/build -DCMAKE_BUILD_TYPE=Debug
    cmake --build portable-core/build --parallel
    ctest --test-dir portable-core/build --output-on-failure

### WebAssembly

Activate an Emscripten SDK and use the portable-core CMake target:

    emcmake cmake -S portable-core -B portable-core/build-wasm -DMUNGIL_BUILD_TESTS=OFF -DMUNGIL_BUILD_WASM=ON -DCMAKE_BUILD_TYPE=Release
    cmake --build portable-core/build-wasm --parallel

The output is the narrow portable-core module and JavaScript facade described in the WASM component README. This does not compile the entire Android or TypeScript engine to WASM.

## 2. Continuous integration

The maintained workflows and their responsibilities are catalogued in [GitHub Actions development history and policy](GITHUB_ACTIONS_HISTORY_AND_POLICY.md):

- .github/workflows/web-ci.yml — Web/TypeScript, source security/static analysis, CodeQL and Dependency Review.
- .github/workflows/android-ci.yml — Android JVM/build/APK, GLES3 instrumentation and API 21 compatibility smoke.
- .github/workflows/gradle-dependency-submission.yml — resolves the Gradle graph on main and submits a dependency snapshot for GitHub Dependency Graph, Dependabot and Dependency Review.
- .github/workflows/portable-core-ci.yml — GCC/Clang, sanitizers, WASM and fuzzing.
- .github/workflows/cloud-run-backup.yml — Cloud Run container smoke and conditional backup deployment.
- .github/workflows/mungil-api-token.yml — focused API-token generator tests.
- .github/workflows/bootstrap-github-environments.yml — controlled Production/Preview/Development environment bootstrap.
- .github/workflows/prune-merged-branches.yml — manual, dry-run-first branch maintenance.

CI is evidence for the tasks it actually executes. It does not prove all browser/WebView behaviors, physical-device stability, production deployment or feature parity. A PR head and the post-merge main commit require separate verification.

### Dependency advisory audit

- Web CI runs `bun audit` immediately after the frozen `bun ci` install. It audits the complete locked dependency graph, including development/tooling dependencies; run `bun audit --production` locally to distinguish the runtime-only graph.
- The current root override `glob: 14.0.9` is a temporary compatibility guard for the single `workbox-build` glob dependency in this lock graph. `vite-plugin-pwa@2.0.0` resolves `workbox-build@7.4.1`, whose published dependency range is `glob ^11.0.1`; that range cannot select the fixed glob 14 line. The override allows the Workbox glob path to use `glob@14.0.9` and its compatible `minimatch@11` dependency while leaving the unrelated `filelist -> minimatch@5` path unchanged.
- Keep this override at the root because the CI-pinned Bun 1.4.5 and committed `bun.lock` v2 are compatibility requirements. Do not convert this lockfile to v3 as part of this fix. The current lock graph has only one `glob` consumer; review the graph again if new packages begin depending on glob.
- Remove the override only after a published Workbox release accepts a fixed `glob` range and the PWA build, service-worker generation, full tests and advisory audit pass without it. Track the upstream range issue at https://github.com/GoogleChrome/workbox/issues/3599.
- Never apply a broad `minimatch` override merely to clear the report. Keep unaffected versions on their declared compatible ranges and verify the actual resolved graph after each update.

## 3. Required test classes

| Layer | Required evidence |
|---|---|
| Contracts and schemas | Type checking, runtime schema tests, unknown-field and wrong-type rejection |
| Binary formats | Golden fixtures, exact length/checksum, migration, corruption and atomic-failure tests |
| Algorithms | Boundary/property tests, deterministic replay and differential oracle checks |
| Untrusted input | Fuzzing, path/size/depth limits, malformed archives and parser-negative tests |
| Lifecycle | Repeated start/stop, cancellation, pause/resume, process restart, context loss and idempotent release |
| Platform | Android JVM + emulator instrumentation, browser automation, native GCC/Clang |
| Release | Reproducible build, dependency/license review, artifact checksums, rollback notes and signed provenance |

The C99 fuzz coverage includes world-save deserialization and RLE. That is not exhaustive coverage of project JSON, ZIPs, GLB, Android SAF, scripts or all importers; add dedicated targets when those parsers change.

Mungil `.mg` source fuzzing is maintained in `src/game/mungilSourceFuzz.test.ts`: 10,000 fixed-seed source mutations exercise lexer/parser determinism, bounds, diagnostic spans, immutable AST publication and exception safety. The full compiler path is sampled every 128 mutations. Typed IR/WASM gas exhaustion parity and capability-denial checks remain in `src/game/mungilLang.test.ts`; this TypeScript campaign does not replace native libFuzzer/AFL++ or sanitizer coverage.

## 4. Security boundaries

- Set exact MCP browser origins using MCP_ALLOWED_ORIGINS; never use wildcard or trust Host/X-Forwarded-Host headers.
- Require a cryptographically random server-only MUNGIL_API_TOKEN of 32–512 UTF-8 bytes outside explicit development/test mode. Missing or weak production configuration fails closed. A trusted gateway must authenticate the caller before injecting the token; never expose it in browser bundles or APKs.
- Rate-limit MCP, generation, guide and image requests before authentication/body parsing; the bounded in-process store limits key memory and counts failed token attempts. Keep provider secrets server-side and never log or export them.
- Configure Express proxy trust to the exact verified hop count: Vercel defaults to one hop because its edge overwrites `X-Forwarded-For`; other hosts default to zero. Do not set `trust proxy=true` or trust arbitrary forwarded headers. A wrong hop count can let clients spoof IP-based limits. See [Vercel request headers](https://vercel.com/docs/headers/request-headers) and [Express behind proxies](https://expressjs.com/guide/behind-proxies/).
- Keep request-specific byte caps, compressed-body rejection, parser-error normalization, in-flight gates, upstream timeouts and bounded stores enabled. Origin checking is not authentication.
- Process-local limits do not stop distributed floods. Public production still requires verified gateway identity, shared quotas, WAF/DDoS mitigation, provider spend caps, trusted proxy/TLS configuration and deployment smoke tests.
- Validate URL scheme/origin, deny unsafe redirects, prevent SSRF/localhost abuse and use least-privilege network access.
- Treat HTML/SVG, ZIPs, project formats, model output and generated code as hostile data. Sanitize or reject active content; do not execute imported scripts.
- Android cleartext permissions are platform-level policy; provider URL checks are still mandatory. Prefer HTTPS and narrow debug loopback exceptions.
- Keep actions pinned and least-privilege; review dependency provenance, CodeQL alerts, lockfiles and licenses.

## 5. Performance and reliability evidence

Record before/after under the same workload, build and device. At minimum record:

- cold/warm startup;
- frame-time p50/p95/p99 and dropped-frame ratio;
- input-to-frame latency;
- Java, native, GPU/texture and audio memory, peak and steady;
- CPU/GPU utilization and thermal state;
- asset compressed/decompressed bytes, peak decode memory and decode duration;
- audio underruns, start/stop timing and resource-release correctness;
- crash/ANR counts, soak duration and lifecycle cycles;
- APK/AAB/Web bundle size and checksums;
- inference latency, context/output caps, cancellation and provider request cost.

No estimated target may be reported as a measured result. Do not claim “zero NPE/OOM/ANR/leak/lag/vulnerability”; state tested scope and known residual risk.

## 6. Release acceptance

1. Required exact-head source, test, build, security and dependency checks pass.
2. Review is complete; no unresolved critical/high finding remains without a documented security decision.
3. Import, save and schema compatibility tests pass; malformed input leaves live data unchanged.
4. Lifecycle and cleanup tests pass for all newly owned resources.
5. Target browser/Android/device matrix is run and unsupported features are disclosed.
6. Physical low-memory device soak covers FPS/frame pacing, memory, audio, thermal state, ANR and recovery.
7. Release artifacts have checksums, provenance, license/dependency inventory and rollback path.
8. Post-merge mainline CI passes. External Vercel quota errors are deployment blockers, not proof of success or source-code failure.

## 7. Continuous development handoff and CI evidence

Every ChatGPT-assisted or human development run must leave the repository in a state that the next contributor can resume without repeating completed investigation or reintroducing superseded code. This section defines the operating procedure; it does not replace the live GitHub state or the subject-specific contracts.

### Before changing code

1. Refresh `main`, all open PR metadata/diffs, relevant issue threads, and exact head SHAs. Never assume a prior run's branch, PR, mergeability or CI result is still current.
2. Read the latest [Roadmap and Status](ROADMAP_AND_STATUS.md), the relevant subject contract, and the latest continuation notes already present in the PR/issue. Search existing code, tests, docs and prior decisions before designing a new owner or repeating external-reference research.
3. Inspect the latest Actions runs for each exact PR head. For failed, cancelled or inconclusive runs, fetch the failed job list and decoded logs; identify the first causal error, affected matrix legs, skipped downstream checks and whether the failure is source, infrastructure, quota or environment related. A green run on another SHA is not evidence for the current head.
4. Build a small evidence ledger: observed fact, source/commit/run/job, confidence, consequence, and next verification. Distinguish verified behavior from inference, design proposal and unverified external claims.
5. Preserve correct existing code. Do not rewrite a subsystem, add a duplicate API, or change expected test values merely to silence a failure. First establish the canonical owner and semantic contract.

### During implementation

- Make one coherent, reviewable change set per concern. Keep frozen wire formats, ABIs and language semantics unchanged unless a separately versioned compatibility decision is approved.
- Add a regression test that fails on the pre-fix behavior, plus boundary, malformed-input, differential and optimized/unoptimized coverage appropriate to the change.
- Reuse existing fixtures, helpers, reference sources and dependency pins. Record why a new dependency, abstraction, backend or external reference is necessary.
- Keep work bounded: explicit memory, stack, recursion, instruction/fuel, iteration, output and wall-clock budgets. Measure performance and artifact size under a reproducible workload; never turn targets into claimed results.
- Update the canonical subject document only when implementation evidence or an approved contract changes. Update this file only when the development/CI operating procedure changes. Update the live roadmap for material PR, issue, blocker, merge or validation-state changes.

### At the end of every run

1. Re-fetch the current branch head and exact-head Actions runs. If runs are still in progress, record them as pending; if failed, read logs before diagnosing. Never mark a task complete from a workflow name or summary badge alone.
2. Record commit SHA, changed paths, PR/issue links, workflow/run IDs, job conclusions, test commands and results, skipped checks, known risks, blockers and the next concrete action in the existing PR conversation and canonical live roadmap when material.
3. If no source change was safe, record the evidence and why implementation was deferred. An investigation-only run is still useful when it prevents a false fix or duplicated work.
4. Before merge, inspect the complete diff, base/head divergence, mergeability, security/dependency findings and all required exact-head checks. After merge, verify the resulting `main` SHA and its post-merge CI separately.
5. Do not merge, force-push, rewrite history, close an issue or claim completion without the required evidence and authorization.

### Avoiding repeated research and documentation drift

- Treat code, tests, exact-head Actions logs, frozen contracts and the canonical documentation index as the source of truth, in that order for implemented behavior.
- Keep durable reference findings in the existing [Research and Provenance](RESEARCH_AND_PROVENANCE.md) owner or the relevant subject contract. Record source URL, access/review date, the exact claim it supports, version/date and limitations. Reuse that record while the source remains applicable; re-check only when the version, claim, implementation target or upstream status changes.
- Do not create a new dated status document for each run. Append meaningful activity to the existing live roadmap and PR/issue thread; preserve dated continuation audits as historical evidence only.
- When a new document is unavoidable, first search `docs/README.md` and the existing canonical owner, state its unique scope, link adjacent contracts, and add one index entry. Consolidate or redirect overlapping material rather than allowing parallel specifications.

### Mungil Language-specific gates

For compiler, VM, standard-library, optimizer or backend changes, track the full path: source syntax → lexer/parser → semantic/type checking → Typed IR → verifier → optimizer → reference evaluator → backend lowering → encoded artifact → runtime/host ABI. A feature is supported only on the exact targets whose shared conformance fixtures pass.

- Preserve `mungil-semantics-v1`, Typed IR v1, MBIN2 v2, WASM Host ABI v1, C99 ABI v1 and Android API 21 compatibility. A proposed extension is not implemented support.
- Use the Typed IR/reference evaluator as the differential oracle where it is normative; compare return values, traps, mutated memory/state, emitted events and work/fuel, not only compilation success.
- For register allocation and instruction lowering, test live-range overlap, aliasing, scratch-register clobbering, control-flow joins/back-edges, label relocation, signed overflow, boundary values and optimized/unoptimized execution.
- Keep backend support explicit per operation. Do not claim Python/C#/Kotlin/Java/C++/Rust interoperability from syntax resemblance; define stable FFI/ABI, ownership, error, threading, memory and versioning contracts and prove each adapter independently.
- Keep the minimal language/runtime small. Put optional domains and host integrations behind capability-gated, link-on-use modules; do not import the entire math, physics or media catalogue into the core runtime.
- Require shared versioned fixtures across TypeScript reference, MBIN2, WASM, C99 and Kotlin/Android for every target claimed as supported. Exact equality applies to deterministic integer/fixed-point profiles; floating-point profiles need explicit tolerance and exceptional-value policies.
