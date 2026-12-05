#ifndef MUNGIL_MATH3D_H
#define MUNGIL_MATH3D_H
#include "mungil.h"
#ifdef __cplusplus
extern "C" {
#endif

/* Portable scalar-first 3D math ABI. Matrices are column-major, column vectors,
 * right-handed world coordinates, +Y up; perspective depth is OpenGL [-1,+1].
 * Functions never allocate. On error, output arguments remain unchanged. */
typedef struct MungilVec3 { float x, y, z; } MungilVec3;
typedef struct MungilQuat { float x, y, z, w; } MungilQuat;
typedef struct MungilMat4 { float m[16]; } MungilMat4;
typedef struct MungilAabb3 { MungilVec3 min, max; } MungilAabb3;

MungilStatus mungil_vec3_add(const MungilVec3 *a, const MungilVec3 *b, MungilVec3 *out);
MungilStatus mungil_vec3_sub(const MungilVec3 *a, const MungilVec3 *b, MungilVec3 *out);
MungilStatus mungil_vec3_scale(const MungilVec3 *v, float scale, MungilVec3 *out);
MungilStatus mungil_vec3_dot(const MungilVec3 *a, const MungilVec3 *b, float *out);
MungilStatus mungil_vec3_cross(const MungilVec3 *a, const MungilVec3 *b, MungilVec3 *out);
MungilStatus mungil_vec3_normalize(const MungilVec3 *v, MungilVec3 *out);

MungilStatus mungil_quat_normalize(const MungilQuat *q, MungilQuat *out);
MungilStatus mungil_quat_multiply(const MungilQuat *a, const MungilQuat *b, MungilQuat *out);

MungilStatus mungil_mat4_identity(MungilMat4 *out);
MungilStatus mungil_mat4_multiply(const MungilMat4 *a, const MungilMat4 *b, MungilMat4 *out);
MungilStatus mungil_mat4_from_transform(const MungilVec3 *translation, const MungilQuat *rotation,
                                        const MungilVec3 *scale, MungilMat4 *out);
MungilStatus mungil_mat4_perspective(float vertical_fov_radians, float aspect,
                                     float near_plane, float far_plane, MungilMat4 *out);

MungilStatus mungil_aabb3_validate(const MungilAabb3 *bounds);
MungilStatus mungil_aabb3_overlaps(const MungilAabb3 *a, const MungilAabb3 *b, uint8_t *out_overlap);

#ifdef __cplusplus
}
#endif
#endif
