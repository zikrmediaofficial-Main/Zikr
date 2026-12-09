# Backup, recovery and rollback runbook (OMNIS P12-03)

Scope: what the repository can restore on its own, and what must be confirmed in the provider dashboards. Items marked CONFIRM are not verifiable from the repo and must be checked by the owner.

## 1. What is recoverable from git and CI

| Asset | Recovery path | Source |
| --- | --- | --- |
| Application code | Redeploy a previous commit | `.github/workflows/release-finalization.yml` (manual release; it calls `.github/workflows/deploy-cloudflare.yml`), Cloudflare Workers deployment list |
| Database schema | Replay `supabase/migrations` in order | `pnpm supabase:migrations:check`, `.github/workflows/reconcile-supabase-migration-history.yml` |
| Quran tafsir seed data | Idempotent restore (ON CONFLICT DO UPDATE), safe to run twice | `.github/workflows/supabase-restore-seed-data.yml` (needs secret `SUPABASE_DB_URL`) |
| Android release assets | Guarded recovery dispatch | `.github/workflows/dispatch-android-release-recovery.yml` |
| Admin settings | Version history table | migration `20261125064252_zikr_admin_setting_versions.sql` |

### What is not backed up (decision, 2026-12-09)

The schema and the seeded content are recoverable from `supabase/migrations` and the seed workflows in the table above. Live rows are not backed up: auth users, profiles, admin settings, and any content edited in place exist only in the running project. A nightly dump was proposed and declined on 2026-12-09 to avoid the storage consumption, so this is a known and accepted exposure rather than an oversight.

One operational note from the same day: remove stored objects through the Storage API, never with a delete against `storage.objects`. Deleting the row removes the metadata and leaves the bytes in the object store, so the bucket looks empty while the quota stays spent.

## 2. Site rollback (code)

1. Roll the `zikr` and `zikr-admin` Workers back to the last known good version in the Cloudflare dashboard (Workers & Pages > Deployments; the exact rollback control is CONFIRM in the dashboard), or run the manual release workflow on the previous tag.
2. Do not delete environment variables during an incident: sensitive values cannot be read back.
3. Run `.github/workflows/supabase-production-health.yml` after the rollback to confirm the site and database respond.

## 3. Data recovery (database)

- The project runs on the Supabase Free plan (see `docs/SUPABASE_FREE_MIGRATION_FINAL_2026-09-29.md`). Checked read-only through the Supabase Management API on 2026-11-25: point-in-time recovery is disabled and the managed backup list is empty. There is NO managed backup. Re-CONFIRM after any plan change.
- Take a manual logical dump before any risky migration: `pg_dump` with `SUPABASE_DB_URL` (non-pooling), stored outside the repo and outside the same Supabase project.
- User-generated tables (profiles, favorites, kids progress, audit log) are not reproducible from git. They are the data at risk.

## 4. Restore drill (run quarterly, record the date here)

1. Create a scratch Supabase project.
2. Replay migrations, then run the seed restore workflow against it.
3. Load the latest manual dump and compare row counts of the user tables.
4. Record the result below. Last drill: NEVER RUN (no record found).

## 5. Incident steps

1. Freeze admin publishing: revoke `content.publish` from non-owner roles.
2. Roll back code (section 2) if the fault is in a release.
3. Check the admin audit log for what changed and who changed it.
4. Restore data only from a verified dump, into a scratch project first.
5. Write the incident outcome into this file.
