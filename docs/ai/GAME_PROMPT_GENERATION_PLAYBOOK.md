# Game Prompt Generation Playbook

> Production acceptance and artifact-validation requirements are defined in [the Production-Grade Prompt Generator Standard](PROMPT_GENERATOR_MATURITY_STANDARD.md). Shared modality-specific prompt profiles and their real code integration points are documented in [PROMPT_TEMPLATE_SYSTEM.md](./PROMPT_TEMPLATE_SYSTEM.md). The canonical builders live in `src/engine/promptTemplates.ts`.

## Purpose

This playbook defines the quality contract for Mungil Engine's game prompt generator. The staged Prompt-to-Playable operating model is documented in [GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md](./GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md), with reusable agent instructions in [the game prompt workflow skill](../../.agents/skills/mungilengine-game-prompts/SKILL.md). It is not a generic prompt-writing guide: outputs must be usable by Mungil's local deterministic blueprint pipeline, scene model, image/3D/animation/audio generators and QA systems.

## Research-derived design principles

### 1. Specify the playable game before producing art

A useful game prompt must define:
- Player fantasy and player goal.
- Core verbs and moment-to-moment loop.
- Explicit rules, costs, cooldowns, ranges, prerequisites and edge cases.
- Win, loss and failure conditions.
- Controls for keyboard/mouse, controller and touch where relevant.
- Feedback and game feel: anticipation, action, hit confirmation, recovery, reward and readable state changes.
- Progression and difficulty ramp.
- Replayability, accessibility and first playable scope.
- Observable acceptance criteria for important mechanics.

This follows the one-page GDD approach and the MDA framework: define the mechanics, reason about the dynamics they create, then specify the intended player experience/aesthetics. A concise pitch, core loop, goals, controls, must-haves, art/sound and inspiration are more useful than a long unprioritized feature list. Expand into a full GDD only where the project's scope requires it.

### 2. Use a staged generation and validation pipeline

Recommended sequence:
1. Parse the user brief and preserve explicit constraints.
2. Analyze ambiguity, missing details and conflicting requirements.
3. Derive a game concept, player fantasy, core loop and rules.
4. Generate scenes, progression, challenge and content beats.
5. Generate a consistent visual bible and reusable asset prompts.
6. Generate animation, VFX and audio prompts tied to gameplay events.
7. Validate enum values, required fields, bounded lengths and cross-section consistency.
8. Run deterministic Mungil adapters and local generator QA.
9. Show assumptions and open questions; do not silently convert guesses into requirements.
10. Use user approval before applying recommended settings or saving learned patterns.

Research on LLM game generation has explored generating game rules and levels together through a formal game-description language. RPGAgent research reports benefits from specialist agents exchanging structured narrative, scene and gameplay data. PANGeA demonstrates constrained procedural narrative generation with memory and validation. These works support staged, structured generation; they do not prove that a generated Mungil blueprint is correct without local tests.

### 3. Keep a single source of truth for game identity

Every asset prompt should inherit:
- Stable character identity, proportions, costume and palette.
- World materials, lighting rules and visual hierarchy.
- Camera, projection and target aspect ratio.
- Asset role, in-game use, export target and negative constraints.
- Animation timing, loop/one-shot behavior and silhouette readability.

Scene prompts should describe the gameplay beat and camera composition, not only scenery. VFX should communicate a game-state event and stay within overdraw/particle budgets. Audio prompts should specify loop points, transitions, event triggers, priority and mix hierarchy.

### 4. Make outputs machine-usable

- Use the canonical JSON Schema contract.
- Require all properties and reject unknown properties.
- Validate the parsed object locally even when a provider claims strict structured output.
- Treat schema conformance as shape correctness, not semantic correctness.
- Never pass raw model output directly into privileged engine actions.
- Keep local deterministic generation and engine QA authoritative.
- Preserve source prompt, provider/model, variation salt, schema version and result provenance for reproducibility.

Meta Model API and Groq provide constrained JSON Schema output on supported models. Gemini provides JSON structured output; Cloudflare Workers AI provides JSON Mode. Provider/model support differs, so Mungil still validates all returned packages locally and reports the actual provider/model used. Cloudflare retired `@cf/meta/llama-3.1-8b-instruct` in May 2026; the current default is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, which Cloudflare lists as an active fast variant. Recheck the catalogue before pinning any model.

### 5. Generate meaningful variation, not random adjectives

Use a separate variation salt per generation and feed it into Concept Diversifier. Variation should alter a controlled subset of:
- Player verbs and risk/reward structure.
- Environment/biome and spatial layout.
- Enemy archetypes and encounter patterns.
- Progression/reward structure.
- Visual silhouette and palette relationships.
- Narrative framing and audio motif.

Do not vary explicit user constraints, chosen settings or core accessibility requirements. Same prompt + same seed + same variation salt should be reproducible where the downstream provider/model supports deterministic generation; different salts request different creative directions but cannot mathematically guarantee visually unique outputs from stochastic models.

## Provider connection and test contract

Generator Studio supports these text-generation providers:
- Meta Model API — default Muse Wonder model.
- Google Gemini.
- Groq.
- Cloudflare Workers AI (requires account ID).
- OpenRouter.

The provider field is explicit. A user may paste a key for one generation session, optionally choose a model ID, and click **Test API & generate prompt pack**. This is an actual structured generation request, not a superficial key-format check. A result is marked live-verified only after:
1. The upstream endpoint returns successfully.
2. Mungil extracts the provider's text response.
3. JSON parsing succeeds.
4. The full PromptDirectorPackage validator accepts every required field and enum.

