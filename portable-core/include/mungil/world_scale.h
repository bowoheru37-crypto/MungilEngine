#ifndef MUNGIL_WORLD_SCALE_H
#define MUNGIL_WORLD_SCALE_H

#include "mungil.h"

#ifdef __cplusplus
extern "C" {
#endif

#define MUNGIL_WORLD_CELL_METERS 1000.0
#define MUNGIL_WORLD_MAX_SAFE_CELL INT64_C(9007199254740991)

typedef struct MungilWorldPosition {
    int64_t cell_x;
    int64_t cell_y;
    int64_t cell_z;
    double offset_x;
    double offset_y;
    double offset_z;
} MungilWorldPosition;

typedef struct MungilRelativeWorldPosition {
    double x;
    double y;
    double z;
} MungilRelativeWorldPosition;

/* Canonical world coordinates: 1 km cells, offsets in [0, 1000), safe JS cells. */
MungilStatus mungil_world_position_validate(const MungilWorldPosition *position);
MungilStatus mungil_world_position_normalize(
    int64_t cell_x, int64_t cell_y, int64_t cell_z,
    double offset_x, double offset_y, double offset_z,
    MungilWorldPosition *out_position);
MungilStatus mungil_world_position_from_meters(
    double x, double y, double z, MungilWorldPosition *out_position);
MungilStatus mungil_world_position_translate(
    const MungilWorldPosition *position,
    double dx, double dy, double dz,
    MungilWorldPosition *out_position);
/* Mirrors TypeScript relativeWorldPosition; output remains unchanged on failure. */
MungilStatus mungil_world_position_relative(
    const MungilWorldPosition *position,
    const MungilWorldPosition *origin,
    double max_distance_meters,
    MungilRelativeWorldPosition *out_relative);

#ifdef __cplusplus
}
#endif
#endif
