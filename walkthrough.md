# Security Summary

- **Browser mutation boundary tightened**: `POST` routes guarded by `requireBrowserOrApiToken` (`server.ts`) now require an allow-listed `Origin` header or a valid Bearer API token. `Referer`-only fallback is limited strictly to idempotent `GET` and `HEAD` requests.
- **Anonymous server AI/image spend ceiling**: Added `BoundedUpstreamAiBudget` (`src/engine/serverSafety.ts`, configured via `MUNGIL_UPSTREAM_AI_HOURLY_CAP`) and concurrency guards across hosted AI/image endpoints (`/v1/generations`, `/api/ai/guide`, `/api/ai/prompt-director`, `/api/images/generate`) when anonymous browser callers rely on server-configured credentials.
- **Header, key, and error sanitization**: Validated `X-Mungil-Image-Account` (`^[A-Za-z0-9_-]{4,128}$`), rejected control characters in `X-Mungil-Image-Key` and `x-meta-api-key`, switched `/v1/generations` job IDs to cryptographic randomness, and redacted URLs/Bearer tokens in upstream error responses (`sanitizeSafeErrorMessage`).
- **Android connector and VM hardening**: `GitHubConnectors.kt` disables HTTP redirects, enforces bounded 64 KiB UTF-8 response reads, validates repository URL prefixes, and preserves coroutine cancellation; `BytecodeVm.kt` enforces bounded inputs, strict operand validation, verified execution steps, and safe RLE decoding.
- **UI & sandboxed execution safety**: Replaced `window.confirm` browser popups in `LibraryDashboardPanel.tsx` and `AssetWorkshopPanel.tsx` with React inline Confirm/Cancel controls; added capability-isolated, gas-metered Typed IR -> WAT/WebAssembly lowering (`src/engine/mungilWatBackend.ts`).

## PoC Verification

- **Typed IR -> WAT -> WebAssembly parity & gas cap**: `npx tsx --test src/game/mungilLang.test.ts` verified full equivalence with `evaluateTypedIr` and deterministic gas termination on infinite loops (`6/6` pass).
- **Security & static scans**: `bash scripts/run-security-scan.sh` (`0` errors, `0` warnings) and `bash scripts/run-static-analysis.sh` (`0` errors, `0` warnings) both passed.
- **Full automated web/C99/Python suites**: `npm test` (`327/327` pass), `npm run lint` (`0` errors), `npm run build` (clean), `npm run assets:optimize` (`55` MPAK7 verified), Python `unittest` (`9/9` ok), and C99 `-fsanitize=address,undefined` (`test_mungil.c` PASS).
- **Headless browser inspection**: Verified Workspace, Game Library, AI Generator, and Binary & WASM views on `http://localhost:3000` (`1440x900`) with zero console errors and zero warnings.
