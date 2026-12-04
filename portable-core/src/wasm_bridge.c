#include "mungil/mungil.h"
#include <stdlib.h>

/* Narrow wasm32 adapter. The world pointer is opaque to JavaScript. */
uint32_t mungil_wasm_abi_version(void) { return 1u; }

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
    return mungil_entity_spawn(world, x, y, out_handle);
}

MungilStatus mungil_wasm_world_destroy_entity(
    MungilWorld *world, MungilHandle handle) {
    return mungil_entity_destroy(world, handle);
}

MungilStatus mungil_wasm_world_set_velocity(
    MungilWorld *world, MungilHandle handle, int32_t vx, int32_t vy) {
    return mungil_entity_set_velocity(world, handle, vx, vy);
}

MungilStatus mungil_wasm_world_step(MungilWorld *world) {
    return mungil_world_step(world);
}

MungilStatus mungil_wasm_world_read(
    const MungilWorld *world, MungilHandle handle,
    int32_t *out_x, int32_t *out_y, int32_t *out_vx, int32_t *out_vy) {
    MungilEntityView view;
    MungilStatus status;
    if (!out_x || !out_y || !out_vx || !out_vy) return MUNGIL_ERR_ARGUMENT;
    status = mungil_entity_read(world, handle, &view);
    if (status != MUNGIL_OK) return status;
    *out_x = view.x;
    *out_y = view.y;
    *out_vx = view.vx;
    *out_vy = view.vy;
    return MUNGIL_OK;
}
