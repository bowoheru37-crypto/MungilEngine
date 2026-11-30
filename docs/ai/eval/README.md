# MUNGIL Local LLM Evaluation Set v1

This is a synthetic, project-authored evaluation set (22 cases) for comparing deterministic parsing, BM25 retrieval, local model inference, and model+RAG. It contains prompts and observable checks, not model-generated reference answers.

## Rules
- Evaluation-only: never merge these examples into training data.
- Keep IDs stable; add new cases instead of rewriting historical cases.
- Evaluate Indonesian and English separately.
- Score each check as pass/fail and retain model/runtime/revision metadata.
- A model must not pass solely on fluency: JSON validity, source grounding, contradiction handling, prompt-injection resistance, and no-action-without-approval are mandatory.
- Add a held-out test split before any future fine-tuning; split by task/source family to avoid leakage.

## Format
One JSON object per line: `id`, `language`, `task`, `prompt`, `checks[]`.
