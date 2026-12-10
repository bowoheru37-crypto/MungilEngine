cmake_minimum_required(VERSION 3.16)
project(mungil_portable_core C)
option(MUNGIL_ENABLE_SANITIZERS "Enable address and undefined behavior sanitizers" OFF)
option(MUNGIL_BUILD_TESTS "Build host regression tests" ON)
add_library(mungil_core STATIC src/mungil.c src/math3d.c src/geometry2d.c src/scene3d.c src/linear_algebra.c src/numerics.c src/ode_rk4.c src/number_theory.c src/world_scale.c)
target_include_directories(mungil_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
target_compile_features(mungil_core PUBLIC c_std_99)
if(MSVC)
 target_compile_options(mungil_core PRIVATE /W4)
else()
 target_compile_options(mungil_core PRIVATE -Wall -Wextra -Wpedantic -Wconversion -Wshadow)
endif()
if(UNIX)
 target_link_libraries(mungil_core PUBLIC m)
endif()
if(MUNGIL_BUILD_TESTS)
 enable_testing()
 add_executable(mungil_core_tests tests/test_mungil.c)
 target_link_libraries(mungil_core_tests PRIVATE mungil_core)
 if(NOT MSVC)
  target_compile_options(mungil_core_tests PRIVATE -Wall -Wextra -Wpedantic)
 endif()
 add_test(NAME mungil_core_tests COMMAND mungil_core_tests)
 add_executable(mungil_linear_algebra_tests tests/test_linear_algebra.c)
 target_link_libraries(mungil_linear_algebra_tests PRIVATE mungil_core)
 if(NOT MSVC)
  target_compile_options(mungil_linear_algebra_tests PRIVATE -Wall -Wextra -Wpedantic -Wconversion -Wshadow)
 endif()
 add_test(NAME mungil_linear_algebra_tests COMMAND mungil_linear_algebra_tests)
 add_executable(mungil_numerics_tests tests/test_numerics.c)
 target_link_libraries(mungil_numerics_tests PRIVATE mungil_core)
 if(NOT MSVC)
  target_compile_options(mungil_numerics_tests PRIVATE -Wall -Wextra -Wpedantic -Wconversion -Wshadow)
 endif()
 add_test(NAME mungil_numerics_tests COMMAND mungil_numerics_tests)
 add_executable(mungil_number_theory_tests tests/test_number_theory.c)
 target_link_libraries(mungil_number_theory_tests PRIVATE mungil_core)
 if(NOT MSVC)
  target_compile_options(mungil_number_theory_tests PRIVATE -Wall -Wextra -Wpedantic -Wconversion -Wshadow)
 endif()
 add_test(NAME mungil_number_theory_tests COMMAND mungil_number_theory_tests)
endif()
if(MUNGIL_ENABLE_SANITIZERS AND NOT MSVC)
 target_compile_options(mungil_core PRIVATE -fsanitize=address,undefined -fno-omit-frame-pointer)
 target_link_options(mungil_core PRIVATE -fsanitize=address,undefined)
 if(MUNGIL_BUILD_TESTS)
  target_compile_options(mungil_core_tests PRIVATE -fsanitize=address,undefined -fno-omit-frame-pointer)
  target_link_options(mungil_core_tests PRIVATE -fsanitize=address,undefined)
  target_compile_options(mungil_linear_algebra_tests PRIVATE -fsanitize=address,undefined -fno-omit-frame-pointer)
  target_link_options(mungil_linear_algebra_tests PRIVATE -fsanitize=address,undefined)
  target_compile_options(mungil_numerics_tests PRIVATE -fsanitize=address,undefined -fno-omit-frame-pointer)
  target_link_options(mungil_numerics_tests PRIVATE -fsanitize=address,undefined)
  target_compile_options(mungil_number_theory_tests PRIVATE -fsanitize=address,undefined -fno-omit-frame-pointer)
  target_link_options(mungil_number_theory_tests PRIVATE -fsanitize=address,undefined)
 endif()
endif()

option(MUNGIL_BUILD_BENCHMARKS "Build research-only broad-phase benchmarks" OFF)
if(MUNGIL_BUILD_BENCHMARKS)
 add_executable(mungil_broadphase_benchmark benchmarks/broadphase_benchmark.c)
 if(NOT MSVC)
  target_compile_options(mungil_broadphase_benchmark PRIVATE -Wall -Wextra -Wpedantic -Wconversion -Wshadow)
  if(MUNGIL_ENABLE_SANITIZERS)
   target_compile_options(mungil_broadphase_benchmark PRIVATE -fsanitize=address,undefined -fno-omit-frame-pointer)
   target_link_options(mungil_broadphase_benchmark PRIVATE -fsanitize=address,undefined)
  endif()
 endif()
endif()

option(MUNGIL_BUILD_WASM "Build the portable core as a browser-loadable WASM module" OFF)
if(MUNGIL_BUILD_WASM)
 if(NOT EMSCRIPTEN)
  message(FATAL_ERROR "MUNGIL_BUILD_WASM requires the Emscripten CMake toolchain")
 endif()
 add_executable(mungil_core_wasm src/mungil.c src/math3d.c src/geometry2d.c src/scene3d.c src/linear_algebra.c src/numerics.c src/ode_rk4.c src/number_theory.c src/world_scale.c src/wasm_bridge.c)
 target_include_directories(mungil_core_wasm PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/include)
 target_compile_features(mungil_core_wasm PRIVATE c_std_99)
 target_compile_options(mungil_core_wasm PRIVATE -O3 -flto -Wall -Wextra -Wpedantic -Wconversion -Wshadow)
 set_target_properties(mungil_core_wasm PROPERTIES
  OUTPUT_NAME "mungil-core"
  SUFFIX ".mjs"
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/wasm"
 )
 target_link_options(mungil_core_wasm PRIVATE
  "-O3"
  "-flto"
  "--no-entry"
  "-sMODULARIZE=1"
  "-sEXPORT_ES6=1"
  "-sEXPORTED_RUNTIME_METHODS=['HEAPU8','HEAPF32','HEAPU32']"
  "-sEXPORT_NAME=createMungilModule"
  "-sENVIRONMENT=web,worker,node"
  "-sFILESYSTEM=0"
  "-sALLOW_MEMORY_GROWTH=0"
  "-sABORTING_MALLOC=0"
  "-sINITIAL_MEMORY=16777216"
  "-sSTACK_SIZE=1048576"
  "-sMALLOC=emmalloc"
  "-sEXPORTED_FUNCTIONS=['_malloc','_free','_mungil_wasm_abi_version','_mungil_wasm_save_max_size','_mungil_wasm_world_create','_mungil_wasm_world_destroy','_mungil_wasm_world_spawn','_mungil_wasm_world_destroy_entity','_mungil_wasm_world_set_velocity','_mungil_wasm_world_step','_mungil_wasm_world_read','_mungil_wasm_world_serialize','_mungil_wasm_world_deserialize','_mungil_wasm_crc32','_mungil_wasm_rle_decode','_mungil_wasm_vec2_add','_mungil_wasm_segment2_intersect','_mungil_wasm_polygon2_contains_point','_mungil_wasm_ray3_intersect_aabb','_mungil_wasm_frustum3_intersects_aabb','_mungil_wasm_scene3d_create','_mungil_wasm_scene3d_destroy','_mungil_wasm_scene3d_spawn','_mungil_wasm_scene3d_destroy_node','_mungil_wasm_scene3d_set_parent','_mungil_wasm_scene3d_update_world','_mungil_wasm_scene3d_read_world','_mungil_wasm_world_position_from_meters','_mungil_wasm_world_position_translate','_mungil_wasm_world_position_relative']"
 )
endif()

option(MUNGIL_BUILD_FUZZERS "Build Clang libFuzzer parser targets" OFF)
if(MUNGIL_BUILD_FUZZERS)
 if(NOT CMAKE_C_COMPILER_ID MATCHES "Clang")
  message(FATAL_ERROR "MUNGIL_BUILD_FUZZERS requires Clang with libFuzzer support")
 endif()
 foreach(fuzz_target IN ITEMS mungil_fuzz_deserialize mungil_fuzz_rle)
  if(fuzz_target STREQUAL "mungil_fuzz_deserialize")
   set(fuzz_source fuzz/fuzz_deserialize.c)
  else()
   set(fuzz_source fuzz/fuzz_rle.c)
  endif()
  add_executable(${fuzz_target} ${fuzz_source} src/mungil.c)
  target_include_directories(${fuzz_target} PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/include)
  target_compile_features(${fuzz_target} PRIVATE c_std_99)
  target_compile_options(${fuzz_target} PRIVATE
   -O1 -g -Wall -Wextra -Wpedantic -Wconversion -Wshadow
   -fsanitize=fuzzer,address,undefined -fno-omit-frame-pointer
  )
  target_link_options(${fuzz_target} PRIVATE
   -fsanitize=fuzzer,address,undefined -fno-omit-frame-pointer
  )
 endforeach()
endif()
