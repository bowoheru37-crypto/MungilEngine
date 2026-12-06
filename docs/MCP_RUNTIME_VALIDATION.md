# MCP Runtime Validation and Resource Budgets

**Status:** Streamable HTTP + shared stdio router implemented and verified locally (`npm test`, live `/api/mcp` HTTP checks).  
**Related:** GitHub Issues [#121](https://github.com/bowoheru37-crypto/MungilEngine/issues/121), [#123](https://github.com/bowoheru37-crypto/MungilEngine/issues/123).

## Scope

The MCP dispatcher validates every tool call at runtime. The advertised JSON Schema is a client contract, not a security boundary. Validation occurs again in the server (`src/engine/mcpRouter.ts`) before any engine operation.

`/api/mcp` implements Streamable HTTP transport (`POST` JSON-RPC requests/notifications with `202 Accepted` on notifications, `DELETE` session termination, and `GET` -> `405 Allow: POST, DELETE`), negotiates protocol versions (`2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25`, `2026-07-28`), enforces `MCP-Protocol-Version` and `Accept` headers, and manages bounded LRU+TTL `Mcp-Session-Id` state via `src/engine/mcpHttpSecurity.ts`. The stdio server (`tools/mcp-server.mjs`) delegates directly to the same `src/engine/mcpRouter.ts` module for 100% parity across all eight tools.

## Enforced limits

| Boundary | Limit / rule |
|---|---|
| HTTP request body | 96 KiB UTF-8, enforced before the global JSON parser |
| Serialized tool arguments | 64 KiB UTF-8 |
| Serialized tool output | 256 KiB UTF-8 |
| Schema nesting | 12 levels |
| JSON data traversal | 20,000 nodes |
| Array length in generic preflight | 10,000 |
| Object own properties in generic preflight | 256 |
| Tool result content | One bounded JSON text result |
| Unknown object properties | Rejected by tool schemas |
| Numeric inputs | Must be finite and within per-field bounds |
| Integer inputs | Must be safe integers |
| In-process objects | Plain data objects only; accessors, cycles, symbols and non-JSON values are rejected |

## Tool contracts

- `mungil.explain_engine`: non-empty topic, at most 256 UTF-16 code units; knowledge-base result count remains capped at five.
- `mungil.physics_preset`: complete scene entity and one of the five supported presets; physics values and entity transforms are range-checked.
- `mungil.group_entities`: 2–256 entities and selected IDs; IDs must be strings, unique, and match the documented identifier format. Optional `containerId` is validated. When omitted, a stable non-cryptographic FNV-1a-derived identifier is produced from sorted selected IDs. Existing-ID collisions fail closed. The generated ID is not an authorization token or globally collision-proof identifier.
- `mungil.check_collision_overlap`: two complete entities; capsule collision is rejected because this operation does not implement capsule overlap semantics.
- `mungil.optimize_asset`: enumerated source class; dimensions, triangle count, instance count and archetype are bounded.
- `mungil.forge_game_blueprint`: non-empty prompt up to 4,000 code units and optional unsigned 32-bit safe-integer seed.
- `mungil.world_rebase`: finite bounded coordinates and translations; no implicit string-to-number coercion.
- `mungil.gameplay_ai_action`: exact 7×7 board; cells are null, bounded strings, or safe integers.

## Error behavior

Invalid tool arguments return an MCP tool execution result with `isError: true` and a bounded diagnostic. Unknown JSON-RPC methods remain protocol errors. Tool outputs are serialized and size-checked before returning. The implementation avoids returning stack traces.

## Tests

`src/game/mcpRouter.test.ts`, `src/game/mcpHttpSecurity.test.ts`, and `src/game/contractsAndMcpStdio.test.ts` cover:
- malformed JSON-RPC envelopes, notification semantics (`202 Accepted`), and identifiers;
- protocol version negotiation (`2024-11-05..2026-07-28`), `Accept` validation, exact `Origin` allow-listing, and `Mcp-Session-Id` LRU/TTL bounds + `DELETE` revocation;
- shared `tools/mcp-server.mjs` stdio parity against `mcpRouter.ts`;
- strict nested schema validation and unknown fields;
- non-finite, out-of-range, wrong-type and oversized arguments;
- deterministic grouping, duplicate IDs and invalid container IDs;
- unsupported capsule collision requests;
- malformed board dimensions and cells;
- nested accessor rejection without invoking getters;
- success and tool execution error result shapes.

Live HTTP checks on port `3000` verified the complete `/api/mcp` session lifecycle (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`, invalid version/Accept/origin rejections, `GET` 405, and `DELETE` 200 -> subsequent 404).

## Remaining security & deployment boundary notes

- Application-level Bearer token authentication (`MUNGIL_API_TOKEN`) is available and enforced via SHA-256 + `timingSafeEqual` when configured; ensure `MUNGIL_API_TOKEN` is set in non-local deployments alongside TLS and upstream gateway controls.
- The HTTP route checks Origin allow-listing and Bearer auth before parsing, applies a 96 KiB route-specific JSON body limit before the global fallback parser, rejects non-JSON content types, and applies sliding-window rate limits plus bounded AI concurrency/timeout guards.
- FNV-1a identifiers are deterministic convenience IDs, not cryptographic identifiers; collisions are checked against the supplied entity set.
- Schema support is a deliberately small runtime subset. Keep the supported schema keywords and runtime validator tests in parity when extending tool contracts.

## References

- [MCP 2025-11-25 transport and security](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
- [MCP 2025-11-25 changelog](https://modelcontextprotocol.io/specification/2025-11-25/changelog)
- [MCP 2026-07-28 changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)
- [JSON Schema specification](https://json-schema.org/specification)
- [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)
