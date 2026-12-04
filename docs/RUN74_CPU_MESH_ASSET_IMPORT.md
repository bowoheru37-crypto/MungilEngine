# RUN74 — CPU Mesh Asset Import

**Status:** Bounded CPU-side import gate implemented. GPU upload and streaming are not implemented.

## Pipeline

1. Inspect the MGB3 container: magic, version, asset type, flags, payload length and CRC32.
2. Require asset type MESH.
3. Reject the compression flag because no decompressor is registered.
4. Validate the MSH1 payload: schema version, vertex layout, encoding, counts, stride, byte lengths, finite Float32 attributes, quantization bounds and index ranges.
5. Check caller-owned staging buffer capacities.
6. Copy vertex and index byte ranges into caller-owned staging buffers.

## Resource policy

- Import is an asset-worker operation, not a render-loop operation.
- MGB3 and MSH1 retain the 16 MiB payload bound.
- No GPU allocation, driver calls, shader work or network I/O occurs here.
- No per-vertex objects are created.
- The loader currently allocates one bounded payload copy because the MSH1 inspector accepts a standalone byte array. A future slice-based inspector can remove this import-time copy.
- Quantized16 data is preserved in encoded form. Attribute-specific dequantization is deliberately not inferred; it needs a separately versioned semantic contract.
- Streamable is currently metadata only; partial/range loading is not implemented.

## Tests

- Correct mesh asset type and envelope validation.
- Successful vertex/index staging copies.
- Wrong asset type and unsupported compressed payload rejection.
- Undersized staging buffers and corrupted payload rejection.

## Next
- Add slice-based MSH1 inspection to remove the temporary payload copy.
- Define and test quantized attribute semantics before dequantization.
- Add immutable mesh metadata and resource-handle lifecycle before GPU backend integration.
