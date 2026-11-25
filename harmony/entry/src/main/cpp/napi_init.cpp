#include "behavior_core.h"

#include <napi/native_api.h>

namespace {
constexpr int32_t TENSOR_ELEMENTS = 3 * 224 * 224;

bool ReadDouble(napi_env env, napi_value value, double *out) {
    return napi_get_value_double(env, value, out) == napi_ok;
}

// The ArkTS frame carries Uint8Array pixels. Reject anything else instead of
// guessing at an ArrayBuffer's byte layout.
bool ReadPixels(napi_env env, napi_value value, uint8_t **data, uintptr_t *length) {
    napi_typedarray_type type;
    size_t element_count = 0;
    void *raw = nullptr;
    napi_value buffer = nullptr;
    size_t offset = 0;
    if (napi_get_typedarray_info(env, value, &type, &element_count, &raw, &buffer, &offset) != napi_ok) {
        return false;
    }
    if (type != napi_uint8_array && type != napi_uint8_clamped_array) {
        return false;
    }
    *data = static_cast<uint8_t *>(raw);
    *length = static_cast<uintptr_t>(element_count);
    return true;
}

napi_value Invalid(napi_env env) {
    napi_value undefined = nullptr;
    napi_get_undefined(env, &undefined);
    return undefined;
}

napi_value AllocateTensor(napi_env env) {
    void *data = nullptr;
    napi_value buffer = nullptr;
    if (napi_create_arraybuffer(env, TENSOR_ELEMENTS * sizeof(float), &data, &buffer) != napi_ok) {
        return nullptr;
    }
    napi_value tensor = nullptr;
    if (napi_create_typedarray(env, napi_float32_array, TENSOR_ELEMENTS, buffer, 0, &tensor) != napi_ok) {
        return nullptr;
    }
    return tensor;
}

napi_value ToNchw(napi_env env, napi_callback_info info) {
    size_t argc = 7;
    napi_value args[7] = {nullptr};
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 7) {
        return Invalid(env);
    }
    uint8_t *pixels = nullptr;
    uintptr_t pixel_length = 0;
    double width = 0;
    double height = 0;
    double left = 0;
    double top = 0;
    double right = 0;
    double bottom = 0;
    if (!ReadPixels(env, args[0], &pixels, &pixel_length) ||
        !ReadDouble(env, args[1], &width) || !ReadDouble(env, args[2], &height) ||
        !ReadDouble(env, args[3], &left) || !ReadDouble(env, args[4], &top) ||
        !ReadDouble(env, args[5], &right) || !ReadDouble(env, args[6], &bottom)) {
        return Invalid(env);
    }
    napi_value tensor = AllocateTensor(env);
    if (tensor == nullptr) {
        return Invalid(env);
    }
    void *output = nullptr;
    napi_value buffer = nullptr;
    size_t offset = 0;
    napi_typedarray_type type;
    size_t element_count = 0;
    if (napi_get_typedarray_info(env, tensor, &type, &element_count, &output, &buffer, &offset) != napi_ok) {
        return Invalid(env);
    }
    if (behavior_to_nchw(pixels, pixel_length, static_cast<int32_t>(width), static_cast<int32_t>(height),
                         left, top, right, bottom, static_cast<float *>(output)) != 1) {
        return Invalid(env);
    }
    return tensor;
}

napi_value ToChw(napi_env env, napi_callback_info info) {
    size_t argc = 3;
    napi_value args[3] = {nullptr};
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 3) {
        return Invalid(env);
    }
    uint8_t *pixels = nullptr;
    uintptr_t pixel_length = 0;
    double width = 0;
    double height = 0;
    if (!ReadPixels(env, args[0], &pixels, &pixel_length) ||
        !ReadDouble(env, args[1], &width) || !ReadDouble(env, args[2], &height)) {
        return Invalid(env);
    }
    napi_value tensor = AllocateTensor(env);
    if (tensor == nullptr) {
        return Invalid(env);
    }
    void *output = nullptr;
    napi_value buffer = nullptr;
    size_t offset = 0;
    napi_typedarray_type type;
    size_t element_count = 0;
    if (napi_get_typedarray_info(env, tensor, &type, &element_count, &output, &buffer, &offset) != napi_ok) {
        return Invalid(env);
    }
    if (behavior_to_chw(pixels, pixel_length, static_cast<int32_t>(width), static_cast<int32_t>(height),
                        static_cast<float *>(output)) != 1) {
        return Invalid(env);
    }
    return tensor;
}

napi_value Init(napi_env env, napi_value exports) {
    napi_property_descriptor descriptors[] = {
        {"toNchw", nullptr, ToNchw, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"toChw", nullptr, ToChw, nullptr, nullptr, nullptr, napi_default, nullptr},
    };
    napi_define_properties(env, exports, sizeof(descriptors) / sizeof(descriptors[0]), descriptors);
    return exports;
}
}  // namespace

static napi_module behaviorModule = {
    .nm_version = 1,
    .nm_flags = 0,
    .nm_filename = nullptr,
    .nm_register_func = Init,
    .nm_modname = "behavior_preprocess",
    .nm_priv = nullptr,
    .reserved = {nullptr},
};

extern "C" __attribute__((constructor)) void RegisterBehaviorPreprocessModule() {
    napi_module_register(&behaviorModule);
}
