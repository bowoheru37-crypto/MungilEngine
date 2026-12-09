# Portable C99 2D Geometry v1

**Status:** implemented in `include/mungil/geometry2d.h` and `src/geometry2d.c`; exposed through the WASM bridge for the operations listed below.

## Contract

- C99, allocation-free, caller-owned values, no global mutable state.
- Cartesian coordinates; all functions reject NaN/infinity.
- Invalid arguments and invalid numeric domains return `MUNGIL_ERR_ARGUMENT` or `MUNGIL_ERR_RANGE`; output arguments are unchanged on error.
- AABB, circle and polygon boundary contact is inclusive.
- Segment intersection supports ordinary crossings, endpoint contact and collinear overlap. A collinear overlap returns its first shared endpoint along segment A.
- Polygon inputs are packed `x,y` float pairs and bounded to 3–256 vertices.
- Geometry uses double intermediates for float inputs. Epsilon-based predicates are suitable for ordinary engine geometry, not certified exact arithmetic for adversarial CAD/EDA topology.

## API coverage

- Vec2 addition, subtraction, dot, cross, length and normalization.
- Closest point and parameter on a segment.
- Segment-segment intersection and parametric coordinates.
- AABB validation and overlap.
- Circle validation, point containment and circle overlap.
- Polygon signed area and point containment, including boundary points.

## WASM bridge

The WASM module exports:
- `_mungil_wasm_vec2_add`
- `_mungil_wasm_segment2_intersect`
- `_mungil_wasm_polygon2_contains_point`

The bridge accepts scalar coordinates or a bounded linear-memory vertex buffer; it returns status codes and writes outputs only on success. Callers must allocate output buffers inside the module's linear memory and release them after use.

## Verification

C99 unit tests cover vector operations, zero-vector rejection, segment crossing/collinear overlap/no-hit, closest-point projection, AABB/circle tests, polygon area/inside/outside/boundary behavior and invalid inputs. The WASM smoke test exercises the exported vector and segment APIs. Shared golden vectors are recorded in `tests/conformance_v1.json`.

## Deliberate exclusions

This first 2D slice does not claim robust exact predicates, polygon boolean operations, triangulation, constrained Delaunay meshes, curve/spline intersection, offsetting, CAD B-rep, or EDA routing. Those require separate bounded modules and backend conformance.
