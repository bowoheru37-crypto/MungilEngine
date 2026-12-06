#ifndef MUNGIL_MUNGIL_H
#define MUNGIL_MUNGIL_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define MUNGIL_MAX_ENTITIES 256u
#define MUNGIL_SAVE_VERSION 2u
#define MUNGIL_SAVE_HEADER_SIZE 20u
#define MUNGIL_SAVE_RECORD_SIZE 24u

typedef enum MungilStatus {
  MUNGIL_OK = 0,
  MUNGIL_ERR_ARGUMENT = 1,
  MUNGIL_ERR_RANGE = 2,
  MUNGIL_ERR_CAPACITY = 3,
  MUNGIL_ERR_NOT_FOUND = 4,
  MUNGIL_ERR_FORMAT = 5,
  MUNGIL_ERR_BUFFER_TOO_SMALL = 6,
  MUNGIL_ERR_CHECKSUM = 7
} MungilStatus;

typedef uint32_t MungilHandle;

typedef struct MungilEntity {
  int32_t x;
  int32_t y;
  int32_t vx;
  int32_t vy;
  uint16_t generation;
  uint8_t active;
  uint8_t reserved;
} MungilEntity;

typedef struct MungilWorld {
  MungilEntity entities[MUNGIL_MAX_ENTITIES];
  uint32_t active_count;
  uint32_t tick;
  uint32_t reserved;
} MungilWorld;

typedef struct MungilEntityView {
  int32_t x;
  int32_t y;
  int32_t vx;
  int32_t vy;
} MungilEntityView;

typedef struct MungilAabb {
  int32_t min_x;
  int32_t min_y;
  int32_t max_x;
  int32_t max_y;
} MungilAabb;

typedef void (*MungilFixedStepCallback)(void *context);

typedef struct MungilFixedLoop {
  uint64_t step_ns;
  uint64_t accumulator_ns;
  uint64_t previous_ns;
  uint32_t max_steps;
  uint32_t dropped_frames;
  uint8_t started;
  uint8_t reserved[7];
} MungilFixedLoop;

void mungil_world_init(MungilWorld *w);
MungilStatus mungil_entity_spawn(MungilWorld *w, int32_t x, int32_t y, MungilHandle *out);
MungilStatus mungil_entity_destroy(MungilWorld *w, MungilHandle h);
MungilStatus mungil_entity_set_velocity(MungilWorld *w, MungilHandle h, int32_t vx, int32_t vy);
MungilStatus mungil_entity_read(const MungilWorld *w, MungilHandle h, MungilEntityView *out);

MungilStatus mungil_fixed_loop_init(MungilFixedLoop *loop, uint32_t hz, uint32_t max_steps);
MungilStatus mungil_fixed_loop_reset(MungilFixedLoop *loop);
MungilStatus mungil_fixed_loop_advance(
  MungilFixedLoop *loop,
  uint64_t now_ns,
  MungilFixedStepCallback callback,
  void *context,
  uint32_t *out_steps,
  float *out_alpha
);
MungilStatus mungil_world_step(MungilWorld *w);

MungilStatus mungil_aabb_validate(const MungilAabb *b);
MungilStatus mungil_aabb_overlaps(const MungilAabb *a, const MungilAabb *b, uint8_t *out);
MungilStatus mungil_aabb_contains_point(const MungilAabb *b, int32_t x, int32_t y, uint8_t *out);
MungilStatus mungil_aabb_translate(const MungilAabb *b, int32_t dx, int32_t dy, MungilAabb *out);

uint32_t mungil_crc32(const uint8_t *data, size_t n);
MungilStatus mungil_rle_decode(
  const uint8_t *src,
  size_t src_size,
  uint8_t *dst,
  size_t dst_offset,
  size_t dst_capacity,
  size_t *out_written
);
size_t mungil_save_max_size(void);
MungilStatus mungil_world_serialize(const MungilWorld *w, uint8_t *buf, size_t cap, size_t *out_n);
MungilStatus mungil_world_deserialize(MungilWorld *w, const uint8_t *buf, size_t n);

#ifdef __cplusplus
}
#endif
#endif
