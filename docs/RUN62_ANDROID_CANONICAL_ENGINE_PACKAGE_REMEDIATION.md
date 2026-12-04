# RUN62 — Android Canonical Engine Package Remediation

**Branch:** `fix/android-canonical-engine-contracts`  
**Base:** `main` at `087a37981f6b5acc4a9aee5939205d6d953ff157`  
**Purpose:** repair the Android Kotlin compilation failure already present on the base branch.

## Diagnosis

The Android CI failure on main was caused by a split model/API ownership boundary:

- The application state and most Studio screens import `ai.mungil.engine.*`.
- `GameCanvasRenderers.kt` imported the parallel `com.example.engine.*` model set.
- Both packages defined distinct types with identical names (for example `GameWorld`, `ArtStyleSpec`, `StyleOverrides`, `CharacterAnimState` and render enums).
- The AI package did not expose contracts already called by UI code: bounded scene entity creation, project metadata normalization, the caller-owned simulation event buffer, and the implemented MCP tool registry.
- `MainViewModel.kt` also contained two identical `onCleared()` overrides.

This caused cross-package type mismatches, unresolved members and conflicting overloads. The issue was reproduced on the base commit and is not caused by the WASM adapter PR.

## Canonical boundary selected

For the Android app's simulation, scene, art, gameplay and editor data contracts, `ai.mungil.engine` is selected as the canonical package because the app state and primary Studio screens already use it.

`com.example.engine` remains temporarily for Android/platform adapters and legacy implementation files. It is not safe to delete or mass-move this package until all remaining call sites, tests, serializers and platform dependencies are mapped.

## Changes in this branch

1. Move GameCanvasRenderers imports to the same `ai.mungil.engine` models used by MainViewModel, GameShellScreen and LandingScreen.
2. Restore `SceneHierarchy.MAX_SCENE_ENTITIES`, unique ID generation and bounded `appendEntity` validation in the canonical package.
3. Add `ProjectDataBounds` to the canonical model package, with bounded event-rule/wizard collections and unique project IDs.
4. Add the concrete local MCP handler registry to canonical `AiMcpAgent`; the UI reports 7 implemented tools rather than claiming all 16 are active.
5. Align the wizard builder with the UI's existing-ID argument, bound user-controlled fields and produce a real UTC creation timestamp.
6. Add `GameSimulation.stepGameWorldInto` to the canonical package and retain the legacy list-returning wrapper. The render loop can now reuse its caller-owned event list.
7. Remove the duplicate `MainViewModel.onCleared()` override.
8. Add unit tests for the canonical package's scene bounds, project metadata, MCP implementation status and simulation event-buffer behavior.

## Validation

- Android JVM tests, debug APK assembly and optimized release APK assembly are required CI gates.
- Do not mark this remediation complete until the latest branch head passes the Android workflow.
- The WASM PR remains independent; its native and WASM checks must continue to pass.
- No UI redesign, engine subsystem replacement or dependency expansion is part of this fix.

## Follow-up package consolidation

After this branch passes:
1. Inventory all remaining production imports from `com.example.engine`.
2. Separate true platform adapters (Android storage, HTTP providers, device APIs, audio lifecycle) from duplicated gameplay/domain logic.
3. Migrate only shared domain contracts behind one canonical package at a time.
4. Use Kotlin typealiases only where binary/source compatibility is safe; do not alias classes with divergent constructor or serialization schemas.
5. Remove duplicate implementations only after call-site migration, serialization compatibility tests and behavior parity tests.
6. Keep a temporary compatibility layer with a removal date and deprecation warnings rather than a permanent second source of truth.

## Non-claims

- This branch does not yet remove the parallel `com.example.engine` implementation tree.
- A green compile is not a release sign-off; runtime, save compatibility, lifecycle and low-end device profiling remain necessary.
