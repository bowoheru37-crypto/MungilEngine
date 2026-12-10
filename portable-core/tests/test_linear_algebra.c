#include "mungil/linear_algebra.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

static void test_inverse_roundtrip(void) {
    MungilMat4 matrix, inverse, identity;
    double determinant = 0.0;
    unsigned i;
    assert(mungil_mat4_identity(&matrix) == MUNGIL_OK);
    matrix.m[0] = 2.0f; matrix.m[5] = 3.0f; matrix.m[10] = 4.0f;
    matrix.m[12] = 5.0f; matrix.m[13] = -6.0f; matrix.m[14] = 7.0f;
    assert(mungil_mat4_determinant(&matrix, &determinant) == MUNGIL_OK);
    assert(fabs(determinant - 24.0) < 1e-12);
    assert(mungil_mat4_inverse(&matrix, &inverse) == MUNGIL_OK);
    assert(mungil_mat4_multiply(&matrix, &inverse, &identity) == MUNGIL_OK);
    for (i = 0u; i < 16u; ++i) {
        const float expected = (i == 0u || i == 5u || i == 10u || i == 15u) ? 1.0f : 0.0f;
        assert(fabs((double)identity.m[i] - expected) < 1e-6);
    }
}

static void test_singular_and_atomic(void) {
    MungilMat4 singular, output;
    unsigned i;
    assert(mungil_mat4_identity(&singular) == MUNGIL_OK);
    singular.m[5] = 0.0f;
    for (i = 0u; i < 16u; ++i) output.m[i] = 123.0f;
    assert(mungil_mat4_inverse(&singular, &output) == MUNGIL_ERR_RANGE);
    for (i = 0u; i < 16u; ++i) assert(output.m[i] == 123.0f);
}

static void test_transform_point(void) {
    MungilMat4 matrix;
    MungilVec3 point = {1.0f, 2.0f, 3.0f}, output = {91.0f, 92.0f, 93.0f};
    assert(mungil_mat4_identity(&matrix) == MUNGIL_OK);
    matrix.m[12] = 4.0f; matrix.m[13] = -2.0f; matrix.m[14] = 5.0f;
    assert(mungil_mat4_transform_point(&matrix, &point, &output) == MUNGIL_OK);
    assert(output.x == 5.0f && output.y == 0.0f && output.z == 8.0f);
    matrix.m[15] = 0.0f;
    output.x = 91.0f;
    assert(mungil_mat4_transform_point(&matrix, &point, &output) == MUNGIL_ERR_RANGE);
    assert(output.x == 91.0f);
}


static void test_scaled_pivoting(void) {
    MungilMat4 matrix, inverse, identity;
    unsigned i;
    assert(mungil_mat4_identity(&matrix) == MUNGIL_OK);
    matrix.m[0] = 1.0e20f;
    matrix.m[5] = 1.0e-20f;
    assert(mungil_mat4_inverse(&matrix, &inverse) == MUNGIL_OK);
    assert(mungil_mat4_multiply(&matrix, &inverse, &identity) == MUNGIL_OK);
    for (i = 0u; i < 16u; ++i) {
        const float expected = (i == 0u || i == 5u || i == 10u || i == 15u) ? 1.0f : 0.0f;
        assert(fabs((double)identity.m[i] - expected) < 1e-6);
    }
}

int main(void) {
    test_inverse_roundtrip();
    test_singular_and_atomic();
    test_transform_point();
    test_scaled_pivoting();
    puts("Mungil linear algebra tests passed");
    return 0;
}
