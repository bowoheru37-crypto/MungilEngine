# MungilLang Optional Number Theory Library v1

**Module:** `std.math.number_theory`  
**Status:** implemented as an optional, pure Mungil source module with Typed IR reference evaluation, WAT and C99 lowering coverage. The current MBIN2 v2 assembler does not lower the general signed division, remainder and relational operations used by these algorithms, so this module is not yet MBIN2-executable. It adds no new intrinsic ABI and is not loaded into minimal programs unless the caller supplies or imports this source module.

## Functions

| Function | Domain | Semantics |
|---|---|---|
| `gcd_i32(a,b)` | Nonnegative signed i32 inputs | Euclidean algorithm; `gcd(0,0)=0` |
| `isqrt_i32(n)` | Nonnegative signed i32 input | Floor square root using division-based comparisons; no potentially overflowing midpoint multiplication |
| `lcm_i32(a,b)` | Nonnegative signed i32 inputs | Overflow-checked least common multiple; returns `-1` on invalid input or overflow |
| `is_prime_bounded_i32(n)` | `0..10,000` | Exact trial-division primality test; returns `-1` outside the declared domain |

Negative inputs return `-1` as a stable domain-error sentinel. The largest valid input is `2_147_483_647`; the maximum square-root result is `46_340`.

## Portability and cost

- Pure integer Mungil code; no heap, recursion, global mutable state, new opcode, compiler intrinsic, external package or host capability.
- The compiler's existing bounded source, token, AST, IR and fuel limits apply.
- GCD uses Euclid's remainder loop. Integer square root uses binary search over `[1, 46340]`. LCM divides by GCD before multiplication and checks `reduced <= INT32_MAX / b`. The bounded primality predicate checks odd divisors only up to `n / divisor`, avoiding square overflow and keeping the worst-case loop within the 4,096-step IR budget.
- Existing `i32` v1 arithmetic and MBIN2 v2 binary layout remain unchanged.
- The module is a caller-supplied source unit for the bounded Mungil project compiler. It is not a network package manager or ambient filesystem import.
- MBIN2 execution is explicitly not claimed until division, remainder and comparison lowering has its own compatibility and verifier tests.

## Conformance

The source-driven regression test checks 30 conditions: zero, ordinary, coprime, adjacent-maximum and invalid-input GCD cases; negative, zero, one, nonsquare, immediately-below/exact/immediately-above-square and maximum-positive-i32 square-root cases. Each failure returns a distinct nonzero diagnostic code; complete success returns zero.

The same optimized Typed IR is checked by the reference evaluator and lowered to WAT and C99. This is not a claim of MBIN2 parity, 64-bit Mungil values or production cryptography.


The primality operation is intentionally limited to `0..10,000`; values outside that range return `-1` rather than spending unbounded time or silently claiming general 32-bit primality coverage. The portable C99 module remains the separate uint64 implementation.
