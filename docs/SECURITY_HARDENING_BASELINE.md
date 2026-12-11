# MungilEngine Security Hardening Baseline

Status: active defensive engineering baseline; not a penetration-test certification.

## Scope

This baseline covers the browser Studio, Express API, provider adapters, MCP HTTP transport, asset intake and package resolution, Mungil bytecode/VM, WASM boundary, Android host, build pipeline, dependencies, and release artifacts.

## Security objectives

- Preserve confidentiality, integrity, and availability of projects, credentials, assets, and runtime state.
- Fail closed when production authentication, shared quotas, origin policy, or required validation is unavailable.
- Keep untrusted input bounded before parsing, decoding, rendering, or forwarding to providers.
- Keep provider credentials server-side and prevent credential forwarding across origins.
- Preserve MBIN2 v2, WASM Host ABI v1, and Android API 21 compatibility unless a separately versioned migration is approved.

## Threat model and required controls

| Attack surface | Threats to test | Required defensive controls |
|---|---|---|
| HTTP/API | Auth bypass, origin confusion, CSRF, header injection, request smuggling, oversized bodies, rate-limit exhaustion | Exact origin policy, bearer auth for machine clients, strict body limits, header validation, bounded concurrency, shared production quotas, safe errors |
| Provider adapters | SSRF, DNS rebinding, redirect credential leakage, oversized responses, timeouts, malformed provider payloads | Explicit endpoint policy, redirects rejected by default, no credential forwarding across origins, streamed byte caps, abort deadlines, response signature/type validation |
| Asset intake | Polyglots, MIME/extension mismatch, decompression bombs, path traversal, Unicode/case collisions, parser crashes | Magic-byte checks, canonical paths, bounded dimensions/frames/bytes, package-root containment, isolated parsers, transactional registry writes |
| glTF/GLB | Remote URI fetch, encoded traversal, sidecar ambiguity, buffer length mismatch, excessive expansion | Package-local resolution only, strict URI decoding, per-resource/aggregate/output caps, signature checks, preflight before and after rewrite |
| Mungil VM / MBIN2 | Forged handles, mutable verified code, invalid opcodes, jumps outside code, memory corruption, gas exhaustion | Verify once, private immutable snapshots, bounds-checked memory, bounded gas, generation-safe handles, deterministic trap states |
| WASM/native | ABI confusion, invalid pointers/lengths, memory growth abuse, host capability escalation | Versioned ABI, pointer/length validation, bounded memory, explicit imports, no implicit filesystem/network authority |
| Android | Exported component abuse, unsafe intents, cleartext traffic, excessive permissions, insecure storage | Non-exported components by default, explicit IPC permissions, Network Security Config, least privilege, encrypted secrets, API 21 compatibility tests |
| CI/CD and supply chain | Dependency compromise, poisoned workflow, token theft, artifact substitution, secret leakage | Least-privilege workflow permissions, pinned/reviewed actions, CodeQL, Dependabot, dependency review, secret scanning, protected release provenance |

## Current repository observations

- The integration branch already contains substantial controls for exact-origin CORS, bearer authentication, bounded request bodies, concurrency/rate limits, safe error handling, asset validation, package-local glTF sidecar resolution, and VM gas/bounds checks. These controls still require adversarial regression coverage and deployment verification.
- Dependabot configuration exists for npm and GitHub Actions.
- A pull-request Dependency Review workflow now checks dependency changes targeting `main`, fails on newly introduced high/critical advisories, and reports patched versions. The check still needs to run and be configured as a required status check in repository rulesets if merge enforcement is desired.
- Before this change, no dedicated CodeQL workflow was present in the inspected `.github/workflows` directory.
- A CodeQL workflow has now been added for JavaScript/TypeScript and Android/Kotlin, using the supported CodeQL Action v4 and the `security-extended` query suite.
- Image-generation provider requests and Brave Search now set `redirect: 'error'`; regression tests assert that the outbound clients reject redirects instead of following an unvalidated destination. This reduces redirect-based SSRF and credential-forwarding risk, but does not prove DNS-rebinding resistance for configurable hostnames.
- Image-generation provider endpoint validation now uses Node's `node:net` IP parser after WHATWG URL normalization, rejects IP-literal remote targets and reserved `.local`, `.internal`, and `.localhost` names, and retains only explicit HTTP loopback / Android-emulator development endpoints. Regression cases cover private, link-local, IPv6-local, metadata, reserved-name, and alternate numeric IPv4 forms. This is hostname/configuration hardening only; it does not pin DNS answers at connect time.
- GitHub currently reports PR #330 as draft and `mergeable_state=dirty`; the security workflow addition does not resolve existing branch conflicts.

## Required verification gates

1. Run CodeQL on the exact PR head; triage every alert and document accepted false positives.
2. Enable and review secret scanning and push protection in repository settings; rotate any credential found in history.
3. Run dependency review on every pull request and remediate reachable high/critical vulnerabilities.
4. Verify Android manifest exported flags, intent filters, network security config, storage, WebView, and permission declarations.
5. Exercise API authentication, origin policy, proxy trust, quota fail-closed behavior, request limits, and concurrent cancellation.
6. Fuzz parsers and validators with malformed, truncated, oversized, deeply nested, Unicode-confusable, and boundary inputs.
7. Verify redirect chains and provider endpoint policy against loopback, private, link-local, IPv6, metadata-service, and DNS-rebinding cases in an isolated test harness.
8. Run MBIN2 opcode/property fuzzing, WASM ABI conformance, malformed-module rejection, memory-boundary tests, and stale ECS handle tests.
9. Run the full Node 22/24/26 test matrix where supported, TypeScript/build checks, Android API 21 instrumentation/build checks, and device profiling.
10. Require successful checks and conflict-free merge state before removing draft status or merging.

## Security acceptance policy

- No known exploitable critical/high issue may remain without an explicitly documented risk acceptance.
- Security-sensitive behavior must have regression tests.
- No secret may be embedded in browser bundles, logs, test fixtures, or generated artifacts.
- Production controls must fail closed rather than silently degrade to process-local or unauthenticated behavior.
- Security claims must be based on exact-head scan/test results, not on workflow-file presence alone.
- Never describe the system as impossible to compromise; security is continuously verified and improved.

## Reference standards

- OWASP ASVS 5.0.0: https://asvs.owasp.org/
- OWASP Top 10:2025: https://owasp.org/Top10/
- GitHub CodeQL: https://docs.github.com/en/code-security/code-scanning
- GitHub dependency review: https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/about-dependency-review
- Android security best practices: https://developer.android.com/privacy-and-security/security-best-practices
- Android Network Security Configuration: https://developer.android.com/privacy-and-security/security-config
