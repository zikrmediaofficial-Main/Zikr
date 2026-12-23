# ZIKR — System Dependency and Ownership Map

This is the working dependency map for remediation. It describes logical dependencies; each node's live state and exact data contract must still be verified before mutation.

## High-level system flow

```text
Reader / Admin / Mobile
        |
        v
Cloudflare public Worker (zikr) ---- Admin Worker (zikr-admin)
        |                                  |
        |                                  +--> Admin routes/assets and server-side API
        |
        +--> Next.js / OpenNext assets and runtime
        |
        +--> Supabase REST / PostgreSQL / Auth / Storage
        |
        +--> D1 cache + D1 queue/cache gateway bindings
        |
        +--> Cloudinary media delivery and storage
        |
        +--> external providers: Gemini/AI Gateway, YouTube, Facebook, TikTok,
             audio/recitation, geocoding/maps where enabled

GitHub Actions <---- dispatch API <---- Cloudflare cron-trigger Worker
        |
        +--> Quality gates, controlled release, video generation, social publishing,
             content publishing, sync, health, monitoring, migration/recovery workflows

CircleCI
        +--> application build/docs and Android/release lanes as configured

Supabase pg_cron
        +--> prayer notifications / source-verification workloads as configured
```

## Queue backend ownership — observed configuration on 2026-12-23

The queue client supports three explicit modes (`postgres`, `d1`, and legacy `supabase`) plus a default that selects D1 when a gateway URL is configured, otherwise legacy Supabase REST. Do not assume every call site uses the same backend.

Current production workflow source explicitly sets `QUEUE_BACKEND=postgres` and `SUPABASE_DB_URL` for the queue-related execution steps in:
- `generate-ai-video.yml` — autonomous generation runner;
- `publish-social.yml` — social queue/publisher work;
- `publish-site-content.yml` — site content queue publisher;
- `publish-stall-guard.yml` — queue inspection and stall detection.

The Postgres adapter (`src/lib/queue-pg/client.ts`) is Node-only and must be registered by runner scripts before the first queue call. The client module deliberately avoids importing the driver into the Cloudflare Worker bundle.

The D1 gateway remains in the code and in the public Worker:
- `worker.ts` routes `/api/internal/queue` to the queue gateway handler;
- `wrangler.jsonc` provides D1 bindings to the public Worker;
- `wrangler.admin.jsonc` does not declare the same D1 bindings;
- `src/lib/queue-d1/client.ts` supports the `d1` mode and selects it by default when a queue gateway URL exists.

**Do not describe this as a single global backend switch.** The current source shows Postgres for the Node production runners and a D1 gateway capability for Worker/request paths. Whether D1 is an admin-facing fallback, an independently writable path, or a mirrored cache for each specific table must be proven table-by-table before changing it.

