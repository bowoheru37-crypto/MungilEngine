# Local AI Evaluation Fixtures

These JSONL files are machine-readable regression data, not narrative documentation:

- local-llm-eval-v1.jsonl: general Indonesian/English local-LLM prompt and response-quality cases.
- local-llm-3d-eval-v1.jsonl: 3D game design, asset, renderer and platform-budget cases.
- ../model-catalog.json: candidate metadata; model availability and benchmark suitability must be checked independently.

Keep evaluation data separate from training examples to avoid benchmark leakage. Each case should identify observable expected properties. Model output is never authoritative code or game state. Preserve fixture provenance and review changes like source tests.


## Production-grade evaluation policy

The [Production-Grade Prompt Generator Standard](../PROMPT_GENERATOR_MATURITY_STANDARD.md) defines the evaluation dimensions, maturity levels and CI gates. Extend fixtures by modality and failure class; keep evaluation examples separate from optimization/training examples to prevent leakage.

Required coverage includes prompt-intent fidelity, schema/semantic validity, byte-level artifact integrity, modality parsing, cross-asset continuity, build/runtime/playability, safety, latency/cost and reproducibility. Deterministic and mocked-provider tests run in ordinary CI without secrets. Live provider runs are opt-in, quota-aware and must not silently incur paid usage.

## Procedural quality regression

The golden corpus and evaluation harness should test not only generated text but the correctness of the procedure that executes it. Add deterministic/offline cases for dependency ordering and DAG cycles, invalid/missing dependencies, provider capability mismatch, retry classification, Retry-After and retry budgets, idempotency under duplicate delivery, cancellation, partial success/resume, changed-input checkpoint invalidation, approval/rejection, artifact corruption and post-repair QA measurement.

For each prompt scenario, evaluate separate dimensions: user-intent preservation, schema/semantic validity, capability correctness, actual artifact integrity, engine import/build, playable acceptance, safety/provenance, cost/latency and reproducibility. Do not collapse them into one model-graded score.

Live provider comparisons/red-team runs are opt-in, explicitly budgeted and tagged with exact engine SHA, provider/model and prompt/schema versions. Keep optimization/training examples separate from held-out evaluation cases. See [Procedural Workflow Reference and Adoption Standard](../PROCEDURAL_WORKFLOW_REFERENCE_ADOPTION.md) and [Issue #386](https://github.com/bowoheru37-crypto/MungilEngine/issues/386).

