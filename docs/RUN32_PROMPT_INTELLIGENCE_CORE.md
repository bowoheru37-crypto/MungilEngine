# Run32 — Prompt Intelligence Core

## Scope

Run32 adds a deterministic, offline-first prompt-understanding layer behind the existing engine API. It does not modify screens, layouts, navigation, composables, colors, typography, or frontend interaction flows.

## Changes

- `LocalAiCore.parsePrompt()` now delegates to `GamePromptAnalyzer`; its signature and `GameSpec` return type remain unchanged.
- Adds multilingual (Indonesian/English-oriented) phrase matching with Unicode normalization and token boundaries to reduce substring false positives.
- Extracts genre, perspective, platform, controls, mechanics, visual style, and audio style.
- Adds an additive `PromptAnalysis` result containing field confidence, detected evidence, missing details, and contradiction warnings. The legacy `GameSpec` remains the canonical output consumed by existing code.
- Uses deterministic rules only: no network, model download, extra runtime dependency, or mandatory provider.
- Keeps the existing prompt and device-tier bounds.

## Design rules

1. User-provided facts are kept separate from inferred defaults.
2. Low-confidence defaults are identified through confidence values and missing-detail lists; the parser does not invent objectives, scoring rules, or enemy systems.
3. Explicit contradictory network requirements are surfaced as warnings.
4. Optional LLM review remains a later, opt-in enhancement and must not override Tier-0 facts.
5. Prompt parsing is a planning operation, never a frame-loop operation.

## Validation

The new unit tests cover Indonesian prompts, multi-word aliases, token boundaries, independent perspective/style extraction, missing information, contradictory network requirements, input bounds, and Unicode/case normalization.

## Follow-up required

- Run the complete Android JVM test suite and debug APK build in CI.
- Compare parser output against a curated prompt corpus (Indonesian and English) and measure precision/recall by slot before adding more aliases.
- Add explicit schema/versioning for the future expanded GameSpec without changing the current UI contract.
- Connect missing-detail questions to an existing interaction path only after the frontend owner approves; this Run does not add UI.
- Keep real device profiling separate from JVM correctness tests.

## References

- Android memory and low-memory process guidance: https://developer.android.com/topic/performance/memory
- Android coroutine best practices (main-safe work, injected dispatchers, cancellation): https://developer.android.com/kotlin/coroutines/coroutines-best-practices
- JSON Schema 2020-12 specification (future structured GameSpec validation): https://json-schema.org/specification
- Khronos glTF 2.0 registry (asset interchange validation): https://registry.khronos.org/glTF/
- Kotlin coroutines guide: https://kotlinlang.org/docs/coroutines-guide.html

## Compatibility

No UI source files are changed. Existing callers continue to call `LocalAiCore.parsePrompt(prompt, deviceTier)` and receive the same `GameSpec` shape. All new analysis metadata is exposed through the separate `GamePromptAnalyzer.analyze()` API.
