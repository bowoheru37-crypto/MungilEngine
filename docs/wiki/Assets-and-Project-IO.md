# Assets and Project I/O

## Canonical lifecycle

```text
Source -> Intake / identity / provenance -> Bounded staging
       -> Signature + structure validation -> Format adapter
       -> Asset Registry -> Preview / bind / runtime
       -> Export plan + validation -> Package / download / storage
```

All asset operations must use the existing Asset Registry, resource lifecycle and import/export owners. Do not create a second registry or project database.

## Implemented foundations (scope is specific)

The current documentation records tested foundations for ZIP intake and path safety, PNG/BMP/GIF structural validation and decoding, SVG sanitization, GLB/glTF package-relative references, OBJ/MTL checks, staged project ZIP import with byte verification/rollback, deterministic archive defaults and local offline retry handling.

These statements are scoped to the documented adapters and tests; they do not imply full fidelity or platform parity for every format.

## Security requirements

- Validate actual signatures and parsed structure, not extensions alone.
- Bound bytes, expanded archive size, entry count, dimensions, frames, depth, time and memory.
- Reject path traversal, collisions, unsafe sidecar references and external fetches.
- Stage imports before registry/project commit.
- Verify bytes/checksums and roll back partial project transactions where supported.
- Keep previews isolated and release GPU/audio resources deterministically.

## Known gaps

The canonical production contract identifies secure resumable remote upload/download, durable cross-session offline bytes, full scene/dependency round trips, complete FBX fidelity, and native Android/desktop parity as work requiring further acceptance evidence. A format being recognized does not mean it is losslessly editable or exportable.

See [Asset I/O Production Contract](../ASSET_IO_PRODUCTION_CONTRACT.md) for normative limits and acceptance criteria.
