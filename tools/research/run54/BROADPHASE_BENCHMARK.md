# RUN54 — Broad-phase benchmark harness

Research-only C99 benchmark. It does not alter the production physics/runtime and introduces no runtime dependency.

## Build

```sh
cmake -S portable-core -B /tmp/mungil-build -DMUNGIL_BUILD_TESTS=ON -DMUNGIL_BUILD_BENCHMARKS=ON
cmake --build /tmp/mungil-build --parallel
ctest --test-dir /tmp/mungil-build --output-on-failure
/tmp/mungil-build/mungil_broadphase_benchmark
```

Or compile the benchmark alone with a C99 compiler:
`cc -std=c99 -O2 -Wall -Wextra -Wpedantic -Wconversion -Wshadow benchmarks/broadphase_benchmark.c -o broadphase_benchmark`.

## Algorithms and constraints

- Sweep-and-prune sorts 128 AABBs by min-X and counts X-axis candidate pairs. Y-axis filtering remains narrow phase.
- Uniform grid uses a fixed 64x64 grid, 128-unit cells, two 64-bit occupancy words per cell, and a bounded 256-cell insertion budget per object.
- Objects outside the grid or exceeding the insertion budget take a conservative all-pairs fallback. Candidate pairs are deduplicated.
- Four deterministic distributions are exercised: sparse, clustered, dense and large-spanning.
- Every run records candidate-pair membership and checks each true AABB-overlap pair individually against both candidate sets. A count-only comparison is insufficient because false positives could otherwise mask false negatives.
- Timings are host-dependent and informational only; do not use them as Android performance claims.

## Initial host validation

Compiled with GCC C99 using `-O2 -Wall -Wextra -Wpedantic -Wconversion -Wshadow`, then rerun with AddressSanitizer and UndefinedBehaviorSanitizer. Both runs completed successfully.

| Distribution | True overlaps | Sweep candidates | Grid candidates |
|---|---:|---:|---:|
| Sparse | 0 | 0 | 0 |
| Clustered | 67 | 872 | 309 |
| Dense | 8,128 | 8,128 | 8,128 |
| Large-spanning | 413 | 1,199 | 2,987 |

These are candidate-count observations from the deterministic synthetic corpus, not a decision to ship either algorithm. The dense case shows the grid's duplicate-cell traversal overhead can be substantial; the large-spanning case shows why the conservative overflow path matters. Further work should test different cell sizes, entity counts, object aspect ratios, moving-scene update cost, and target Android hardware before choosing a production broad phase.

## Decision gate

Do not merge a grid or sweep implementation into the portable core based on this harness alone. First add target-device measurements, worst-case bounded-work analysis, stable pair ordering requirements, and property tests against brute-force overlap results.
