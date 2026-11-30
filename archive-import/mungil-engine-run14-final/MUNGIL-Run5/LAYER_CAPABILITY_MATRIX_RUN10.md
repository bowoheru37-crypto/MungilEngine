# MUNGIL — 12-Layer / 54-Slot Capability Matrix (Run 10)

Legend: **Implemented** = code exists and has targeted tests; **Partial** = limited foundation only; **Planned** = no production implementation; **Not suitable as Tier 0 default** = optional high-end/server workload.

The supplied original table enumerates layers 0–10 and 51 systems. The proposed Layer 11 from Run 9 adds three distribution slots, producing 12 layers / 54 roadmap slots. This is a roadmap count, not a claim that all systems are complete.

| Layer | System slots | Run 10 status |
|---|---:|---|
| 0 Foundation | 5 | Partial: fixed-step clock, seeded RNG, 1 km cell coordinates, origin rebasing, bounded pools, LRU memory, resource lifecycle. No 128-thread fibers, 16 GB budget, cross-platform fixed-point deterministic physics, or production crash telemetry. |
| 1 Asset pipeline | 5 | Partial: bounded manifest/MIME/path/dimension/hash-format validation and compression recommendations. No photogrammetry, full PBR+, virtual texturing, Nanite/Lumen or real transcoding. |
| 2 World simulation | 6 | Planned/partial: spatial broadphase helper only. Streaming, climate, ecosystem, rigid-body solver, crowds, erosion and procedural world simulation are not production systems. |
| 3 Rendering | 8 | Partial: Canvas2D and WebGL2 primitive batch renderers. Perspective 3D remains separate/unimplemented in MUNGIL Studio. GI, RT, water, hair, skin shaders and advanced post effects are not implemented. |
| 4 Character & animation | 5 | Planned: no production FACS, motion matching, full-body IK, muscle or damage system. |
| 5 AI & gameplay | 5 | Partial: prompt planner, sequential bounded agent scheduler, provider contract, output sanitizer and local knowledge memory. NPC perception, tactics, schedule, dialogue and physics combat are not implemented. |
| 6 Audio | 4 | Partial: WebAudio bus mixer and voice caps from prior runs. No HRTF, material reverb, dynamic stems or production foley library. |
| 7 Interaction & gameplay deep | 4 | Planned: no production survival, vehicle, crime/law or granular interaction system. |
| 8 Network & persistence | 3 | Partial: local project persistence and validation. No authoritative multiplayer, rollback server, persistent world service or anti-cheat kernel. |
| 9 Editor & dev tools | 3 | Partial: project document, bounded history, hierarchy projection, selection, inspector data editing, batch duplicate, undo/redo. No full world painter, sequencer or GPU profiler. |
| 10 Accessibility & polish | 3 | Partial: controller remapping and quality profiles. No full accessibility audit, photo mode, color-blind presets or 4K/RT Ultra path. |
| 11 Distribution & live operations | 3 | Partial: PWA shell, Android WebView source scaffold, export manifest. No verified native build matrix, release supply chain or production telemetry/update service. |

## Tiering
- **Tier 0 (entry-level Android / itel A70):** 30 FPS target, 2D/2.5D first, small textures/atlases, baked/static lighting, sequential agent tasks, bounded asset decode/cache, small particle and audio budgets.
- **Tier 1 (mid-range mobile):** larger atlases, limited skeletal animation, more particles, optional WebGL2 sprite batches.
- **Tier 2 (desktop/high-end):** perspective 3D, higher material and shadow budgets, larger simulation and optional compute workloads where supported.
- **Server/build farm:** AI generation, asset transcoding, large-world baking, multiplayer authority and heavy offline optimization.

No tier is a promise that every genre's mechanics have already been implemented. Genre support is an extensible kit/adapter architecture.

## Run 11 delta
- Layer 1 Asset Pipeline: **Partial** — added bounded signature-based asset intake preflight, image dimension checks, file-count/byte ceilings, cancellation checks and SHA-256 metadata. No raw-byte persistence, media decode/transcode, full glTF validator, renderer binding or CDN upload.
- Layer 9 Editor & Dev Tools: **Partial** — added Studio asset intake UI with explicit preflight-only status.
- Layer 10 Accessibility & Polish: no new implementation in this run.
- Layer 11 Distribution & Operations: no new implementation in this run.

Run 11 does not change the 12-layer / 54-roadmap-slot accounting. It implements an incremental slice within existing Layer 1 and Layer 9 slots; it does not complete either layer.
