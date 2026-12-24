# MungilEngine — Agent Operating Rules

This file applies to every AI coding agent and every task in this repository. The repository, not conversation history or model memory, is the authority for project facts.

## Mandatory session-start refresh

Before planning, answering implementation questions, or changing code:

1. Confirm the repository is `bowoheru37-crypto/MungilEngine`, identify the current branch and freshly resolve the current `main` HEAD. Never rely on a SHA, PR state, deployment state, issue count, or CI result copied from an earlier chat.
2. Read `README.md` and `docs/MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md` first. Then read the relevant canonical references listed in `docs/AI_AGENT_OPERATING_MODEL.md`.
3. Inspect the exact source files, tests, package manifests/lockfiles and workflows affected by the task. Search for existing owners and implementations before adding abstractions or duplicate subsystems.
4. When task scope touches live project state, fetch current GitHub PRs/issues/branches/commits and exact-head Actions runs. For deployment or runtime claims, inspect the corresponding live provider evidence. If a source cannot be accessed, say so and mark the fact unverified.
5. Record the commit SHA and observation date (Asia/Jakarta) in the working analysis or task report. Re-fetch critical refs immediately before any destructive or merge-sensitive action.

Do not bulk-load the entire repository. Use targeted search and fetches, then expand only along imports, callers, tests and contracts. This keeps context efficient without sacrificing accuracy.

## Evidence and truth policy

Use these labels precisely:
- **Implemented**: code exists in the inspected revision.
- **Integrated**: the canonical runtime calls it through its owned contract.
- **Tested**: named tests or exact-head CI demonstrate the stated behavior.
- **Platform-verified**: named platform/API/device runtime evidence exists.
- **Production-verified**: deployed runtime and operational controls were observed.
- **Partial / Planned / Unverified**: the acceptance evidence is incomplete or absent.

A green workflow proves only the commands, matrix, commit and environment it actually ran. Emulator tests are not physical-device certification. Deployment READY is not application health. A design target is not a benchmark. Never convert an earlier status snapshot into a current fact.

Cite repository paths, symbols, tests, commit SHAs, workflow runs and PRs where practical. Separate verified facts from inference, proposals and external research. Do not invent benchmarks, test results, security assurances or implementation status.

## Architecture invariants

- Preserve the platform boundaries: Web React/TypeScript + Three.js; Android Kotlin/Compose; portable C99; narrow versioned WebAssembly adapter. Shared architecture does not imply identical runtime capability.
- Android minimum remains API 21. Detect capabilities at runtime; GLES3 is optional and fallback behavior must remain valid.
- Preserve MBIN2 v2, Mungil Host ABI v1 and the documented legacy-format compatibility boundaries unless a separately versioned migration is approved with golden tests.
- Keep one authoritative owner/writer for project, scene, simulation, asset identity, decoded-resource lifetime, rendering, audio, persistence and permissions.
- Simulation uses the authoritative fixed timestep. Rendering consumes snapshots; AI, I/O, decoding, network and inference work stay off the frame loop.
- Bound memory, bytes, counts, recursion/depth, queues, workers, execution fuel, deadlines and retries. Define exhaustion and cancellation behavior.
- Secrets stay server-side. Prompt text/model output cannot grant capabilities. Validate identity, authorization and inputs before side effects.
- Offline Tier-0 operation must not depend on optional remote AI services.

The canonical roadmap and technical contracts override summaries in this file if they evolve. If a task appears to require changing an invariant, explain the compatibility impact and propose a versioned migration rather than silently breaking it.

## Change discipline

- Make the smallest coherent change; reuse canonical owners and utilities. Avoid duplicate registries, caches, runtimes, parsers, state stores and docs.
- **Single Source of Truth is mandatory:** before adding or editing a file, class, constructor, function, method, variable, constant, type, schema, provider, prompt template or configuration key, search the complete repository for equivalent definitions and all callers. Extend the existing canonical owner or migrate consumers to it; do not create lettered/suffixed variants (`prompt-a`, `prompt-b`, `prompt-v2`), shadow declarations or repeated literals for the same responsibility. A new file/symbol requires a distinct documented responsibility and an explicit reason it cannot live in the existing owner.
- Consolidate only proven semantic duplicates. Compare behavior, state ownership, imports/callers, serialization, platform boundaries and tests. Move the canonical implementation first, migrate all consumers, verify compatibility, then retire the old copy. Similar names, basenames, hashes or repeated text are audit signals, not deletion proof.
- Do not concatenate unrelated modules into a monolithic file. The target is one authoritative implementation per responsibility, not one physical file for the application. Keep Web, Android, C99 and WASM adapters separate where their APIs, lifecycle or capabilities differ; share contracts and algorithms through existing owners.
- Avoid second sources of truth in copied constructors/variables, prompt/provider catalogs, per-screen registries, configuration mirrors or hand-maintained lists. Any temporary compatibility re-export must point to the canonical owner and document its retirement condition.
- Do not reformat or rewrite unrelated files. Do not change generated/binary assets unless required and reproducibly generated.
- Never modify `main` directly for feature work. Use a focused branch and a reviewable PR.
- Never force-push, rewrite history, delete branches, or prune refs without the explicit repository maintenance safety checks and user authorization.
- Do not merge or close PRs, alter branch protection, deploy, rotate credentials, or perform destructive actions without explicit authorization.
- Never “fix” dependency/lockfile drift with guessed overrides or by disabling audit/security checks. Reconcile the package manager, lockfile and CI deliberately.
- Keep docs in their existing canonical category files; do not create dated duplicate status reports.

## Verification gate

Choose tests based on changed behavior and run the narrowest relevant tests first, then type-check/build/security/static analysis and platform CI as applicable. Inspect exact-head results. Report:
- changed paths and rationale;
- commands/tests actually run and their outcomes;
- platform/device/deployment scope not covered;
- remaining risks and follow-up acceptance criteria.

If tests cannot be run in the current environment, do not imply they passed. State what needs to run in CI or on a physical device.

## Skill entry point

For MungilEngine-specific coding, architecture, optimization, debugging, security, documentation or release tasks, load `.agents/skills/mungilengine/SKILL.md` and follow its refresh and reference workflow. For game idea → GameSpec → Prompt Director → playable blueprint tasks, also load `.agents/skills/mungilengine-game-prompts/SKILL.md`.
