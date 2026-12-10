#include "mungil/mungil.h"
#include "mungil/math3d.h"
#include "mungil/geometry2d.h"
#include "mungil/scene3d.h"
#include "mungil/world_scale.h"
#include <stdlib.h>

/* Narrow wasm32 adapter. World, scene, and math pointers stay bounded within linear memory. */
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

uint32_t mungil_wasm_crc32(const uint8_t *data, uint32_t size) {
    if (!data && size > 0u) return 0u;
    return mungil_crc32(data, (size_t)size);
}

MungilStatus mungil_wasm_rle_decode(
    const uint8_t *src, uint32_t src_size,
    uint8_t *dst, uint32_t dst_capacity, uint32_t *out_written) {
    size_t written = 0u;
    MungilStatus status;
    if (!out_written) return MUNGIL_ERR_ARGUMENT;
    *out_written = 0u;
    status = mungil_rle_decode(src, (size_t)src_size, dst, 0u, (size_t)dst_capacity, &written);
    if (status == MUNGIL_OK) *out_written = (uint32_t)written;
    return status;
}

MungilStatus mungil_wasm_ray3_intersect_aabb(
    float ox, float oy, float oz,
    float dx, float dy, float dz,
    float min_x, float min_y, float min_z,
    float max_x, float max_y, float max_z,
    uint8_t *out_hit, float *out_distance) {
    MungilRay3 ray;
    MungilAabb3 box;
    ray.origin.x = ox; ray.origin.y = oy; ray.origin.z = oz;
    ray.direction.x = dx; ray.direction.y = dy; ray.direction.z = dz;
    box.min.x = min_x; box.min.y = min_y; box.min.z = min_z;
    box.max.x = max_x; box.max.y = max_y; box.max.z = max_z;
    return mungil_ray3_intersect_aabb(&ray, &box, out_hit, out_distance);
}

MungilStatus mungil_wasm_frustum3_intersects_aabb(
    const float *view_proj_16,
    float min_x, float min_y, float min_z,
    float max_x, float max_y, float max_z,
    uint8_t *out_intersects) {
    MungilMat4 mat;
    MungilFrustum3 frustum;
    MungilAabb3 box;
    MungilStatus status;
    unsigned i;
    if (!view_proj_16 || !out_intersects) return MUNGIL_ERR_ARGUMENT;
    for (i = 0u; i < 16u; ++i) mat.m[i] = view_proj_16[i];
    status = mungil_frustum3_from_matrix(&mat, &frustum);
    if (status != MUNGIL_OK) return status;
    box.min.x = min_x; box.min.y = min_y; box.min.z = min_z;
    box.max.x = max_x; box.max.y = max_y; box.max.z = max_z;
    return mungil_frustum3_intersects_aabb(&frustum, &box, out_intersects);
}

MungilScene3D *mungil_wasm_scene3d_create(void) {
    MungilScene3D *scene = (MungilScene3D *)malloc(sizeof(MungilScene3D));
    if (scene) mungil_scene3d_init(scene);
    return scene;
}

void mungil_wasm_scene3d_destroy(MungilScene3D *scene) {
    free(scene);
}

MungilStatus mungil_wasm_scene3d_spawn(
    MungilScene3D *scene,
    float tx, float ty, float tz,
    float rx, float ry, float rz, float rw,
    float sx, float sy, float sz,
    uint32_t *out_slot, uint32_t *out_gen) {
    MungilVec3 t, s;
    MungilQuat r;
    MungilScene3DHandle handle;
    MungilStatus status;
    if (!scene || !out_slot || !out_gen) return MUNGIL_ERR_ARGUMENT;
    t.x = tx; t.y = ty; t.z = tz;
    r.x = rx; r.y = ry; r.z = rz; r.w = rw;
    s.x = sx; s.y = sy; s.z = sz;
    status = mungil_scene3d_create(scene, &t, &r, &s, &handle);
    if (status == MUNGIL_OK) {
        *out_slot = handle.slot;
        *out_gen = handle.generation;
    }
    return status;
}

