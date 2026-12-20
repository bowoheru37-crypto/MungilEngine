#include "mungil/world_scale.h"
#include <math.h>

static int cell_is_safe(int64_t cell) {
    return cell >= -MUNGIL_WORLD_MAX_SAFE_CELL && cell <= MUNGIL_WORLD_MAX_SAFE_CELL;
}

static MungilStatus normalize_axis(int64_t cell, double offset, int64_t *out_cell, double *out_offset) {
    double shift_value, local;
    int64_t shift, final_cell;
    if (!out_cell || !out_offset) return MUNGIL_ERR_ARGUMENT;
    if (!cell_is_safe(cell) || !isfinite(offset)) return MUNGIL_ERR_RANGE;
    shift_value = floor(offset / MUNGIL_WORLD_CELL_METERS);
    /* Match the TypeScript normalizer: a large shift may cancel the input cell.
       The final cell is still checked against the JavaScript safe-integer range. */
    if (!isfinite(shift_value) ||
        shift_value < -2.0 * (double)MUNGIL_WORLD_MAX_SAFE_CELL ||
        shift_value > 2.0 * (double)MUNGIL_WORLD_MAX_SAFE_CELL) return MUNGIL_ERR_RANGE;
    shift = (int64_t)shift_value;
    /* cell is bounded by +/-2^53 and shift by +/-2*2^53 above,
       so this addition is safely inside int64_t. Validate the normalized
       result instead of rejecting a large shift that cancels the input cell. */
    final_cell = cell + shift;
    local = offset - (double)shift * MUNGIL_WORLD_CELL_METERS;
    if (local >= MUNGIL_WORLD_CELL_METERS) {
        local -= MUNGIL_WORLD_CELL_METERS;
        ++final_cell;
    }
    if (local < 0.0) {
        local += MUNGIL_WORLD_CELL_METERS;
        --final_cell;
    }
    if (!cell_is_safe(final_cell) || !isfinite(local) ||
        local < 0.0 || local >= MUNGIL_WORLD_CELL_METERS) return MUNGIL_ERR_RANGE;
    if (local == 0.0) local = 0.0; /* canonicalize negative zero */
    *out_cell = final_cell;
    *out_offset = local;
    return MUNGIL_OK;
}

MungilStatus mungil_world_position_validate(const MungilWorldPosition *position) {
    if (!position) return MUNGIL_ERR_ARGUMENT;
    if (!cell_is_safe(position->cell_x) || !cell_is_safe(position->cell_y) ||
        !cell_is_safe(position->cell_z) ||
        !isfinite(position->offset_x) || position->offset_x < 0.0 || position->offset_x >= MUNGIL_WORLD_CELL_METERS ||
        !isfinite(position->offset_y) || position->offset_y < 0.0 || position->offset_y >= MUNGIL_WORLD_CELL_METERS ||
        !isfinite(position->offset_z) || position->offset_z < 0.0 || position->offset_z >= MUNGIL_WORLD_CELL_METERS) {
        return MUNGIL_ERR_RANGE;
    }
    return MUNGIL_OK;
}

MungilStatus mungil_world_position_normalize(
    int64_t cell_x, int64_t cell_y, int64_t cell_z,
    double offset_x, double offset_y, double offset_z,
    MungilWorldPosition *out_position) {
    MungilWorldPosition result;
    MungilStatus status;
    if (!out_position) return MUNGIL_ERR_ARGUMENT;
    status = normalize_axis(cell_x, offset_x, &result.cell_x, &result.offset_x);
    if (status != MUNGIL_OK) return status;
    status = normalize_axis(cell_y, offset_y, &result.cell_y, &result.offset_y);
    if (status != MUNGIL_OK) return status;
    status = normalize_axis(cell_z, offset_z, &result.cell_z, &result.offset_z);
    if (status != MUNGIL_OK) return status;
    *out_position = result;
    return MUNGIL_OK;
}

MungilStatus mungil_world_position_from_meters(
    double x, double y, double z, MungilWorldPosition *out_position) {
    return mungil_world_position_normalize(0, 0, 0, x, y, z, out_position);
}

MungilStatus mungil_world_position_translate(
    const MungilWorldPosition *position,
    double dx, double dy, double dz,
    MungilWorldPosition *out_position) {
    MungilStatus status;
    if (!position || !out_position) return MUNGIL_ERR_ARGUMENT;
    status = mungil_world_position_validate(position);
    if (status != MUNGIL_OK) return status;
    if (!isfinite(dx) || !isfinite(dy) || !isfinite(dz)) return MUNGIL_ERR_RANGE;
    return mungil_world_position_normalize(
        position->cell_x, position->cell_y, position->cell_z,
        position->offset_x + dx, position->offset_y + dy, position->offset_z + dz,
        out_position);
}

MungilStatus mungil_world_position_relative(
    const MungilWorldPosition *position,
    const MungilWorldPosition *origin,
    double max_distance_meters,
    MungilRelativeWorldPosition *out_relative) {
    int64_t dx_cells, dy_cells, dz_cells;
    double max_cell_delta, x, y, z;
    MungilStatus status;
    if (!position || !origin || !out_relative) return MUNGIL_ERR_ARGUMENT;
    status = mungil_world_position_validate(position);
    if (status != MUNGIL_OK) return status;
    status = mungil_world_position_validate(origin);
    if (status != MUNGIL_OK) return status;
    if (!isfinite(max_distance_meters) || max_distance_meters <= 0.0) return MUNGIL_ERR_RANGE;
    /* Both operands are within +/- 2^53, so their signed difference fits int64_t. */
    dx_cells = position->cell_x - origin->cell_x;
    dy_cells = position->cell_y - origin->cell_y;
    dz_cells = position->cell_z - origin->cell_z;
    if (fabs((double)dx_cells) > (double)MUNGIL_WORLD_MAX_SAFE_CELL ||
        fabs((double)dy_cells) > (double)MUNGIL_WORLD_MAX_SAFE_CELL ||
        fabs((double)dz_cells) > (double)MUNGIL_WORLD_MAX_SAFE_CELL) return MUNGIL_ERR_RANGE;
    max_cell_delta = ceil(max_distance_meters / MUNGIL_WORLD_CELL_METERS) + 1.0;
    if (fabs((double)dx_cells) > max_cell_delta ||
        fabs((double)dy_cells) > max_cell_delta ||
        fabs((double)dz_cells) > max_cell_delta) return MUNGIL_ERR_RANGE;
    x = (double)dx_cells * MUNGIL_WORLD_CELL_METERS + position->offset_x - origin->offset_x;
    y = (double)dy_cells * MUNGIL_WORLD_CELL_METERS + position->offset_y - origin->offset_y;
    z = (double)dz_cells * MUNGIL_WORLD_CELL_METERS + position->offset_z - origin->offset_z;
    if (!isfinite(x) || !isfinite(y) || !isfinite(z) ||
        fabs(x) > max_distance_meters || fabs(y) > max_distance_meters ||
        fabs(z) > max_distance_meters) return MUNGIL_ERR_RANGE;
    out_relative->x = x;
    out_relative->y = y;
    out_relative->z = z;
    return MUNGIL_OK;
}
