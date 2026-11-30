# RUN44 — Research references and integration guidance

Date: 2026-11-30

## Curated discovery sources

- MCP server discovery and maintenance-oriented ranking: https://github.com/tolkonepiu/best-of-mcp-servers
- MCP directory and tags across image, video, audio and agent capabilities: https://github.com/mcpHQ/awesome-mcp-servers
- AI video creation ecosystem map, project maintenance scoring, and license distinctions: https://github.com/ZanePoe/awesome_ai_video_creation
- Audio generation ecosystem covering TTS, music, sound effects, open models, and API integrations: https://github.com/backblaze-labs/awesome-audio-generation
- GitHub music-generation topic sorted by stars: https://github.com/topics/music-generation
- AudioLDM reference implementation and hardware notes: https://github.com/haoheliu/AudioLDM
- AudioCraft / MusicGen / AudioGen / EnCodec reference implementation: https://github.com/facebookresearch/audiocraft
- VoxCPM reference implementation and Apache-2.0 code/model licensing claim: https://github.com/OpenBMB/VoxCPM
- MOSS-TTS reference implementation: https://github.com/OpenMOSS/MOSS-TTS

## Engineering conclusions for MUNGIL

1. Keep the Android runtime as a small client/orchestrator. Do not embed Python/PyTorch model stacks, GPU runtimes, training code, or model checkpoints into the Android application.
2. Use a provider-neutral generation contract: capability discovery, validated request schema, async job submission, status polling, cancellation, progress, output metadata, and bounded downloads.
3. Prefer remote inference adapters and optional local lightweight runtimes only where target-device benchmarks justify them.
4. Keep MCP transport and server implementations outside the core runtime. Add MCP through an optional adapter module or external process/service boundary.
5. Define resource budgets per provider: request timeout, retry budget with jitter, concurrency semaphore, response byte limit, download cap, cancellation propagation, and cleanup of temporary files.
6. Never load untrusted model files or execute upstream install scripts in the application process.
7. For audio playback, bound concurrent voices and native AudioTrack creation; reuse bounded buffers and release native resources deterministically.
8. For image/video pipelines, stream large media to disk, avoid whole-file byte arrays, cap dimensions/duration/frame counts, and use cancellation-aware pipelines.
9. Preserve license metadata per repository and separately track source-code license, model-weight license, dataset license, and hosted-service terms.

## Ranking and scope caveat

The 250-item file RUN44-250-repository-candidate-catalog.md is a candidate corpus generated from GitHub repository search and public curated indexes. It is not represented as a rigorously verified global top-50-by-stars list: search results and connector metadata did not provide consistent star counts, recent-commit counts, security status, or license status for all entries. Before any source import, pin a commit SHA and re-score by relevance, stars/forks, 90-day activity, issue/PR health, release cadence, license, dependencies, and size.

## Why the source trees are not bulk-vendored

250 full source repositories can introduce duplicate frameworks, large binary assets, model checkpoints, datasets, transitive dependencies, executable workflows, and incompatible licenses. That would make MUNGIL larger and less maintainable. RUN44 therefore records upstream sources and prioritizes minimal, auditable adapters. Full checkouts should be shallow and temporary during audit; only specifically justified code should be copied into MUNGIL after license and test review.

## ZIP handling gate

An upstream ZIP is not automatically safe to extract. Inventory entries first; reject absolute paths, traversal segments, escaping symlinks, duplicate normalized paths, encrypted archives, excessive entry counts, excessive expansion ratios, and total extracted sizes beyond a fixed budget. Extract into a clean staging directory, verify CRC and SHA-256, scan for nested archives, then promote only validated files. Keep the archive until the promoted files are verified and provenance is recorded.
