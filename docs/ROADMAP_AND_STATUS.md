# Roadmap and Live Repository Status

**Verified:** 7 December 2026, 04:35 Asia/Jakarta  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Main HEAD:** `3581f5dd6c8bbd7e5bf1aa6c8d4e452cd3c2386b`  
**Open PRs:** 10 (including one stacked draft)  
**Open issues:** 7 (excluding PRs)

This is the single current status record. Implementation truth is the code, tests, exact-head CI and live GitHub metadata. Historical RUN reports are provenance only; do not copy old status counts forward.

## 1. Mainline already delivered

- **#139:** Game/Assets Library and Web Binary/WebAssembly inspection UI.
- **#140:** bounded binary pattern search with strict hex parsing and linear-time KMP.
- **#141:** fail-closed production API-token configuration, bounded request/rate/concurrency controls, inert imported HTML handling, bounded analysis inputs and validation-only WebAssembly module inspection.
- **#142:** local project deletion and transactional selected-asset deletion.

Main commit `3581f5d` is the merge of #141. The repository has separate Web/TypeScript, Android and Portable Core CI workflows. The prior exact-main Web/TypeScript and Android checks were reported successful; the latest main commit workflow evidence must be checked by SHA before each release decision. PR #144 has Android CI success on its current head; a matching Web CI run was not returned by the current PR-event query.

## 2. Active pull requests and disposition

| PR | Branch / purpose | Current disposition |
|---:|---|---|
| #144 | `docs/audit-baseline-2026-12-07` — documentation baseline | Documentation-only; Android run succeeded, Web exact-head run not confirmed. Keep until checks are complete. |
| #143 | `feat/meta-prompt-director-audio-visual` — Meta/Muse Wonder prompt director | 66 commits, 22 files, dirty against main, no PR-event CI run found. Do not merge until rebased, exact-head checks, API contract/security review and real provider/deployment verification. |
| #138 | `fix/security-p0-mainline-guards` — security controls | Overlaps #141. Its diff includes rate/concurrency additions and a suspicious escaped Bearer regex; do not merge wholesale. Compare each unique change and resolve security findings first. |
| #137 | `fix/cross-engine-project-iso-analyzer` — project/ISO analysis | Draft stacked on `feat/asset-workshop-zip-3d-preview`; keep both refs until retarget/rebase and exact-head validation. |
| #131 | `feat/unified-generation-contract-v1` — canonical generation contract | Draft, dirty against main. Preserve as a candidate contract implementation; reconcile with existing GameSpecV2/GenerationContext and issues #113/#114 before adoption. |
| #130 | `fix/p0-production-api-auth-fail-closed` — API authentication | Overlaps #141 and #138. Do not merge duplicate auth changes; compare for unique fixes and close only after issue/PR evidence is reconciled. |
| #129 | `fix/prompt-unicode-codepoint-bounds` — Unicode prompt bounds | Web and Android runs succeeded on its current head, but it is behind/dirty relative to main. Verify main has equivalent behavior before merge or closure. |
| #128 | `fix/audio-bytecode-input-bounds` — audio parser bounds | Web and Android runs succeeded on its current head; rebase and verify current code/test coverage before merge. |
| #127 | `feat/vercel-backend-provider` — Vercel backend/provider adapter | 63 commits, dirty against main; overlaps #143 backend routes/provider configuration. Resolve one canonical backend owner; verify Vercel deployment and persistence constraints. |
| #126 | `fix/backend-inflight-resource-guards` — pre-parse concurrency guards | Web and Android runs succeeded on its current head; compare with #141's mainline controls before deciding whether any unique code remains. |

Do not close or delete a branch based only on a similar title. PR #137's base branch is an active dependency. A successful workflow on an old head is not evidence for a changed/rebased head.

## 3. Active issues

| Issue | Scope | Next action |
|---:|---|---|
| #134 | Cross-engine project and optical-media adapters | Track PR #137; validate format-specific bounds and read-only behavior. |
| #123 | MCP schema, finite-number bounds and deterministic dispatch | Audit current `mcpRouter.ts` against every advertised schema; add missing conformance tests only. |
| #121 | MCP 2026-07-28 protocol compatibility | Verify current Streamable HTTP, negotiation, lifecycle and legacy compatibility against official protocol requirements. |
| #114 | Typed Mungil source language, AST, semantic checker and deterministic IR | Continue typed semantics, symbol/import resolution, IR validation, compiler diagnostics and fuzz/property tests. |
| #113 | Canonical engine contracts and deterministic subsystem integration | Define one versioned owner per domain; add Web/Android/C99/WASM conformance fixtures and migration tests. |
| #110 | Public backend exposure and abuse controls | Verify trusted edge identity, distributed quotas, WAF/DDoS policy, spend caps, trusted proxy/TLS and deployment smoke tests. |
| #106 | Quality governance and feature maturity | Keep the feature matrix evidence-based; record device/browser gaps separately from CI. |

