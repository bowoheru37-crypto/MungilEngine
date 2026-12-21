# Security, Testing and Release

## Security principles

- Authenticate identity at the server boundary and authorize every resource by owner/tenant.
- Treat CORS as a browser policy, not authorization.
- Keep OAuth/provider/signing secrets server-side.
- Use shared durable storage for multi-instance state where the contract requires it.
- Bound request bodies, concurrency, execution time, queue sizes and provider spend.
- Validate all imported/generated data and reject unsafe or unknown capabilities.
- Never expose secret values in logs, Wiki pages, issue comments or build artifacts.

## Testing evidence

Relevant test classes include:

- Contract/schema validation and unknown-field rejection.
- Binary golden fixtures, checksum, exact-length and corruption tests.
- Property/differential tests and deterministic replay.
- Parser/import fuzzing and resource-budget tests.
- Lifecycle, cancellation, restart and cleanup tests.
- Web/TypeScript, Android JVM/emulator, GCC/Clang and WASM conformance.
- Dependency, license, artifact, SBOM and provenance review.

A check is meaningful only for the exact commit and job it executed. Report **passed**, **failed**, **skipped** and **inconclusive** separately.

## Release posture

The 21 December 2026 live status keeps production release on **HOLD** under issue #110. Authenticated production readiness, durable OAuth/session/revocation state, multi-instance Redis behavior, cross-tenant authorization, CSRF/edge protections, provider spend limits and authenticated health checks require evidence. Vercel Security Checkpoint responses must not be bypassed by weakening protections.

The live status file is authoritative and may change after this Wiki revision: [Roadmap and Status](../ROADMAP_AND_STATUS.md).

## Secret handling

Never put real credentials in examples. Use variable names only and link to environment documentation. Rotate any secret that has been exposed; do not reproduce it in documentation.
