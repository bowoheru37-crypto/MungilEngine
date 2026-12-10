#include "mungil/numerics.h"
#include <math.h>

typedef struct SimpsonFrame {
    double a, b, fa, fm, fb, whole, tolerance;
    uint32_t depth;
} SimpsonFrame;

static int finite_number(double x) { return isfinite(x) != 0; }

static MungilStatus sample(MungilScalarFunction fn, void *ctx, double x,
                           uint32_t *evaluations, uint32_t budget, double *out) {
    double value;
    if (*evaluations >= budget) return MUNGIL_ERR_CAPACITY;
    value = fn(x, ctx);
    ++(*evaluations);
    if (!finite_number(value)) return MUNGIL_ERR_RANGE;
    *out = value;
    return MUNGIL_OK;
}

static double simpson(double a, double b, double fa, double fm, double fb) {
    return (b - a) * (fa + 4.0 * fm + fb) / 6.0;
}

/* Kahan accumulation limits loss when accepted intervals have very different scales. */
static void compensated_add(double value, double *sum, double *correction) {
    const double adjusted = value - *correction;
    const double next = *sum + adjusted;
    *correction = (next - *sum) - adjusted;
    *sum = next;
}

MungilStatus mungil_integrate_adaptive_simpson(
    MungilScalarFunction function, void *context,
    double a, double b, double abs_tolerance, double rel_tolerance,
    uint32_t max_evaluations, uint32_t max_depth,
    MungilNumericResult *out_result
) {
    SimpsonFrame stack[MUNGIL_NUMERICS_MAX_DEPTH + 1u];
    SimpsonFrame initial;
    MungilNumericResult result;
    double midpoint, fa, fm, fb, total_width, accepted = 0.0, correction = 0.0;
    double error_sum = 0.0, error_correction = 0.0;
    uint32_t evaluations = 0u, stack_size = 0u, intervals = 0u;
    MungilStatus status;

    if (!function || !out_result) return MUNGIL_ERR_ARGUMENT;
    if (!finite_number(a) || !finite_number(b) || !finite_number(abs_tolerance) ||
        !finite_number(rel_tolerance) || abs_tolerance <= 0.0 || rel_tolerance < 0.0 ||
        max_evaluations < 3u || max_evaluations > MUNGIL_NUMERICS_MAX_EVALUATIONS ||
        max_depth == 0u || max_depth > MUNGIL_NUMERICS_MAX_DEPTH)
        return MUNGIL_ERR_RANGE;

    if (a == b) {
        result.value = 0.0;
        result.error_estimate = 0.0;
        result.evaluations = 0u;
        result.intervals = 0u;
        *out_result = result;
        return MUNGIL_OK;
    }

    total_width = b - a;
    if (!finite_number(total_width)) return MUNGIL_ERR_RANGE;
    midpoint = a + total_width * 0.5;
    if (midpoint == a || midpoint == b) return MUNGIL_ERR_RANGE;

    status = sample(function, context, a, &evaluations, max_evaluations, &fa);
    if (status != MUNGIL_OK) return status;
    status = sample(function, context, midpoint, &evaluations, max_evaluations, &fm);
    if (status != MUNGIL_OK) return status;
    status = sample(function, context, b, &evaluations, max_evaluations, &fb);
    if (status != MUNGIL_OK) return status;

    initial.a = a; initial.b = b;
    initial.fa = fa; initial.fm = fm; initial.fb = fb;
    initial.whole = simpson(a, b, fa, fm, fb);
    initial.tolerance = fmax(abs_tolerance, rel_tolerance * fabs(initial.whole));
    initial.depth = 0u;
    if (!finite_number(initial.whole) || !finite_number(initial.tolerance))
        return MUNGIL_ERR_RANGE;
    stack[stack_size++] = initial;

    while (stack_size != 0u) {
        SimpsonFrame current = stack[--stack_size];
        const double mid = current.a + (current.b - current.a) * 0.5;
        const double left_mid = current.a + (mid - current.a) * 0.5;
        const double right_mid = mid + (current.b - mid) * 0.5;
        double flm, frm, left, right, delta, estimate, tolerance;
        SimpsonFrame left_frame, right_frame;

        if (mid == current.a || mid == current.b ||
            left_mid == current.a || left_mid == mid ||
            right_mid == mid || right_mid == current.b)
            return MUNGIL_ERR_RANGE;

        status = sample(function, context, left_mid, &evaluations, max_evaluations, &flm);
        if (status != MUNGIL_OK) return status;
        status = sample(function, context, right_mid, &evaluations, max_evaluations, &frm);
        if (status != MUNGIL_OK) return status;

        left = simpson(current.a, mid, current.fa, flm, current.fm);
        right = simpson(mid, current.b, current.fm, frm, current.fb);
        delta = left + right - current.whole;
        estimate = fabs(delta) / 15.0;
        tolerance = current.tolerance;
        if (!finite_number(left) || !finite_number(right) ||
            !finite_number(estimate) || !finite_number(tolerance))
            return MUNGIL_ERR_RANGE;

        if (estimate <= tolerance) {
            const double corrected = left + right + delta / 15.0;
            if (!finite_number(corrected)) return MUNGIL_ERR_RANGE;
            compensated_add(corrected, &accepted, &correction);
            compensated_add(estimate, &error_sum, &error_correction);
            ++intervals;
            continue;
        }

        if (current.depth >= max_depth || stack_size + 2u > MUNGIL_NUMERICS_MAX_DEPTH + 1u)
            return MUNGIL_ERR_CAPACITY;

        left_frame.a = current.a; left_frame.b = mid;
        left_frame.fa = current.fa; left_frame.fm = flm; left_frame.fb = current.fm;
        left_frame.whole = left; left_frame.tolerance = tolerance * 0.5;
        left_frame.depth = current.depth + 1u;
        right_frame.a = mid; right_frame.b = current.b;
        right_frame.fa = current.fm; right_frame.fm = frm; right_frame.fb = current.fb;
        right_frame.whole = right; right_frame.tolerance = tolerance * 0.5;
        right_frame.depth = current.depth + 1u;

        /* Push right first so left intervals are processed in ascending x order. */
        stack[stack_size++] = right_frame;
        stack[stack_size++] = left_frame;
    }

    if (!finite_number(accepted) || !finite_number(error_sum)) return MUNGIL_ERR_RANGE;
    result.value = accepted;
    result.error_estimate = error_sum;
    result.evaluations = evaluations;
    result.intervals = intervals;
    *out_result = result;
    return MUNGIL_OK;
}

