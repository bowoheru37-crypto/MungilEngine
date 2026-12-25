# Post-merge repository audit — 25 December 2026

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Audit checkpoint:** after PR #742 merge  
**Canonical main SHA:** `d2fad3dec2cc1f87b0ab34b5dae7f3ce9fc171f8`

## Live repository inventory

- Default branch: `main`; repository is public and connected GitHub permissions include admin/push.
- Open pull requests: **0** at this checkpoint.
- Open issues: **13** — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- Latest merged documentation update: PR #741, merge SHA `8a5d3ed60a4839bf8306984638b8b42e1f8a8094`.
- Latest merged security change: PR #742, merge SHA `d2fad3dec2cc1f87b0ab34b5dae7f3ce9fc171f8`.

## PR #741 — documentation reconciliation

PR #741 is merged. Its exact-head Web/TypeScript run [51691609925](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51691609925) passed Node 22/24/26, unit tests, type-check, lint, production build, CodeQL and Dependency Review. Android scope passed in [51691609816](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51691609816); native build, instrumentation and API 21 jobs were skipped by path filters because the change was documentation-only. No Android device acceptance is implied.

## PR #742 — atomic Firebase revocation watermark

PR #742 is merged. It replaces the Firebase revocation watermark GET-then-SET sequence with a single Redis Lua operation, ensuring concurrent revocations preserve the maximum timestamp. It injects the Upstash fetch adapter for deterministic testing, adds concurrent-write regression coverage, and fails closed when persisted watermark data is corrupt.

Exact-head evidence:
- Web/TypeScript and CodeQL/Dependency Review: [run 51692277444](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51692277444) — passed.
- Cloud Run container build/start/HTTP health/frontend smoke: [run 51692277445](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51692277445) — passed; actual Cloud Run deployment was skipped because deployment configuration was unavailable.
- Android scope: [run 51692277460](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51692277460) — passed; Android native build, instrumentation and API 21 jobs were skipped by path filters.

These are exact PR-head results, not post-merge main push results. The connected workflow lookup returned no push runs for merge SHA `d2fad3dec2cc1f87b0ab34b5dae7f3ce9fc171f8` at this checkpoint. Recheck after workflows become available; do not infer a pass.

## Security and release disposition — issue #110

**Issue #110 remains OPEN / PARTIAL. Production remains HOLD.**

PR #742 closes one source-level race in Firebase revocation watermark persistence. It does not prove:
- two independent application processes using a real non-production Upstash database;
- restart continuity and cross-replica revocation against that service;
- deployed production secret injection and authenticated application readiness;
- tenant/resource authorization negative tests;
- CSRF/Origin, edge/WAF, abuse/rate and provider spend/quota controls.

Do not treat simulated fetch-adapter tests, CI success, or Redis PING as production acceptance. Do not change production secrets, Redis data, deployment settings or security controls without explicit authorization and a reviewed test plan.

## Other acceptance boundaries retained

- **#328 Asset I/O:** Firebase Storage archive transport, owner-scoped rules and emulator tests exist. Production bucket/rules deployment, real-account cross-device restore, quota/billing/CORS and full project/scene round-trip acceptance remain open.
- **#445 GenQ provenance:** the 70-entry owner-provided archive was selectively assimilated into canonical owners; the later 61-file archive was design-reviewed only. Full file-by-file current workspace/push-history provenance review remains incomplete. Preserve one canonical compiler/runtime, asset registry, provider router and orchestrator; do not mass-copy.
- **#670 local AI:** one CPU-first llama.cpp JNI backend is integrated through the existing LocalLlmBackend/LocalLlmCoordinator. Real licensed GGUF inference, cancellation/OOM, airplane-mode/no-network and physical low-end API 21 device profiling remain open.
- **#382 prompt-to-game:** end-to-end prompt → validated GameSpec → asset/blueprint pipeline → playable preview/playtest, provider quality comparison, cancellation/recovery and cost controls remain open.

## Next work

1. Recheck post-merge Web/Android/Cloud Run workflow runs for main SHA `d2fad3dec2cc1f87b0ab34b5dae7f3ce9fc171f8`.
2. Continue #110 with a non-production two-process Upstash acceptance harness; retain fail-closed behavior.
3. Continue the remaining issue acceptance work from current source and evidence; do not repeat merged implementations.
4. Continue duplication audits only where semantic equivalence, API compatibility and test coverage are established.
5. Reconcile README, live roadmap and Actions history with this checkpoint in the next documentation pass.

**No production secrets, infrastructure settings, Redis data, or deployment configuration were changed during this audit.**
