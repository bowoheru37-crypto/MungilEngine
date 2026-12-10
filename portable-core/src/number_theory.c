#include "mungil/number_theory.h"
#include <limits.h>

uint64_t mungil_gcd_u64(uint64_t a, uint64_t b) {
    while (b != 0u) {
        const uint64_t remainder = a % b;
        a = b;
        b = remainder;
    }
    return a;
}

MungilStatus mungil_lcm_u64(uint64_t a, uint64_t b, uint64_t *out) {
    uint64_t reduced, value;
    if (!out) return MUNGIL_ERR_ARGUMENT;
    if (a == 0u || b == 0u) {
        *out = 0u;
        return MUNGIL_OK;
    }
    reduced = a / mungil_gcd_u64(a, b);
    if (reduced > UINT64_MAX / b) return MUNGIL_ERR_RANGE;
    value = reduced * b;
    *out = value;
    return MUNGIL_OK;
}

uint64_t mungil_isqrt_u64(uint64_t value) {
    uint64_t low = 0u, high = UINT32_MAX;
    while (low < high) {
        const uint64_t midpoint = low + (high - low + 1u) / 2u;
        if (midpoint != 0u && midpoint <= value / midpoint) low = midpoint;
        else high = midpoint - 1u;
    }
    return low;
}

/* Preconditions: a,b < modulus and modulus > 0. Avoids 128-bit extensions. */
static uint64_t add_mod(uint64_t a, uint64_t b, uint64_t modulus) {
    return a >= modulus - b ? a - (modulus - b) : a + b;
}

static uint64_t mul_mod(uint64_t a, uint64_t b, uint64_t modulus) {
    uint64_t result = 0u;
    a %= modulus;
    while (b != 0u) {
        if ((b & 1u) != 0u) result = add_mod(result, a, modulus);
        b >>= 1u;
        if (b != 0u) a = add_mod(a, a, modulus);
    }
    return result;
}

MungilStatus mungil_mul_mod_u64(uint64_t a, uint64_t b, uint64_t modulus, uint64_t *out) {
    uint64_t result;
    if (!out) return MUNGIL_ERR_ARGUMENT;
    if (modulus == 0u) return MUNGIL_ERR_RANGE;
    result = mul_mod(a, b, modulus);
    *out = result;
    return MUNGIL_OK;
}

MungilStatus mungil_pow_mod_u64(uint64_t base, uint64_t exponent, uint64_t modulus, uint64_t *out) {
    uint64_t result = 1u, factor;
    if (!out) return MUNGIL_ERR_ARGUMENT;
    if (modulus == 0u) return MUNGIL_ERR_RANGE;
    result %= modulus;
    factor = base % modulus;
    while (exponent != 0u) {
        if ((exponent & 1u) != 0u) result = mul_mod(result, factor, modulus);
        exponent >>= 1u;
        if (exponent != 0u) factor = mul_mod(factor, factor, modulus);
    }
    *out = result;
    return MUNGIL_OK;
}

MungilStatus mungil_is_prime_u64(uint64_t value, uint8_t *out_is_prime) {
    static const uint32_t small_primes[] = {2u, 3u, 5u, 7u, 11u, 13u, 17u, 19u, 23u, 29u, 31u, 37u};
    static const uint64_t bases[] = {2u, 325u, 9375u, 28178u, 450775u, 9780504u, 1795265022u};
    uint64_t odd_part, base, x;
    uint32_t i, power, round;
    uint8_t is_prime = 1u;

    if (!out_is_prime) return MUNGIL_ERR_ARGUMENT;
    if (value < 2u) is_prime = 0u;
    else {
        for (i = 0u; i < (uint32_t)(sizeof(small_primes) / sizeof(small_primes[0])); ++i) {
            const uint64_t prime = small_primes[i];
            if (value == prime) { is_prime = 1u; goto done; }
            if (value % prime == 0u) { is_prime = 0u; goto done; }
        }
        odd_part = value - 1u;
        power = 0u;
        while ((odd_part & 1u) == 0u) { odd_part >>= 1u; ++power; }
        for (i = 0u; i < (uint32_t)(sizeof(bases) / sizeof(bases[0])); ++i) {
            base = bases[i] % value;
            if (base == 0u) continue;
            x = 1u;
            {
                uint64_t exponent = odd_part, factor = base;
                while (exponent != 0u) {
                    if ((exponent & 1u) != 0u) x = mul_mod(x, factor, value);
                    exponent >>= 1u;
                    if (exponent != 0u) factor = mul_mod(factor, factor, value);
                }
            }
            if (x == 1u || x == value - 1u) continue;
            for (round = 1u; round < power; ++round) {
                x = mul_mod(x, x, value);
                if (x == value - 1u) break;
            }
            if (round == power) { is_prime = 0u; goto done; }
        }
    }
done:
    *out_is_prime = is_prime;
    return MUNGIL_OK;
}