The dated `docs/QUEUE_BACKEND_FLIP_2026-12-21.md` still says "Nothing here is flipped" and should be reconciled with current source, the D1 refresh workflow, and per-table write ownership. Track the reconciliation in [issue #2012](https://github.com/zikrmediaofficial-Main/Zikr/issues/2012). Until resolved, do not run a D1/Postgres direction change or restart a mirror without a zero-diff and version/ownership proof.

## Core components and contracts

| Component | Main responsibility | Depends on | Must be proven |
|---|---|---|---|
| `main` | canonical source and release candidate | PR + required checks | exact source SHA and merged PR provenance |
| Next.js app | public pages, admin pages, route handlers, server actions | Supabase, D1/cache, providers, Workers | route and interaction behavior in real runtime |
| Public Worker `zikr` | public delivery, runtime routes, D1/cache/queue gateway | OpenNext assets, D1 bindings, runtime variables/secrets | public host routing, cache and API contract |
| Admin Worker `zikr-admin` | admin application delivery/routing | admin asset build, runtime configuration, server-side APIs | all admin client assets and privileged routes resolve correctly |
| Supabase PostgreSQL | canonical application data/schema where declared | migrations, roles, RLS, triggers, connection and quotas | production schema and data integrity |
| Supabase Auth | user identity/session/OAuth | live site URL, redirects, provider grants, secrets | real login, refresh, logout, callback and role tests |
| D1 | edge cache and queue gateway/mirror according to table ownership | Worker bindings, D1 schema, queue gateway | entity-by-entity source of truth, consistency, retry/idempotency |
| Supabase Storage / Cloudinary | media and file storage/delivery | bucket policies, credentials, media catalog | ownership, access, retention, URL stability, cleanup safeguards |
| GitHub Actions | CI, controlled release, scheduled/dispatchable workers | repo secrets/environments, GitHub API token, Cloudflare/Supabase/provider access | workflow state, triggers, concurrency, exact SHA and provider-side effect |
| Cloudflare cron-trigger | dispatch fallback/automation targets | Worker cron, GitHub API credential | one dispatch per due boundary; retries and duplicate prevention |
| CircleCI | build/docs, Android, sync and configured release gates | contexts, credentials, artifacts | effective schedule and non-overlap with GitHub Actions |
| Supabase pg_cron | database-owned scheduled tasks | database extensions, functions, secrets, edge functions | active schedule, last run, liveness, failure delivery |
| External APIs | AI, social, recitation, maps/geocoding, video providers | OAuth/API credentials, quotas, scopes | provider acceptance, quota, retry and revocation behavior |

## Important cross-system paths to trace

### Content read path
`Public route → Next.js service → Supabase read or approved local/D1 fallback → cache → rendered page`

For every content entity, document the canonical writer, source-of-truth table/file, mirror, cache key/version, fallback age limit, and what the UI displays when both live and fallback reads fail.

### Video production path
`generation request → GitHub video worker → queue/state store → source/script/provider/voice/render → automated QA → Cloudinary/media catalog → public listing/detail`

A generated MP4 is not publish-ready until its source, rights, audience, QA fingerprint, storage object, and public metadata agree.

### Social publishing path
`approved video/content → social queue → publisher readiness/OAuth → platform-specific publish → provider response/remote ID → delivery ledger → insights sync`

Retry only the failed platform target. Provider-side state is the evidence for successful publishing, not an internal queue row.

### Admin operation path
`Admin UI → authenticated route/server action → RBAC/MFA/step-up → server-side data service → RLS/service-role boundary → audit event`

Enforce authorization at server/database boundaries; UI visibility is not authorization.

### Database migration path
`migration PR → migration validation/replay → merge to main → separately authorized apply/reconciliation workflow → verify production effect → post-migration schema/data checks`

Never infer production application from Git history or migration ledger alone.

### Deployment path
`main merge → required CI → explicit release authorization → exact-SHA build → paired public/admin artifact deployment → asset proof → deployed commit/route smoke → monitoring`

The production deployment trigger is deliberately not an ordinary automatic consequence of a merge.

## Ownership rules

- `supabase/migrations/` is the canonical deployable SQL migration chain.
- GitHub Actions is the source verification and controlled release owner as configured in current workflows.
- The Cloudflare cron-trigger is an external dispatch mechanism; reconcile its dispatch targets with workflow schedules and guards before changing either.
- Do not add a second scheduler or consumer for production video/social queues.
- Supabase pg_cron owns database-defined schedules only where documented; confirm live active state.
- Public Worker and Admin Worker are separate deployment surfaces; share bindings only when code use and least-privilege review justify them.
- D1 may be a cache, mirror, or queue store depending on the entity. Do not describe all D1 data as disposable cache until its writer/consumer contract is proven.
- The source branch does not own production state. Production state must be verified at the provider.

## Change-impact checklist

Before changing a node, follow all incoming and outgoing edges:

- [ ] UI routes/components that read/write it.
- [ ] Server services, API handlers, actions, and proxy/middleware.
- [ ] Supabase tables, views, RPCs, functions, triggers, grants, RLS policies, indexes, and migrations.
- [ ] D1 tables, bindings, mirror jobs, queue producers/consumers, and cache version/purge paths.
- [ ] Workers, routes, secrets, environment variables, cron triggers, and deployment artifacts.
- [ ] GitHub Actions, CircleCI, Supabase pg_cron, and any other scheduled dispatcher.
- [ ] External provider scopes, rate limits, callbacks, webhooks, and provider-side state.
- [ ] Tests, docs, dashboards, alerts, recovery/rollback and retention jobs.
- [ ] Arabic/English, public/admin, web/mobile, online/offline consumers.

A dependency is not considered resolved until the changed behavior is tested from the consumer side as well as at the component that implements it.
