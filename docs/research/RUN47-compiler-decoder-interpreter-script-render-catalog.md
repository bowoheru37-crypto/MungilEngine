# RUN47 — Compiler, Decoder, Interpreter, Scripting & Rendering Ecosystem

## Scope

Curated shortlist of **75 category entries**: 10 core candidates and 5 deliberately unusual projects in each of five categories. Cross-category duplicates are retained as category entries but deduplicated for cloning: **68 unique repositories**.

| Category | Core | Unusual | Total |
|---|---:|---:|---:|
| compiler | 10 | 5 | 15 |
| decode | 10 | 5 | 15 |
| interpreter | 10 | 5 | 15 |
| script | 10 | 5 | 15 |
| render | 10 | 5 | 15 |
| **Total** | **50** | **25** | **75** |

The “core 10” are a practical engineering shortlist, not a claim of a definitive worldwide top-10 by stars. GitHub topics are inconsistent, and popularity is not a proxy for suitability. The unusual five are selected for architectural or conceptual distinctiveness, not popularity.

## Repository selection

The manifest is the machine-readable source of truth: [RUN47-repository-manifest.tsv](./RUN47-repository-manifest.tsv). It contains canonical GitHub repository identifiers, category, selection tier, role and an explicitly unverified license status.

### How to evaluate for MUNGIL

- **Compiler:** study front-end separation, IR design, optimization pass ordering, incremental compilation, diagnostics, deterministic builds and target backends.
- **Decoder:** inspect bounded parsing, streaming, incremental decode, malformed-input handling, fuzzing, integer-overflow checks, SIMD dispatch and allocation behavior.
- **Interpreter:** compare bytecode design, dispatch, stack/frame layout, GC strategy, embedding API, sandboxing, error unwinding and predictable memory limits.
- **Scripting:** evaluate embedding cost, host bindings, capability security, cancellation, async scheduling, module loading and startup latency.
- **Renderer:** inspect render-graph lifetime, batching, culling, state sorting, shader compilation/cache, resource ownership, context loss and CPU/GPU synchronization.

## Integration policy

1. Clone source repositories into an **external research cache**, never into MUNGIL runtime or shipped assets.
2. Do not vendor complete upstream repositories, build trees, test corpora, models, generated files or sample assets.
3. Extract ZIP archives found in cloned repositories into a separate per-repository `archives-extracted/` directory. Keep upstream archives untouched; never rewrite or delete upstream source history.
4. Before adopting code, record exact commit SHA, license and notices, provenance, dependency impact, binary-size impact, target compatibility and security review.
5. Prefer small, isolated algorithms or design patterns over whole-framework adoption.
6. Never execute upstream scripts or binaries as part of cloning/extraction.
7. License status remains **UNVERIFIED** until the exact checked-out revision and all copied assets/dependencies have been inspected.

## Safe acquisition workflow

From a network-enabled machine with Git and Python 3.10+:

```bash
python3 tools/research/run47_clone_and_safe_extract.py --clone --extract-zips
```

The default cache is outside the repository at `../MungilEngine-RUN47-research-cache`. Use `--help` for limits and alternate cache location. The tool performs shallow, filtered clones; verifies each existing checkout's origin; records checked-out commit IDs; scans license-file names; and applies ZIP path, symlink, encryption, duplicate-name, entry-count, expansion-size, compression-ratio and CRC checks before extraction.

Run the local safety tests (no network required) with:\n\n```bash\npython3 -m unittest tools/research/test_run47_safe_extract.py\n```\n\nThe script is an acquisition utility, not proof that every remote repository was cloned. Network failures, rate limits, disk caps, missing Git, unavailable repositories or unsafe archives are reported per repository. Re-run after resolving the cause.

## MUNGIL runtime audit boundary

This RUN47 change adds research metadata and an isolated acquisition utility only. It does **not** modify engine runtime code. No claim is made that NPE/OOM/FC/ANR, GC pressure, memory leaks, frame-time spikes or decoder vulnerabilities have been fixed: those require source-level call-path analysis plus reproducible tests and profiling on target devices.

Recommended follow-on audit:
- run static analysis and unit/instrumentation tests on existing MUNGIL code;
- fuzz all parsers/decoders with malformed, truncated, oversized and adversarial inputs;
- measure cold-start, p50/p95/p99 frame time, allocations/frame, retained heap, GC pauses and peak RSS;
- test lifecycle teardown, cancellation, context loss, repeated scene load/unload and low-memory behavior;
- compare APK/AAB size and native-library footprint before accepting any dependency.

## Research references

- GitHub compiler topic and ranking context: https://github.com/topics/compilers and https://github.locker/topics/compiler
- Interpreter ecosystem: https://github.com/topics/interpreter and https://github.locker/topics/interpreter
- Decoder ecosystem: https://github.com/topics/decoder
- Rendering ecosystem: https://github.locker/topics/rendering
- Runtime/VM ecosystem: https://www.gitgenius.co/categories/runtimes-wasm
- Esoteric language catalog and unusual design patterns: https://open-awesome.com/awesome/esolangs and https://github.com/juniorrondini/Esoteric-Suite
- Cross-language repository ranking methodology: https://github.com/havaianasdestruido/top100

These references help discover projects; they do not establish that every candidate is the top-ranked project in its category.
