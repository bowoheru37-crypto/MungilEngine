#include "mungil/numerics.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>

static double fourth_power(double x, void *context) { (void)context; const double x2 = x * x; return x2 * x2; }
static double cubic_minus_two(double x, void *context) { (void)context; return x * x * x - 2.0; }
static double singular(double x, void *context) { (void)context; return x == 0.5 ? NAN : 1.0 / (x - 0.5); }
static double constant_one(double x, void *context) { (void)x; (void)context; return 1.0; }

static MungilStatus exponential_system(double time, const double *state, uint32_t dimension,
                                       void *context, double *out_derivative) {
    (void)time; (void)context;
    if (dimension != 1u) return MUNGIL_ERR_ARGUMENT;
    out_derivative[0] = state[0];
    return MUNGIL_OK;
}

static MungilStatus oscillator_system(double time, const double *state, uint32_t dimension,
                                      void *context, double *out_derivative) {
    (void)time; (void)context;
    if (dimension != 2u) return MUNGIL_ERR_ARGUMENT;
    out_derivative[0] = state[1];
    out_derivative[1] = -state[0];
    return MUNGIL_OK;
}

static MungilStatus constant_system(double time, const double *state, uint32_t dimension,
                                    void *context, double *out_derivative) {
    uint32_t i;
    (void)time; (void)state; (void)context;
    for (i = 0u; i < dimension; ++i) out_derivative[i] = 1.0;
    return MUNGIL_OK;
}

static MungilStatus nonfinite_system(double time, const double *state, uint32_t dimension,
                                     void *context, double *out_derivative) {
    (void)time; (void)state; (void)context; (void)dimension;
    out_derivative[0] = NAN;
    return MUNGIL_OK;
}

static MungilStatus incomplete_system(double time, const double *state, uint32_t dimension,
                                      void *context, double *out_derivative) {
    (void)time; (void)state; (void)dimension; (void)context; (void)out_derivative;
    return MUNGIL_OK;
}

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
    assert(mungil_integrate_adaptive_simpson(fourth_power, NULL, 0.0, 1.0,
        0.0, 0.0, 32u, 10u, &result) == MUNGIL_ERR_RANGE);
    assert(mungil_integrate_adaptive_simpson(fourth_power, NULL, 0.0, 1.0,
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



static void test_rk4(void) {
    const double initial = 1.0;
    double output = -7.0;
    MungilOdeResult result = {-8.0, 91u, 92u};

    assert(mungil_ode_integrate_rk4(exponential_system, NULL, 0.0, 1.0,
        &initial, 1u, 100u, &output, &result) == MUNGIL_OK);
    assert(fabs(output - exp(1.0)) < 5e-10);
    assert(result.final_time == 1.0 && result.steps == 100u);
    assert(result.evaluations == 400u);

    {
        const double oscillator_initial[2] = {1.0, 0.0};
        double oscillator_output[2] = {0.0, 0.0};
        assert(mungil_ode_integrate_rk4(oscillator_system, NULL, 0.0, 6.283185307179586,
            oscillator_initial, 2u, 256u, oscillator_output, &result) == MUNGIL_OK);
        assert(fabs(oscillator_output[0] - 1.0) < 1e-6);
        assert(fabs(oscillator_output[1]) < 1e-6);
        assert(result.evaluations == 1024u);
    }

    {
        const double reverse_initial = 2.0;
        double reverse_output = 0.0;
        assert(mungil_ode_integrate_rk4(constant_system, NULL, 1.0, 0.0,
            &reverse_initial, 1u, 16u, &reverse_output, &result) == MUNGIL_OK);
        assert(fabs(reverse_output - 1.0) < 1e-14);
    }

    {
        const double zero_initial[2] = {4.0, 5.0};
        double zero_output[2] = {-1.0, -1.0};
        assert(mungil_ode_integrate_rk4(constant_system, NULL, 3.0, 3.0,
            zero_initial, 2u, 0u, zero_output, &result) == MUNGIL_OK);
        assert(zero_output[0] == 4.0 && zero_output[1] == 5.0);
        assert(result.final_time == 3.0 && result.steps == 0u && result.evaluations == 0u);
    }
}

static void test_rk4_fail_closed(void) {
    const double initial = 1.0;
    const double invalid_initial = NAN;
    double output = 17.0;
    MungilOdeResult result = {18.0, 19u, 20u};

    assert(mungil_ode_integrate_rk4(exponential_system, NULL, 0.0, 1.0,
        &initial, 1u, 0u, &output, &result) == MUNGIL_ERR_RANGE);
    assert(output == 17.0 && result.final_time == 18.0 && result.steps == 19u);
    assert(mungil_ode_integrate_rk4(nonfinite_system, NULL, 0.0, 1.0,
        &initial, 1u, 8u, &output, &result) == MUNGIL_ERR_RANGE);
    assert(output == 17.0 && result.final_time == 18.0);
    assert(mungil_ode_integrate_rk4(incomplete_system, NULL, 0.0, 1.0,
        &initial, 1u, 8u, &output, &result) == MUNGIL_ERR_RANGE);
    assert(output == 17.0 && result.final_time == 18.0);
    assert(mungil_ode_integrate_rk4(exponential_system, NULL, 0.0, 1.0,
        &invalid_initial, 1u, 8u, &output, &result) == MUNGIL_ERR_RANGE);
    assert(output == 17.0);
    assert(mungil_ode_integrate_rk4(exponential_system, NULL, 0.0, 1.0,
        &initial, MUNGIL_NUMERICS_MAX_ODE_DIMENSION + 1u, 8u, &output, &result) == MUNGIL_ERR_RANGE);
    assert(mungil_ode_integrate_rk4(exponential_system, NULL, 0.0, 1.0,
        &initial, 1u, MUNGIL_NUMERICS_MAX_ODE_STEPS + 1u, &output, &result) == MUNGIL_ERR_RANGE);
    assert(mungil_ode_integrate_rk4(exponential_system, NULL, 1.0, 1.0 + 2.2204460492503131e-16,
        &initial, 1u, 2u, &output, &result) == MUNGIL_ERR_RANGE);
    assert(mungil_ode_integrate_rk4(NULL, NULL, 0.0, 1.0,
        &initial, 1u, 8u, &output, &result) == MUNGIL_ERR_ARGUMENT);
}


int main(void) {
    test_integral();
    test_fail_closed();
    test_root();
    test_rk4();
    test_rk4_fail_closed();
    puts("Mungil numerics tests passed");
    return 0;
}
