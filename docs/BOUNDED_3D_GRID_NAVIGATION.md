# Bounded 3D Grid Navigation

## Scope

`GridNavigation3D` is a deterministic, bounded XZ-plane grid pathfinder for 3D game worlds. It is a navigation substrate for open or discretized environments; it does not generate polygon navmeshes, infer collision geometry, or replace the physics/collision authority of the host game.

## Contract

- World-space X/Z coordinates with configurable origin, depth, width and cell size.
- Walkability is supplied by the owning world and can be updated as obstacles change.
- Deterministic A* with octile or Manhattan heuristic, cardinal/diagonal movement and no diagonal corner cutting.
- Bounded 256 x 256 grid / 65,536 cells and a per-query expansion budget.
- Complete, partial, unreachable and invalid result states.
- Optional line-of-sight waypoint smoothing against the current walkability grid.
- No rendering, I/O or frame-loop ownership. Each query uses temporary typed-array search buffers bounded by the 65,536-cell grid ceiling.

## Integration sequence

1. Build or update the grid from authoritative world collision/obstacle data outside the render-only path.
2. Convert the NPC's X/Z world position and target into grid coordinates.
3. Call `findPath` from the fixed-step simulation with a strict expansion budget.
4. Follow returned waypoints through the existing movement controller; replan when the path is exhausted or the world invalidates it.
5. Keep collision, attack range, damage, and final movement validation in the owning gameplay simulation.

## Limitations and next gates

- This is a grid navigation implementation, not polygon navmesh generation or navmesh baking.
- The host must rasterize static/dynamic obstacles into walkability; no collider adapter is included yet.
- The deterministic local crowd-separation primitive is implemented separately in `src/engine/runtime/crowdAvoidance3d.ts` and is applied to browser arena enemy steering. It is not a reciprocal-velocity-obstacle solver.
- Multi-agent reservations, hierarchical pathfinding, collider-to-grid rasterization, Android path following and asynchronous path scheduling are not included.
- Browser/Android integration and stress testing with many simultaneous agents are separate acceptance gates.