Session keys are transmitted in request headers to the Mungil backend and are not written to localStorage, project records, response JSON or environment files. They are not retained as a server-side credential. Use HTTPS in deployed environments. Never paste keys into issue reports, prompts, chat transcripts or source code. Revoke/rotate a key if it is exposed.

The Auto mode uses server-configured credentials and the provider fallback order. A configured provider is not proof of live access, remaining quota, billing status or model availability; only a successful request verifies the specific model at that moment.

Image generation is a separate capability. Prompt Director output is not an image. Send the selected asset prompt to an implemented image provider (local Fast Forge, Stability, Cloudflare FLUX, Stable Diffusion WebUI/Forge or ComfyUI). Stability and Cloudflare FLUX accept optional per-session API keys in Generator Studio; the image request itself is the live provider test and must return valid bounded image bytes. Local Stable Diffusion/Forge and ComfyUI still require server endpoint/workflow configuration. Report the actual image provider/model, returned image bytes, applied parameters and cache status. Do not mark a text-only provider as an image generator.

## Mungil acceptance checklist

- [ ] User prompt and explicit settings are preserved.
- [ ] Prompt is bounded, normalized and analyzed locally.
- [ ] Variation salt and creative direction are included in provider context.
- [ ] Game goal, win/loss rules, core loop, mechanics, controls, difficulty and progression are present.
- [ ] Scene beats are playable and consistent with mechanics.
- [ ] Asset prompts include positive/negative prompts and export targets.
- [ ] Animation/VFX prompts specify timing, readability and budget constraints.
- [ ] Audio prompts specify loop/transition and event-trigger behavior.
- [ ] JSON schema and semantic local validator both pass.
- [ ] Provider and model are reported from the actual upstream response.
- [ ] No API key appears in browser storage, logs, responses, local knowledge or committed files.
- [ ] Generated settings require user approval before applying.
- [ ] Local blueprint QA and gameplay acceptance checks pass independently.
- [ ] Repeated prompt tests cover arena, harvest, platformer, puzzle, roguelike, narrative, racing, strategy and simulation concepts.

## References

### Research and game design
1. Hu, Zhao & Liu (2024), *Game Generation via Large Language Models*, IEEE Conference on Games. https://doi.org/10.1109/CoG60054.2024.10645597
2. *RPGAgent: Driving Coherent Story-to-Play Generation with an LLM-Based Multi-Agent System*, CHI 2026. https://doi.org/10.1145/3772318.3790326
3. Buongiorno et al. (2024), *PANGeA: Procedural Artificial Narrative using Generative AI for Turn-Based Video Games*. https://arxiv.org/abs/2404.19721
4. Maleki & Zhao (2024), *Procedural Content Generation in Games: A Survey with Insights on Emerging LLM Integration*. https://cspages.ucalgary.ca/~richard.zhao1/publications/2024aiide-PCG-in-games.pdf
5. Unity, *One-Page Game Design Document*. https://unity.com/blog/one-page-game-design-document
6. Playtested Guide, *Game Design Document: One-Page Template*. https://playtested.guide/make-games/guides/game-design-document/
7. GameLogicLab, *Full Game Design Document and Feature Specifications*. https://github.com/GameLogicLab/Game_Design_Full_Material/blob/main/Module_13.md

### Prompt engineering and structured AI outputs
8. Anthropic, *Prompting Best Practices*. https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/prompt-templates-and-variables
9. Meta Model API, *Structured Output*. https://dev.meta.ai/docs/structured-output
10. Meta Model API, *API Reference*. https://dev.meta.ai/docs/api-reference
11. Google AI for Developers, *Structured Output*. https://ai.google.dev/gemini-api/docs/structured-output
12. Groq, *Structured Outputs*. https://console.groq.com/docs/structured-outputs
13. Cloudflare Workers AI, *JSON Mode*. https://developers.cloudflare.com/workers-ai/features/json-mode/
14. OpenRouter, *API Reference*. https://openrouter.ai/docs/api-reference/overview
15. Vercel AI SDK, *Get an API Key and Provider Routing*. https://ai-sdk.dev/unauthenticated-ai-gateway

### Image generation adapters
16. ComfyUI, *Server and API Workflows*. https://docs.comfy.org/
17. Stability AI, *Developer Platform API Reference*. https://platform.stability.ai/docs/api-reference
18. Cloudflare Workers AI, *Image Generation*. https://developers.cloudflare.com/workers-ai/models/
19. Hunicke, LeBlanc & Zubek (2004), *MDA: A Formal Approach to Game Design and Game Research*. https://aaai.org/papers/ws04-04-001-mda-a-formal-approach-to-game-design-and-game-research/
20. Togelius, Yannakakis, Stanley & Browne (2011), *Search-Based Procedural Content Generation: A Taxonomy and Survey*. https://doi.org/10.1109/TCIAIG.2011.2148116
21. Summerville et al. (2018), *Procedural Content Generation via Machine Learning (PCGML)*. https://doi.org/10.1109/TG.2018.2846639
22. Game Accessibility Guidelines, *Full List*. https://gameaccessibilityguidelines.com/full-list/
23. Microsoft Game Development Kit, *Accessibility Overview*. https://learn.microsoft.com/en-us/gaming/gdk/docs/gdk-dev/game-principles/accessibility/accessibility-overview
24. IGDA Game Accessibility SIG, *Developer Guidelines*. https://igda-gasig.org/get-involved/sig-initiatives/resources-for-game-developers/sig-guidelines/
25. Cloudflare Workers AI, *OpenAI-compatible API endpoints*. https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/
26. Cloudflare Workers AI, *Model deprecations and active variants*. https://developers.cloudflare.com/changelog/product/workers-ai/

References are starting points, not blanket capability claims. Re-check each provider's current model catalogue, supported JSON Schema subset, rate limits, pricing and data-retention terms before enabling a model in production.
