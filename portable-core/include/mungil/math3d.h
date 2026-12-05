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

/* Ray directions need not be normalized; returned distances use the input direction scale. */
typedef struct MungilRay3 { MungilVec3 origin, direction; } MungilRay3;
typedef struct MungilPlane3 { MungilVec3 normal; float d; } MungilPlane3;
typedef struct MungilFrustum3 { MungilPlane3 planes[6]; } MungilFrustum3;

typedef enum MungilFrustumPlane {
    MUNGIL_FRUSTUM_LEFT = 0,
    MUNGIL_FRUSTUM_RIGHT = 1,
    MUNGIL_FRUSTUM_BOTTOM = 2,
    MUNGIL_FRUSTUM_TOP = 3,
    MUNGIL_FRUSTUM_NEAR = 4,
    MUNGIL_FRUSTUM_FAR = 5
} MungilFrustumPlane;

/* Inclusive slab test; reports distance zero when the ray origin is inside the box. */
MungilStatus mungil_ray3_intersect_aabb(
    const MungilRay3 *ray, const MungilAabb3 *bounds, uint8_t *out_hit, float *out_distance
);
/* Two-sided Moller-Trumbore test; barycentric coordinates are returned as u and v. */
MungilStatus mungil_ray3_intersect_triangle(
    const MungilRay3 *ray, const MungilVec3 *a, const MungilVec3 *b, const MungilVec3 *c,
    uint8_t *out_hit, float *out_distance, float *out_u, float *out_v
);
/* Extracts normalized inward-facing planes from a column-major OpenGL clip matrix. */
MungilStatus mungil_frustum3_from_matrix(const MungilMat4 *view_projection, MungilFrustum3 *out_frustum);
/* AABB touching a frustum plane is considered intersecting. */
MungilStatus mungil_frustum3_intersects_aabb(
    const MungilFrustum3 *frustum, const MungilAabb3 *bounds, uint8_t *out_intersects
);

#ifdef __cplusplus
}
#endif
#endif
