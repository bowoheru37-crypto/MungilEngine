# Canonical contracts v1.1 — Issue #113

This is an additive schema revision over canonical v1.0.0. It retains the v1.0 envelope fields and adds optional contracts for input frames, simulation snapshots, audio/VFX events, quest state, inventory and story/dialogue.

- Schema: `engine-contracts.schema.json` (JSON Schema 2020-12, schemaVersion `1.1.0`).
- Engine contract version remains `7.1.0`; schema revision and engine runtime semantics are independent.
- Existing TypeScript, Kotlin, C99 and WASM subsystem owners remain authoritative. This envelope does not create duplicate state owners.
- All new top-level groups are optional for additive compatibility; when present, each group is structurally bounded and rejects unknown fields.
- Cross-object references, duplicate IDs, slot uniqueness, event ordering and deterministic replay require relational validators and shared adapter fixtures; JSON Schema alone does not prove them.
- No claim of Kotlin/C99/WASM runtime parity is made until each adapter consumes the same valid/invalid fixtures.

## New groups

| Group | Purpose |
|---|---|
| `input` | Bounded frame/tick input actions with explicit source and phase |
| `simulationSnapshot` | Fixed-step snapshot with ordered phases and bounded entity state |
| `audioEvents` | Bounded, typed audio commands with bus and gain/pan limits |
| `vfxEvents` | Bounded effect commands with explicit position, lifetime and seed |
| `quests` | Quest/objective state with bounded progress |
| `inventory` | Capacity-limited item slots and stack quantities |
| `story` | Active story node and bounded dialogue/choice records |

## Compatibility

- v1.0.0 remains immutable at `contracts/canonical/v1`.
- v1.1.0 is a separate schema at `contracts/canonical/v1.1`; do not silently rewrite v1.0 fixtures.
- Adapters must reject malformed/unknown data and apply imports atomically.
- Deterministic simulation state remains authoritative in the existing fixed-step runtime; input and presentation events cannot mutate it outside the phase scheduler.


## Runtime validation status

The additive v1.1 envelope now has a dependency-free TypeScript validator. It delegates the unchanged v1.0 fields to the existing v1.0 validator, then checks the optional input, simulation snapshot, audio/VFX events, quests, inventory and story groups. It enforces plain data objects, accessor rejection, dense bounded arrays, exact field allowlists, numeric and string ranges, unique IDs/slots, asset and quest references, tick agreement and non-decreasing event order.

Input action values are bounded to a finite scalar, boolean, string up to 128 characters, or a dense numeric vector of two or three elements. Arbitrary nested JSON values are not accepted. TypeScript runtime validation does not claim Kotlin/C99/WASM parity; those adapters still require shared fixture execution.


The MCP tool `mungil.verify_canonical_contract` routes payloads by `schemaVersion`: v1.0.0 continues through the existing immutable validator, while v1.1.0 uses the additive validator. Unknown versions fail closed. Both paths are covered by an end-to-end MCP dispatcher test.
