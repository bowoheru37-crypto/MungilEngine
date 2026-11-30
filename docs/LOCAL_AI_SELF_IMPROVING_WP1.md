# LocalAiCore Self-Improving Research System — WP1

## Purpose
Build a maintainable knowledge lifecycle without turning LocalAiCore into an uncontrolled crawler or self-modifying code agent. LocalAiCore remains deterministic, offline-first and usable without a model or network. Research enters the retrieval index only after curation.

## Implemented in WP1
- LocalAiResearchPipeline: explicit candidate ingestion and controlled promotion into LightweightKnowledgeIndex.
- ResearchCurator: HTTPS/provenance/revision/license/freshness/size and quality validation.
- Quality heuristic: trust 35%, relevance 30%, novelty 15%, freshness 10%, independent evidence count 10%.
- BoundedResearchKnowledgeRepository: bounded capacity, duplicate-content suppression, higher-quality replacement and expiry pruning.
- Every accepted record retains source URL, publisher, license, revision, tags and SHA-256 content digest.
- Unit tests cover acceptance, rejection, stale records, deduplication, pruning and size limits.

The score is a triage heuristic, not proof of truth. Manual review metadata is not a cryptographic trust signal. High-impact claims still need independent corroboration and human review.

## Research lifecycle
1. Discover through pluggable source adapters: official docs, standards, release notes, maintained upstream repositories and peer-reviewed research.
2. Snapshot canonical URL, publisher, immutable revision/version, publication/retrieval timestamps, license, checksum and evidence links.
3. Curate: reject stale, unlicensed, oversized, non-HTTPS, low-trust, low-relevance and duplicate candidates.
4. Cross-check important claims against independent authoritative sources.
5. Evaluate with fixed bilingual prompts, retrieval precision, latency, memory and regression suites.
6. Promote only accepted records into the offline BM25 index.
7. Refresh updated revisions and expire stale records without silently overwriting provenance.
8. Keep code improvement separate: reviewed PR, tests, benchmarks and rollback. Research text cannot execute code or call tools.

## Source priority
1. Official platform/API documentation and standards.
2. Official release notes, changelogs and source repositories at immutable commits.
3. Peer-reviewed papers and reproducible benchmark reports.
4. Maintainer-authored technical articles.
5. Community discussions are leads, not sole evidence for security/performance decisions.

Source entry points (not a claim that every page has already been ingested):
- https://developer.android.com/
- https://developer.android.com/ndk
- https://developer.android.com/topic/libraries/architecture
- https://github.com/ggml-org/llama.cpp
- https://developers.google.com/edge/litert-lm
- https://kotlinlang.org/docs/home.html
- https://mas.owasp.org/MASVS/
- https://www.nist.gov/itl/ai-risk-management-framework

## Efficiency and cleanup policy
- Keep deterministic parsing and retrieval available offline; native/cloud model remains optional.
- Do not add embedding models, vector databases, background crawlers or heavyweight dependencies until BM25 limitations are measured.
- Bound candidate size, record count, query length and result count.
- Deduplicate by content hash and immutable revision; expire stale knowledge.
- Reject changes that increase cold-start, memory, battery or p95 latency without measurable quality gain.
- Benchmark on target ARM64 hardware before changing defaults.
- Keep archival provenance separate from the active retrieval index.

## Limitations and next work packages
- WP1 repository is in-memory; restart persistence is not implemented. Next: Room/SQLite storage, migrations, transactions and provenance history.
- No scheduled source polling. Next: application-owned WorkManager refresh with network constraints and backoff.
- Discovery and cross-source corroboration are adapters, not an automatic web crawler.
- No automatic code modification or weight training. Knowledge retrieval is the efficient update path for low-memory devices.
- Build a bilingual evaluation corpus and benchmark gates before promoting parser, model, prompt or retrieval changes.

## Acceptance gates
- Offline LocalAiCore tests pass without network.
- Every promoted record has immutable provenance and checksum.
- Duplicate and stale content does not inflate the active knowledge set.
- Rejected candidates never enter the index.
- Ingestion is bounded in CPU, memory and content size.
- Source text cannot execute code, invoke tools or mutate files.
- Code changes remain isolated, reviewed, tested and reversible.
