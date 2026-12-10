#ifndef MUNGIL_NUMERICS_H
#define MUNGIL_NUMERICS_H

#include "mungil/mungil.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Optional, allocation-free numerical calculus. No heap, recursion, or global state.
 * The callback must be deterministic and side-effect-free for reproducible results.
 * On every error, output structures remain unchanged. */
#define MUNGIL_NUMERICS_MAX_EVALUATIONS 4096u
#define MUNGIL_NUMERICS_MAX_DEPTH 20u
#define MUNGIL_NUMERICS_MAX_ROOT_ITERATIONS 128u

typedef double (*MungilScalarFunction)(double x, void *context);

typedef struct MungilNumericResult {
    double value;
    double error_estimate;
    uint32_t evaluations;
    uint32_t intervals;
} MungilNumericResult;

/* Adaptive Simpson 1/3 quadrature with explicit bounded DFS stack.
 * abs_tolerance > 0; rel_tolerance >= 0; max_evaluations in [3,4096];
 * max_depth in [1,20]. Returns CAPACITY rather than a partial success if
 * the requested tolerance cannot be met within the supplied work budget.
 * Error estimate is the standard local Simpson estimator, not a proof bound. */
MungilStatus mungil_integrate_adaptive_simpson(
    MungilScalarFunction function, void *context,
    double a, double b, double abs_tolerance, double rel_tolerance,
    uint32_t max_evaluations, uint32_t max_depth,
    MungilNumericResult *out_result
);

/* Bisection requires finite endpoints with opposite signs or an endpoint root.
 * The callback is evaluated at most max_iterations + 2 times.
 * Returns CAPACITY on iteration exhaustion; output remains unchanged. */
MungilStatus mungil_bisect_root(
    MungilScalarFunction function, void *context,
    double a, double b, double x_tolerance, double f_tolerance,
    uint32_t max_iterations, MungilNumericResult *out_result
);

#ifdef __cplusplus
}
#endif
#endif
