#ifndef MUNGIL_NUMBER_THEORY_H
#define MUNGIL_NUMBER_THEORY_H

#include "mungil/mungil.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Compact, allocation-free unsigned number-theory primitives. */
uint64_t mungil_gcd_u64(uint64_t a, uint64_t b);
MungilStatus mungil_lcm_u64(uint64_t a, uint64_t b, uint64_t *out);
uint64_t mungil_isqrt_u64(uint64_t value);
MungilStatus mungil_mul_mod_u64(uint64_t a, uint64_t b, uint64_t modulus, uint64_t *out);
MungilStatus mungil_pow_mod_u64(uint64_t base, uint64_t exponent, uint64_t modulus, uint64_t *out);
/* Deterministic for every uint64_t input using the established seven-base set. */
MungilStatus mungil_is_prime_u64(uint64_t value, uint8_t *out_is_prime);

#ifdef __cplusplus
}
#endif
#endif
