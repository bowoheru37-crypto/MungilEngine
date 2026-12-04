#include "mungil/mungil.h"

#include <stdlib.h>
#include <string.h>

#define FUZZ_RLE_CAPACITY 4096u

static void fuzz_fail(void) {
#if defined(__clang__) || defined(__GNUC__)
    __builtin_trap();
#else
    abort();
#endif
}

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size) {
    uint8_t output[FUZZ_RLE_CAPACITY];
    uint8_t before[FUZZ_RLE_CAPACITY];
    size_t offset = size ? (size_t)(data[0] % 32u) : 0u;
    size_t written = 99u;
    size_t i, cursor;
    MungilStatus status;

    memset(output, 0xa5, sizeof(output));
    memcpy(before, output, sizeof(output));
    status = mungil_rle_decode(data, size, output, offset, sizeof(output), &written);
    if (status != MUNGIL_OK) {
        if (written != 0u || memcmp(output, before, sizeof(output)) != 0) fuzz_fail();
        return 0;
    }

    if (written > sizeof(output) - offset) fuzz_fail();
    cursor = offset;
    for (i = 0u; i < size; i += 2u) {
        size_t run = (size_t)data[i];
        size_t j;
        for (j = 0u; j < run; ++j) {
            if (output[cursor++] != data[i + 1u]) fuzz_fail();
        }
    }
    if (cursor - offset != written) fuzz_fail();
    return 0;
}
