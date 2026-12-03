# RUN55: Android network policy, CI evidence and repository hygiene

Date: 2026-12-01
Base: `e44f478eff4e7e67db396d9de42c6bf3c442bbb5`
Scope: narrow follow-up to the uploaded RUN39 patch; no UI, navigation, gameplay, save-schema, or dependency changes.

## Applied changes

1. **Private-network HTTP compatibility.** Added Android Network Security Configuration and referenced it from the app manifest. Android's configuration cannot express arbitrary private IPv4 CIDR ranges, while LM Studio explicitly supports an opt-in for private LAN hosts. The platform setting is necessarily broader than the provider allowlist; it is not a host-level security boundary.
2. **Provider-side guardrails remain mandatory.** The active `LmStudioConfig.validateBaseUrl` path requires explicit opt-in and a private/loopback host for HTTP. The multimedia gateway restricts HTTP to exact loopback/emulator hosts, rejects redirects, and bounds payloads. The GitHub connector uses a fixed HTTPS endpoint. Do not add direct unvalidated HTTP call sites.
3. **CI evidence.** The Android workflow now reports the byte size of produced APK variants and uploads the release R8 mapping file for crash retracing.
4. **Archive hygiene.** Added root-level ignore rules for newly introduced ZIP/RAR/7z/GLB files. These rules do not untrack or delete existing repository content.

## Security trade-off

`base-config cleartextTrafficPermitted="true"` permits cleartext at the Android platform layer for all hosts. The application code's origin validation is therefore essential. A future design that can use HTTPS for all LAN providers should restore a platform-wide cleartext deny policy. Do not claim that the XML itself restricts traffic to private hosts.

## Repository cleanup policy

No existing archive, model, imported source, or historical run was removed or rewritten. `.gitignore` affects only untracked additions; tracked archives require a separate per-file reference and provenance audit before moving to Releases/Git LFS. History rewriting is out of scope.

## Validation

- Uploaded `mungil-core-v7.1` Node suite: 13/13 passed after fixing timestamp-zero sentinels for the frame clock and low-FPS dwell timer. The standalone core remains outside the Android Gradle source tree pending an explicit integration target.
- XML/YAML are structurally reviewed; GitHub Actions will perform Android JVM tests and debug/release assembly on this branch.
- Release mapping upload is configured to fail the job if R8 mapping is unexpectedly absent.
- Physical-device verification of LM Studio HTTP over a private LAN remains required; no device test is claimed here.

## Deferred item

The standalone `mungil-core-v7.1.js` and its Node tests are not wired into the current Android Gradle source tree. Timestamp-zero frame initialization and low-FPS dwell handling have been corrected and regression-tested in the reviewed standalone artifact. Integration remains deferred until its owning runtime and call sites are identified; it must not be copied into an arbitrary app path.
