#include "mungil/mungil.h"
#include <stdlib.h>

/* Narrow wasm32 adapter. World and buffer pointers never escape to JavaScript. */
uint32_t mungil_wasm_abi_version(void) { return 1u; }

uint32_t mungil_wasm_save_max_size(void) {
    return (uint32_t)mungil_save_max_size();
}

MungilWorld *mungil_wasm_world_create(void) {
    MungilWorld *world = (MungilWorld *)malloc(sizeof(MungilWorld));
    if (world) mungil_world_init(world);
    return world;
}

void mungil_wasm_world_destroy(MungilWorld *world) {
    free(world);
}

MungilStatus mungil_wasm_world_spawn(
    MungilWorld *world, int32_t x, int32_t y, MungilHandle *out_handle) {
    if (!world || !out_handle) return MUNGIL_ERR_ARGUMENT;
    return mungil_entity_spawn(world, x, y, out_handle);
}

MungilStatus mungil_wasm_world_destroy_entity(
    MungilWorld *world, MungilHandle handle) {
    if (!world) return MUNGIL_ERR_ARGUMENT;
    return mungil_entity_destroy(world, handle);
}

MungilStatus mungil_wasm_world_set_velocity(
    MungilWorld *world, MungilHandle handle, int32_t vx, int32_t vy) {
    if (!world) return MUNGIL_ERR_ARGUMENT;
    return mungil_entity_set_velocity(world, handle, vx, vy);
}

MungilStatus mungil_wasm_world_step(MungilWorld *world) {
    if (!world) return MUNGIL_ERR_ARGUMENT;
    return mungil_world_step(world);
}

MungilStatus mungil_wasm_world_read(
    const MungilWorld *world, MungilHandle handle,
    int32_t *out_x, int32_t *out_y, int32_t *out_vx, int32_t *out_vy) {
    MungilEntityView view;
    MungilStatus status;
    if (!world || !out_x || !out_y || !out_vx || !out_vy)
        return MUNGIL_ERR_ARGUMENT;
    status = mungil_entity_read(world, handle, &view);
    if (status != MUNGIL_OK) return status;
    *out_x = view.x;
    *out_y = view.y;
    *out_vx = view.vx;
    *out_vy = view.vy;
    return MUNGIL_OK;
}

MungilStatus mungil_wasm_world_serialize(
    const MungilWorld *world, uint8_t *buffer,
    uint32_t capacity, uint32_t *out_size) {
    size_t written = 0u;
    MungilStatus status;
    if (!world || !buffer || !out_size) return MUNGIL_ERR_ARGUMENT;
    *out_size = 0u;
    status = mungil_world_serialize(world, buffer, (size_t)capacity, &written);
    if (status == MUNGIL_OK) *out_size = (uint32_t)written;
    return status;
}

MungilStatus mungil_wasm_world_deserialize(
    MungilWorld *world, const uint8_t *buffer, uint32_t size) {
    if (!world || !buffer) return MUNGIL_ERR_ARGUMENT;
    return mungil_world_deserialize(world, buffer, (size_t)size);
}
