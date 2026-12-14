# Offline Content Snapshot Operations

`.github/workflows/refresh-offline-content.yml` is manual-only while production migration lineage is reconciled. A push, a schedule tick, or the scheduler watchdog does not start the refresh. Once production coverage is confirmed, dispatch it on `main` and review the resulting snapshot PR. The exporter checks production migration coverage before it attests a snapshot. Until a verified snapshot lands, signed Android release builds reject the old pack.

## Tafsir source policy

The live `public.quran_tafsir` table is currently empty. The repository contains a previously validated, attributed offline Tafsir corpus with 6,236 rows. Until the canonical source corpus is restored and its provenance/licensing is verified, the exporter retains that exact committed file rather than inventing or synthesizing Tafsir text.

When this fallback is used, the offline manifest records:
- `staleDatasets: ["tafsir"]`;
- `datasets.tafsir.source = "previous-validated-snapshot"`;
- `datasets.tafsir.stale = true`.

The exporter accepts this fallback only when the manifest points to the exact canonical `/offline-content/v1/tafsir.json` file, the declared count is at least 6,000, the file is a JSON array, and its actual row count matches the manifest. If any check fails, the entire snapshot refresh fails closed. Other datasets retain their normal minimum-row safety floors.

## Restoring live Tafsir

Do not seed or replace the database Tafsir corpus from an unverified source. Restore it only from a source with confirmed provenance, attribution, and redistribution rights, then import it through a reviewed migration/ingestion process. Once `quran_tafsir` contains at least 6,000 validated rows, the next offline snapshot run will automatically replace the retained snapshot and clear its stale marker.

## Third-party feed payloads never enter the repository

The repository is public. Raw payloads from a third-party content API (Quran Foundation, Sunnah.com or any other feed) must never be committed, in a migration, a fixture, an offline snapshot or a backup file. Their developer terms treat raw API data in a public repository or downloadable file as redistribution, and a committed file cannot be un-published without rewriting history.

Backups of production rows live outside the repository, in private storage only, and are described in an issue or PR body by row count, ids and a checksum rather than by content. Code that references a feed (parsers, contracts, tests) may keep small hand-written samples, never a live dump.
