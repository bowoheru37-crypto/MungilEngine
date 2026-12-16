# LM Studio Web integration — retired

**Status:** Removed from the Web Project on 17 December 2026.  
**Reason:** The official `@lmstudio/sdk@2.1.0` dependency introduced a transitive Zod 3 runtime dependency that the project owner has directed to remove repository-wide. A previous forced Zod 4 override broke SDK runtime compatibility. The Web Project will not retain or reintroduce this SDK dependency.

## Scope and disposition

- The Web AI provider registry and structured-prompt router no longer advertise or route to LM Studio.
- The Web-only SDK adapter modules and their SDK-dependent tests have been removed.
- The root Web package manifest no longer depends on `@lmstudio/sdk`.
- The Bun lockfile no longer contains the SDK, its LM Studio transport package, Zod, `zod-to-json-schema`, or the SDK-only `jsonschema` dependency.
- Other Web AI providers remain available through their existing HTTP/API adapters, including Gemini, Groq, NVIDIA NIM, Cohere, OpenRouter, Cloudflare Workers AI and Meta.
- Android Kotlin source is intentionally untouched by this Web-only change. Its independent local inference integration is outside this workstream and does not use the TypeScript SDK dependency.

## Capability impact

The retired Web LM Studio path previously provided local WebSocket chat, model management, tokenization, embeddings, image input and tool-use support. Those Web capabilities are intentionally unavailable after this removal. They must not be advertised as working Web features.

This does not disable other configured AI providers or the deterministic local prompt validation and fallback paths. If local-model support is reconsidered later, it must be a separately approved, dependency-free native HTTP/SSE implementation with explicit endpoint/SSRF controls and capability-by-capability tests. Do not add a schema library or SDK that reintroduces Zod transitively.

## Verification gates

Do not close security issue #183 or mark this removal complete until the exact PR head demonstrates:

1. No Zod package or Zod import in the Web dependency graph, source imports, or lockfile.
2. No `@lmstudio/sdk` package or Web source/test references.
3. Successful Bun frozen-lockfile install.
4. Successful Web typecheck, full test suite and production build.
5. Dependency Review and CodeQL pass on the exact head.
6. The remaining provider registry and structured-prompt fallback tests pass.

A lockfile edited by hand is not a substitute for a successful frozen-lockfile install.
