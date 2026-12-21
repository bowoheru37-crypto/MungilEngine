# Mungil Polyglot Interoperability v1

**Status:** architecture contract and implementation roadmap. Native Portable Core C ABI v1 is implemented for World/Entity operations and bounded serialization. Python (`ctypes`), LuaJIT (`ffi`) and Go (`cgo`) adapters are thin bindings to that same ABI; none is a `.mg` compiler or MBIN2 VM SDK, and the ABI does not invoke verified Mungil modules. PR #568 is open/Draft; its exact-head Portable Core, Web/CodeQL, Android build, GLES3 instrumentation and API 21 compatibility workflows passed. Dependency Review did not find a dependency snapshot for the exact head and is therefore inconclusive. Rust, C++, C# and Swift bindings remain planned; Java/Kotlin retains existing Android host integration but common SDK parity is pending.

### Verified SDK checkpoint — 21 December 2026

- Canonical main: `6d6e3440ee7da1e0418170b9945118d44ef5aa5c` (PR #569 merged).
- PR #567 merged as `0110b6f01d8c6ec8b7dca0a3f790f979d03152e4`; it adds the Go/cgo adapter over Native C ABI v1.
- PR #568 latest branch head: `e59a9d87aa2db4311369ee36ff3e60d3be07d4d4` (Draft). Source/test head `97837f5572b0bd5c32e22d2397e67f08437237e0` passed Portable Core CI, including Go SDK tests, Python, LuaJIT, GCC/Clang, WASM, fuzz and conformance; Web Node 22/24/26 and configured CodeQL analyzers passed. Its Android build passed, while API 21 compatibility and GLES3 API 36 instrumentation were still running. Later commits only refreshed README/roadmap/interoperability documentation; exact-head workflows for `e59a9d8` were queued/pending at the latest poll.
- Dependency Review on the source/test head reported no dependency snapshot for the head SHA. Its green job is **INCONCLUSIVE**, not evidence of a clean dependency graph.
- PR #569 merged as `6d6e3440ee7da1e0418170b9945118d44ef5aa5c`, aligning Gradle Wrapper, Android CI and dependency submission at 9.9.4. Post-merge main Web/TypeScript, Android and Gradle Dependency Submission workflows passed; Android JVM, debug/release APK, API 21 install/launch and GLES3 API 36 instrumentation checks passed.
- Python, LuaJIT and Go adapters expose only ABI v1 World/Entity operations and bounded serialization. They do not execute `.mg` source, Typed IR or MBIN2 bytecode. Keep WASM as the isolated path for untrusted modules and keep module invocation as a separate future ABI contract.

## 1. Goal

Allow existing applications written in other languages to execute verified Mungil programs, exchange typed data and invoke explicitly granted host capabilities without rewriting those applications or introducing a second Mungil compiler, parser, IR, verifier or VM.

Mungil is the portable deterministic logic layer. A host language remains responsible for its own UI, networking, database, operating-system integration and ecosystem libraries unless those operations are deliberately exposed through a versioned Mungil capability contract.

## 2. Canonical execution paths

```text
.mg source / verified typed bundle
                |
     canonical Mungil frontend
                |
       Typed IR -> verifier
                |
       optimize -> verify
                |
      +---------+----------+
      |                    |
   MBIN2 v2             WASM / WAT
 bounded VM            sandbox runtime
      |                    |
      +----------+---------+
                 |
       versioned host ABI
          /           \
   WASM imports      native C ABI
          \           /
           language SDKs
 Python · Lua · Go · Rust · C/C++
 Java/Kotlin · C# · Swift · JS/TS
```

- **MBIN2 v2** remains the compact existing VM format. No host binding may reinterpret its bytes or bypass its verifier.
- **WASM** is the preferred default for untrusted programs, plugins and cross-platform distribution. Use bounded linear memory, fuel/instruction budgets, import allowlists and explicit capability handles.
- **Native C ABI** is the preferred low-overhead boundary for trusted, locally deployed integrations. It is not a sandbox. Native code has the privileges of its process and must only load trusted, verified artifacts.
- **Typed bundles** are interchange/build artifacts, not executable trust tokens. Deserialization must revalidate version, checksum, types, capabilities and IR before compilation or execution.

## 3. SDK integration matrix

| Host language | Preferred binding | Intended use | Status |
|---|---|---|---|
| Python | `ctypes` over C ABI; WASM runtime for untrusted modules | QA, scientific tools, batch processing, application embedding | Implemented on `main`: ABI v1 World/Entity and bounded serialization; native-backed tests run in Portable Core CI |
| Lua | LuaJIT FFI over C ABI; WASM for untrusted scripts | Embedded game/application scripting | Implemented on `main` for LuaJIT 2.1; portable Lua C module remains planned |
| Go | cgo over C ABI; WASM runtime for isolation | Server, build workers, tools and services | Implemented on `main`: ABI v1 wrapper with mutex-serialized World access, idempotent Close and race-enabled tests; cross-compilation is not claimed |
| Rust | generated C declarations or direct WASM host integration | Native systems integration and safe wrappers | Planned |
| C | direct Portable Core C ABI v1 | Native and embedded integration | Implemented for World/Entity and bounded serialization; verified Mungil module invocation remains a separate unimplemented ABI |
| C++ | C ABI plus RAII wrappers | Engine/plugin integration | Planned |
| Java / Kotlin | JNI over C ABI or a WASM runtime | JVM services and Android host | Existing Kotlin host/VM integration; common SDK parity pending |
| C# / .NET | P/Invoke over C ABI or WASM | Desktop/server applications | Planned |
| Swift | Swift C interoperability or WASM | Apple-platform applications | Planned |
| JavaScript / TypeScript | existing WASM host ABI and JS host adapter | Browser, Node and tooling | Host integration exists; full SDK conformance pending |
| GDScript | Godot extension/host API adapter | Godot projects | Planned; not source transpilation |

The language catalog in `src/engine/mungilPluginBridge.ts` records binding maturity separately from language availability. A `planned` entry is not an implemented SDK and must not be presented as one.

## 4. Native C ABI design requirements

The first stable native boundary is implemented in portable-core/include/mungil/abi.h and documented in MUNGIL_NATIVE_C_ABI_V1.md. It wraps the existing portable world/entity core, including bounded serialization, with opaque world handles. It does not load or execute .mg source, Typed IR or MBIN2 modules.

Before generating language wrappers for Mungil program invocation, freeze a separate verified-module call contract; do not conflate it with the portable-core world API. Do not expose compiler-internal structs, C++ classes, Kotlin objects, JavaScript objects, allocator internals or Rust layouts.

Required public design:

- Opaque runtime, module, instance and value handles with explicit create/destroy functions.
- `abi_version()` and feature/capability negotiation before loading modules.
- Fixed-width integer types, explicit enum discriminants and documented alignment.
- Pointer-plus-length byte/string views; no implicit NUL termination assumptions and no unbounded string scans.
- Caller-owned output buffers or explicit allocate/free pairs owned by the same runtime. Never free memory in a different allocator/runtime.
- Stable error codes and bounded diagnostic retrieval; no exceptions or language-specific unwinding across the C boundary.
- Explicit execution fuel, memory ceilings, stack/call-depth and host-call quotas.
- Explicit cancellation and deterministic teardown; no hidden global runtime singleton.
- No arbitrary pointer, filesystem, process, network, clock, entropy, thread or device access by default.
- Callback ownership, thread affinity, reentrancy and cancellation rules documented before callback APIs are added.

A future compiler-runtime API may use an opaque shape like the following (illustrative only; not a shipped module-execution interface):

```c
typedef struct MungilRuntime MungilRuntime;
typedef struct MungilModule MungilModule;
typedef struct MungilInstance MungilInstance;
typedef struct { const uint8_t *ptr; size_t len; } MungilBytes;
typedef struct { uint8_t *ptr; size_t len; size_t capacity; } MungilBuffer;

typedef enum {
  MUNGIL_OK = 0,
  MUNGIL_ERR_ABI_MISMATCH = 1,
  MUNGIL_ERR_INVALID_MODULE = 2,
  MUNGIL_ERR_VERIFY = 3,
  MUNGIL_ERR_CAPABILITY = 4,
  MUNGIL_ERR_FUEL = 5,
  MUNGIL_ERR_MEMORY = 6,
  MUNGIL_ERR_CANCELLED = 7
} MungilStatus;

uint32_t mungil_abi_version(void);
MungilStatus mungil_runtime_create(/* bounded config */, MungilRuntime **out_runtime);
MungilStatus mungil_module_load(MungilRuntime *, MungilBytes, MungilModule **out_module);
MungilStatus mungil_instance_create(MungilModule *, /* explicit capabilities */, MungilInstance **out_instance);
MungilStatus mungil_instance_call(/* instance, typed args, fuel, typed result */);
void mungil_instance_destroy(MungilInstance *);
void mungil_module_destroy(MungilModule *);
void mungil_runtime_destroy(MungilRuntime *);
```

The exact declarations, ownership, configuration structs and error model must be reviewed and tested before being committed as ABI v1. The illustrative signatures above intentionally do not specify a stable binary layout for config/typed values yet.

## 5. Language-specific wrapper rules

- **Python:** provide typed wrappers over the C ABI, context managers for deterministic cleanup, `memoryview`/bytes for bounded buffers, and exceptions mapped from stable error codes. Never execute untrusted native code in-process; use WASM or a separate restricted process.
- **Lua:** provide a small Lua C module as the portable option. LuaJIT FFI may be an optional fast path, not the only supported Lua implementation. Keep Lua values behind explicit conversion functions; no implicit access to host globals.
- **Go:** isolate cgo calls behind a small package; copy or pin buffers according to documented cgo rules; never retain Go pointers in native memory; expose `Close`, context cancellation and bounded calls. WASM is preferable when avoiding cgo deployment complexity.
- **Rust:** generate or maintain `extern "C"` declarations from the canonical header, wrap opaque handles in RAII types, and prevent unwinding across FFI. `unsafe` remains localized to the binding crate.
- **C/C++:** expose only the C ABI. C++ wrappers use RAII and exceptions are caught before crossing the boundary.
- **Java/Kotlin:** JNI methods use explicit byte arrays/direct buffers and global/local reference lifecycle rules. Keep JNI calls off real-time render/audio threads unless measured and bounded. Existing Android runtime must share conformance vectors rather than invent a parallel semantics implementation.
- **C# / Swift:** use generated P/Invoke / C declarations, explicit ownership wrappers and stable fixed-width types. Do not expose managed object layouts.
- **JavaScript/TypeScript:** use the existing WASM host ABI; validate every imported function and memory view. Avoid copying large assets repeatedly; use bounded views and explicit ownership/lifetime.

## 6. Data interchange and semantics

- Keep the current scalar type subset and existing format versions unchanged.
- Define canonical little-endian binary encodings for any future cross-language aggregate values; never serialize host struct memory directly.
- Struct/vector work must first specify field order, padding/alignment, signedness, overflow, fixed-point scale, bounds, ownership and serialization version.
- Strings are UTF-8 byte spans with explicit length and validation; no host-dependent normalization or locale conversion in deterministic core semantics.
- Floating-point values require an explicit profile, NaN policy, signed-zero policy and cross-target tolerances. Deterministic gameplay should prefer fixed-point/integer semantics where already specified.
- Error/trap codes, evaluation order, integer overflow, RNG state transitions and capability denial must match shared golden fixtures.
- Host-language exceptions/errors are adapter concerns; they must not alter Mungil's deterministic semantics.

## 7. Security model

| Threat | Required control |
|---|---|
| Malformed/tampered bytecode or typed bundle | Version/checksum validation, strict decoder, canonical verifier, fail closed |
| Excessive computation | Per-call fuel, wall-clock cancellation at host boundary, recursion/stack limits |
| Memory exhaustion | Fixed maximum linear memory, bounded buffers, quotas and no untrusted unbounded allocation |
| Privilege escalation | Deny-by-default capabilities, explicit allowlists and opaque handles |
| FFI memory corruption | Opaque handles, pointer/length validation, ownership rules, sanitizer and fuzz tests |
| Cross-runtime allocator misuse | Same-runtime allocate/free or caller-owned buffers only |
| Data races/reentrancy | Single-threaded instance default; explicit synchronization/thread contract before parallel calls |
| Native module compromise | Native mode only for trusted code; WASM or process isolation for untrusted workloads |
| Supply-chain substitution | Content hashes, pinned toolchain/SDK versions, reproducible builds and signed release artifacts |

A C ABI is an interoperability boundary, not a security sandbox. WASM is the preferred isolation boundary, but only with a constrained runtime configuration and no ambient WASI privileges.

## 8. Performance and ergonomics

- Prefer one module load and many typed calls over repeated parse/compile/load per function call.
- Cache only verified immutable artifacts, keyed by content hash, semantics version, compiler version and target ABI.
- Avoid per-frame allocations and cross-language calls in inner ECS/physics/render loops. Batch commands/data and keep hot loops inside Mungil/native runtime.
- Provide sync calls for bounded deterministic functions; add async wrappers only where host scheduling semantics are explicit.
- Benchmark call overhead, conversion/copy cost, startup, memory, throughput and tail latency against an equivalent direct implementation.
- For low-end Android/API 21, keep the C/JNI boundary coarse-grained, preallocate hot-path buffers and measure on physical ARM hardware. Desktop/server numbers do not prove mobile performance.
- Keep the simple SDK path as default and advanced memory/buffer controls opt-in.

## 9. Shared conformance and release gates

Every SDK must run the same checked-in corpus against the Typed IR reference evaluator and every supported backend. Required groups:

1. Golden scalar values, fixed-point boundaries, integer overflow, rounding and deterministic RNG sequences.
2. Function signatures, typed arguments/results, UTF-8 and canonical serialization round trips.
3. Malformed bundles, invalid handles, OOB buffers, stale handles and ABI-version mismatch.
4. Capability denial, fuel exhaustion, cancellation, stack and memory ceilings.
5. Repeated create/call/destroy cycles, leak checks and host lifecycle interruption.
6. Cross-language error/trap mapping and deterministic replay.
7. Native ASan/UBSan where supported; fuzz decoders, FFI argument validation and host-call dispatch.
8. Performance baseline including bridge overhead and allocation/copy counts.

A language becomes `implemented` only after its package, examples, API docs, CI matrix and exact-head conformance evidence are merged. Until then its catalog status stays `planned`.

## 10. Delivery order

1. Freeze shared semantics and the existing WASM Host ABI/MBIN2 v2/C99 scalar boundaries.
2. Extend the implemented portable-core C ABI with native sanitizer/fuzz evidence and cross-platform ABI checks.
3. Specify a separate verified-module invocation ABI only when typed call/value semantics are frozen.
4. Maintain the merged Python ctypes adapter and shared core corpus; keep its scope explicitly limited to ABI v1 World/Entity operations until a module-invocation contract exists.
5. Maintain the merged LuaJIT FFI adapter and its conformance tests. Add a portable Lua C module only if a supported non-LuaJIT target and CI matrix justify it.
6. Extend validation of the merged Go cgo adapter to supported operating systems and benchmark bridge overhead against the existing WASM host; do not claim cross-compilation until tested.
7. Build Rust safe wrapper, then C++ RAII wrapper.
8. Extend JNI/Java/Kotlin, C# and Swift only after their ownership/threading rules and CI targets are available.
9. Add Godot/GDScript host adapter as a separate engine integration, not a source transpiler.

The Native World/Entity C ABI v1 now has Python, LuaJIT and Go adapters. Do not start separate language SDKs for Mungil program invocation until the distinct verified-module call ABI, typed value layout, ownership and capability semantics are frozen. Keep every wrapper thin and backed by the same canonical contracts.

## 11. Non-goals

- Translating all Python/Lua/Go/etc. source into Mungil automatically.
- Claiming Mungil replaces each host language or its standard library.
- Exposing arbitrary native pointers, host reflection or ambient OS APIs to Mungil code.
- Running untrusted native machine code inside the host process.
- Duplicating the compiler, parser, verifier, Typed IR, MBIN2 VM or backend per language.
- Claiming universal platform/architecture support without target-specific CI and device evidence.

## 12. Product principles and non-regression gates

The polyglot ecosystem must preserve Mungil's original design: one compact, deterministic language and execution model that can be embedded across platforms. Interoperability must extend that model, not turn it into a collection of competing runtimes or heavyweight language frameworks.

### Adaptability and compatibility

- Keep the canonical language semantics, Typed IR, verifier, MBIN2 format and Portable Core authoritative. Bindings are thin adapters over these contracts.
- Detect ABI versions and optional capabilities explicitly. Never infer support from platform names, library presence or undocumented behavior.
- Keep platform-specific code behind narrow adapters. The portable core must not acquire dependencies on Python, Lua, Go, a UI framework or a particular operating system.
- Preserve source, bytecode, serialized-data and ABI compatibility through explicit versioning, migration rules and shared golden fixtures. Reject unsupported or ambiguous versions rather than silently reinterpret them.
- Treat optional integrations as optional: a missing SDK, provider or host capability must not prevent the core language and portable runtime from building and operating.
- Supportability requires reproducible builds, pinned toolchains where practical, actionable diagnostics, documented ownership/lifecycle rules and CI evidence for every claimed target.

### Small footprint and runtime efficiency

- Prefer the smallest implementation that satisfies the canonical contract. Avoid mandatory dependencies, duplicated metadata, hidden background services, implicit reflection and per-call setup work.
- Keep optional SDKs, debug tooling and advanced conveniences outside the minimal runtime dependency path.
- Use bounded buffers, explicit lengths, fixed-width ABI types and predictable allocation behavior. Reuse existing Portable Core data structures and algorithms.
- Keep hot loops inside the core/runtime; batch cross-language calls and avoid per-frame allocation, conversion and FFI transitions.
- Measure binary/package size, startup time, resident memory, allocation count, bridge overhead, throughput and tail latency on representative targets. Record baselines before setting hard budgets; do not claim lightweight or optimal from source inspection alone.
- Preserve low-resource device support, including Android API 21 compatibility, with target-specific CI and physical-device measurements where available.

### Stability, correctness and usability

- Fail closed on malformed input, invalid handles, ABI mismatch, unsupported features, out-of-range values and exhausted resource limits.
- Keep deterministic semantics independent of host-language defaults, locale, object layout, allocator, exception model and thread scheduler.
- Make ownership and cleanup explicit. SDKs should provide idiomatic wrappers (for example context managers or Close methods) without changing core semantics or hiding resource costs.
- Keep the common path small and ergonomic: consistent naming, sensible defaults, typed inputs/results, bounded diagnostics and examples that can be run without optional infrastructure.
- Advanced controls may be exposed for expert callers, but must not make the basic integration path harder to learn or operate.

### Required evidence for a compatibility or performance claim

A target is supported only when its build and tests pass on the declared toolchain/architecture. A claim of behavioral compatibility requires the shared conformance corpus. A claim of stability requires lifecycle, malformed-input, sanitizer and relevant fuzz evidence. A claim of performance or small footprint requires reproducible measurements against a recorded baseline. A claim of ergonomic usability requires working examples and API documentation for the supported host language.

These gates apply to the core and every SDK. No adapter may weaken security, determinism, correctness, portability or the minimal dependency profile to gain convenience.

## 13. Python ctypes SDK implementation status

The initial reference adapter lives under bindings/python/ and wraps only the exported functions in portable-core/include/mungil/abi.h. Its runtime dependency is Python's standard-library ctypes; package build tooling is a development/install-time dependency only.

Implemented in the current PR branch:

- Explicit native-library discovery with MUNGIL_CORE_LIBRARY override and fail-closed behavior for an invalid explicit path.
- ABI v1 version check and fixed-width ctypes declarations matching the public C header.
- Typed status/error mapping, opaque World ownership, context-manager cleanup and idempotent close.
- Entity spawn/destroy/read/velocity, one-step advancement, tick/count and bounded snapshot serialization.
- Shared world-operation fixture plus conformance, lifecycle, stale-handle, checksum and input-bound tests.
- A Portable Core CI job that builds the shared ABI in Release, runs native C regression tests with assertions explicitly kept active, then runs Python tests against that exact optimized library.

The package remains experimental until the exact PR head passes this job and review. It is not yet evidence of support for every operating system or Python ABI. No module compiler, .mg loader, Typed IR API or MBIN2 VM interface is exposed by this SDK. Lua and Go work remains gated on Python acceptance.