MungilStatus mungil_wasm_scene3d_destroy_node(
    MungilScene3D *scene, uint32_t slot, uint32_t gen) {
    MungilScene3DHandle handle;
    handle.slot = slot;
    handle.generation = gen;
    return mungil_scene3d_destroy(scene, handle);
}

MungilStatus mungil_wasm_scene3d_set_parent(
    MungilScene3D *scene,
    uint32_t child_slot, uint32_t child_gen,
    uint32_t parent_slot, uint32_t parent_gen) {
    MungilScene3DHandle child, parent;
    child.slot = child_slot;
    child.generation = child_gen;
    if (parent_slot == UINT32_MAX && parent_gen == 0u) {
        return mungil_scene3d_set_parent(scene, child, NULL);
    }
    parent.slot = parent_slot;
    parent.generation = parent_gen;
    return mungil_scene3d_set_parent(scene, child, &parent);
}

MungilStatus mungil_wasm_scene3d_update_world(MungilScene3D *scene) {
    return mungil_scene3d_update_world(scene);
}

MungilStatus mungil_wasm_scene3d_read_world(
    const MungilScene3D *scene, uint32_t slot, uint32_t gen, float *out_mat16) {
    MungilScene3DHandle handle;
    MungilMat4 world;
    MungilStatus status;
    unsigned i;
    if (!scene || !out_mat16) return MUNGIL_ERR_ARGUMENT;
    handle.slot = slot;
    handle.generation = gen;
    status = mungil_scene3d_read_world(scene, handle, &world);
    if (status == MUNGIL_OK) {
        for (i = 0u; i < 16u; ++i) out_mat16[i] = world.m[i];
    }
    return status;
}

MungilStatus mungil_wasm_vec2_add(float ax,float ay,float bx,float by,float *out_x,float *out_y) {
    MungilVec2 a={ax,ay},b={bx,by},out;
    MungilStatus status;
    if(!out_x||!out_y)return MUNGIL_ERR_ARGUMENT;
    status=mungil_vec2_add(&a,&b,&out);
    if(status==MUNGIL_OK){*out_x=out.x;*out_y=out.y;}
    return status;
}
MungilStatus mungil_wasm_segment2_intersect(
    float ax,float ay,float bx,float by,float cx,float cy,float dx,float dy,
    uint8_t *out_hit,float *out_x,float *out_y,float *out_t,float *out_u) {
    MungilSegment2 a={{ax,ay},{bx,by}},b={{cx,cy},{dx,dy}};
    MungilVec2 point;uint8_t hit;float t,u;MungilStatus status;
    if(!out_hit||!out_x||!out_y||!out_t||!out_u)return MUNGIL_ERR_ARGUMENT;
    status=mungil_segment2_intersect(&a,&b,&hit,&point,&t,&u);
    if(status==MUNGIL_OK){*out_hit=hit;*out_x=point.x;*out_y=point.y;*out_t=t;*out_u=u;}
    return status;
}
MungilStatus mungil_wasm_polygon2_contains_point(
    const float *xy,uint32_t vertex_count,float px,float py,uint8_t *out_contains) {
    MungilVec2 point={px,py};
    return mungil_polygon2_contains_point(xy,vertex_count,&point,out_contains);
}


/* Stable, allocation-free world-coordinate ABI shared by native C99 and WASM. */
MungilStatus mungil_wasm_world_position_from_meters(
    double x, double y, double z, MungilWorldPosition *out_position) {
    return mungil_world_position_from_meters(x, y, z, out_position);
}

MungilStatus mungil_wasm_world_position_translate(
    const MungilWorldPosition *position,
    double dx, double dy, double dz,
    MungilWorldPosition *out_position) {
    return mungil_world_position_translate(position, dx, dy, dz, out_position);
}

MungilStatus mungil_wasm_world_position_relative(
    const MungilWorldPosition *position,
    const MungilWorldPosition *origin,
    double max_distance_meters,
    MungilRelativeWorldPosition *out_relative) {
    return mungil_world_position_relative(position, origin, max_distance_meters, out_relative);
}
