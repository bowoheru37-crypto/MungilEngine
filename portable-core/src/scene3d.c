#include "mungil/scene3d.h"
#include <string.h>

static int is_root_parent(MungilScene3DHandle parent) {
    return parent.slot == UINT32_MAX && parent.generation == 0u;
}

static int handles_equal(MungilScene3DHandle a, MungilScene3DHandle b) {
    return a.slot == b.slot && a.generation == b.generation;
}

static MungilScene3DHandle root_handle(void) {
    MungilScene3DHandle handle;
    handle.slot = UINT32_MAX;
    handle.generation = 0u;
    return handle;
}

static MungilScene3DNode *resolve_node(MungilScene3D *scene, MungilScene3DHandle handle) {
    MungilScene3DNode *node;
    if (!scene || handle.slot >= MUNGIL_SCENE3D_MAX_NODES || handle.generation == 0u) return NULL;
    node = &scene->nodes[handle.slot];
    if (!node->active || node->generation != handle.generation) return NULL;
    return node;
}

static const MungilScene3DNode *resolve_node_const(
    const MungilScene3D *scene,
    MungilScene3DHandle handle
) {
    const MungilScene3DNode *node;
    if (!scene || handle.slot >= MUNGIL_SCENE3D_MAX_NODES || handle.generation == 0u) return NULL;
    node = &scene->nodes[handle.slot];
    if (!node->active || node->generation != handle.generation) return NULL;
    return node;
}

static uint32_t next_generation(uint32_t current) {
    return current == UINT32_MAX ? 1u : current + 1u;
}

void mungil_scene3d_init(MungilScene3D *scene) {
    uint32_t i;
    if (!scene) return;
    memset(scene, 0, sizeof(*scene));
    for (i = 0u; i < MUNGIL_SCENE3D_MAX_NODES; ++i) {
        scene->nodes[i].generation = 1u;
        scene->nodes[i].parent = root_handle();
    }
}

MungilStatus mungil_scene3d_create(
    MungilScene3D *scene,
    const MungilVec3 *translation,
    const MungilQuat *rotation,
    const MungilVec3 *scale,
    MungilScene3DHandle *out_handle
) {
    MungilMat4 local;
    MungilStatus status;
    uint32_t i;
    MungilScene3DNode *node;

    if (!scene || !translation || !rotation || !scale || !out_handle) return MUNGIL_ERR_ARGUMENT;
    status = mungil_mat4_from_transform(translation, rotation, scale, &local);
    if (status != MUNGIL_OK) return status;

    for (i = 0u; i < MUNGIL_SCENE3D_MAX_NODES; ++i) {
        node = &scene->nodes[i];
        if (node->active) continue;
        node->local_translation = *translation;
        node->local_rotation = *rotation;
        node->local_scale = *scale;
        node->world_matrix = local;
        node->parent = root_handle();
        node->active = 1u;
        node->reserved[0] = node->reserved[1] = node->reserved[2] = 0u;
        ++scene->active_count;
        out_handle->slot = i;
        out_handle->generation = node->generation;
        return MUNGIL_OK;
    }
    return MUNGIL_ERR_CAPACITY;
}

MungilStatus mungil_scene3d_destroy(MungilScene3D *scene, MungilScene3DHandle handle) {
    MungilScene3DNode *node;
    uint32_t i;
    if (!scene) return MUNGIL_ERR_ARGUMENT;
    node = resolve_node(scene, handle);
    if (!node) return MUNGIL_ERR_NOT_FOUND;

    /* Never leave children with dangling parent handles. Caller must detach/reparent first. */
    for (i = 0u; i < MUNGIL_SCENE3D_MAX_NODES; ++i) {
        const MungilScene3DNode *candidate = &scene->nodes[i];
        if (candidate->active && handles_equal(candidate->parent, handle)) return MUNGIL_ERR_RANGE;
    }

    node->active = 0u;
    node->parent = root_handle();
    node->generation = next_generation(node->generation);
    node->reserved[0] = node->reserved[1] = node->reserved[2] = 0u;
    if (scene->active_count > 0u) --scene->active_count;
    return MUNGIL_OK;
}

MungilStatus mungil_scene3d_set_parent(
    MungilScene3D *scene,
    MungilScene3DHandle child,
    const MungilScene3DHandle *parent
) {
    MungilScene3DNode *child_node;
    MungilScene3DHandle cursor;
    uint32_t depth;

    if (!scene) return MUNGIL_ERR_ARGUMENT;
    child_node = resolve_node(scene, child);
    if (!child_node) return MUNGIL_ERR_NOT_FOUND;
    if (!parent) {
        child_node->parent = root_handle();
        return MUNGIL_OK;
    }
    if (!resolve_node(scene, *parent)) return MUNGIL_ERR_NOT_FOUND;
    if (handles_equal(child, *parent)) return MUNGIL_ERR_RANGE;

    cursor = *parent;
    for (depth = 0u; depth < MUNGIL_SCENE3D_MAX_NODES; ++depth) {
        const MungilScene3DNode *ancestor;
        if (handles_equal(cursor, child)) return MUNGIL_ERR_RANGE;
        ancestor = resolve_node_const(scene, cursor);
        if (!ancestor) return MUNGIL_ERR_NOT_FOUND;
        if (is_root_parent(ancestor->parent)) break;
        cursor = ancestor->parent;
    }
    if (depth == MUNGIL_SCENE3D_MAX_NODES) return MUNGIL_ERR_RANGE;

    child_node->parent = *parent;
    return MUNGIL_OK;
}

