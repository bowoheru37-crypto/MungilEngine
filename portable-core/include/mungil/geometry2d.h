#ifndef MUNGIL_GEOMETRY2D_H
#define MUNGIL_GEOMETRY2D_H
#include "mungil.h"
#ifdef __cplusplus
extern "C" {
#endif

#define MUNGIL_GEOMETRY2D_MAX_POLYGON_VERTICES 256u
#define MUNGIL_GEOMETRY2D_EPSILON 1.0e-12

typedef struct MungilVec2 { float x, y; } MungilVec2;
typedef struct MungilAabb2 { MungilVec2 min, max; } MungilAabb2;
typedef struct MungilSegment2 { MungilVec2 a, b; } MungilSegment2;
typedef struct MungilCircle2 { MungilVec2 center; float radius; } MungilCircle2;

/* Allocation-free C99 geometry. Coordinates are Cartesian; boundary contact is inclusive.
 * On invalid/non-finite input, functions return an error and leave outputs unchanged.
 * Collinear segment overlap is reported as a hit at the first shared endpoint. */
MungilStatus mungil_vec2_add(const MungilVec2 *a, const MungilVec2 *b, MungilVec2 *out);
MungilStatus mungil_vec2_sub(const MungilVec2 *a, const MungilVec2 *b, MungilVec2 *out);
MungilStatus mungil_vec2_dot(const MungilVec2 *a, const MungilVec2 *b, float *out);
MungilStatus mungil_vec2_cross(const MungilVec2 *a, const MungilVec2 *b, float *out);
MungilStatus mungil_vec2_length(const MungilVec2 *v, float *out);
MungilStatus mungil_vec2_normalize(const MungilVec2 *v, MungilVec2 *out);
MungilStatus mungil_segment2_closest_point(const MungilSegment2 *segment, const MungilVec2 *point,
                                           MungilVec2 *out_point, float *out_t);
MungilStatus mungil_segment2_intersect(const MungilSegment2 *a, const MungilSegment2 *b,
                                       uint8_t *out_hit, MungilVec2 *out_point,
                                       float *out_t, float *out_u);
MungilStatus mungil_aabb2_validate(const MungilAabb2 *bounds);
MungilStatus mungil_aabb2_overlaps(const MungilAabb2 *a, const MungilAabb2 *b, uint8_t *out_overlap);
MungilStatus mungil_circle2_validate(const MungilCircle2 *circle);
MungilStatus mungil_circle2_contains(const MungilCircle2 *circle, const MungilVec2 *point,
                                     uint8_t *out_contains);
MungilStatus mungil_circle2_overlaps(const MungilCircle2 *a, const MungilCircle2 *b,
                                     uint8_t *out_overlap);
/* Polygon is a packed x,y array; 3..256 vertices. Points on edges count as inside. */
MungilStatus mungil_polygon2_contains_point(const float *xy, uint32_t vertex_count,
                                            const MungilVec2 *point, uint8_t *out_contains);
MungilStatus mungil_polygon2_signed_area(const float *xy, uint32_t vertex_count, double *out_area);

#ifdef __cplusplus
}
#endif
#endif
