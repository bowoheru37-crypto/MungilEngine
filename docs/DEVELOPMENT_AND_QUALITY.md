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
| Gradle | 9.9.3 (pinned in CI) |
| Android Gradle Plugin | 9.1.1 |
| Kotlin Gradle Plugin | 2.2.21 |
| JDK | 17 |
| Android compile/target SDK | 36 |
| Android minimum SDK | 21 |

The repository has no checked-in Gradle Wrapper; CI installs the pinned Gradle distribution. Required tasks:

    gradle :app:testDebugUnitTest --no-daemon
    gradle :app:assembleDebug --no-daemon
    gradle :app:assembleRelease --no-daemon
    gradle :app:connectedDebugAndroidTest --no-daemon

API 21 emulator install/launch compatibility smoke and API 36 GLES3 instrumentation cover different slices. A green emulator job does not replace physical low-memory Android, ARMv7/ARM64, thermal, battery and long-session testing. GLES3 is capability-detected; API 21 does not imply GLES3 support on every device.\n\nThe canonical feature inventory and dependency order are maintained in [Mungil World Engine implementation roadmap](MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md).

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
- .github/workflows/portable-core-ci.yml — GCC/Clang, sanitizers, WASM and fuzzing.
- .github/workflows/cloud-run-backup.yml — Cloud Run container smoke and conditional backup deployment.
- .github/workflows/mungil-api-token.yml — focused API-token generator tests.
- .github/workflows/bootstrap-github-environments.yml — controlled Production/Preview/Development environment bootstrap.
- .github/workflows/prune-merged-branches.yml — manual, dry-run-first branch maintenance.

CI is evidence for the tasks it actually executes. It does not prove all browser/WebView behaviors, physical-device stability, production deployment or feature parity. A PR head and the post-merge main commit require separate verification.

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
