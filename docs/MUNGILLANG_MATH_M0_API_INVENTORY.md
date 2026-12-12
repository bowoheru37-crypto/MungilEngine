# Mungil Math M0 — API Inventory and Gap Register

**Status:** PARTIAL; evidence-backed inventory, not a design proposal or support claim.  
**Parent:** [Issue #265](https://github.com/bowoheru37-crypto/MungilEngine/issues/265)  
**Scope:** implementation surfaces inspected for the math foundation work. Reconcile this register against source and tests whenever an API or backend changes.

## 1. Document ownership

This file answers only: **what is implemented, where is the evidence, and what remains unverified?** It deliberately does not repeat algorithm descriptions, mathematical discipline catalogues, ABI proposals or full test specifications.

| Question | Canonical document |
|---|---|
| What is the proposed math ABI, numeric profile and complete mathematics-to-engine workload map? | [Math ABI v2 Plan](MUNGILLANG_MATH_ABI_V2_PLAN.md) |
| What does the TypeScript host reference currently implement and what are its semantics? | [Math Reference v1](MUNGILLANG_MATH_V1.md) |
| What are the C99 numerical solver APIs, limits and tests? | [Portable Numerics v1](MUNGILLANG_NUMERICS_V1.md) |
| What is the C99 fixed-size matrix API? | [Portable Linear Algebra v1](MUNGILLANG_LINEAR_ALGEBRA_V1.md) |
| What is the C99 uint64 number-theory API? | [Portable Number Theory v1](MUNGILLANG_NUMBER_THEORY_V1.md) |
| What is the Mungil source number-theory module? | [Mungil Number Theory Source v1](MUNGILLANG_MATH_STDLIB_V1.md) |
| What are the broader language/domain-library and platform architecture rules? | [Domain Standard Library](MUNGILLANG_DOMAIN_STANDARD_LIBRARY.md) |
| What frozen engine/bytecode/host contracts must not change? | [Engine Technical Contracts](ENGINE_TECHNICAL_CONTRACTS.md) |

## 2. Maturity vocabulary

- **HOST-REFERENCE:** callable from TypeScript host code only; not automatically callable from Mungil source.
- **C-API:** callable through a portable C API; not evidence of compiler/VM integration.
- **SOURCE-PARTIAL:** optional Mungil source module with only explicitly documented lowering coverage.
- **PROPOSED:** design or plan only.
- **MISSING:** no implementation evidence found in the canonical owners inspected.
- **UNVERIFIED:** implementation may exist elsewhere, but its ownership or conformance has not been established.
- **LANGUAGE-SUPPORTED:** source typing, canonical Typed IR, verifier, runtime/backend implementation, resource limits, fixtures and failure semantics all pass for the claimed target.

## 3. Evidence-backed implementation matrix

| Capability family | Canonical implementation owner | Tests / fixtures | Current maturity | Boundary |
|---|---|---|---|---|
| Scalar, trigonometry, hyperbolic functions | src/engine/mungilStdMath.ts | src/engine/mungilStdMath.test.ts | HOST-REFERENCE | TypeScript host only; not a Mungil intrinsic. |
| Vec2/Vec3, quaternion, Mat4 and camera transforms | Same TypeScript host module | Same TypeScript math test owner | HOST-REFERENCE | No canonical aggregate ABI or cross-backend parity claim. |
| 2D segment/AABB and closest-point queries | Same TypeScript host module | Same TypeScript math test owner | HOST-REFERENCE | Floating-point predicates; not certified robust geometry. |
| Derivative, Simpson/adaptive Simpson, bisection and RK4 | Same TypeScript host module | Same TypeScript math test owner | HOST-REFERENCE | Bounded numerical approximations; host callback semantics. |
| Arithmetic, rationals, number theory, logic, relations, combinatorics and polynomial helpers | src/engine/math/foundationsAndAlgebra.ts | src/engine/math/mathDomains.test.ts | HOST-REFERENCE | Bounded TypeScript algorithms; no source intrinsic or portable ABI parity. |
| Linear algebra, eigen approximation, finite groups and chain homology | Same foundations/algebra module | Same math-domain test owner | HOST-REFERENCE | Floating-point rank/homology tolerances are approximate; malformed dimensions fail closed. |
| Computational/non-Euclidean/projective/fractal geometry and topology | src/engine/math/geometryAndAnalysis.ts | src/engine/math/mathDomains.test.ts | HOST-REFERENCE | Selected educational/analysis routines only; not a certified robust geometry or topology kernel. |
| Complex, functional and harmonic analysis, FFT/wavelets, PDE and chaos | Same geometry/analysis module | Same math-domain test owner | HOST-REFERENCE | Bounded reference algorithms; no real-time DSP or general PDE guarantee. |
| Probability, statistics, Bayesian updates, regression, Markov/queueing and information theory | src/engine/math/probabilityAndApplied.ts | src/engine/math/mathDomains.test.ts | HOST-REFERENCE | Numerical/statistical reference helpers; not a validated production analytics package. |
| Optimization, control, graph algorithms, game theory and applied models | Same probability/applied module | Same math-domain test owner | HOST-REFERENCE | Bounded educational/reference algorithms; solver status and input contracts are regression-tested. |
| Automata, coding theory, quantum simulation, network science, social choice and mathematical ML | src/engine/math/discreteAndModern.ts | src/engine/math/mathDomains.test.ts | HOST-REFERENCE | Small bounded demonstrators; not production cryptography, quantum hardware, or general ML. |
| Adaptive Simpson and bisection | portable-core/src/numerics.c | portable-core/tests/test_numerics.c; numerics_conformance_v1.json | C-API | No Mungil, MBIN2 or WASM host ABI exposure. |
| Fixed-step RK4 | portable-core/src/ode_rk4.c | portable-core/tests/test_numerics.c; numerics_conformance_v1.json | C-API | Non-stiff fixed-step solver; bounded dimension and step count. |
| Fixed-size Mat4 determinant/inverse/point transform | portable-core/src/linear_algebra.c | portable-core/tests/test_linear_algebra.c | C-API | Mat4 slice only; no general BLAS, SVD or eigen solver. |
| uint64 GCD/LCM/isqrt/modular arithmetic/primality | portable-core/src/number_theory.c | portable-core/tests/test_number_theory.c; number_theory_conformance_v1.json | C-API | Mathematical utility, not cryptography. |
| Q8.8 scalar/vector intrinsics and integer scalar helpers | `src/engine/mungilLang.ts` intrinsic/type checker, Typed IR evaluator and MBIN2 lowering | `src/game/mungilLang.test.ts`; `src/engine/mungilC99Backend.test.ts` | SOURCE-PARTIAL | Existing `sinq`, `cosq`, `mulq`, `lerpq`, `dot2q`, `dist2sq_q`, `to_q8`, `from_q8`, `sign`; this PR adds MBIN2 software lowering for signed ordering, `abs`, `min`, `max`, `clamp` using existing v2 opcodes only. Shared all-target fixture and complete intrinsic coverage remain outstanding. |
| std.math.number_theory i32 module | Optional Mungil source module and compiler owners | Source-driven regression tests in its module specification | SOURCE-PARTIAL | Reference evaluator, WAT and C99 lowering documented; MBIN2 execution not claimed because runtime division/remainder/ordering lowering is still incomplete. |
| Proposed numeric profiles, typed aggregates and common math ABI | [Math ABI v2 Plan](MUNGILLANG_MATH_ABI_V2_PLAN.md) | Planned shared fixtures and verifier-negative tests | PROPOSED | No new ABI or language support implied. |

### Backend support snapshot

| Surface | Evidence-backed math support |
|---|---|
| TypeScript host reference | Existing functions in the host reference module and its tests. |
| Portable C99 | Numerical, fixed-size Mat4 and uint64 number-theory library slices with dedicated tests. |
| Mungil source / Typed IR | Existing deterministic Q8.8 scalar/vector intrinsics and integer helpers; optional number-theory source module remains partial. No general floating-point or aggregate math ABI. |
| MBIN2 v2 | Existing deterministic Q8.8 scalar/vector slice; signed ordering and abs/min/max/clamp can be software-lowered to existing opcodes. No new opcode or wire-format change. Division/remainder and source number-theory remain unsupported on MBIN2. |
| WASM | The source number-theory module has WAT lowering coverage; this is not a general WASM math host ABI. |
| Kotlin / Android | No canonical math adapter or shared cross-backend math conformance established by this inventory. |

A support statement is per operation and exact target, never inferred from the existence of a similarly named library on another backend.

## 4. Prioritized gap register

| Priority | Gap | Required evidence before marking complete |
|---|---|---|
| M0 | Repository-wide symbol and test ownership reconciliation | Each exported operation linked to source, tests, IR/verifier/backend owner or explicitly marked missing. |
| M0 | Shared fixture schema | Versioned typed inputs, expected result/error, tolerances, work budget and target applicability. |
| M1 | Numeric ABI and verifier | Approved layouts, alignment, ownership, calling convention, units, traps and negative verifier fixtures. |
| M2 | Source-callable scalar vertical slice | Extend the existing Q8.8 source/Typed IR slice; MBIN2 signed-ordering and abs/min/max/clamp lowering is in progress. Require shared fixtures and exact-head CI before marking complete. |
| M3 | Aggregate ABI and geometry | Canonical Vec/Mat/Quat representation, robust predicate policy and shared boundary/degenerate fixtures. |
| M4 | Numerical and advanced modules | Stable algorithms, explicit tolerances/convergence status and bounded work/memory for each optional module. |
| M5 | Cross-platform parity | Same fixtures on each claimed backend, including Android API 21+ where supported. |
| M6 | Size and low-end performance | Reproducible binary, memory, stack, CPU and latency measurements on declared targets. |

## 5. Shared conformance requirements

The fixture schema and ABI proposal are owned by the [Math ABI v2 Plan](MUNGILLANG_MATH_ABI_V2_PLAN.md). Each operation fixture identifies contract version, operation, typed inputs, expected result/error, exact or tolerance-based comparison, work ceilings, invalid-input behavior and target applicability.

Test families include scalar boundaries, matrix conditioning, degenerate geometry, numerical convergence and budget exhaustion, malformed callbacks, deterministic replay and output preservation on failure. C99 paths require strict compiler builds and sanitizers; binary paths require malformed-input and verifier-negative tests.

## 6. Compatibility and security gates

- Preserve mungil-semantics-v1, legacy 16-bit bytecode, MBIN2 v2, WASM Host ABI v1 and C99 ABI v1.
- Do not add a second parser, VM, Typed IR owner or numeric runtime.
- Math operations must not gain implicit heap, recursion, filesystem, network, GPU or native-pointer access.
- Every loop, solver, allocation and callback budget must be explicit and bounded.
- Separate deterministic simulation from approximate numerical analysis.
- Keep advanced mathematics optional and link-on-use; theoretical coverage is not a reason to enlarge the default runtime.
- Production cryptography must use reviewed implementations; educational number theory is not a cryptographic security boundary.

## 7. Completion status and next actions

**M0: PARTIAL.** The TypeScript host API has a bounded eight-domain reference catalogue under `src/engine/math/`, exported through `src/engine/math/index.ts` and exercised by `mathDomains.test.ts`; those modules remain HOST-REFERENCE only. Separately, the language already exposes a deliberately narrow deterministic Q8.8 scalar/vector intrinsic slice. This continuation adds software lowering for signed ordering and `abs`/`min`/`max`/`clamp` to existing MBIN2 v2 instructions, without a new opcode. The optional number-theory module still cannot execute on MBIN2 because division/remainder remain unsupported there. Repository-wide symbol ownership, a normalized cross-backend fixture corpus and complete backend parity remain outstanding.

- [x] Establish one optional TypeScript domain entry point and a focused test owner for the eight reference-domain groups; this is host-reference coverage, not language/backend support.
- [ ] Reconcile all exported math symbols and tests across the repository.
- [ ] Ratify the numeric ABI decision record before adding aggregate instructions or changing numeric behavior.
- [ ] Normalize existing TypeScript and C regression cases into the shared fixture schema without changing semantics.
- [ ] Complete one source-callable vertical slice end-to-end before broadening the API; the Q8.8 slice now has additional MBIN2 lowering but still needs shared fixtures and complete target coverage.
- [ ] Add additional backends only after exact-head conformance and compatibility tests pass.

This inventory records evidence only. It does not close Issue #265 or claim that planned math ABI v2, general source intrinsics, cross-backend parity or device support is implemented.

### Latest source audit — 12 December 2026

The current host-reference module `src/engine/mungilStdMath.ts` contains 91 exported declarations after the new `orient2DSign` addition; the registered `src/engine/mungilStdMath.test.ts` suite now contains 19 tests (18 existing host-reference tests plus the new orientation edge-case test). The host API now includes quaternion operations, perspective/orthographic/look-at matrices, 2D segment/AABB geometry, bisection, adaptive Simpson, RK4, spring-damper, swept-circle time-of-impact and elastic 2D collision helpers. These remain **HOST-REFERENCE** APIs unless independently implemented in a source/backend contract.

A focused exact `orient2DSign` predicate is being added on a separate PR: it uses a filtered binary64 determinant and an exact dyadic `BigInt` fallback for ambiguous/underflow/overflow cases. Its regression cases cover near-collinear, exactly collinear, subnormal and overflowing coordinates. This does not make the predicate available to `.mg` source or any non-TypeScript backend.

The old 9 December baseline above is historical and is superseded for the TypeScript host inventory by this source audit. The outstanding acceptance remains unchanged: reconcile every export/test owner; normalize TypeScript/C99 fixtures; ratify the proposed numeric ABI; complete a source-callable vertical slice; verify target-by-target MBIN2/WASM/C99/Kotlin parity; and measure size/performance on supported devices. Issue #265 remains OPEN.
