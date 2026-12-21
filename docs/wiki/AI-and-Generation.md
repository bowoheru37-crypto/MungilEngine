# AI and Procedural Generation

## Provider-neutral model

AI is optional. Deterministic Tier-0 behavior should remain available without network access or model weights. Cloud/local providers are adapters behind bounded request contracts and must not become the owner of project or gameplay state.

## Prompt-to-project stages

1. Normalize and bound prompt input.
2. Analyze explicit intent, constraints, ambiguities and conflicts.
3. Produce a structured GameSpec/project proposal.
4. Plan scenes, assets and generation tasks.
5. Generate or import artifacts through existing pipeline owners.
6. Validate artifacts, capabilities, provenance and budgets.
7. Present changes for explicit user approval.
8. Run, test, profile and repair through controlled workflows.

## Trust boundaries

- Model output is untrusted input.
- Prompts cannot grant capabilities or authorize actions.
- Generated code/assets must pass the same validation as imported content.
- Provider secrets remain server-side.
- Provider fallback must respect explicit consent, capability and cost policies; no silent paid-provider switching.
- Cancellation, retry, idempotency and resource budgets are explicit per operation.

## Procedural generation

Procedural image, sprite, character, mesh, terrain, audio and content workflows are evolving foundations. Deterministic seeds and provenance should be preserved where applicable. A generated preview or plan is not automatically a validated, editable, shippable asset.

Canonical references: [Features and Assets](../FEATURES_AND_ASSETS.md), [Mungil AI Development Center](../ai/MUNGIL_AI_DEVELOPMENT_CENTER.md), [Prompt Generator Standard](../ai/PROMPT_GENERATOR_MATURITY_STANDARD.md), [Game Prompt Workflow Operating Model](../ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md).
