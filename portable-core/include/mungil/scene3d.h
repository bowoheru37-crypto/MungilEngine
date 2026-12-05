#ifndef MUNGIL_SCENE3D_H
#define MUNGIL_SCENE3D_H

#include "mungil/math3d.h"

#ifdef __cplusplus
extern "C" {
#endif

#ifndef MUNGIL_SCENE3D_MAX_NODES
#define MUNGIL_SCENE3D_MAX_NODES 128u
#endif

/*
 * update_world() uses bounded temporary matrix/path storage on the caller's
 * stack. Keep the configurable ceiling small enough for mobile thread stacks.
 */
#if MUNGIL_SCENE3D_MAX_NODES < 1 || MUNGIL_SCENE3D_MAX_NODES > 256
#error "MUNGIL_SCENE3D_MAX_NODES must be between 1 and 256"
#endif

typedef struct MungilScene3DHandle {
    uint32_t slot;
    uint32_t generation;
} MungilScene3DHandle;

typedef struct MungilScene3DNode {
    MungilVec3 local_translation;
    MungilQuat local_rotation;
    MungilVec3 local_scale;
    MungilMat4 world_matrix;
    MungilScene3DHandle parent;
    uint32_t generation;
    uint8_t active;
    uint8_t reserved[3];
} MungilScene3DNode;

/*
 * Fixed-capacity, allocation-free scene hierarchy.
 * Parent handles are generational; no serialized struct layout is implied.
 * A null parent pointer in set_parent() makes the node a root.
 */
typedef struct MungilScene3D {
    MungilScene3DNode nodes[MUNGIL_SCENE3D_MAX_NODES];
    uint32_t active_count;
} MungilScene3D;

void mungil_scene3d_init(MungilScene3D *scene);
MungilStatus mungil_scene3d_create(
    MungilScene3D *scene,
    const MungilVec3 *translation,
    const MungilQuat *rotation,
    const MungilVec3 *scale,
    MungilScene3DHandle *out_handle
);
MungilStatus mungil_scene3d_destroy(MungilScene3D *scene, MungilScene3DHandle handle);
MungilStatus mungil_scene3d_set_parent(
    MungilScene3D *scene,
    MungilScene3DHandle child,
    const MungilScene3DHandle *parent
);
MungilStatus mungil_scene3d_set_local_transform(
    MungilScene3D *scene,
    MungilScene3DHandle handle,
    const MungilVec3 *translation,
    const MungilQuat *rotation,
    const MungilVec3 *scale
);
/* Computes into bounded temporary storage and commits world matrices only on success. */
MungilStatus mungil_scene3d_update_world(MungilScene3D *scene);
MungilStatus mungil_scene3d_read_world(
    const MungilScene3D *scene,
    MungilScene3DHandle handle,
    MungilMat4 *out_world
);

#ifdef __cplusplus
}
#endif
#endif
