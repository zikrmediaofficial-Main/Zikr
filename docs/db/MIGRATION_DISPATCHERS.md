# Who can dispatch a migration

Every workflow in this repository that can send a migration file to the production database, what it can
apply, and what a blank input does. It exists because two dispatchers listed the same quarantined file and
only one of them was being looked at: a rule that lives in a lane's memory fails the first time nobody is
watching.

Read this before dispatching anything here. The companion record is the header of
`supabase/migrations/20261216120000_arabic_search_hamza_fold.sql`, which says that file must never be
dispatched on this instance; either record points at the other.

| Workflow | Trigger inputs | What it can apply | Blank input applies |
|---|---|---|---|
| `apply-corpus-narrative-migrations.yml` | `only`, `backfill` | The files named in `only`, or the whole `MIGRATIONS` list with `only=all` | Nothing. `backfill` alone records rows without running any file. |
| `apply-library-search-migration.yml` | `only` | The files named in `only`, or the two-file list with `only=all` | Nothing. |
| `apply-hadith-index-migrations.yml` | none | Its two hadith index files, on every dispatch | Not applicable - the dispatch is the instruction. |
| `apply-tiktok-provider-migration.yml` | none | `20261212083000_tiktok_oauth_provider_allowed.sql`, on every dispatch | Not applicable - the dispatch is the instruction. |
| `apply-videos-public-read-policy.yml` | none | `20261212110000_videos_public_read_audience_marker.sql`, on every dispatch | Not applicable - the dispatch is the instruction. |

## Rules that follow from the table

- A workflow with an `only` input applies nothing unless the caller names files. Applying a list requires
  the word `all`, typed on purpose.
- A workflow with no inputs applies exactly what the table says it applies. That is a fixed list, so it must
  never contain a file this repository has recorded as never to be dispatched here.
- `20261216120000_arabic_search_hamza_fold.sql` appears in no dispatcher. Its row is in
  `supabase_migrations.schema_migrations` as backfilled on 2026-12-15, with the batch repair named in the
  row itself, and the file's header says why it must not run on this instance.
- Adding a dispatcher, or a file to one, means editing this table in the same commit.
  `scripts/tests/migration-dispatch-guard.test.mjs` fails when a dispatcher is missing from the table, when
  an apply step is not gated by its input, or when the quarantined file reappears in any list.
