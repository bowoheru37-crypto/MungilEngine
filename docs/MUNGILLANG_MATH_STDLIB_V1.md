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
| `add_mod_i32(a,b,m)` | `m > 0`, canonical residues `0 <= a,b < m` | Overflow-safe modular addition; rejects noncanonical operands |
| `mul_mod_i32(a,b,m)` | Nonnegative signed i32 operands, `m > 0` | Add-and-double modular multiplication, bounded to at most 31 rounds |
| `pow_mod_i32(base,e,m)` | Nonnegative signed i32 base/exponent, `m > 0` | Repeated-squaring modular exponentiation, bounded to at most 31 rounds |
| `factorial_i32(n)` | `0..12` | Exact signed-i32 factorial; returns `-1` outside the range |
| `binomial_i32(n,k)` | `n >= 0`, `0 <= k <= n`, result fits signed i32 | Symmetry plus GCD cancellation before multiplication; returns `-1` for invalid or unrepresentable coefficients |

Negative inputs return `-1` as a stable domain-error sentinel. The largest valid input is `2_147_483_647`; the maximum square-root result is `46_340`.

## Portability and cost

- Pure integer Mungil code; no heap, recursion, global mutable state, new opcode, compiler intrinsic, external package or host capability.
- The compiler's existing bounded source, token, AST, IR and fuel limits apply.
- GCD uses Euclid's remainder loop. Integer square root uses binary search over `[1, 46340]`. LCM divides by GCD before multiplication and checks `reduced <= INT32_MAX / b`. The bounded primality predicate checks odd divisors only up to `n / divisor`. Modular addition uses subtraction when `a+b` could overflow; modular multiplication reduces the second operand and uses add-and-double with a modulus-1 fast path; exponentiation uses repeated squaring and returns immediately for modulus 1. Each verification group stays within the 4,096-step evaluator budget.
- Existing `i32` v1 arithmetic and MBIN2 v2 binary layout remain unchanged.
- The module is a caller-supplied source unit for the bounded Mungil project compiler. It is not a network package manager or ambient filesystem import.
- MBIN2 execution is explicitly not claimed until division, remainder and comparison lowering has its own compatibility and verifier tests.

## Conformance

The source-driven regression test covers eight independently bounded groups: GCD, integer square root, LCM, bounded primality, modular addition, modular multiplication, modular exponentiation, and factorial/binomial. Cases include zero, ordinary, coprime, maximum-i32 boundaries, invalid inputs, overflow rejection, modulus 1 and exponentiation. Each failure returns a distinct nonzero diagnostic code; complete success returns zero.

The same optimized Typed IR is checked by the reference evaluator and lowered to WAT and C99. Verification groups are executed separately under the VM's 4,096-step budget; code generation uses a synthetic aggregator so all functions are represented in both backends. This is not a claim of MBIN2 parity, 64-bit Mungil values, native C99 execution or production cryptography.


The primality operation is intentionally limited to `0..10,000`; values outside that range return `-1` rather than spending unbounded time or silently claiming general 32-bit primality coverage. The portable C99 module remains the separate uint64 implementation.
