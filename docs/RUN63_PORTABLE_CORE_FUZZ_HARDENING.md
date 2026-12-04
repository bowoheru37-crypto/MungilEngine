# RUN63 — Portable Core Parser Fuzz Hardening

**Branch:** `feat/portable-core-fuzz-hardening`  
**Scope:** coverage-guided fuzzing for binary world deserialization and RLE decoding.

## Threat model

The portable core accepts externally supplied binary save data and compressed asset streams. Inputs may be truncated, oversized, malformed, corrupted, or intentionally crafted to trigger integer overflow, out-of-bounds access, invalid entity indices, duplicate slot indices, stale-generation corruption or partial state mutation.

Normal unit tests cover known edge cases. Fuzzing explores combinations that are difficult to enumerate manually.

## Targets added

### 1. World save deserializer

`portable-core/fuzz/fuzz_deserialize.c`:

- Initializes a destination world with a sentinel entity.
- Attempts to deserialize arbitrary bytes.
- On any rejected input, verifies the destination world remains byte-for-byte unchanged.
- On accepted input, serializes the result, deserializes it into a second world and verifies the canonical save bytes are identical.
- Uses the production save-v2 API and its fixed-size slot/generation table.

Seed corpus generator creates:
- Empty v2 world with all generation counters present.
- Active entity plus inactive tombstone generation.
- CRC-corrupted save.
- RLE valid, zero-run and odd-length inputs.

### 2. RLE decoder

`portable-core/fuzz/fuzz_rle.c`:

- Uses a fixed 4 KiB output buffer.
- Varies destination offset from input bytes.
- Verifies rejected streams do not mutate destination memory and always return zero bytes written.
- Verifies accepted runs expand to the exact requested byte sequence.
- Never allocates memory in the decoder target.

## Build and reproduce locally

With a Clang toolchain that supports libFuzzer:

```sh
python3 portable-core/fuzz/make_corpus.py build-fuzz/corpus
cmake -S portable-core -B build-fuzz \
  -DCMAKE_C_COMPILER=clang \
  -DMUNGIL_BUILD_TESTS=OFF \
  -DMUNGIL_BUILD_FUZZERS=ON
cmake --build build-fuzz --parallel 2
./build-fuzz/mungil_fuzz_deserialize -runs=5000 -max_len=4096 build-fuzz/corpus
./build-fuzz/mungil_fuzz_rle -runs=10000 -max_len=4096 build-fuzz/corpus
```

The GitHub Actions workflow runs both targets with AddressSanitizer and UndefinedBehaviorSanitizer, bounded input sizes and a short deterministic run budget.

## Acceptance gates

- No crash, sanitizer finding, out-of-bounds access or undefined behavior.
- Rejected deserialization never mutates the destination world.
- Accepted saves round-trip to identical canonical bytes.
- Rejected RLE never mutates destination bytes and returns `out_written == 0`.
- Accepted RLE output matches the exact run/value expansion.
- Any discovered crash input must be minimized and added as a regression corpus fixture.
- Native GCC/Clang unit and benchmark CI, plus the separate WASM smoke workflow, remain required.

## Limitations

- A bounded CI fuzz run is not proof of parser correctness or exhaustive coverage.
- The initial targets cover save deserialization and RLE only; project JSON, archive extraction, scene graph import and Android SAF import need their own parser-specific fuzz targets.
- No archive-import deletion or source retirement is part of this work.

## Tooling references

- LLVM libFuzzer: https://llvm.org/docs/LibFuzzer.html
- Clang AddressSanitizer: https://clang.llvm.org/docs/AddressSanitizer.html
- Clang UndefinedBehaviorSanitizer: https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html
- LLVM sanitizer coverage instrumentation: https://clang.llvm.org/docs/SanitizerCoverage.html
- OWASP File Upload Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
- OWASP Path Traversal testing guidance: https://owasp.org/www-community/attacks/Path_Traversal