## 4. Ordered execution plan

### P0 — security and repository governance

1. Treat #141 as the current security baseline; do not reintroduce older duplicate middleware.
2. Review CodeQL alerts against the exact current main SHA and remediate actual findings; never infer current alert status from an old PR description.
3. Verify public deployment token enforcement and gateway identity without reading or exposing secret values.
4. Add/verify distributed rate limits, identity-aware quotas, provider spend controls, WAF/DDoS mitigation, observability and deployment smoke tests.
5. Preserve main branch protection settings exactly as they are; no protection mutation is part of this work.
6. Retire only branches proven fully merged and unreferenced by open PR heads/bases, workflows, releases or recovery processes. Preserve all open PR dependencies and backup refs until separately approved.

### P1 — canonical contracts, compiler and VM

1. Audit existing contracts before introducing a new shared layer; one canonical owner per request, artifact, scene, asset, runtime and persistence boundary.
2. Reconcile #131 with Issues #113/#114 and existing GameSpecV2/GenerationContext; no parallel contract hierarchy.
3. Continue typed language frontend, AST/type checking, deterministic IR, assembler/MBIN2 encoding, verifier, bounded VM execution, traps/gas and reference-evaluator parity.
4. Add differential, golden, fuzz and property tests for compiler, assembler, bytecode decoder/verifier and runtime.
5. Verify MCP tool catalog/schema parity and modern transport compatibility for #121/#123.

### P2 — runtime and platform

1. Android low-memory behavior: allocation/GC, asset decode, lifecycle, storage, thermal state, ANR and sustained frame pacing.
2. Browser/WebView: import/export round trips, GLB/media preview, context loss, resource disposal and deterministic rendering.
3. Rendering/physics: GLES3/WebGL2 parity where supported, bounded scene/geometry, fixed-step simulation, collision and deterministic replay.
4. Audio: bounded parsing first, then streaming/ring-buffer mixer, sample clock, focus/route changes, cancellation, underrun and memory tests.
5. AI: provider-neutral routing, server-side credentials, bounded inference/cancellation/cost, deterministic local fallback and artifact verification.
6. Memory: bounded ownership, eviction, lifecycle cleanup and soak tests; distinguish application memory from model/provider state.

### P3 — repository quality and release

1. Keep seven canonical documentation categories: architecture, features/assets, technical contracts, development/quality, roadmap/status, research/provenance and repository maintenance.
2. Update those files in place; do not create another status snapshot or duplicate roadmap.
3. Consolidate issue/bug tracking by linking work to the canonical PR/issue rather than copying descriptions into new documents.
4. Run exact-head Web, Android and Portable Core tests, static/security scans, dependency review and production build.
5. Run browser/WebView and physical-device acceptance separately; publish measurements, device/build details and residual risks.

## 5. Acceptance checklist

- [x] **DONE** — PRs #139–#142 merged; corresponding Library, binary-inspection, backend-hardening and deletion functionality exists on main.
- [x] **DONE** — documentation index and seven category documents exist.
- [x] **DONE** — mainline fail-closed token policy and bounded request protections merged in #141.
- [ ] **PARTIAL** — security: distributed quotas, edge identity, WAF/DDoS, provider spend controls and live deployment verification remain.
- [ ] **IN PROGRESS** — PR reconciliation: 10 open PRs inspected; overlaps and stacked dependencies identified; no unsafe blanket merge/closure.
- [ ] **IN PROGRESS** — canonical contracts, typed compiler/IR/VM and MCP parity: existing partial implementations identified; cross-platform conformance remains.
- [ ] **NEEDS VERIFICATION** — exact-head CI for all current PR heads, current CodeQL/dependency alerts, browser/WebView and physical Android acceptance.
- [ ] **BLOCKED** — direct branch deletion is not available through the connected GitHub actions in this session; do not claim branches were deleted. Use the repository's guarded pruning script through authenticated GitHub CLI/Actions after a fresh ancestry and open-PR reference check.
- [ ] **BLOCKED** — live Meta/Vercel provider inference cannot be certified until a valid server-side key and a current deployable preview are available; never substitute a fabricated key.

## 6. Non-claims / residual risks

- Process-local rate limiting is not distributed abuse prevention.
- A green emulator job is not a physical low-end Android performance result.
- Android GLES3 primitive rendering is not full WebGL2/GLES parity or complete PBR/glTF support.
- Portable C99/WASM is not yet the Android app's runtime.
- Typed .mg/MBIN2 foundations do not imply native machine-code/JIT or full language completion.
- A prompt package is not a generated playable game, image, animation or audio asset.
- No absolute zero-crash, zero-OOM, zero-latency or zero-vulnerability guarantee is claimed.
