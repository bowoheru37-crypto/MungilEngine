# Roadmap and Contributing

## Roadmap priorities

The product roadmap sequences work by dependency and acceptance, not by feature-count targets:

1. Production security, identity, authorization, durable storage and release governance.
2. Canonical contracts, deterministic language semantics and cross-target conformance.
3. Mungil Language, MBIN2, C99/WASM and polyglot adapter boundaries.
4. Reliable asset I/O, project round trips and format-fidelity reporting.
5. Android compatibility, low-memory profiling and lifecycle/recovery acceptance.
6. Prompt-to-playable pipeline quality, procedural generation and MCP conformance.

This list summarizes durable work areas. It is not a live progress dashboard.

## Current live status

Do not maintain a second issue, PR or CI inventory in this Wiki. The live repository status document is authoritative and may change independently of this page. Check it immediately before describing open work, completed work, exact-main CI or release readiness.

- [Live repository status](../ROADMAP_AND_STATUS.md)
- [Latest audit evidence — 24 December 2026](../AUDIT_CHECKPOINT_2026-12-24.md)
- [Master product roadmap](../MASTER_PRODUCT_ROADMAP.md)
- [GitHub issues](https://github.com/bowoheru37-crypto/MungilEngine/issues)
- [GitHub pull requests](https://github.com/bowoheru37-crypto/MungilEngine/pulls)
- [GitHub Actions](https://github.com/bowoheru37-crypto/MungilEngine/actions)

A green source CI run does not establish authenticated production readiness, physical-device performance or completion of issue acceptance criteria. Issue #110 remains a release gate until the live status and its required evidence explicitly say otherwise.

## Contribution workflow

1. Confirm the canonical repository and current `main`.
2. Read `AGENTS.md`, architecture, relevant contract and issue acceptance criteria.
3. Inspect existing owners and recent merged work to avoid duplicate implementation.
4. Make a small, goal-oriented change on a focused branch.
5. Add tests for behavior, limits, failures and compatibility.
6. Update the canonical documentation owner; avoid duplicate status snapshots.
7. Open a PR with scope, risks, test evidence, skipped jobs and rollback notes.
8. Recheck the exact PR head and all required checks before merge.
9. After merge, verify the exact main commit separately and reconcile the live roadmap/issues.

Do not bulk-merge divergent integration branches, close issues merely to reduce counts, weaken security controls to make probes pass, or claim production readiness from source CI alone.

## Documentation maintenance

This Wiki is an explanatory index. When a normative contract changes, update its canonical document first and then adjust this Wiki summary. Current issue/PR/CI state must remain in the live roadmap.
