# Durable Production Run Journal — Upstash Redis adapter

**Status:** first durable append/replay adapter slice; not a complete workflow runtime.  
**Tracking:** Issue #386.  
**Canonical owners:** productionRunJournal.ts reducer and upstashProductionRunJournalStore.ts storage adapter.

## Contract

- Use the existing production-run journal event union and reducer. This adapter does not create another task graph, scheduler, provider router or QA system.
- Persist events in a Redis Stream with sequence-based IDs (sequence-0).
- Append is a single Redis Lua operation: compare the expected sequence, reject stale workers, append exactly the next sequence, enforce the event cap and refresh the bounded TTL.
- Retrying the exact last event after a lost response is idempotent. A different event at the same sequence is a conflict.
- Run IDs are SHA-256 hashed for key names; raw prompts, credentials and provider secrets are not stored by this adapter.
- Redis REST is HTTPS-only, uses a server-side bearer token, bounded response parsing and explicit timeouts. Redis failure propagates; callers must not silently fall back to process-local state for production runs.
- Load reads bounded pages, verifies stream IDs and event identity, then replays the canonical reducer before returning a snapshot.

## Limits and trade-offs

- Default event cap: 8,192 per run; event payload cap: 24 KiB (configurable up to 32 KiB); page size: 16; response cap: 512 KiB; inactivity TTL: 7 days (configurable up to 30 days).
- This is an append-only event store with replay. It does not yet provide compacted snapshots, worker leases, scheduler/concurrency, provider dispatch, automatic retries/backoff, remote cancellation acknowledgement, human approval, artifact storage/retention, or crash-safe external side-effect semantics.
- Exactly-once provider execution is not claimed. A worker can lose a response after a provider side effect; the provider adapter must independently support or emulate idempotency before safe retries.
- The append API requires the caller to pass a snapshot loaded from this store. Redis atomically compares its sequence to prevent two workers from committing the same next sequence.
- Redis Streams and Lua execution must be enabled by the configured Upstash plan/endpoint. Verify this against the actual production Redis account before enabling the adapter.
- Expired run streams are intentionally removed after inactivity. Durable retention beyond the configured TTL requires a separately reviewed archival policy.

## Required follow-up before production orchestration

1. Connect the adapter to the existing server-side run owner; do not expose Redis credentials to browser/mobile clients.
2. Add a worker lease/fencing token and recovery policy so a stale worker cannot perform external effects after lease expiry.
3. Persist and validate input fingerprints and task dependency state for safe resume.
4. Add provider idempotency mapping, classified retry/backoff, cancellation propagation and approval gates.
5. Add crash/fault injection against a real Redis test instance, including timeout-after-commit and concurrent append races.
6. Add metrics/traces with bounded cardinality and no raw prompt or secret attributes.
7. Verify production secret injection and multi-instance behavior; passing mocked CI is not production Redis evidence.
