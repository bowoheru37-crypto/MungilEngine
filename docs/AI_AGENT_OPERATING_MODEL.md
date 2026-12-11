# AI Agent Operating Model — Live Project Knowledge

**Applies to:** ChatGPT, Codex and other repository-aware AI agents  
**Canonical repository:** `bowoheru37-crypto/MungilEngine`  
**Policy:** refresh evidence every task; do not treat model memory as project state.

## 1. What persists and what refreshes

This repository contains the durable project-specific operating instructions and reference map:

- `/AGENTS.md`: always-on repository rules for compatible coding agents.
- `.agents/skills/mungilengine/SKILL.md`: reusable task skill with refresh steps and domain playbooks.
- `/docs`: canonical architecture, technical, quality, roadmap and research references.
- Source, tests, manifests and workflow YAML: implementation truth and executable evidence.

These files persist in Git and travel with the repository. They do **not** force every ChatGPT product mode or unrelated conversation to load them automatically. For a new ChatGPT task, connect/open this repository and ask the assistant to use its `AGENTS.md` and MungilEngine skill. Compatible repository agents can discover the instruction files automatically.

A skill is instructions, not a live database. Its key design is to fetch current repository/GitHub/provider evidence at the start of every task. Do not copy live PR counts, branch inventories, deployment status, current SHA or test outcomes into permanent model memory.

## 2. Refresh contract

Every new task begins with:
1. Resolve current branch and latest `main` SHA.
2. Read README and canonical World Engine roadmap.
3. Read architecture, technical contracts and development/quality references relevant to the task.
4. Search actual source/tests/manifests/workflows; fetch the full relevant files.
5. Refresh live GitHub state (PRs, issues, branches, commits and exact-head Actions results) whenever the task depends on them.
6. Refresh Vercel/Cloud Run/Firebase/provider state only when deployment, runtime, identity, quota, cost or health claims are in scope.
7. Record source SHA, observation time, exact evidence and unknowns.
8. Re-check critical state immediately before consequential writes, merge, delete or deploy.

The refresh is deliberately targeted rather than “load everything”: begin with canonical references, then follow only the code/dependencies needed for the requested task. This improves speed and context efficiency without sacrificing correctness.

## 3. Knowledge freshness and evidence ledger

For each material conclusion, track:

| Field | Meaning |
|---|---|
| Claim | One narrow statement |
| Evidence | Path + symbol/test, commit SHA, workflow run, PR/issue or provider observation |
| Observed at | ISO-8601 timestamp with timezone (Asia/Jakarta for project reporting) |
| Scope | Branch/commit, platform, device, environment and test matrix |
| Classification | Implemented / Integrated / Tested / Platform-verified / Production-verified / Partial / Planned / Unverified |
| Confidence limitation | Missing test, unavailable provider, stale source or inference |

Revalidate mutable facts on every task. Revalidate stable contracts when their files or relevant code change. Historical audit dates are provenance, not a “last checked” indicator.

## 4. Source precedence and conflict resolution

1. Exact current source code + tests at the inspected SHA for actual implementation.
2. Exact workflow YAML + completed run for CI claims.
3. Live provider/runtime observation for deployment and production claims.
4. Canonical roadmap and technical docs for intended contracts, acceptance criteria and known limitations.
5. Historical reports, old PR descriptions and previous chat summaries for provenance only.

If these disagree, report the contradiction and identify which source is current. Do not silently reconcile by guessing. Never claim a PR is open/merged, a branch exists, CI is green, or deployment is healthy without a current check.

## 5. Project invariants

- One logical project architecture with explicit Web, Android, portable C99 and narrow WASM boundaries.
- Android API 21 floor; GLES3 capability-gated, not guaranteed.
- MBIN2 v2 and Mungil Host ABI v1 remain compatible unless a versioned migration is approved.
- One canonical owner for mutable domain state and decoded resource lifetimes.
- Fixed-step simulation; rendering consumes snapshots.
- Bounded memory, queues, workers, parsers, archive imports, VM execution, network calls and retries.
- Offline Tier-0 remains independent of remote AI providers.
- Model/prompt/tool output is untrusted; server-side authorization is mandatory; secrets stay server-side.
- “Implemented” is not “integrated”; “CI green” is not “production-ready”; “emulator passed” is not “physical device certified”.

For detailed operational rules see `AGENTS.md` and `.agents/skills/mungilengine/SKILL.md`. For game creation prompts and prompt-to-playable work, also use `.agents/skills/mungilengine-game-prompts/SKILL.md` and `docs/ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md`.

## 6. Efficiency policy

- Never ingest the whole monorepo by default.
- Use search to identify files; fetch only relevant ranges/full files.
- Inspect tests and callers before modifying a contract.
- Prefer narrow diffs and incremental changes.
- Run focused tests first; expand to the required platform matrix.
- Avoid repeating expensive full audits if the exact SHA and evidence are unchanged, but still refresh the current SHA and mutable live state each task.
- Cache stable knowledge only with its source path and commit provenance; discard/revalidate it when that source changes.

## 7. Release and action safety

The README and roadmap may carry a release HOLD. Re-check their latest state before any release recommendation. Do not deploy, merge, delete branches, force-push, alter branch protection, rotate secrets or perform destructive operations without explicit authorization. Follow the branch retirement procedure in `docs/REPOSITORY_MAINTENANCE.md`.

## 8. Maintenance of this operating model

Update this file, `AGENTS.md` and the skill only when the operating policy or source map changes. Do not add a daily snapshot. Update the canonical project docs for changing technical facts; let each task refresh those docs and live APIs. If automated freshness reporting is later added, it must report exact observation timestamps and fail closed when the API/provider cannot be reached; it must never manufacture a “current” status from stale cached data.