MungilStatus mungil_bisect_root(
    MungilScalarFunction function, void *context,
    double a, double b, double x_tolerance, double f_tolerance,
    uint32_t max_iterations, MungilNumericResult *out_result
) {
    MungilNumericResult result;
    double fa, fb, midpoint, fm = 0.0;
    uint32_t evaluations = 0u, iteration;
    MungilStatus status;

    if (!function || !out_result) return MUNGIL_ERR_ARGUMENT;
    if (!finite_number(a) || !finite_number(b) || !finite_number(x_tolerance) ||
        !finite_number(f_tolerance) || x_tolerance <= 0.0 || f_tolerance < 0.0 ||
        max_iterations == 0u || max_iterations > MUNGIL_NUMERICS_MAX_ROOT_ITERATIONS ||
        a > b || !finite_number(b - a))
        return MUNGIL_ERR_RANGE;

    status = sample(function, context, a, &evaluations, max_iterations + 2u, &fa);
    if (status != MUNGIL_OK) return status;
    status = sample(function, context, b, &evaluations, max_iterations + 2u, &fb);
    if (status != MUNGIL_OK) return status;

    if (fabs(fa) <= f_tolerance) {
        midpoint = a;
        fm = fa;
    } else if (fabs(fb) <= f_tolerance) {
        midpoint = b;
        fm = fb;
    } else {
        if ((fa < 0.0) == (fb < 0.0)) return MUNGIL_ERR_RANGE;
        midpoint = a + (b - a) * 0.5;
        for (iteration = 0u; iteration < max_iterations; ++iteration) {
            if (midpoint == a || midpoint == b) return MUNGIL_ERR_CAPACITY;
            status = sample(function, context, midpoint, &evaluations,
                            max_iterations + 2u, &fm);
            if (status != MUNGIL_OK) return status;
            if (fabs(fm) <= f_tolerance || (b - a) * 0.5 <= x_tolerance) break;
            if ((fa < 0.0) != (fm < 0.0)) {
                b = midpoint;
            } else {
                a = midpoint;
                fa = fm;
            }
            midpoint = a + (b - a) * 0.5;
            if (iteration + 1u == max_iterations) return MUNGIL_ERR_CAPACITY;
        }
    }

    result.value = midpoint;
    result.error_estimate = fabs(fm);
    result.evaluations = evaluations;
    result.intervals = 0u;
    *out_result = result;
    return MUNGIL_OK;
}


static MungilStatus evaluate_system(
    MungilVectorFunction function, void *context, double time,
    const double *state, uint32_t dimension, uint32_t *evaluations,
    double *out_derivative
) {
    uint32_t index;
    MungilStatus status;
    for (index = 0u; index < dimension; ++index) out_derivative[index] = NAN;
    status = function(time, state, dimension, context, out_derivative);
    ++(*evaluations);
    if (status != MUNGIL_OK) return status;
    for (index = 0u; index < dimension; ++index) {
        if (!finite_number(out_derivative[index])) return MUNGIL_ERR_RANGE;
    }
    return MUNGIL_OK;
}