MungilStatus mungil_scene3d_set_local_transform(
    MungilScene3D *scene,
    MungilScene3DHandle handle,
    const MungilVec3 *translation,
    const MungilQuat *rotation,
    const MungilVec3 *scale
) {
    MungilMat4 validated_local;
    MungilScene3DNode *node;
    MungilStatus status;

    if (!scene || !translation || !rotation || !scale) return MUNGIL_ERR_ARGUMENT;
    node = resolve_node(scene, handle);
    if (!node) return MUNGIL_ERR_NOT_FOUND;
    status = mungil_mat4_from_transform(translation, rotation, scale, &validated_local);
    if (status != MUNGIL_OK) return status;

    node->local_translation = *translation;
    node->local_rotation = *rotation;
    node->local_scale = *scale;
    return MUNGIL_OK;
}

MungilStatus mungil_scene3d_update_world(MungilScene3D *scene) {
    MungilMat4 computed[MUNGIL_SCENE3D_MAX_NODES];
    uint8_t resolved[MUNGIL_SCENE3D_MAX_NODES];
    uint32_t start, i;

    if (!scene) return MUNGIL_ERR_ARGUMENT;
    memset(resolved, 0, sizeof(resolved));

    /*
     * Resolve each parent chain iteratively (no recursion). Results stay in temporary
     * storage until every active node succeeds, so a corrupt hierarchy cannot partially
     * overwrite previously published world transforms.
     */
    for (start = 0u; start < MUNGIL_SCENE3D_MAX_NODES; ++start) {
        uint32_t path[MUNGIL_SCENE3D_MAX_NODES];
        uint32_t path_count = 0u;
        uint32_t cursor = start;

        if (!scene->nodes[start].active || resolved[start]) continue;
        while (!resolved[cursor]) {
            const MungilScene3DNode *node;
            if (path_count >= MUNGIL_SCENE3D_MAX_NODES) return MUNGIL_ERR_RANGE;
            path[path_count++] = cursor;
            node = &scene->nodes[cursor];
            if (!node->active) return MUNGIL_ERR_NOT_FOUND;
            if (is_root_parent(node->parent)) break;
            {
                uint32_t parent_slot = node->parent.slot;
                node = resolve_node_const(scene, node->parent);
                if (!node) return MUNGIL_ERR_NOT_FOUND;
                cursor = parent_slot;
            }
        }

        while (path_count > 0u) {
            MungilMat4 local, world;
            MungilScene3DNode *node;
            uint32_t slot = path[--path_count];
            MungilStatus status;
            node = &scene->nodes[slot];

            status = mungil_mat4_from_transform(
                &node->local_translation, &node->local_rotation, &node->local_scale, &local
            );
            if (status != MUNGIL_OK) return status;

            if (is_root_parent(node->parent)) {
                world = local;
            } else {
                const MungilScene3DNode *parent = resolve_node_const(scene, node->parent);
                if (!parent || !resolved[node->parent.slot]) return MUNGIL_ERR_RANGE;
                status = mungil_mat4_multiply(&computed[node->parent.slot], &local, &world);
                if (status != MUNGIL_OK) return status;
            }
            computed[slot] = world;
            resolved[slot] = 1u;
        }
    }

    for (i = 0u; i < MUNGIL_SCENE3D_MAX_NODES; ++i) {
        if (scene->nodes[i].active) {
            if (!resolved[i]) return MUNGIL_ERR_RANGE;
        }
    }
    for (i = 0u; i < MUNGIL_SCENE3D_MAX_NODES; ++i) {
        if (scene->nodes[i].active) scene->nodes[i].world_matrix = computed[i];
    }
    return MUNGIL_OK;
}

MungilStatus mungil_scene3d_read_world(
    const MungilScene3D *scene,
    MungilScene3DHandle handle,
    MungilMat4 *out_world
) {
    const MungilScene3DNode *node;
    if (!scene || !out_world) return MUNGIL_ERR_ARGUMENT;
    node = resolve_node_const(scene, handle);
    if (!node) return MUNGIL_ERR_NOT_FOUND;
    *out_world = node->world_matrix;
    return MUNGIL_OK;
}
