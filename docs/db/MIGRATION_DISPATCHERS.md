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
| `apply-supabase-migration.yml` | `migration`, `dry_run` | Exactly the one file named in `migration`, refused unless it is `supabase/migrations/<14 digits>_<name>.sql`, present at the commit, and creates a constraint, an index, a trigger or a function it can read back | Nothing. An empty input is refused before the token is read; `dry_run=true` prints the file and what would be verified without applying anything. |

### The generic dispatcher, and why it is the one to reach for

`apply-supabase-migration.yml` takes a filename instead of a list. It exists because every other dispatcher
in this table carried a hardcoded list, which made applying a migration mean writing a workflow first; on
2026-12-18 a merged migration waited behind that edit while the deploy that needed it waited behind the
migration. It also writes the `schema_migrations` row itself in the same run, since the management query
endpoint does not touch the ledger, and it prints the definitions it reads back - `pg_get_constraintdef`
with an assertion that every literal the file allows appears in it, `pg_get_indexdef` with `indisvalid` and
`indisready`, `pg_get_triggerdef` with `tgenabled` - so a green run carries its own evidence.

A function is the fourth kind of object, and the hardest to prove, because it has no name-and-shape check
that means anything: a function that exists with the wrong body is the same lie as a trigger that exists
and does nothing. So the workflow reads `pg_get_functiondef` for every function the file names **before**
it applies anything, then reads it again afterwards, prints both digests, and asserts that the definition
the catalog now holds contains the body the file declares and does not contain the definition it replaced.
That pair is the proof: the after-body alone cannot tell an apply that wrote the body from an apply that
found it already there. On 2026-12-19 this is what turned `20261219023000_offline_export_page_direction_and_empty_where.sql`
from a file whose object the route could not prove into an apply that printed the replaced body and the
new one.

## Execution authorization

Every migration dispatcher must run from `refs/heads/main` and inside the protected GitHub `production` environment. A manual dispatch from a feature branch is skipped at the job level, before production environment credentials are made available. This is enforced by `scripts/tests/migration-dispatch-guard.test.mjs`; adding a new dispatcher without both controls fails the test.

This ref/environment guard is separate from the per-file allowlist, typed inputs, dry-run, and post-apply effect verification below. All of those controls remain required.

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
