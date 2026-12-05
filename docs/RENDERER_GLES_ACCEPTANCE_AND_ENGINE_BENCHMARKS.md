# MUNGIL GLES Renderer — Acceptance Matrix and Engine Benchmark Baseline

Date: 2026-12-05  
Scope: RUN88–RUN93, Android GLES3 gameplay renderer  
Status: engineering targets and test protocol; **not a claim of measured parity with Unity or Godot**.

## 1. Reference engines and design implications

| Area | Unity URP (mobile) | Godot renderers | MUNGIL target |
|---|---|---|---|
| Renderer tiers | URP exposes configurable render features and render scale; mobile cost depends on enabled passes, textures, lights and draw calls. | Compatibility targets broad/older hardware; Mobile targets newer mobile GPUs; Forward+ targets higher-end devices. | GLES3 baseline with explicit low-end quality tier; optional features must be capability-gated. |
| CPU submission | SRP Batcher and draw-call optimization reduce CPU setup/submission overhead. | Renderer choice balances base cost and feature set; compatibility is suitable for older hardware and 2D/light 3D. | Bounded command queue, stable material/mesh handles, adjacent batching, target <35 draw calls in the reference scene. |
| GPU bandwidth | URP guidance emphasizes reducing render-texture copies, HDR/depth buffers and render scale when unnecessary. | Godot mobile defaults reduce expensive effects; mobile tile GPUs require careful use of framebuffer copies and post-processing. | No mandatory HDR/post-process path on Tier 1; RGBA8 baseline, capped texture memory, no unnecessary intermediate targets. |
| Recovery | Platform graphics resources are tied to graphics context/device lifecycle. | Renderer backends own device-specific resource lifetimes. | Recreate every GPU object from retained CPU-side descriptors after EGL context recreation; never reuse stale GL names. |
| Profiling | Unity recommends CPU/GPU profiling and inspecting draw calls, overdraw, shader cost and memory. | Godot recommends testing target platforms early and optimizing expensive lighting/shadows/transparency. | Record CPU/GPU frame time, p50/p95, draw calls, texture bytes, Java/native heap, thermal state and fallback count. |

Official references:
- Unity URP performance: https://docs.unity.com/en-us/engine/6000.3/manual/analysis/graphics-performance-profiling/in-urp/understand-performance/understand-performance
- Unity URP configuration: https://docs.unity.com/en-us/engine/6000.7/manual/render-pipelines/universal-render-pipeline/introduction/configure-for-better-performance
- Unity profiling practices: https://unity.com/how-to/best-practices-for-profiling-game-performance
- Godot renderer selection: https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html
- Godot mobile rendering limitations: https://docs.godotengine.org/en/3.6/tutorials/platform/mobile_rendering_limitations.html
- Android GLSurfaceView context recreation: https://developer.android.com/reference/android/opengl/GLSurfaceView.Renderer

**Comparison rule:** do not compare MUNGIL FPS against a Unity/Godot headline number from a different scene, device, resolution, quality preset or engine version. A valid performance comparison requires the same physical device, scene complexity, output resolution, thermal starting condition and capture duration. Until those captures exist, the table above is an architectural comparison, not a benchmark victory claim.

## 2. MUNGIL low-end target profile

| Metric | Tier 1 target | Measurement / failure rule |
|---|---:|---|
| Frame rate | 30 FPS sustained | 33.33 ms frame budget; report p50 and p95, not only average FPS. |
| CPU frame work | <20 ms | Measure simulation + snapshot publication + render submission separately. |
| GPU frame work | <14 ms | Use supported GPU timing/capture; do not infer GPU time from CPU wall clock. |
| Draw calls | <35 per frame | Count actual GLES draw submissions after batching. |
| Memory | <300 MB process target | Record Java heap, native heap and graphics/texture estimates separately. |
| Snapshot entities | bounded, default 128; hard maximum 1,024 | Overflow must be visible and deterministic; never publish a partial/corrupt frame. |
| Worker threads | 1–4 | No unbounded queues or thread creation in the frame loop. |
| Rendering allocations | zero recurring allocations in steady-state GL frame path | Verify with allocation profiling after warm-up. |
| Fallback | Canvas remains playable | GLES creation/draw failure must not remove HUD, input or gameplay. |
| Recovery | context recreation restores valid scene | No stale handles, black frame lockup, crash or ANR after pause/resume. |

The CPU and GPU limits are independent ceilings, not additive budgets. The end-to-end frame must still meet the 33.33 ms 30-FPS deadline.

## 3. Mandatory scene suite

Run every case on the same device/resolution and record build SHA, renderer mode, device/GPU/driver, Android version, screen resolution, thermal state and test duration.

1. **S0 — Empty scene:** clear, surface resize, pause/resume and EGL recreation.
2. **S1 — Representative gameplay:** ground, platforms, gate, player, enemies, pickups, switches, projectiles and HUD.
3. **S2 — Entity pressure:** 128, 256 and 512 visible entities; validate bounded overflow policy and draw-call count.
4. **S3 — Texture pressure:** atlas/mipmap upload, sampler reuse, memory ceiling and repeated release/recreate.
5. **S4 — Lifecycle stress:** 100 pause/resume cycles, background/foreground, resize/rotation where supported, context recreation.
6. **S5 — Failure injection:** shader compile failure, mesh upload failure, invalid snapshot, context loss and unsupported GLES capability; Canvas fallback must remain playable.
7. **S6 — Thermal soak:** minimum 30 minutes on target low-end device; record FPS p95, temperature/thermal status, memory growth and fallback count.

## 4. Merge acceptance gates

- [ ] Exact PR head passes Android JVM tests, Debug APK, optimized Release APK and AAB.
- [ ] Android instrumentation tests execute on an emulator/device with GLES3 support.
- [ ] No unhandled exception from GLSurfaceView callbacks; failure switches to Canvas.
- [ ] EGL context loss/recreation rebuilds shader, buffers, textures, materials and scene handles.
- [ ] Gameplay parity checklist passes for HUD, joystick, overlays, camera, world geometry, weather/effects, style overrides and physics-debug mode, or explicitly documented unsupported features are gated to Canvas.
- [ ] Snapshot overflow is deterministic and observable; no stale-frame freeze.
- [ ] 30-FPS low-end profile and resource limits are measured on the actual target device.
- [ ] 30-minute thermal soak and repeated lifecycle stress pass.
- [ ] CI artifacts and benchmark CSV/logs are attached to the PR; reviewer findings resolved.
- [ ] Branch is current with main; merge commit receives post-merge CI.

## 5. Current evidence boundary

The PR has a GLES3 backend and a snapshot-driven gameplay surface. A Canvas fallback is now wired for exceptions raised by GLES driver callbacks. This does **not** yet prove EGL context creation failure is always observable, visual parity, physical-device recovery, thermal stability, GPU timing or the targets above. Android CI and instrumentation results must be attached to the exact final head before the PR is marked ready or merged.
