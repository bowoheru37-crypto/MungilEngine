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

As documented on 21 December 2026, issues #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386 remain open. Issue #110 is a production release blocker. The latest live file also records exact-main CI still pending for the newest documentation checkpoint; consult it before making claims.

- [Live repository status](../ROADMAP_AND_STATUS.md)
- [Master product roadmap](../MASTER_PRODUCT_ROADMAP.md)
- [GitHub issues](https://github.com/bowoheru37-crypto/MungilEngine/issues)
- [GitHub pull requests](https://github.com/bowoheru37-crypto/MungilEngine/pulls)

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
