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

## Platform projection boundaries

The envelope is a shared interchange model, not a mandate to embed every domain in every binary:

| Contract group | TypeScript Studio/backend | Kotlin Android | C99 / WASM |
|---|---|---|---|
| Project, GameSpec, Genre, Camera, AI Task, Build Manifest | Full authoring/control-plane ownership and validation | Typed host adapter; no provider credentials or build orchestration in the simulation loop | Not authoritative; receive only validated runtime projections |
| Scene, Entity, Transform | Authoring graph and adapter | Existing scene hierarchy/transform owner | Fixed-capacity scene handles and transform math |
| Simulation, Physics, Gameplay | Existing deterministic runtime and gameplay owners | Existing simulation/physics owners | Portable fixed-capacity simulation primitives; unsupported mechanics stay host-side |
| Animation, Audio | Existing animation and audio owners | Existing animation/audio lifecycle | Capability descriptors and bounded event/data projection; no second mixer |
| Asset, AssetRegistry | Existing AssetRegistry and import/compiler | Existing Android asset/cache adapter | Bounded byte/handle operations; registry ownership remains host-side |
| Save, Runtime | Persistence/runtime lifecycle | Platform storage/runtime adapter | MNG1 v2 and narrow WASM ABI; no direct platform storage |

C99/WASM are portable runtime targets, not AI planners, project databases, provider clients or build orchestrators. Kotlin is an Android host adapter, not a second simulation authority. The TypeScript Studio may own authoring/control-plane orchestration, but must submit validated commands to the existing runtime/domain owners.

Camera values are normalized at adapter boundaries. Preserve legacy identifiers such as `2d_side_h`, `side_scroll_2d`, `third_person_orbit` and `three_quarter`; never silently reinterpret a legacy camera ID. Unknown values fail validation or require an explicit versioned migration.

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


## Cross-domain semantic conformance

The TypeScript relational validator also enforces invariants that span individually valid fields and therefore cannot be expressed by portable JSON Schema alone:

- runtime and simulation fixed-step cadence must agree;
- physics body capacity cannot exceed the selected runtime entity capacity;
- gravity and entity position/scale values must be finite, and entity scale must be positive;
- entity rotations must be finite, non-zero normalized quaternions (tolerance 1e-3);
- audio sample rate, aggregate voice count and decoded-buffer budget must agree;
- entity component identifiers must be unique and bounded;
- project, scene, save, animation, asset and build references must resolve without duplicate identities or graph cycles.

Run the normative JSON Schema validator first, then validateCanonicalV1References for these relational/semantic invariants. The latter is intentionally dependency-free and rejects accessor-bearing or non-plain objects before reading data. This validation still does not establish full Kotlin/C99/WASM conformance; each adapter must consume the shared fixtures and reproduce the same error outcomes.


## Additive v1.1

The separate additive revision is documented in [canonical contracts v1.1](../v1.1/README.md). v1.0.0 remains immutable. Use `validateCanonicalV11Envelope` for v1.1 payloads; do not pass v1.1 objects to the v1.0 validator or rewrite legacy fixtures.
