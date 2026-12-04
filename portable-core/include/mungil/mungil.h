#ifndef MUNGIL_CORE_H
#define MUNGIL_CORE_H
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#ifndef MUNGIL_MAX_ENTITIES
#define MUNGIL_MAX_ENTITIES 128u
#endif
#if MUNGIL_MAX_ENTITIES < 1 || MUNGIL_MAX_ENTITIES > 65534
#error "MUNGIL_MAX_ENTITIES must be between 1 and 65534"
#endif
#define MUNGIL_FIXED_ONE ((int32_t)65536)
#define MUNGIL_SAVE_HEADER_SIZE 20u
#define MUNGIL_SAVE_RECORD_SIZE 24u
#define MUNGIL_SAVE_VERSION 2u
typedef uint32_t MungilHandle;
typedef enum MungilStatus {
 MUNGIL_OK = 0, MUNGIL_ERR_ARGUMENT, MUNGIL_ERR_CAPACITY, MUNGIL_ERR_NOT_FOUND,
 MUNGIL_ERR_BUFFER_TOO_SMALL, MUNGIL_ERR_FORMAT, MUNGIL_ERR_CHECKSUM, MUNGIL_ERR_RANGE
} MungilStatus;
typedef enum MungilInputBits {
 MUNGIL_INPUT_UP=1u<<0, MUNGIL_INPUT_DOWN=1u<<1, MUNGIL_INPUT_LEFT=1u<<2,
 MUNGIL_INPUT_RIGHT=1u<<3, MUNGIL_INPUT_A=1u<<4, MUNGIL_INPUT_B=1u<<5,
 MUNGIL_INPUT_START=1u<<6, MUNGIL_INPUT_SELECT=1u<<7
} MungilInputBits;
typedef struct MungilEntity {
 int32_t x,y,vx,vy;
 uint16_t generation;
 uint8_t active,reserved;
} MungilEntity;
typedef struct MungilWorld {
 MungilEntity entities[MUNGIL_MAX_ENTITIES];
 uint32_t tick;
 uint16_t active_count,reserved;
} MungilWorld;
typedef struct MungilEntityView { int32_t x,y,vx,vy; } MungilEntityView;
/* Inclusive bounds; touching edges are not an overlap. Coordinates use engine fixed-point units. */
typedef struct MungilAabb { int32_t min_x,min_y,max_x,max_y; } MungilAabb;
typedef struct MungilFixedLoop {
 uint64_t step_ns, accumulator_ns, previous_ns;
 uint32_t max_steps, dropped_frames;
 uint8_t started;
} MungilFixedLoop;
typedef void (*MungilFixedStepCallback)(void *context);
void mungil_world_init(MungilWorld *world);
MungilStatus mungil_entity_spawn(MungilWorld *world,int32_t x,int32_t y,MungilHandle *out_handle);
MungilStatus mungil_entity_destroy(MungilWorld *world,MungilHandle handle);
MungilStatus mungil_entity_set_velocity(MungilWorld *world,MungilHandle handle,int32_t vx,int32_t vy);
MungilStatus mungil_entity_read(const MungilWorld *world,MungilHandle handle,MungilEntityView *out_view);
/* Fixed-step scheduler; no allocation, sleep, or platform API calls. */
MungilStatus mungil_fixed_loop_init(MungilFixedLoop *loop,uint32_t hz,uint32_t max_steps);
MungilStatus mungil_fixed_loop_reset(MungilFixedLoop *loop);
MungilStatus mungil_fixed_loop_advance(MungilFixedLoop *loop,uint64_t now_ns,MungilFixedStepCallback callback,void *context,uint32_t *out_steps,float *out_alpha);
/* Advances one deterministic world tick; input-to-command mapping belongs to the host layer. */
MungilStatus mungil_world_step(MungilWorld *world);
/* Geometry helpers allocate no memory and leave output structures unchanged on error. */
MungilStatus mungil_aabb_validate(const MungilAabb *bounds);
MungilStatus mungil_aabb_overlaps(const MungilAabb *a,const MungilAabb *b,uint8_t *out_overlap);
MungilStatus mungil_aabb_contains_point(const MungilAabb *bounds,int32_t x,int32_t y,uint8_t *out_contains);
MungilStatus mungil_aabb_translate(const MungilAabb *bounds,int32_t dx,int32_t dy,MungilAabb *out_bounds);
/* Save v2 stores every entity slot and generation, including inactive slots, to prevent stale-handle aliasing after load. */
size_t mungil_save_max_size(void);
MungilStatus mungil_world_serialize(const MungilWorld *world,uint8_t *buffer,size_t capacity,size_t *out_size);
MungilStatus mungil_world_deserialize(MungilWorld *world,const uint8_t *buffer,size_t size);
uint32_t mungil_crc32(const uint8_t *data,size_t size);
/* Decode (run,value) byte pairs without allocation; src/dst must not overlap; validation completes before dst is modified. */
MungilStatus mungil_rle_decode(const uint8_t *src,size_t src_size,uint8_t *dst,size_t dst_offset,size_t dst_capacity,size_t *out_written);
#ifdef __cplusplus
}
#endif
#endif
