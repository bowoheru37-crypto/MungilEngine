# MUNGIL Game Studio PWA — implementation brief

## Goal
Create a lightweight, responsive game-production workspace that orchestrates the existing MUNGIL engine rather than replacing it. This branch is an isolated web-studio surface; engine integration remains behind explicit adapters until source capabilities are verified.

## Product workflow
Prompt intake → structured GDD → asset plan / Asset Vault → scene and hierarchy setup → gameplay code handoff → QA and performance audit → build/export. Each stage has a versioned input/output contract. A failed contract blocks downstream build promotion and produces actionable diagnostics.

## Architecture
- UI: responsive TypeScript-ready component boundaries; current starter is dependency-free HTML/CSS/JS PWA to minimize bundle size.
- Orchestration: deterministic project state machine; AI providers are adapters, never hard-coded into core.
- Engine: MUNGIL engine adapter interface with capability discovery, version compatibility, safe fallback, and explicit unsupported-feature reporting.
- Runtime: lightweight JavaScript by default; WASM only after profiling demonstrates a compute bottleneck and a net benefit.
- Rendering: WebGL2 preferred, WebGL fallback, Canvas2D fallback.
- Persistence: IndexedDB for project metadata/assets; localStorage only for small preferences; export/import portable project bundles.
- Offline: service worker caches the app shell and static assets; background generation/network tasks remain online-only unless provider supports offline execution.
- Security: validate MIME, file size, extension and decoded content; never store secrets in client bundles; enforce payload limits and schema validation at service boundaries.

## Responsive UX
Desktop: compact navigation, central work area, optional contextual inspector.
Mobile: one active workspace panel at a time, bottom navigation, full-screen focused editor, contextual inspector as a sheet, touch targets >=44px. Avoid multi-column panels on narrow viewports.

## Device profiles and acceptance targets
Targets are budgets, not measured results. Run repeatable benchmarks on physical hardware and record browser, OS, viewport, thermal state, battery state and test duration.
- Entry Android / itel A70-class: target 30 FPS for lightweight 2D scenes; adaptive resolution; reduced effects; bounded asset decode concurrency; no per-frame allocations in hot loops; memory and startup measured on-device.
- Mid-tier mobile: 30–60 FPS depending on scene complexity; adaptive quality.
- Desktop: 60 FPS target where hardware permits.
Report median and p95 frame time, dropped frames, JS heap, memory, startup, bundle size, draw calls, texture memory, network transfer and battery/thermal behavior. Never report targets as actual benchmark results.

## Required modules
1. Project dashboard and project version history.
2. Prompt-to-GDD generator with editable structured output.
3. Workflow board: GDD → assets → code → QA, with typed envelopes and blocking validation.
4. Asset Vault with metadata, previews, import/export and size budgets.
5. Scene/hierarchy workspace and contextual inspector.
6. Code/build workspace with adapter-based engine integration.
7. QA reports, profiling dashboard and device benchmark profiles.
8. PWA installation and portable export.

## Integration guardrails
- Do not overwrite existing engine files or change the current production app entry point from this isolated starter.
- Import engine source only after inspecting the actual archive/tree and mapping modules.
- Keep existing capabilities; use adapters and compatibility shims instead of destructive rewrites.
- No fake AI generation: unavailable providers are shown as unconfigured adapters with clear setup requirements.
- No fabricated tests, FPS, memory, build status or deployment claims.

## Validation checklist
- [ ] Installable PWA and offline app-shell behavior.
- [ ] Keyboard and touch navigation.
- [ ] Project create/edit/export/import.
- [ ] Workflow stage transitions and blocking validation.
- [ ] File upload MIME/size/schema validation.
- [ ] Engine adapter capability and compatibility tests.
- [ ] Desktop, tablet and Android viewport checks.
- [ ] Physical itel A70-class benchmark run with measured results.
- [ ] Accessibility contrast, labels and focus states.
