# Open Generative AI → MungilEngine Unification

## Source and scope

- Source archive: `Open-Generative-AI-main.zip`
- Upstream: https://github.com/Anil-matcha/Open-Generative-AI
- License: MIT; preserve the upstream copyright and permission notice for any copied substantial portions.
- Archive inventory: 266 files across 340 ZIP entries.
- Top-level source areas include `app/`, `components/`, `electron/`, `lib/`, `packages/`, `public/`, `src/`, `tests/`, `scripts/`, `messages/`, and `build/`.

## Integration rule

This is a source-integration effort, not a second application installation. Do not copy the upstream Next.js/Electron application root, package manifests, lockfiles, deployment configuration, or runtime entry points into the MungilEngine root. Do not create a parallel provider registry, generation pipeline, job lifecycle, asset graph, auth system, or studio shell.

Each upstream capability must be mapped to its existing MungilEngine owner, adapted to current contracts, and covered by tests before it is merged. Where an owner already exists, extend it rather than importing a duplicate implementation.

## Initial owner mapping

| Upstream capability / source area | Existing MungilEngine owner to inspect and extend |
|---|---|
| Shared studio model catalog and capability metadata (`packages/studio/src/models.js`, `modelCapabilities.js`) | `src/engine/aiProviderRegistry.ts`, `src/engine/imageGenerationProviders.ts` and existing media contracts |
| Image/video/lip-sync studio components | Existing media studio components and generation UI; no second studio shell |
| Input contracts and multi-image handling (`imageInputContracts.js`, `videoMediaInputs.js`) | `src/engine/assetIntake.ts` and existing asset contracts |
| Generation lifecycle and polling | Existing AI job/pipeline lifecycle; no parallel orchestrator |
| API client / Muapi integration (`muapi.js`) | Existing backend/provider adapters; secrets must remain server-side |
| Workflow studio | Existing planner and asset graph issues (#205, #211), not a separate workflow runtime |
| Browser API-key modal/persistence | Do not port as-is; use the server-owned Provider Vault and never reintroduce plaintext browser key storage or provider-secret headers |

## Required reconciliation before code import

1. Inventory every upstream file and classify it as reusable logic, UI reference, platform-specific shell, generated/build output, binary asset, submodule, or configuration.
2. Compare each reusable module with the current MungilEngine owner and contract.
3. Resolve duplicates by extending the canonical owner; do not retain two implementations.
4. Check all transitive dependencies against repository constraints. Do not add Zod or LM Studio SDK.
5. Preserve Android API 21 compatibility where code is shared with Android.
6. Audit auth, secret handling, upload paths, SSRF, path traversal, XSS, and untrusted provider/model metadata.
7. Preserve MIT notices for copied or adapted substantial portions and retain third-party notices.
8. Add focused unit/integration tests and run relevant CI before merging.

## Explicit exclusions from a blind root-level copy

- Upstream Next.js/Electron application shell and entry points.
- Upstream `package.json`, lockfile, build/deploy configs, and submodule wiring.
- Browser BYOK/localStorage/cookie API-key persistence and direct browser provider-secret headers.
- Any second model registry, provider router, job orchestrator, asset registry, or workflow runtime.
- Generated outputs, caches, release binaries, and files whose provenance or licensing is unclear.

## Current state

This document records the integration boundary only. It does not claim that upstream application code has been merged or that tests have passed. Implementation must proceed as small, reviewable changes in this branch and be proposed to `main` through a pull request after validation.
