# Game Systems and Authoring

## Authoring workflow

The intended flow is:

```text
Prompt -> Concept Analysis -> Game Spec -> Scene Blueprint
       -> Asset Plan -> Generate/Import -> Gameplay
       -> Build -> Run -> QA -> Profile -> Repair -> Export
```

Each stage should use explicit, versioned input/output contracts. Unsupported capabilities and partial results must be visible rather than silently simulated.

## Runtime systems

The repository contains evolving foundations for:

- 2D, 2.5D and 3D scenes, cameras and rendering.
- Transforms, input routing, colliders, movement and fixed-step simulation.
- Physics/gameplay interactions, enemy AI and NPC intent/command workflows.
- Procedural humanoid/mesh/terrain and audio/content generation.
- Browser gameplay and Android host integrations.

The owning gameplay/world system remains authoritative for position, collision, damage, inventory and persistent state. AI or generator output may propose commands; it cannot grant itself permission or directly mutate authoritative state.

## Editor and runtime boundaries

- Editor previews should be read-only until the user explicitly applies a validated change.
- Render callbacks must not advance authoritative simulation.
- Platform graphics/audio calls belong in adapters, not gameplay-domain logic.
- Scene identity and entity identity come from canonical scene/project owners.

For current feature maturity and limitations, see [Features and Assets](../FEATURES_AND_ASSETS.md) and the [World Engine implementation roadmap](../MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md).
