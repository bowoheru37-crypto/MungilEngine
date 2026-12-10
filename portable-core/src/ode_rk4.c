#include "mungil/numerics.h"
#include <math.h>

static int finite_number(double x) { return isfinite(x) != 0; }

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
