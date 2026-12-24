# MungilEngine Wiki

MungilEngine is a source-first, multi-platform game creation platform combining authoring tools, AI-assisted workflows, asset management and a portable execution direction.

> **Documentation checkpoint: 25 December 2026. See the [continuation audit](../CONTINUATION_AUDIT_2026-12-25.md) for current evidence.** This Wiki is a navigation and learning layer over the repository's maintained specifications. Source code, tests, canonical contracts and [live repository status](../ROADMAP_AND_STATUS.md) take precedence over summaries here.

## Start here

- [Project overview](Project-Overview.md)
- [Getting started](Getting-Started.md)
- [Architecture](Architecture.md)
- [Mungil Language and runtime](Mungil-Language-and-Runtime.md)
- [Game systems and authoring](Game-Systems-and-Authoring.md)
- [Assets and project I/O](Assets-and-Project-IO.md)
- [AI and procedural generation](AI-and-Generation.md)
- [Security, testing and release](Security-Testing-and-Release.md)
- [Roadmap and contribution workflow](Roadmap-and-Contributing.md)

## Canonical repository references

- [Root README](../../README.md)
- [Documentation index](../README.md)
- [Architecture contract](../ARCHITECTURE.md)
- [Engine technical contracts](../ENGINE_TECHNICAL_CONTRACTS.md)
- [Live roadmap and repository status](../ROADMAP_AND_STATUS.md)
- [Audit checkpoint — 24 December 2026](../AUDIT_CHECKPOINT_2026-12-24.md)
- [Master product roadmap](../MASTER_PRODUCT_ROADMAP.md)
- [Development and quality](../DEVELOPMENT_AND_QUALITY.md)

## Documentation rules

1. This Wiki explains and links; it does not redefine contracts.
2. Implemented behavior must be verified in source and tests.
3. Current issue, PR, CI and release state belongs in the live roadmap and GitHub—not copied into dated Wiki snapshots.
4. Preserve MBIN2 v2, WASM Host ABI v1, C99 ABI v1 and existing semantic versions unless a reviewed migration explicitly changes them.
5. Extend existing subsystem owners. Do not introduce duplicate parsers, runtimes, registries, scene graphs or orchestration pipelines.
6. Mark planned or partial capabilities as such. A UI panel, provider adapter or passing source build is not proof of production acceptance.
