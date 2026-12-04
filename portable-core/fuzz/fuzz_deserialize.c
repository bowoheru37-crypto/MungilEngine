#include "mungil/mungil.h"

#include <stdlib.h>
#include <string.h>

static void fuzz_fail(void) {
#if defined(__clang__) || defined(__GNUC__)
    __builtin_trap();
#else
    abort();
#endif
}

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size) {
    MungilWorld world;
    MungilWorld before;
    MungilWorld restored;
    MungilHandle sentinel;
    uint8_t first[MUNGIL_SAVE_HEADER_SIZE + (size_t)MUNGIL_MAX_ENTITIES * MUNGIL_SAVE_RECORD_SIZE];
    uint8_t second[MUNGIL_SAVE_HEADER_SIZE + (size_t)MUNGIL_MAX_ENTITIES * MUNGIL_SAVE_RECORD_SIZE];
    size_t first_size = 0u;
    size_t second_size = 0u;
    MungilStatus status;

    mungil_world_init(&world);
    if (mungil_entity_spawn(&world, 123, -456, &sentinel) != MUNGIL_OK) fuzz_fail();
    if (mungil_entity_set_velocity(&world, sentinel, 7, -9) != MUNGIL_OK) fuzz_fail();
    before = world;

    status = mungil_world_deserialize(&world, data, size);
    if (status != MUNGIL_OK) {
        /* Every rejected buffer must leave the destination world byte-for-byte unchanged. */
        if (memcmp(&world, &before, sizeof(world)) != 0) fuzz_fail();
        return 0;
    }

    if (mungil_world_serialize(&world, first, sizeof(first), &first_size) != MUNGIL_OK) fuzz_fail();
    mungil_world_init(&restored);
    if (mungil_world_deserialize(&restored, first, first_size) != MUNGIL_OK) fuzz_fail();
    if (mungil_world_serialize(&restored, second, sizeof(second), &second_size) != MUNGIL_OK) fuzz_fail();
    if (first_size != second_size || memcmp(first, second, first_size) != 0) fuzz_fail();
    return 0;
}
