#include "mungil/abi.h"
#include "mungil/mungil.h"

#include <stdlib.h>

struct MungilAbiWorld {
  MungilWorld world;
};

static MungilAbiStatus map_status(MungilStatus status) {
  switch (status) {
    case MUNGIL_OK: return MUNGIL_ABI_OK;
    case MUNGIL_ERR_ARGUMENT: return MUNGIL_ABI_ERR_ARGUMENT;
    case MUNGIL_ERR_RANGE: return MUNGIL_ABI_ERR_RANGE;
    case MUNGIL_ERR_CAPACITY: return MUNGIL_ABI_ERR_CAPACITY;
    case MUNGIL_ERR_NOT_FOUND: return MUNGIL_ABI_ERR_NOT_FOUND;
    case MUNGIL_ERR_FORMAT: return MUNGIL_ABI_ERR_FORMAT;
    case MUNGIL_ERR_BUFFER_TOO_SMALL: return MUNGIL_ABI_ERR_BUFFER_TOO_SMALL;
    case MUNGIL_ERR_CHECKSUM: return MUNGIL_ABI_ERR_CHECKSUM;
    default: return MUNGIL_ABI_ERR_FORMAT;
  }
}

uint32_t mungil_abi_version(void) {
  return MUNGIL_ABI_VERSION;
}

uint32_t mungil_abi_max_entities(void) {
  return MUNGIL_MAX_ENTITIES;
}

uint32_t mungil_abi_max_serialized_bytes(void) {
  const size_t size = mungil_save_max_size();
  return size > (size_t)UINT32_MAX ? UINT32_MAX : (uint32_t)size;
}

MungilAbiStatus mungil_abi_world_create(MungilAbiWorld **out_world) {
  MungilAbiWorld *created;
  if (out_world == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  *out_world = NULL;

  created = (MungilAbiWorld *)malloc(sizeof(*created));
  if (created == NULL) return MUNGIL_ABI_ERR_OUT_OF_MEMORY;

  mungil_world_init(&created->world);
  *out_world = created;
  return MUNGIL_ABI_OK;
}

void mungil_abi_world_destroy(MungilAbiWorld **world) {
  if (world == NULL || *world == NULL) return;
  free(*world);
  *world = NULL;
}

MungilAbiStatus mungil_abi_entity_spawn(
  MungilAbiWorld *world, int32_t x, int32_t y,
  MungilAbiEntityHandle *out_handle
) {
  if (world == NULL || out_handle == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  *out_handle = 0u;
  return map_status(mungil_entity_spawn(&world->world, x, y, out_handle));
}

MungilAbiStatus mungil_abi_entity_destroy(
  MungilAbiWorld *world, MungilAbiEntityHandle handle
) {
  if (world == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  return map_status(mungil_entity_destroy(&world->world, handle));
}

MungilAbiStatus mungil_abi_entity_set_velocity(
  MungilAbiWorld *world, MungilAbiEntityHandle handle,
  int32_t vx, int32_t vy
) {
  if (world == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  return map_status(mungil_entity_set_velocity(&world->world, handle, vx, vy));
}

MungilAbiStatus mungil_abi_entity_read(
  const MungilAbiWorld *world, MungilAbiEntityHandle handle,
  MungilAbiEntity *out_entity
) {
  MungilEntityView view;
  MungilStatus status;

  if (world == NULL || out_entity == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  status = mungil_entity_read(&world->world, handle, &view);
  if (status != MUNGIL_OK) return map_status(status);

  out_entity->x = view.x;
  out_entity->y = view.y;
  out_entity->vx = view.vx;
  out_entity->vy = view.vy;
  return MUNGIL_ABI_OK;
}

MungilAbiStatus mungil_abi_world_step(MungilAbiWorld *world) {
  if (world == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  return map_status(mungil_world_step(&world->world));
}

MungilAbiStatus mungil_abi_world_get_tick(
  const MungilAbiWorld *world, uint32_t *out_tick
) {
  if (world == NULL || out_tick == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  *out_tick = world->world.tick;
  return MUNGIL_ABI_OK;
}

MungilAbiStatus mungil_abi_world_get_active_count(
  const MungilAbiWorld *world, uint32_t *out_count
) {
  if (world == NULL || out_count == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  *out_count = world->world.active_count;
  return MUNGIL_ABI_OK;
}

MungilAbiStatus mungil_abi_world_serialized_size(size_t *out_size) {
  const size_t size = mungil_save_max_size();
  if (out_size == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  *out_size = 0u;
  if (size > (size_t)MUNGIL_ABI_MAX_SERIALIZED_BYTES) {
    return MUNGIL_ABI_ERR_RANGE;
  }
  *out_size = size;
  return MUNGIL_ABI_OK;
}

MungilAbiStatus mungil_abi_world_serialize(
  const MungilAbiWorld *world, uint8_t *buffer, size_t capacity,
  size_t *out_written
) {
  const size_t required = mungil_save_max_size();
  if (out_written == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  *out_written = 0u;
  if (world == NULL || buffer == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  if (required > (size_t)MUNGIL_ABI_MAX_SERIALIZED_BYTES) {
    return MUNGIL_ABI_ERR_RANGE;
  }
  if (capacity < required) return MUNGIL_ABI_ERR_BUFFER_TOO_SMALL;
  return map_status(mungil_world_serialize(
    &world->world, buffer, capacity, out_written
  ));
}

MungilAbiStatus mungil_abi_world_deserialize(
  MungilAbiWorld *world, const uint8_t *buffer, size_t length
) {
  if (world == NULL || buffer == NULL) return MUNGIL_ABI_ERR_ARGUMENT;
  if (length > (size_t)MUNGIL_ABI_MAX_SERIALIZED_BYTES) {
    return MUNGIL_ABI_ERR_RANGE;
  }
  return map_status(mungil_world_deserialize(&world->world, buffer, length));
}
