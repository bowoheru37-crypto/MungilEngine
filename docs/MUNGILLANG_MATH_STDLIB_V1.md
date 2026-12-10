# MungilLang Optional Number Theory Library v1

**Module:** \`std.math.number_theory\`  
**Status:** implemented as an optional, pure Mungil source module with Typed IR reference evaluation, WAT and C99 lowering coverage. The current MBIN2 v2 assembler does not lower general signed division/remainder and comparison operations used by these algorithms, so this module is not yet MBIN2-executable. It adds no new intrinsic ABI and is not loaded into minimal programs unless the caller supplies/imports this source module.

## Functions

| Function | Domain | Semantics |
|---|---|---|
| \`gcd_i32(a,b)\` | Both arguments nonnegative signed i32 | Euclidean algorithm; \`gcd(0,0)=0\` |
| \`isqrt_i32(n)\` | Nonnegative signed i32 | Floor square root; division-based comparison avoids midpoint multiplication overflow |

Negative inputs return \`-1\` as a stable domain-error sentinel. The largest valid input is \`2_147_483_647\`; the maximum square-root result is \`46_340\`.

## Portability and cost

- Pure integer Mungil code; no heap, recursion, global mutable state, new opcode, compiler intrinsic, external package or host capability.
- The compiler's existing bounded source/token/AST/IR/fuel limits apply.
- GCD uses Euclid's remainder loop. Integer square root uses binary search over the fixed interval \`[1, 46340]\`.
- Existing \`i32\` v1 arithmetic and MBIN2 v2 binary layout remain unchanged.
- The module is a caller-supplied source unit for the bounded Mungil project compiler. It is not a network package manager or ambient filesystem import.

## Conformance

The source module's regression test checks:
- zero and ordinary GCD cases;
- negative-input sentinel;
- exact-square and nonsquare square roots, including the maximum positive i32;
- Typed IR reference evaluator and optimized execution;
- WAT and C99 target lowering from the same optimized IR;
- successful WAT and C99 lowering for the same program.

These are i32-profile functions. They do not replace the optional C99 uint64 number-theory library and do not claim 64-bit Mungil values or production cryptography.
