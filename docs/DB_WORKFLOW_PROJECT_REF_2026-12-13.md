# Why the corpus migrations never applied (2026-12-13)

Short version: `apply-corpus-narrative-migrations.yml` read its project ref from
`secrets.SUPABASE_PROJECT_REF`, and that secret was never set. Every dispatch the workflow
ever received failed on its first request with `Cannot POST /v1/projects//database/query`,
HTTP 404, because the URL had an empty project ref. The corpus was written, reviewed and
merged, and the database never saw it.

## The part worth remembering

The reason the ref was a secret is a test. `scripts/tests/github-workflow-dispatch-policy.test.ts`
forbids `secrets.` and `github.token` in workflow- or job-level `env`, on the sound principle
that a secret should be scoped to the step that needs it. So the ref was moved out of job env
into the steps, still pointing at a secret that did not exist.

The test passed. The workflow could never have worked. Both were true at the same time, and
nothing reported the conflict, because the test measured where the secret was written rather
than whether the value existed.

## The rule that came out of it

The Supabase project ref is not a secret. It appears in public URLs and in every deployed
bundle. Name it literally at job level, the way `db-query.yml`,
`apply-hadith-index-migrations.yml` and the other working db workflows already do:

```yaml
jobs:
  apply:
    runs-on: ubuntu-latest
    env:
      PROJECT_REF: zqtssvlvmkzeeyqghqfk
```

The policy test permits this: it forbids `secrets.` and `github.token` in that position, not
a literal. If you are here to move the ref back into a secret, that is the change that breaks
the workflow again.

`SUPABASE_ACCESS_TOKEN` is a real secret and stays step-scoped. It works.

## How to tell whether a migration actually applied

A green workflow conclusion is not evidence here, and neither is a merge. Dispatch the
workflow with an explicit `only=` filename, then read the state back:

1. Dispatch `apply-corpus-narrative-migrations.yml` with
   `only=supabase/migrations/<file>.sql`. Read the run log for
   `management query http status: 201` and `migrations applied inside one transaction each`.
   A 404 means the project ref is empty again.
2. Read the schema back through `db-query.yml`, which is a dispatch with a `sql` input and is
   read-only by default. For a constraint:

   ```sql
   select c.conname, pg_get_constraintdef(c.oid) as def
   from pg_constraint c join pg_class t on t.oid = c.conrelid
   where t.relname = 'prophet_sections' and c.contype = 'c';
   ```

3. Compare the definition you get with the one the migration claims to write. Not the
   workflow's conclusion, the database's own answer.

The widen migration was applied and read back this way on 2026-12-13: nine values
(`biography, miracles, teachings, stories, legacy, death, virtues, weak_reports, contested`),
run 49116050292 for the apply and 49116122755 for the read-back.

## Also true of this workflow

Its `MIGRATIONS` list is hardcoded. A file that is merged but not named there is not applied
by a dispatch with an empty `only`, so a new migration has to be added to the list as well as
merged. `20261215990000_prophet_sections_section_type_widen.sql` is now first in it, because a
constraint widened after the inserts it protects protects nothing.
