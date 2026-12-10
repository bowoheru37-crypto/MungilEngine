#ifndef MUNGIL_LINEAR_ALGEBRA_H
#define MUNGIL_LINEAR_ALGEBRA_H

#include "mungil/math3d.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Optional fixed-size matrix routines. Column-major storage and column vectors. */
MungilStatus mungil_mat4_determinant(const MungilMat4 *matrix, double *out_determinant);
MungilStatus mungil_mat4_inverse(const MungilMat4 *matrix, MungilMat4 *out_inverse);
MungilStatus mungil_mat4_transform_point(const MungilMat4 *matrix, const MungilVec3 *point,
                                         MungilVec3 *out_point);

#ifdef __cplusplus
}
#endif
#endif
