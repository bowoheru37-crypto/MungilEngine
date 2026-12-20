#ifndef MUNGIL_ABI_H
#define MUNGIL_ABI_H

#include <stddef.h>
#include <stdint.h>

#if defined(_WIN32) && defined(MUNGIL_ABI_BUILD)
#define MUNGIL_ABI_EXPORT __declspec(dllexport)
#elif defined(_WIN32)
#define MUNGIL_ABI_EXPORT __declspec(dllimport)
#elif defined(__GNUC__) || defined(__clang__)
#define MUNGIL_ABI_EXPORT __attribute__((visibility("default")))
#else
#define MUNGIL_ABI_EXPORT
#endif

#ifdef __cplusplus
extern "C" {
#endif

#define MUNGIL_ABI_VERSION 1u
#define MUNGIL_ABI_MAX_SERIALIZED_BYTES 65536u

typedef struct MungilAbiWorld MungilAbiWorld;
typedef uint32_t MungilAbiEntityHandle;

typedef enum MungilAbiStatus {
  MUNGIL_ABI_OK = 0,
  MUNGIL_ABI_ERR_ARGUMENT = 1,
  MUNGIL_ABI_ERR_RANGE = 2,
  MUNGIL_ABI_ERR_CAPACITY = 3,
  MUNGIL_ABI_ERR_NOT_FOUND = 4,
  MUNGIL_ABI_ERR_FORMAT = 5,
  MUNGIL_ABI_ERR_BUFFER_TOO_SMALL = 6,
  MUNGIL_ABI_ERR_CHECKSUM = 7,
  MUNGIL_ABI_ERR_OUT_OF_MEMORY = 8
} MungilAbiStatus;

typedef struct MungilAbiEntity {
  int32_t x;
  int32_t y;
  int32_t vx;
  int32_t vy;
} MungilAbiEntity;

MUNGIL_ABI_EXPORT uint32_t mungil_abi_version(void);
MUNGIL_ABI_EXPORT uint32_t mungil_abi_max_entities(void);
MUNGIL_ABI_EXPORT uint32_t mungil_abi_max_serialized_bytes(void);

MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_world_create(
  MungilAbiWorld **out_world
);
MUNGIL_ABI_EXPORT void mungil_abi_world_destroy(MungilAbiWorld **world);

MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_entity_spawn(
  MungilAbiWorld *world, int32_t x, int32_t y,
  MungilAbiEntityHandle *out_handle
);
MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_entity_destroy(
  MungilAbiWorld *world, MungilAbiEntityHandle handle
);
MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_entity_set_velocity(
  MungilAbiWorld *world, MungilAbiEntityHandle handle,
  int32_t vx, int32_t vy
);
MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_entity_read(
  const MungilAbiWorld *world, MungilAbiEntityHandle handle,
  MungilAbiEntity *out_entity
);

MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_world_step(
  MungilAbiWorld *world
);
MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_world_get_tick(
  const MungilAbiWorld *world, uint32_t *out_tick
);
MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_world_get_active_count(
  const MungilAbiWorld *world, uint32_t *out_count
);

MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_world_serialized_size(
  size_t *out_size
);
MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_world_serialize(
  const MungilAbiWorld *world, uint8_t *buffer, size_t capacity,
  size_t *out_written
);
MUNGIL_ABI_EXPORT MungilAbiStatus mungil_abi_world_deserialize(
  MungilAbiWorld *world, const uint8_t *buffer, size_t length
);

#ifdef __cplusplus
}
#endif
#endif
