# Canonical contracts v1 — Issue #113

The JSON Schema is the normative v1 interchange field/enum/range definition. Existing engine services remain authoritative state owners; this contract does not create replacement registries, clocks, scene graphs, physics worlds, mixers or save stores.

## Ownership and adapters

| Domain | Existing authoritative owner | Adapter boundary |
|---|---|---|
| Project / GameSpec / Genre / Camera | project and generation domain | Studio TypeScript, Android Kotlin |
| Scene / Entity / Transform | existing scene graph and transform services | Web, Android, C99/WASM handles |
| Simulation | fixed-step runtime scheduler | TypeScript, C99 loop, Kotlin host, WASM ABI |
| Physics / Gameplay | existing physics and gameplay systems | validated commands and deterministic events |
| Animation / Audio | animation state and audio mixer | WebAudio, Android audio, portable capability adapter |
| Asset / AssetRegistry | existing canonical AssetRegistry | import/compiler, Web, Android, C99/WASM |
| Save / Runtime | existing persistence and lifecycle | MNG1 v2, JSON adapter, platform storage |
| AI Task / Build Manifest | generation planner and build pipeline | provider adapters, compiler and exporter |

## Compatibility and safety

- schemaVersion versions this envelope; engineContractVersion identifies engine semantics.
- Additive optional fields require a compatible schema revision. Removing/renaming fields, changing units, enum meaning, numeric encoding or requiredness requires a new major schema and explicit migration.
- Unknown fields are rejected at trust boundaries. Opaque extensions require a separately versioned namespace.
- IDs are stable opaque identifiers. References must resolve within the owning project/registry; entity parent graphs must be acyclic.
- Reject non-finite numbers before conversion. Adapters must define integer widths, fixed-point scaling, quaternion normalization, coordinate handedness and overflow behavior.
- Simulation phase order is normative. Camera/HUD/render extraction cannot mutate authoritative simulation state.
- SHA-256 identifies save payload content. MNG1 CRC32 remains corruption detection, not authenticity. Signatures/authentication are separate.
- MNG1 v2 and MBIN2 v2 binary layouts are unchanged.

## Migration policy

1. Inventory current model and owner before adding fields.
2. Add lossless adapters around current owners; never mirror mutable state.
3. Validate fully before mutation; imports and loads commit atomically.
4. C99/WASM boundaries remain fixed-capacity and allocation-bounded; Kotlin and TypeScript enforce equivalent limits.
5. Share fixtures and stable error identifiers across targets. Missing capabilities are explicit.
6. This delivery establishes the schema and fixture seed; it does not claim full four-target conformance.

## Golden fixtures

- fixtures/valid-v1.json: representative valid project across all domains.
- fixtures/invalid-v1.json: duplicate entity identity rejection case.
- portable-core/tests/conformance_v1.json remains the MNG1/math binary fixture.

## Required conformance

TypeScript, Kotlin, C99 and WASM adapters must consume the same fixtures. Required tests: round-trip, unknown/missing fields, duplicate IDs, dangling references, non-finite numbers, integer overflow, invalid enums, byte limits and atomic failure.
