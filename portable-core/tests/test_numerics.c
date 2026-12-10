#include "mungil/numerics.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>

static double square(double x, void *context) { (void)context; return x * x; }
static double fourth_power(double x, void *context) { (void)context; const double x2 = x * x; return x2 * x2; }
static double cubic_minus_two(double x, void *context) { (void)context; return x * x * x - 2.0; }
static double singular(double x, void *context) { (void)context; return x == 0.5 ? NAN : 1.0 / (x - 0.5); }
static double constant_one(double x, void *context) { (void)x; (void)context; return 1.0; }

static void test_integral(void) {
    MungilNumericResult result = {91.0, 92.0, 93u, 94u};
    assert(mungil_integrate_adaptive_simpson(fourth_power, NULL, 0.0, 1.0,
        1e-11, 1e-11, 4096u, 20u, &result) == MUNGIL_OK);
    assert(fabs(result.value - 0.2) < 1e-10);
    assert(result.error_estimate >= 0.0);
    assert(result.evaluations >= 5u && result.evaluations <= 4096u);
    assert(result.intervals > 0u);

    assert(mungil_integrate_adaptive_simpson(constant_one, NULL, 2.0, 2.0,
        1e-9, 0.0, 32u, 10u, &result) == MUNGIL_OK);
    assert(result.value == 0.0 && result.evaluations == 0u);

    assert(mungil_integrate_adaptive_simpson(fourth_power, NULL, 1.0, 0.0,
        1e-11, 1e-11, 4096u, 20u, &result) == MUNGIL_OK);
    assert(fabs(result.value + 0.2) < 1e-10);
}

static void test_fail_closed(void) {
    MungilNumericResult result = {7.0, 8.0, 9u, 10u};
    assert(mungil_integrate_adaptive_simpson(fourth_power, NULL, 0.0, 1.0,
        1e-14, 0.0, 3u, 20u, &result) == MUNGIL_ERR_CAPACITY);
    assert(result.value == 7.0 && result.error_estimate == 8.0);
    assert(result.evaluations == 9u && result.intervals == 10u);

    assert(mungil_integrate_adaptive_simpson(singular, NULL, 0.0, 1.0,
        1e-6, 0.0, 128u, 10u, &result) == MUNGIL_ERR_RANGE);
    assert(result.value == 7.0);
    assert(mungil_integrate_adaptive_simpson(square, NULL, 0.0, 1.0,
        0.0, 0.0, 32u, 10u, &result) == MUNGIL_ERR_RANGE);
    assert(mungil_integrate_adaptive_simpson(square, NULL, 0.0, 1.0,
        1e-6, 0.0, 4097u, 10u, &result) == MUNGIL_ERR_RANGE);
}

static void test_root(void) {
    MungilNumericResult result = {0};
    assert(mungil_bisect_root(cubic_minus_two, NULL, 0.0, 2.0,
        1e-12, 1e-12, 100u, &result) == MUNGIL_OK);
    assert(fabs(result.value - cbrt(2.0)) < 1e-10);
    assert(result.evaluations <= 102u);

    assert(mungil_bisect_root(cubic_minus_two, NULL, 2.0, 0.0,
        1e-9, 1e-9, 64u, &result) == MUNGIL_ERR_RANGE);
    assert(mungil_bisect_root(cubic_minus_two, NULL, 0.0, 1.0,
        1e-9, 1e-9, 64u, &result) == MUNGIL_ERR_RANGE);
    assert(mungil_bisect_root(cubic_minus_two, NULL, 0.0, 2.0,
        1e-15, 0.0, 1u, &result) == MUNGIL_ERR_CAPACITY);
}

int main(void) {
    test_integral();
    test_fail_closed();
    test_root();
    puts("Mungil numerics tests passed");
    return 0;
}