static MungilStatus prepare_ode_stage(
    const double *state, const double *slope, uint32_t dimension,
    double factor, double *out_stage
) {
    uint32_t index;
    if (!finite_number(factor)) return MUNGIL_ERR_RANGE;
    for (index = 0u; index < dimension; ++index) {
        const double value = state[index] + factor * slope[index];
        if (!finite_number(value)) return MUNGIL_ERR_RANGE;
        out_stage[index] = value;
    }
    return MUNGIL_OK;
}

MungilStatus mungil_ode_integrate_rk4(
    MungilVectorFunction function, void *context,
    double start_time, double end_time,
    const double *initial_state, uint32_t dimension, uint32_t steps,
    double *out_state, MungilOdeResult *out_result
) {
    double workspace[6u * MUNGIL_NUMERICS_MAX_ODE_DIMENSION];
    double *k1 = workspace;
    double *k2 = workspace + MUNGIL_NUMERICS_MAX_ODE_DIMENSION;
    double *k3 = workspace + 2u * MUNGIL_NUMERICS_MAX_ODE_DIMENSION;
    double *k4 = workspace + 3u * MUNGIL_NUMERICS_MAX_ODE_DIMENSION;
    double *stage = workspace + 4u * MUNGIL_NUMERICS_MAX_ODE_DIMENSION;
    double *state = workspace + 5u * MUNGIL_NUMERICS_MAX_ODE_DIMENSION;
    MungilOdeResult result;
    double interval, step_size, half_step, current_time;
    uint32_t index, step, evaluations = 0u;
    MungilStatus status;

    if (!function || !initial_state || !out_state || !out_result)
        return MUNGIL_ERR_ARGUMENT;
    if (!finite_number(start_time) || !finite_number(end_time) ||
        dimension == 0u || dimension > MUNGIL_NUMERICS_MAX_ODE_DIMENSION ||
        steps > MUNGIL_NUMERICS_MAX_ODE_STEPS)
        return MUNGIL_ERR_RANGE;

    for (index = 0u; index < dimension; ++index) {
        if (!finite_number(initial_state[index])) return MUNGIL_ERR_RANGE;
        state[index] = initial_state[index];
    }

    if (start_time == end_time) {
        for (index = 0u; index < dimension; ++index) out_state[index] = state[index];
        result.final_time = end_time;
        result.steps = 0u;
        result.evaluations = 0u;
        *out_result = result;
        return MUNGIL_OK;
    }
    if (steps == 0u) return MUNGIL_ERR_RANGE;

    interval = end_time - start_time;
    step_size = interval / (double)steps;
    half_step = step_size * 0.5;
    if (!finite_number(interval) || !finite_number(step_size) ||
        step_size == 0.0 || !finite_number(half_step) || half_step == 0.0)
        return MUNGIL_ERR_RANGE;

    current_time = start_time;
    for (step = 0u; step < steps; ++step) {
        const double next_time = (step + 1u == steps)
            ? end_time
            : start_time + step_size * (double)(step + 1u);
        const double midpoint = current_time + half_step;

        if (!finite_number(next_time) || !finite_number(midpoint) ||
            next_time == current_time || midpoint == current_time ||
            midpoint == next_time)
            return MUNGIL_ERR_RANGE;

        status = evaluate_system(function, context, current_time,
            state, dimension, &evaluations, k1);
        if (status != MUNGIL_OK) return status;
        status = prepare_ode_stage(state, k1, dimension, half_step, stage);
        if (status != MUNGIL_OK) return status;

        status = evaluate_system(function, context, midpoint,
            stage, dimension, &evaluations, k2);
        if (status != MUNGIL_OK) return status;
        status = prepare_ode_stage(state, k2, dimension, half_step, stage);
        if (status != MUNGIL_OK) return status;

        status = evaluate_system(function, context, midpoint,
            stage, dimension, &evaluations, k3);
        if (status != MUNGIL_OK) return status;
        status = prepare_ode_stage(state, k3, dimension, step_size, stage);
        if (status != MUNGIL_OK) return status;

        status = evaluate_system(function, context, next_time,
            stage, dimension, &evaluations, k4);
        if (status != MUNGIL_OK) return status;

        for (index = 0u; index < dimension; ++index) {
            const double weighted =
                k1[index] / 6.0 + k2[index] / 3.0 +
                k3[index] / 3.0 + k4[index] / 6.0;
            const double value = state[index] + step_size * weighted;
            if (!finite_number(weighted) || !finite_number(value))
                return MUNGIL_ERR_RANGE;
            state[index] = value;
        }
        current_time = next_time;
    }

    for (index = 0u; index < dimension; ++index) out_state[index] = state[index];
    result.final_time = end_time;
    result.steps = steps;
    result.evaluations = evaluations;
    *out_result = result;
    return MUNGIL_OK;
}
