# Open-Generative-AI Adoption Audit

**Audit date:** 16 December 2026  
**Target:** `bowoheru37-crypto/MungilEngine`  
**Reference:** `Anil-matcha/Open-Generative-AI` (MIT; inspected at the repository's current default branch)  
**Disposition:** selective adaptation only; do not transplant the reference application or its provider backend wholesale.

## Executive decision

Open-Generative-AI is a useful reference for multi-modal generation UX and node-based workflow authoring. It is not a drop-in subsystem for MungilEngine.

The reference application is a Next.js/Electron workspace with separate npm workspaces, a `workflow-builder` package, React Flow, and a MuAPI-specific client/proxy. MungilEngine is a Vite + React + TypeScript + Express application with an existing engine contract, provider registry, bounded generation compiler, asset registry/staging pipeline, Firebase client and native Android/Kotlin host. Importing the reference app's components directly would introduce routing, styling, dependency, session and provider assumptions that conflict with the canonical architecture.

The source repository's root `LICENSE` is MIT. Any substantial copied or adapted source must retain the MIT copyright and permission notice in the distribution. Model/provider terms and generated media rights remain separate from the source-code license and must be checked per provider/model.

## Source inspection and compatibility

| Reference source | Observed responsibility | MungilEngine decision |
|---|---|---|
| `packages/studio/src/components/WorkflowStudio.jsx` | Workflow catalogue, template/user/published workflow selection and CRUD via MuAPI | Reuse UX and lifecycle concepts only. Replace Next navigation and MuAPI calls with Mungil project/workflow contracts. |
| `packages/studio/src/components/WorkflowUI.jsx` | React Flow-backed `WorkflowBuilder` wrapper | Do not import directly until its workspace package, React Flow version, CSS and mobile footprint are audited. Prefer an adapter over the canonical production graph. |
| `packages/studio/src/muapi.js` | Provider-specific submit/poll/upload APIs, `x-api-key`, MuAPI proxy assumptions | Do not copy provider transport or expose provider keys in clients. Route through `aiPromptRouter.ts` and server-only provider adapters. |
| Root `package.json` | Next.js 15, Electron 33, multiple npm workspaces, workflow-builder package | Do not merge its dependency tree into the Vite/Express application. |
| Root `LICENSE` | MIT license | Preserve the complete notice if source portions are copied or adapted. |

Reference repository: https://github.com/Anil-matcha/Open-Generative-AI  
Inspected source paths: `packages/studio/src/components/WorkflowStudio.jsx`, `packages/studio/src/components/WorkflowUI.jsx`, `packages/studio/src/muapi.js`, `package.json`, `LICENSE`.

## Existing canonical owners to extend

| Requested capability | Existing MungilEngine owner(s) | Current boundary / remaining work |
|---|---|---|
| Prompt Studio and AI pipeline | `gameSpecV2.ts`, `conceptIntelligence.ts`, `promptDirector.ts`, `promptTemplates.ts`, `generationContracts.ts`, `aiPromptRouter.ts`, `aiProviderRegistry.ts`, `adaptiveGamePipeline.ts`, `gameProductionCompiler.ts`, `generatorQa.ts` | Provider-neutral planning and bounded graph compilation exist. Full provider-backed artifact completion, repair, byte verification, deterministic evaluation and end-to-end playable acceptance remain tracked by #382. |
| Mungil Workbench / workflow graph | Existing Studio panels, `gameProductionCompiler.ts`, `blueprintRuntimeAdapter.ts`, canonical scene/asset contracts | Use the production graph as the domain model. A visual editor must edit validated graph snapshots/commands, not own a second graph or runtime state. |
| Typed functions and serialization | `canonicalContracts.ts`, `canonicalContractV1.ts`, `generationContracts.ts`, `mungilLang.ts`, MBIN2 and MPAK7 codecs | Add versioned function schemas, argument/result validation, deterministic encoding, compatibility fixtures and cross-target TS/Kotlin/C99/WASM conformance. Never execute arbitrary model-produced code with ambient privileges. |
| Validation and tests | Existing intake, generation, compiler, asset, VM and runtime tests | Add adversarial/property/fuzz tests and cross-module contract fixtures. Ensure every new test is included in the canonical `npm test` script and exact-head CI. |
| Firebase configuration and Google Authentication | `firebaseClient.ts`, `firebase-applet-config.json`, Firebase Auth Google provider | Client config is public application configuration, not a secret. Verify allowed OAuth origins, redirect/popup behavior, persistence mode, sign-out, token refresh, disabled/unconfigured Firebase and browser recovery with interactive tests. |
| Cloud save and private game collection | `cloudSaveSync.ts`, `firebaseClient.ts`, `firestore.rules`, local checksummed persistence and offline outbox | Cloud saves are present and owner-scoped. A private project/game collection is not proven by the save-slot schema. Add a versioned project repository and explicit owner checks/rules; test cross-user read/write denial. |
| Session persistence | Firebase Auth observer in `firebaseClient.ts`; browser session/local persistence | Explicitly select and document persistence semantics for web/PWA; handle refresh, multi-tab sign-out, token expiry, offline boot and account switching without leaking prior-user cached data. |
| Storage security and authorization | Firestore rules; server auth/rate-limit/security modules | A root `storage.rules` file was not found at the inspected path. Before enabling Firebase Storage, add deny-by-default rules with UID/project ownership, content type and size constraints, immutable ownership, and emulator tests. Do not assume Firestore rules protect Storage or Express endpoints. |
| Legacy asset migration | `assetIntake.ts`, `assetStaging.ts`, `assetRegistry.ts`, ZIP/project importers and archive codecs | Migration must be staged, idempotent, checksum/provenance-aware and rollback-safe. Produce a dry-run report; never mutate the live registry until the entire batch passes validation. |
| Decoder and preview formats | `assetIntake.ts`, `assetStaging.ts`, GLB/OBJ/media preview and asset registry | Extension allow-list is not proof of a decoder. Keep format-specific bounded parsers/adapters and explicit unsupported-format diagnostics. |
| GIF, video, SVG and 3D | Existing GIF/SVG/media intake, video modules, GLB/OBJ validation and Three.js preview | Complete animation-frame/time/decoded-pixel limits, SVG sanitization, video duration/codec handling, GLB external-resource policy, GPU resource disposal and capability-tier fallbacks. |
| Scene/Map/Level visual editor | Scene/project importers, canonical scene graph and gameplay runtime | Import adapters exist for formats such as Tiled; a complete authoring editor with undo/redo, hierarchy, tile layers, selection, transforms, validation and save/reopen acceptance is not established by import support alone. |
| Runtime binding | `liveAssetBridge.ts`, `blueprintRuntimeAdapter.ts`, canonical asset registry and scene/runtime contracts | Bind by stable IDs and validated commands. Test missing/replaced assets, stale graph revisions, rollback and runtime teardown. |
| Mobile and recovery | Android Kotlin/Compose host, API 21 compatibility and browser PWA | Add low-memory, process-death, interrupted import/upload, auth-expiry, offline/online, context-loss, thermal and long-session tests. CI/emulator success is not physical Itel A70 certification. |

## Security and correctness invariants

1. All model/provider output is untrusted data. Validate schema, size, provenance, ownership and capabilities before side effects.
2. Provider credentials remain server-side. The reference client's MuAPI `x-api-key` transport is not a client architecture to reproduce.
3. Every private project, save, asset and upload must be authorized against the authenticated UID and project owner on the server/rules boundary; client filtering is not authorization.
4. Storage paths must be derived from authenticated identity and validated project IDs, never accepted as arbitrary client-selected paths.
5. Import/migration uses staging and atomic commit. Any failure leaves the prior project and registry unchanged.
6. Decoders enforce compressed bytes, decompressed bytes, dimensions, frames, duration, recursion/depth and wall-clock budgets.
7. Preview resources have deterministic disposal and bounded caches; no decoder or renderer work runs in the simulation frame loop.
8. Serialization is versioned, deterministic, finite-number-only and bounded. Unknown mandatory fields or incompatible versions fail closed.
9. Session/account changes clear or namespace user-scoped caches and pending uploads; one user's private data must never appear after switching accounts.
10. Offline mode remains usable for local projects and queues only authenticated, owner-bound cloud operations for later reconciliation.

## Recommended implementation sequence

### Phase A — contracts and security foundations (release blockers)
- Define canonical `ProjectManifest`, `PrivateGameRecord`, `ProjectAssetRef`, `WorkflowDefinition`, `WorkflowRun` and typed-function envelopes by extending existing contracts.
- Add Firestore project/game collection rules and Firebase Storage rules (if Storage is enabled), plus Firebase Emulator Suite tests for owner-only CRUD, malformed fields, oversized data and cross-user access.
- Verify Google Auth persistence and session restoration in browser tests; explicitly cover account switching and logout cache clearing.
- Add authenticated server endpoints for project/asset operations where rules alone are insufficient; verify tenant/project ownership server-side.

### Phase B — generation/workbench integration
- Extend the existing production graph with stable node IDs, typed ports, validated edges, revision numbers, cancellation, retries, resumable run journal and bounded concurrency.
- Build a Mungil Workbench UI adapter over the canonical graph. Adopt reference workflow UX patterns, not its Next.js route shell or MuAPI client.
- Add typed function registration and serialization with allow-listed capabilities, strict argument/result schemas and golden fixtures.
- Add artifact acceptance gates: MIME/signature, size/hash, decoder validation, provenance, target compatibility and runtime smoke.

### Phase C — asset and scene authoring
- Inventory all legacy asset sources and formats; write a dry-run migration tool and report before any bulk conversion.
- Extend the existing staging/registry pipeline with format adapters only where there is a proven gap.
- Complete GIF/video/SVG/3D preview safety and deterministic resource disposal.
- Add a scene/map/level editor as a thin command-based client of canonical scene and project contracts; include undo/redo and save/reopen tests.

### Phase D — recovery and production acceptance
- Add browser, Android API 21 and physical low-memory device recovery suites.
- Exercise interrupted uploads/imports, offline outbox replay, auth token expiry, process death, stale revisions, corrupted archives and partial cloud failures.
- Run exact-head Web/Android/CodeQL/Dependency Review and deployment smoke checks.
- Obtain real production Firebase rules deployment, OAuth origin configuration, server secrets, authenticated multi-user smoke tests and physical device evidence before changing release status from HOLD.

## Acceptance gates (must all pass for production claims)

- [ ] All contracts are versioned, bounded, documented and covered by golden fixtures.
- [ ] Google sign-in, persistence, refresh, logout and account switching pass interactive tests.
- [ ] Firestore and Storage owner-only access tests pass for two distinct users, including negative cases.
- [ ] Private game CRUD, asset upload/download and cloud save restore work end-to-end.
- [ ] Migration dry-run and commit are idempotent, checksummed and rollback-safe.
- [ ] Every claimed format has a bounded decoder and a preview/reopen regression test; unsupported formats fail clearly.
- [ ] Workflow graph edits, serialization, cancellation, retries and recovery survive reload/process restart.
- [ ] Scene/map/level authoring saves and reopens without losing stable IDs or runtime bindings.
- [ ] Android API 21 compatibility and physical low-memory device soak are measured; no unsupported 60 FPS claim.
- [ ] Production deployment, security configuration, monitoring, backups and restore drills are verified.

## Non-goals

- Do not merge the reference Next.js/Electron app, its entire dependency tree, its MuAPI transport or its proprietary hosted-service assumptions into MungilEngine.
- Do not add a parallel asset registry, provider registry, workflow execution engine, scene graph, persistence store or authentication owner.
- Do not mark planned, source-present or emulator-only behavior as production-ready.
- Do not replace the current release HOLD with a readiness claim based on documentation or CI alone.

## Follow-up status — 16 December 2026

This reference audit remains advisory and documentation-only. No application code, dependency, provider backend, authentication flow, or production configuration from the reference repository is imported by this document. Any future adoption must be implemented as a narrowly scoped change in an existing MungilEngine canonical owner, with exact-head Node/Android/API 21/security checks; this audit itself does not satisfy runtime or production acceptance.
