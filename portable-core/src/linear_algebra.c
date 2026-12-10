#include "mungil/linear_algebra.h"
#include <float.h>
#include <math.h>

static int finite_matrix(const MungilMat4 *matrix) {
    unsigned i;
    if (!matrix) return 0;
    for (i = 0u; i < 16u; ++i) if (!isfinite(matrix->m[i])) return 0;
    return 1;
}

static int to_float_value(double value, float *out) {
    if (!isfinite(value) || value > (double)FLT_MAX || value < -(double)FLT_MAX) return 0;
    *out = (float)value;
    return isfinite(*out) != 0;
}

MungilStatus mungil_mat4_determinant(const MungilMat4 *matrix, double *out_determinant) {
    double a[4][4], determinant = 1.0;
    unsigned row, column, pivot, k;
    int sign = 1;
    if (!matrix || !out_determinant) return MUNGIL_ERR_ARGUMENT;
    if (!finite_matrix(matrix)) return MUNGIL_ERR_RANGE;
    for (row = 0u; row < 4u; ++row)
        for (column = 0u; column < 4u; ++column)
            a[row][column] = (double)matrix->m[column * 4u + row];
    for (column = 0u; column < 4u; ++column) {
        double largest = 0.0;
        pivot = column;
        for (row = column; row < 4u; ++row) {
            const double magnitude = fabs(a[row][column]);
            if (magnitude > largest) { largest = magnitude; pivot = row; }
        }
        if (largest == 0.0) { determinant = 0.0; break; }
        if (pivot != column) {
            for (k = 0u; k < 4u; ++k) {
                const double temporary = a[column][k];
                a[column][k] = a[pivot][k];
                a[pivot][k] = temporary;
            }
            sign = -sign;
        }
        {
            const double diagonal = a[column][column];
            determinant *= diagonal;
            for (row = column + 1u; row < 4u; ++row) {
                const double factor = a[row][column] / diagonal;
                for (k = column + 1u; k < 4u; ++k) a[row][k] -= factor * a[column][k];
            }
        }
    }
    determinant *= (double)sign;
    if (!isfinite(determinant)) return MUNGIL_ERR_RANGE;
    *out_determinant = determinant;
    return MUNGIL_OK;
}

MungilStatus mungil_mat4_inverse(const MungilMat4 *matrix, MungilMat4 *out_inverse) {
    double a[4][8], norm = 0.0;
    MungilMat4 result;
    unsigned row, column, pivot, k;
    if (!matrix || !out_inverse) return MUNGIL_ERR_ARGUMENT;
    if (!finite_matrix(matrix)) return MUNGIL_ERR_RANGE;
    for (row = 0u; row < 4u; ++row) {
        double row_sum = 0.0;
        for (column = 0u; column < 4u; ++column) {
            const double value = (double)matrix->m[column * 4u + row];
            a[row][column] = value;
            row_sum += fabs(value);
        }
        if (row_sum > norm) norm = row_sum;
        for (column = 0u; column < 4u; ++column)
            a[row][column + 4u] = row == column ? 1.0 : 0.0;
    }
    if (norm == 0.0 || !isfinite(norm)) return MUNGIL_ERR_RANGE;
    for (column = 0u; column < 4u; ++column) {
        double largest = 0.0;
        pivot = column;
        for (row = column; row < 4u; ++row) {
            const double magnitude = fabs(a[row][column]);
            if (magnitude > largest) { largest = magnitude; pivot = row; }
        }
        if (largest <= norm * (DBL_EPSILON * 64.0)) return MUNGIL_ERR_RANGE;
        if (pivot != column) {
            for (k = 0u; k < 8u; ++k) {
                const double temporary = a[column][k];
                a[column][k] = a[pivot][k];
                a[pivot][k] = temporary;
            }
        }
        {
            const double diagonal = a[column][column];
            for (k = 0u; k < 8u; ++k) a[column][k] /= diagonal;
        }
        for (row = 0u; row < 4u; ++row) {
            double factor;
            if (row == column) continue;
            factor = a[row][column];
            for (k = 0u; k < 8u; ++k) a[row][k] -= factor * a[column][k];
        }
    }
    for (row = 0u; row < 4u; ++row)
        for (column = 0u; column < 4u; ++column)
            if (!to_float_value(a[row][column + 4u], &result.m[column * 4u + row]))
                return MUNGIL_ERR_RANGE;
    *out_inverse = result;
    return MUNGIL_OK;
}

MungilStatus mungil_mat4_transform_point(const MungilMat4 *matrix, const MungilVec3 *point,
                                         MungilVec3 *out_point) {
    double x, y, z, w, w_scale;
    MungilVec3 result;
    const float *m;
    if (!matrix || !point || !out_point) return MUNGIL_ERR_ARGUMENT;
    if (!finite_matrix(matrix) || !isfinite(point->x) || !isfinite(point->y) || !isfinite(point->z))
        return MUNGIL_ERR_RANGE;
    m = matrix->m;
    x = (double)m[0] * point->x + (double)m[4] * point->y + (double)m[8] * point->z + m[12];
    y = (double)m[1] * point->x + (double)m[5] * point->y + (double)m[9] * point->z + m[13];
    z = (double)m[2] * point->x + (double)m[6] * point->y + (double)m[10] * point->z + m[14];
    w = (double)m[3] * point->x + (double)m[7] * point->y + (double)m[11] * point->z + m[15];
    w_scale = fabs((double)m[3] * point->x) + fabs((double)m[7] * point->y) +
              fabs((double)m[11] * point->z) + fabs((double)m[15]);
    if (!isfinite(x) || !isfinite(y) || !isfinite(z) || !isfinite(w) ||
        fabs(w) <= fmax(DBL_MIN, w_scale * DBL_EPSILON * 32.0))
        return MUNGIL_ERR_RANGE;
    if (!to_float_value(x / w, &result.x) || !to_float_value(y / w, &result.y) ||
        !to_float_value(z / w, &result.z)) return MUNGIL_ERR_RANGE;
    *out_point = result;
    return MUNGIL_OK;
}
