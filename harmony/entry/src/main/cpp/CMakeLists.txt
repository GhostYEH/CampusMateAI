cmake_minimum_required(VERSION 3.5)
project(behavior_preprocess)

set(CMAKE_CXX_STANDARD 17)
set(NATIVE_ROOT ${CMAKE_CURRENT_SOURCE_DIR})

# The Rust core is built by scripts/build_behavior_native.py and staged under
# cpp/rust/${OHOS_ARCH}/libbehavior_preprocess.a before this CMake project runs.
add_library(behavior_preprocess SHARED napi_init.cpp)
target_include_directories(behavior_preprocess PRIVATE ${NATIVE_ROOT})
target_link_libraries(behavior_preprocess PUBLIC
    libace_napi.z.so
    ${NATIVE_ROOT}/rust/${OHOS_ARCH}/libbehavior_preprocess.a
)
