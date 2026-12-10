#include "mungil/number_theory.h"
#include <assert.h>
#include <limits.h>
#include <stdio.h>

static void test_gcd_lcm(void) {
    uint64_t out = 99u;
    assert(mungil_gcd_u64(48u, 18u) == 6u);
    assert(mungil_gcd_u64(0u, 0u) == 0u);
    assert(mungil_lcm_u64(21u, 6u, &out) == MUNGIL_OK && out == 42u);
    assert(mungil_lcm_u64(0u, UINT64_MAX, &out) == MUNGIL_OK && out == 0u);
    out = 77u;
    assert(mungil_lcm_u64(UINT64_MAX, UINT64_MAX - 1u, &out) == MUNGIL_ERR_RANGE);
    assert(out == 77u);
}

static void test_integer_sqrt(void) {
    assert(mungil_isqrt_u64(0u) == 0u);
    assert(mungil_isqrt_u64(1u) == 1u);
    assert(mungil_isqrt_u64(15u) == 3u);
    assert(mungil_isqrt_u64(16u) == 4u);
    assert(mungil_isqrt_u64(UINT64_MAX) == UINT32_MAX);
}

static void test_modular_arithmetic(void) {
    uint64_t out = 99u;
    assert(mungil_mul_mod_u64(UINT64_MAX - 1u, UINT64_MAX - 2u, UINT64_MAX, &out) == MUNGIL_OK);
    assert(out == 2u);
    assert(mungil_pow_mod_u64(2u, 10u, 1000u, &out) == MUNGIL_OK && out == 24u);
    out = 55u;
    assert(mungil_pow_mod_u64(2u, 10u, 0u, &out) == MUNGIL_ERR_RANGE && out == 55u);
}

static void test_primality(void) {
    uint8_t prime = 0u;
    assert(mungil_is_prime_u64(2u, &prime) == MUNGIL_OK && prime == 1u);
    assert(mungil_is_prime_u64(1u, &prime) == MUNGIL_OK && prime == 0u);
    assert(mungil_is_prime_u64(341550071728321ULL, &prime) == MUNGIL_OK && prime == 0u);
    assert(mungil_is_prime_u64(18446744073709551557ULL, &prime) == MUNGIL_OK && prime == 1u);
    assert(mungil_is_prime_u64(UINT64_MAX, &prime) == MUNGIL_OK && prime == 0u);
}

int main(void) {
    test_gcd_lcm();
    test_integer_sqrt();
    test_modular_arithmetic();
    test_primality();
    puts("Mungil number theory tests passed");
    return 0;
}
