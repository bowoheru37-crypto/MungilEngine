# T3D Engine Mobile Installer - Device Compatibility & Optimization Report

### Targeted Specifications:
- **Primary Device**: itel A70 (Unisoc T603 Octa-Core / PowerVR GE8322)
- **Minimum RAM**: 1.0 GB RAM (Recommended: 2GB - 4GB)
- **OS Compatibility**: Android 7.0 (API 24) up to Android 14+ / Android Go Edition
- **Supported ABIs**: `arm64-v8a` (Primary 64-bit), `armeabi-v7a` (32-bit Fallback), `x86_64`

### Applied Low-End Optimizations:
1. **R8 Proguard Aggressive Shrinking**: Minified bytecode, unused resources stripped.
2. **Adaptive Memory Budget**: Auto-scales 3D frame buffer resolution to preserve heap space.
3. **Heap Protection (`largeHeap="true"`)**: Prevents OOM crashes during procedural terrain & particle generation.
4. **Garbage Collection Throttling**: Pre-allocated math matrices & vectors in ECS loops.
5. **Hardware Acceleration**: GPU compositing enabled for Jetpack Compose studio UI.
