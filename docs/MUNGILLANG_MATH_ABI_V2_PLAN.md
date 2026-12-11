# Mungil Math ABI v2 — Design and Conformance Gates

**Status:** proposed contract; not an implementation or support claim.
**Parent:** [Issue #265](https://github.com/bowoheru37-crypto/MungilEngine/issues/265)
**Related:** [Canonical engine contracts #113](https://github.com/bowoheru37-crypto/MungilEngine/issues/113)
**Baseline reviewed for this proposal:** 12 December 2026; the exact current main/head commit is recorded by GitHub and the associated PR.

This document closes an architecture ambiguity before introducing new numeric types or backend instructions. It is the single design authority for the proposed math ABI, mathematical domain catalogue, discipline-to-engine workload mapping, delivery classification and math-specific implementation gates. It is not a current API inventory: see [M0 API inventory](MUNGILLANG_MATH_M0_API_INVENTORY.md) for evidence-backed maturity, [Math Reference v1](MUNGILLANG_MATH_V1.md) for the TypeScript host reference, and the focused C99/source-module specifications linked from the documentation index. It deliberately does not change `mungil-semantics-v1`, MBIN2 v2, the WASM Host ABI v1, or the scalar C99 ABI v1.

## 1. Current implementation boundary

The following are distinct maturity levels and must not be conflated:

- **Language scalar core:** `.mg` supports the existing `i32`, `q8`, `bool`, and `void` Typed IR v1 types and existing scalar intrinsics.
- **Host math reference:** `src/engine/mungilStdMath.ts` contains TypeScript-only vector, matrix, quaternion, geometry, trigonometry, hyperbolic and bounded numerical-calculus helpers.
- **Portable scalar targets:** MBIN2, WAT/WASM and C99 support documented scalar subsets. They do not currently implement the complete host math module.
- **Android:** Kotlin runtime/backend compatibility must be established by shared fixtures and Android CI/device evidence; source-level similarity is not parity.

A feature is not language-supported until it is callable from source, type-checked, verified, bounded, and tested on every backend explicitly listed as supported.

## 2. Compatibility invariants

1. Preserve `mungil-semantics-v1` exactly. Frozen language, bytecode, engine and host-call conventions remain owned by [Engine Technical Contracts](ENGINE_TECHNICAL_CONTRACTS.md); this proposal may extend them only through a separately reviewed, versioned compatibility path. Existing integer overflow, Q8.8 rounding, signed division, remainder, evaluation order and eager boolean behavior are frozen.
2. Preserve legacy 16-bit bytecode, MBIN2 v2 wire layout, Mungil WASM Host ABI v1 and C99 ABI v1. No reinterpretation or silent migration.
3. Add numeric behavior only under a separately versioned math contract and Typed IR contract. Version changes require golden fixtures and migration rules.
4. Keep one frontend, AST, semantic checker, Typed IR owner, verifier and reference evaluator.
5. Keep floating-point analysis separate from deterministic simulation. Do not promise cross-CPU bit identity for transcendental functions without a specified deterministic algorithm.
6. No implicit heap, filesystem, network, GPU, native pointer, reflection or device access. Math operations are pure and bounded.
7. Every operation defines argument/result types, units, precision, rounding, overflow, invalid-input behavior, determinism class and worst-case work.
8. Optional domain modules must be tree-shakeable/link-on-use; the minimal compiler/runtime must not acquire the full mathematics catalogue.

## 3. Proposed numeric profiles

These are design targets; implementation must be selected only after measuring portability, binary growth and performance.

| Profile | Purpose | Required semantics |
|---|---|---|
| `i32` | Existing scalar integer execution | Preserve v1 wraparound and traps exactly |
| `q8` | Existing compact fixed-point | Preserve existing Q8.8 conversion and arithmetic exactly |
| `fixed<N,F>` | Future deterministic simulation | Explicit width, fractional bits, rounding, saturation/wrap and overflow traps |
| `f32` | Compact graphics/engineering values | IEEE-754 binary32, finite policy, signed-zero and subnormal policy |
| `f64` | Analysis and numerical methods | IEEE-754 binary64, finite policy and explicit approximation tolerances |

No profile may be inferred from a literal or silently coerced. Unit/dimension metadata must be explicit and checked; angle arguments use radians unless a function name explicitly states another unit.

## 4. Typed value families

Introduce types incrementally, only after verifier and backend representations are agreed:

- Scalars: integer, fixed-point and floating-point profiles.
- Vectors: `Vec2`, `Vec3`, `Vec4`.
- Matrices: `Mat2`, `Mat3`, `Mat4`, with explicit row/column storage and multiplication conventions.
- Rotations: normalized quaternion and explicitly defined angle-axis forms.
- Geometry: points, directions, lines, rays, segments, planes, circles, spheres, AABBs, OBBs, triangles, polygons, meshes and curves.
- Units: dimensioned scalar quantities with explicit conversion and incompatibility diagnostics.

Aggregate layout, alignment, calling convention, serialization and ownership must be identical in the canonical ABI before backend lowering begins. No host object pointer may cross the VM boundary.

## 5. Mathematics module catalogue and maturity

The following modules are independent optional packages over shared numeric primitives. This is a scope catalogue, not a claim of completion.

| Domain | Required modules |
|---|---|
| Foundations | arithmetic, number theory, logic, sets, relations, functions, combinatorics |
| Algebra | elementary, linear, abstract, commutative, homological, representation and category theory |
| Geometry | Euclidean, analytic, differential, algebraic, non-Euclidean, projective, fractal, discrete and computational geometry |
| Topology | general, algebraic and differential topology; manifolds, knots, homology and homotopy |
| Analysis | calculus, real/complex/functional analysis, measure, harmonic analysis and approximation |
| Numerical methods | stable linear algebra, interpolation, quadrature, root finding, error estimation and bounded iterative solvers |
| Differential equations | ODE, PDE, boundary/initial-value problems, stability and numerical integration |
| Dynamics | discrete/continuous systems, chaos, bifurcation and ergodic analysis |
| Probability/statistics | distributions, inference, Bayesian methods, multivariate analysis, stochastic processes and queues |
| Information | entropy, coding, compression and information theory |
| Optimization | linear, nonlinear, convex, discrete, dynamic and constrained optimization |
| Applied mathematics | finance, actuarial science, biology, epidemiology, physics, mechanics and operations research |
| Discrete/computational | graph theory, automata, formal languages, computability, complexity and coding theory |
| Cryptography | number-theoretic primitives, finite fields, elliptic curves and protocol-safe cryptographic adapters |
| Modern/interdisciplinary | arithmetic geometry, analytic number theory, network science, quantitative finance and mathematical ML |

Historical, philosophical and ethnomathematical material belongs in reference/documentation packages, not executable runtime intrinsics.

## 6. Backend conformance matrix

A backend is marked supported per operation, not per marketing label.

| Layer | Required responsibility | Acceptance evidence |
|---|---|---|
| Typed IR | Typed operations, explicit profile, units and deterministic semantics | Structural verifier and malformed-IR rejection |
| Reference evaluator | Normative executable behavior | Golden vectors and property tests |
| MBIN2 | Bounded lowering or a versioned extension | Decoder/verifier tests, gas bounds and compatibility fixtures |
| WAT/WASM | Equivalent semantics and bounded memory/fuel | WASM differential tests and import/memory preflight |
| C99 | Defined-width arithmetic and portable generated code | GCC/Clang strict builds, differential tests, ASan/UBSan |
| Kotlin/Android | Same canonical operations and failure semantics | JVM tests plus API 21 emulator/device acceptance |
| TypeScript host | Reference-only or explicitly supported host adapter | Same fixture corpus; never the sole evidence for VM support |

For each fixture, compare success/trap, return value, mutated state, emitted events and work/fuel accounting. Exact equality is required for integer/fixed-point deterministic profiles. Floating-point profiles use documented absolute/relative/ULP tolerances and separately test NaN, infinities, signed zero, subnormals and overflow.

## 7. Numerical and security requirements

- Reject malformed types, wrong dimensions, non-finite values where disallowed, invalid units and out-of-range indices.
- Guard every allocation and iteration with caller-visible limits. No unbounded recursion, adaptive queue, mesh traversal or solver loop.
- Numerical solvers expose tolerance, iteration/evaluation ceiling, convergence status and error estimate. Budget exhaustion must not return a success-shaped partial result.
- Geometry predicates distinguish approximate floating-point tests from exact/robust predicates.
- Matrix inversion and decompositions report singular/ill-conditioned inputs instead of manufacturing values.
- Trigonometric domain rules, angle wrapping and branch cuts are documented and tested.
- FFT, graph, topology, optimization and PDE routines define maximum input sizes and memory/work budgets.
- Cryptographic primitives must use vetted implementations and constant-time properties where required; educational arithmetic is not a production cryptography API.
- Deterministic simulation must not call host-dependent random sources or unconstrained floating-point transcendental implementations.

## 8. Dependency-ordered implementation plan

### M0 — Inventory and freeze
- Inventory every exported host math function, source intrinsic, Typed IR operation, MBIN2 opcode, WASM lowering, C99 lowering, Kotlin counterpart and test.
- Tag each item `EXISTS`, `PARTIAL`, `MISSING`, `BLOCKED` or `NEEDS_DEVICE_EVIDENCE`.
- Record source compatibility, binary size and low-end Android baselines.
- Do not duplicate the existing TypeScript reference library.

### M1 — ABI and verifier
- Ratify numeric profiles, aggregate layout, calling convention, units, traps and version identifiers.
- Add Typed IR type/operation definitions and fail-closed verifier rules.
- Add negative fixtures before lowering any new instruction.
- Keep legacy v1 semantics and formats byte-for-byte compatible.

### M2 — Scalar math parity
- Implement and compare a deliberately small scalar set first: conversion, min/max/clamp, absolute/sign, square root, reciprocal, angle conversion and trigonometric primitives.
- Add deterministic fixed-point variants separately from approximate floating-point variants.
- Require evaluator, WASM and C99 parity before expanding the supported list; add MBIN2/Kotlin only with verified representations.

### M3 — Vector/matrix/geometry
- Add Vec2/3/4, Mat3/4, quaternion and transform operations.
- Then add bounded primitive predicates, intersections, closest-point queries, curves and spatial bounds.
- Share canonical golden fixtures across every target.

### M4 — Calculus and numerical analysis
- Add derivative, quadrature, root-finding and ODE primitives with explicit tolerances and budgets.
- Add stable linear algebra and decompositions before advanced analysis modules.
- PDE, optimization and stochastic modules remain optional packages with independent resource ceilings.

### M5 — Broader mathematics catalogue
- Add probability/statistics, combinatorics, graph algorithms, number theory, information theory and optimization as separately versioned packages.
- Advanced abstract branches are reference/algorithm packages unless a concrete executable workload justifies runtime support.
- Add CAD/physics/graphics integrations only through canonical units and geometry contracts.

### M6 — Platform and size gates
- Verify Web/WASM, C99, Kotlin and Android API 21+ separately.
- Measure minimal, scalar-math, vector, geometry and analysis artifacts.
- Enforce tree-shaking, stack/heap/fuel limits and low-end ARM performance budgets.
- Publish only evidence-backed support claims.

## 9. Required exit criteria for #265

Issue #265 remains open until:
- The inventory maps every claimed operation to a canonical owner and exact backend status.
- The versioned math ABI and Typed IR contract are implemented and verified.
- Shared fixtures pass on every backend claimed as supported.
- Invalid inputs and budget exhaustion fail closed.
- Legacy bytecode, MBIN2 v2, WASM Host ABI v1 and C99 ABI v1 compatibility tests pass.
- Android API 21+ dependency, build, install, launch and runtime gates pass.
- Binary size, memory, CPU and numerical accuracy are measured and documented.

## 10. Relationship to canonical contracts #113

Math values used by physics, transforms, scenes and simulation must reference this same versioned numeric contract. The engine envelope remains the interchange authority; math ABI types must not create a second scene/entity/simulation state owner.

The #113 completion path remains:
1. Add missing versioned input, simulation snapshot, audio/VFX event, quest, inventory and story/dialogue contracts compatibly.
2. Add relational validation and bounded event/queue ownership.
3. Define deterministic phase ordering and presentation-vs-authoritative state rules.
4. Run the same JSON/binary golden fixtures through TypeScript, Kotlin and C99/WASM adapters.
5. Verify save/load rollback and lifecycle behavior on target platforms.

This document defines dependencies and acceptance gates only. It does not close #113 or #265 and does not authorize a production support claim.


## 11. Ecosystem application map

The catalogue above is intentionally broader than the executable standard library. This section maps each discipline to a concrete MungilEngine workload and the appropriate delivery surface. A discipline becomes a runtime module only when a bounded, repeatable workload needs it; theoretical coverage alone is not a reason to increase the compiler or default binary.

| Mathematical discipline | MungilEngine consumers | Appropriate first implementation surface | Important boundary |
|---|---|---|---|
| Arithmetic, number theory and discrete foundations | Compiler constants, procedural seeds, asset indexing, binary codecs, deterministic IDs and validation | Pure integer modules; checked arithmetic; portable C99 and source-level reference fixtures | Educational number theory is not cryptography; preserve existing i32/q8 semantics |
| Logic, set theory, relations and proof methods | Parser/type checker, capability verifier, scene/asset graph validation, rule systems and diagnostics | Compiler algorithms, invariants, property tests and formal specifications | Do not add a second logic engine or claim machine-checked proofs without a proof kernel |
| Combinatorics and enumerative methods | Procedural level/loot/quest generation, animation variants, test-case generation and bounded search | Iterative bounded algorithms with deterministic seeds | Enforce candidate, depth, branching and output budgets |
| Elementary and linear algebra | Transforms, cameras, animation, skinning, mesh processing, physics, DSP and AI tensor views | Fixed-size scalar/vector/matrix kernels; optional larger linear algebra package | Explicit layout, conditioning, precision and allocation policy |
| Abstract, commutative, homological algebra and representation theory | Symmetry, finite-state systems, specialized geometry, scientific/educational tools and selected cryptographic mathematics | Optional algorithm/reference packages | No general-purpose symbolic algebra system in the minimal runtime |
| Category theory and type-theoretic structures | Module composition, typed adapters, effect/capability contracts and compiler architecture | Design/specification vocabulary and small typed interfaces | Architectural use does not imply a runtime category-theory engine |
| Euclidean, analytic, projective and non-Euclidean geometry | 2D/3D editor, camera, navigation, projection, map/world coordinates and spatial authoring | Canonical geometry value types and renderer-independent algorithms | Declare handedness, coordinate frames, units and projection conventions |
| Differential, algebraic, discrete and computational geometry | Meshes, triangulation, UVs, collision, CAD, pathfinding, spatial indexing and asset validation | Robust predicates, bounded topology/mesh operations and geometry adapters | Exact predicates must be distinguished from tolerance-based floating-point estimates |
| Fractal geometry and iterated systems | Procedural terrain, vegetation, textures, patterns and generative art | Deterministic bounded iterators and offline generators | Cap recursion-equivalent depth, iteration count, output size and entropy/seed use |
| General, algebraic and differential topology | Mesh manifold checks, connected components, holes, surface validity, rig/animation structure and advanced scientific visualization | Offline validators and optional topology package | Avoid claiming manifold correctness from triangle-count or local checks alone |
| Calculus, real/complex/functional analysis and measure theory | Motion curves, interpolation, numerical simulation, image/audio transforms and scientific extensions | Bounded numeric routines and documented approximation profiles | No symbolic/exact result claim from floating-point numerical routines |
| Harmonic analysis and approximation theory | FFT/STFT, resampling, audio filters, image transforms, animation curves and compression | Optional signal-processing kernels with fixed scratch budgets | Specify normalization, window, aliasing, latency and error/tolerance |
| ODE, PDE and dynamical systems | Physics, springs, particles, fluids, cloth, weather, procedural ecosystems and control simulation | Fixed-step ODE first; optional bounded PDE/solver packages later | Stability, stiffness, boundary conditions and convergence must be explicit |
| Probability, statistics and Bayesian inference | Procedural variation, balancing, telemetry aggregation, AI evaluation, NPC behavior and adaptive difficulty | Seeded PRNG interfaces, streaming statistics and offline analysis modules | Separate reproducible simulation randomness from cryptographic randomness and live telemetry |
| Stochastic processes, Markov chains and queueing theory | NPC schedules, spawn systems, resource/job scheduling, audio voice allocation and network/task queues | Deterministic seeded simulation and offline capacity analysis | Bound state space, queue length, sample count and simulation horizon |
| Information theory and coding | Compression, save formats, asset packages, streaming, error detection/correction and telemetry | Codec-specific bounded libraries with round-trip and corruption fixtures | Entropy coding is not encryption; checksums are not authenticity |
| Optimization and operations research | Asset LOD, render scheduling, memory budgets, job queues, build graphs, pathfinding and prompt/asset selection | Greedy/heuristic bounded optimizers first; convex/discrete solvers as optional modules | State objective, constraints, termination, approximation gap and worst-case work |
| Physics, mechanics and control theory | Rigid-body/kinematic simulation, animation, vehicle/mechanism tools, camera smoothing and feedback systems | Deterministic fixed-step solvers and canonical unit-bearing interfaces | Solver order, timestep, constraints and replay determinism are part of the contract |
| Graph theory, networks and game theory | Scene/asset dependency graphs, navigation, quest/dialogue graphs, AI planning, multiplayer topology and balancing | Iterative graph primitives and bounded planning modules | Guard cycles, node/edge counts, search frontiers and adversarial input |
| Automata, formal languages, computability and complexity | Mungil compiler, VM, workflow state machines, input routing and parser validation | Existing compiler/runtime owners, verifier and algorithm test suites | Complexity classifications inform design; they are not proof of practical runtime bounds |
| Coding theory and cryptography | Corruption detection, robust transmission, authenticated package and protocol adapters | Existing vetted platform/cryptographic libraries; narrow wrappers | Never implement production cryptography from educational arithmetic primitives |
| Mathematical ML, tensor methods and data science | Prompt scoring, model evaluation, procedural content ranking, AI inference preprocessing and diagnostics | Optional tensor views, quantized kernels and offline evaluation tools | Model inference remains capability-gated; no mandatory model weights in the core |
| Financial, biological, epidemiological and physical modelling | Optional simulations, educational content, economy balancing and scientific visualization | Domain-specific examples/packages | Not a core dependency; label assumptions, units and model validity |
| Social choice, voting and network science | NPC factions, reputation, dialogue consensus, multiplayer voting and simulated communities | Optional graph/statistics/rule modules | Make normative assumptions explicit; do not infer real-world identity or sensitive attributes |
| Etnomathematics, history and philosophy of mathematics | Qolbu AI Academy, tutorials, examples, documentation and culturally diverse prompt/reference material | Curated educational/reference content | Not executable runtime intrinsics; cite sources and distinguish historical interpretation from mathematical theorem |

### Cross-cutting application contracts

All consumers above must reuse the following canonical contracts rather than inventing subsystem-specific numeric conventions:

1. **Units and dimensions:** explicit unit metadata and checked conversion for length, mass, time, angle, temperature, frequency, force, energy, pressure, voltage and other supported quantities. Unitless values must remain explicitly unitless.
2. **Coordinate frames:** named frame, handedness, axis direction, origin and transform convention. Conversions occur at adapter boundaries, never implicitly inside shared algorithms.
3. **Numeric profile:** declared integer/fixed/float width, signedness, rounding, overflow behavior, subnormal/NaN/infinity policy and determinism class.
4. **Time and sampling:** fixed simulation timestep versus wall-clock time; sample rate, frame rate, channel layout and timestamp units for audio/video/simulation.
5. **Ownership and memory:** caller-owned or bounded scratch storage for hot paths; explicit result ownership; no hidden unbounded allocation or retention.
6. **Failure and convergence:** typed invalid-input, range, singularity, budget-exhaustion and non-convergence outcomes. A partial result must never be mistaken for a converged result.
7. **Determinism:** distinguish bitwise deterministic integer/fixed-point operations, same-runtime deterministic floating-point operations, tolerance-based numerical analysis and intentionally stochastic operations.
8. **Capability and provenance:** hardware, filesystem, network, GPU, model and device access remains explicit, permissioned and quota-bound. Generated/imported data retains source, license and transformation provenance where applicable.

### Delivery classes

- **Core primitive:** small, pure, broadly reused and suitable for the minimal runtime after ABI approval.
- **Optional runtime module:** useful for a concrete engine workload, but linked only when imported/referenced.
- **Offline tool/worker:** expensive analysis, conversion, optimization or validation that should not consume the real-time frame budget.
- **Host adapter:** platform/device/provider access behind a narrow capability contract.
- **Reference/education package:** theory, examples, symbolic derivations and domain knowledge that should not inflate a game binary.

A module may move between classes only with measured binary, memory, CPU, latency and target-device evidence. “Available in the ecosystem” does not mean “always loaded in every game.”

## 12. Prioritized workload portfolio

The following order prioritizes cross-subsystem leverage, safety and low-end-device value rather than academic prestige.

| Priority | Work package | Main consumers | Exit evidence |
|---|---|---|---|
| P0 | Numeric semantics, units, coordinate frames, error model and versioned ABI | Every subsystem and backend | Ratified spec, verifier-negative tests, compatibility fixtures |
| P1 | Scalar/fixed arithmetic, Vec2/3/4, Mat3/4, quaternion and transform parity | Gameplay, renderer, animation, physics, CAD | Shared golden vectors, allocation/size benchmarks, backend parity |
| P1 | Robust 2D/3D predicates, bounds, ray/shape queries and spatial indexing | Collision, navigation, mesh import, editor and asset validation | Degenerate/adversarial property tests; exact-vs-approximate labeling |
| P1 | Deterministic fixed-step dynamics, integration and collision primitives | Game runtime, particles, procedural worlds | Replay fixtures, stability tests and fixed-work budgets |
| P2 | Curves, interpolation, root finding, quadrature and non-stiff ODE | Animation, motion, procedural generation and simulation | Error/tolerance tests, convergence status and callback/evaluation caps |
| P2 | Graph, combinatorics, seeded probability and streaming statistics | AI/gameplay, procedural content, build/asset graphs and telemetry | Deterministic seeds, graph/search bounds and statistical reference fixtures |
| P2 | Signal processing, FFT/STFT, resampling and bounded DSP | Audio, music, image/video and audiovisual tools | Spectral fixtures, latency/CPU/memory limits and no-underrun device tests |
| P3 | Convex/discrete optimization, control and scheduling | LOD, memory/job scheduling, NPC and authoring workflows | Feasibility checks, objective regression and worst-case termination bounds |
| P3 | Topology, advanced mesh/CAD/EDA and PDE solvers | Advanced 3D, engineering and scientific tools | Independent parser/solver budgets, trusted fixtures and round-trip validation |
| P4 | Advanced algebra, category theory, arithmetic geometry, analytic number theory and quantitative finance | Specialized tools, education and research extensions | A concrete consumer, independent package and reviewed maintenance cost |

The priority labels are sequencing guidance, not promises that every package will ship. Security-critical cryptography, compression codecs and media decoders must use their own established security and conformance processes regardless of this mathematical roadmap.

## 13. Research and standards references

These references complement the numerical sources already listed in the Mungil Math v1 reference and the domain-standard-library document:

1. D. E. Knuth, *The Art of Computer Programming*, Volumes 1–3, 3rd ed., Addison-Wesley — discrete mathematics, combinatorial algorithms, sorting, searching and arithmetic algorithms.
2. T. H. Cormen, C. E. Leiserson, R. L. Rivest and C. Stein, *Introduction to Algorithms*, 4th ed., MIT Press — graph algorithms, dynamic programming, complexity and optimization foundations.
3. S. Boyd and L. Vandenberghe, *Convex Optimization*, Cambridge University Press (2004), [author-hosted text](https://web.stanford.edu/~boyd/cvxbook/) — convex modelling, duality and numerical optimization.
4. J. Nocedal and S. J. Wright, *Numerical Optimization*, 2nd ed., Springer (2006), [DOI 10.1007/978-0-387-40065-5](https://doi.org/10.1007/978-0-387-40065-5) — constrained and large-scale numerical optimization.
5. C. E. Shannon, “A Mathematical Theory of Communication,” *Bell System Technical Journal* 27 (1948), [DOI 10.1002/j.1538-7305.1948.tb01338.x](https://doi.org/10.1002/j.1538-7305.1948.tb01338.x) — entropy, channel capacity and information theory.
6. T. M. Cover and J. A. Thomas, *Elements of Information Theory*, 2nd ed., Wiley (2006), [DOI 10.1002/047174882X](https://doi.org/10.1002/047174882X) — coding, entropy and information-theoretic limits.
7. S. M. Ross, *Introduction to Probability Models*, 12th ed., Academic Press (2019) — stochastic processes, Markov models and queueing applications.
8. J. R. Shewchuk, “Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates,” *Discrete & Computational Geometry* 18 (1997), [DOI 10.1007/PL00009321](https://doi.org/10.1007/PL00009321) — robust orientation and incircle predicates.
9. S. Mac Lane, *Categories for the Working Mathematician*, 2nd ed., Springer (1998), [DOI 10.1007/978-1-4757-4721-8](https://doi.org/10.1007/978-1-4757-4721-8) — category theory as a language for compositional structure.
10. A. Hatcher, *Algebraic Topology*, Cambridge University Press (2002), [author-hosted text](https://pi.math.cornell.edu/~hatcher/AT/AT.pdf) — homotopy, homology and topological invariants.
11. E. W. Weisstein, *CRC Concise Encyclopedia of Mathematics*, 2nd ed., Chapman & Hall/CRC (2002) — cross-branch definitions and terminology; use primary literature for implementation decisions.
12. IEEE, *IEEE Standard for Floating-Point Arithmetic (IEEE 754-2019)*, [standard landing page](https://standards.ieee.org/ieee/754/6210/) — floating-point representation and rounding semantics.

References are starting points for review, not substitutes for algorithm-specific threat modelling, proofs, tests or target measurements.
