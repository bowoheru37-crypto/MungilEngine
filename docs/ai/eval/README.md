# Local AI Evaluation Fixtures

These JSONL files are machine-readable regression data, not narrative documentation:

- local-llm-eval-v1.jsonl: general Indonesian/English local-LLM prompt and response-quality cases.
- local-llm-3d-eval-v1.jsonl: 3D game design, asset, renderer and platform-budget cases.
- ../model-catalog.json: candidate metadata; model availability and benchmark suitability must be checked independently.

Keep evaluation data separate from training examples to avoid benchmark leakage. Each case should identify observable expected properties. Model output is never authoritative code or game state. Preserve fixture provenance and review changes like source tests.
