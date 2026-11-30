# MUNGIL Run 13 — Technical Audit

## Addressed
- Run 12 stored images but did not expose them in the Sprite Inspector or preview. Run 13 adds an `assetId` property binding and a bounded Canvas2D image preview path.
- Preview decode is capped to 384px maximum dimension and 384×384 pixels, with a single active decoded image. Arithmetic rejects unsafe source-pixel and output-byte totals.
- Async generation tokens prevent a late decode from replacing a newer selection.
- `ImageBitmap.close()` and object URL revocation are used where applicable. Vault cards are capped at six thumbnails.

## Residual risks
- Canvas2D fallback is a compatibility preview, not WebGL2 texture batching. It is intentionally limited to one selected Sprite image.
- Browser image decoder behavior varies by Android WebView version and format; API 21 must be tested on a real device.
- Browser IndexedDB persistence and image decoding are not yet covered by an automated real-browser test in this run.
- Full app tests/build were not run; the runtime test suite and standalone syntax checks are the scoped checks.
- No APK/AAB or physical-device performance result exists.
