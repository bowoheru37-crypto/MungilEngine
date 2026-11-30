# RUN53 — Save Format v2 Hardening Plan

## Goal

Harden persisted world-state integrity without breaking existing RUN51/RUN52 v1 saves. This phase is specification and implementation work only after RUN52 follow-up PR #35 passes its full CI gates.

## Compatibility contract

- The deserializer MUST continue to accept valid v1 saves exactly as currently defined.
- The serializer SHOULD emit v2 after this phase is released.
- The format version is explicit; never infer a version from buffer length alone.
- Unknown versions, flags, reserved values, duplicate entity slots, invalid generations, inconsistent payload lengths and trailing bytes are rejected.
- Deserialization remains atomic: destination world is unchanged on every failure.

## Proposed v2 header (24 bytes, little-endian)

| Offset | Size | Field | Rule |
|---|---:|---|---|
| 0 | 4 | Magic | ASCII `MNG1` |
| 4 | 2 | Version | 2 |
| 6 | 2 | Active entity count | <= configured capacity |
| 8 | 4 | Payload length | count × 24, checked before arithmetic |
| 12 | 4 | Simulation tick | unsigned tick snapshot |
| 16 | 4 | Payload CRC32 | CRC of payload bytes only |
| 20 | 4 | Header CRC32 | CRC of bytes 0..19, including payload CRC |

Payload records retain the existing 24-byte v1 record layout and slot ordering. This avoids changing entity semantics while strengthening header integrity.

## Validation sequence

1. Validate non-null arguments and minimum header size.
2. Read magic and version safely; select exact v1 or v2 header length.
3. Validate count against compile-time capacity before computing payload size.
4. Validate exact total input length; reject truncation and trailing data.
5. For v2, validate header CRC before trusting count, tick or payload metadata.
6. Validate payload CRC.
7. Validate every record, reserved field, generation, slot uniqueness and slot range.
8. Only then initialize/replace destination state.
9. Add v1 fixture tests, v2 round-trip tests, header-byte corruption tests, payload corruption tests, malformed-length tests, duplicate-slot tests and destination atomicity tests.

## Security and integrity boundary

CRC32 detects accidental corruption; it is not authentication. If saves can be supplied by an untrusted remote party and authenticity matters, the host layer must add a keyed MAC or authenticated container. Do not embed a secret key in the portable core.

## Test and release gates

- GCC and Clang with ASan/UBSan.
- Exact-size and one-byte-short output-buffer tests.
- Fuzz malformed v1/v2 headers and records under sanitizers.
- Golden v1 fixture must deserialize identically before and after the change.
- Cross-compiler byte-for-byte v2 serialization fixture.
- No heap allocation or platform I/O in the core.
- No release claim until browser/WASM and real-device tests are separately performed.

## Deferred work

Do not combine this format migration with broad-phase physics, asset import, scripting, renderer, audio or Android architecture changes. Keep each as a separately reviewable phase.
