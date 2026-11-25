#ifndef CAMPUSMATE_BEHAVIOR_CORE_H
#define CAMPUSMATE_BEHAVIOR_CORE_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// One call per frame: the N-API shim hands over the typed array and receives
// the complete 3x224x224 Float32 tensor. Returns 1 on success, 0 on invalid input.
int32_t behavior_to_nchw(const uint8_t *pixels, uintptr_t pixel_len, int32_t width, int32_t height,
                         double left, double top, double right, double bottom, float *output);
int32_t behavior_to_chw(const uint8_t *pixels, uintptr_t pixel_len, int32_t width, int32_t height,
                        float *output);

#ifdef __cplusplus
}
#endif

#endif
