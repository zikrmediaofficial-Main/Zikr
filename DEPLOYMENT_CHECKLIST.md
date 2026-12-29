# ZIKR deployment checklist

Canonical production URL: https://zikrmediaofficial.dpdns.org

Cloudflare Workers is the canonical production host. GitHub repository zikrmediaofficial-Main/Zikr, branch main, is the only application source. Cloudflare Pages is preview-only. Vercel is legacy and must not receive production deployments.

## Before deployment

| Area | Required verification |
|---|---|
| Repository | Reviewed PR based on current main; no generated files or secrets staged |
| Dependencies | pnpm install --frozen-lockfile completes without lockfile drift |
| Quality | ZIKR Quality Gate, branch lint, workflow/config guards, typecheck and relevant tests pass on exact head SHA |
| OpenNext | pnpm cf:build succeeds and generated assets match the static-pages manifest |
| Wrangler | Use the repository-pinned Wrangler version and intended config; packaging/dry-run check passes before production upload |
| D1 | Public Worker has exactly one DB binding for zikr-queue; queue gateway has its own Worker-scoped DB binding to the same D1 ID |
| Preview | zikr-static is the canonical Pages preview; build runs the public-asset service-role secret scan |
| Routes | Live Zone Worker routes match `cloudflare/routes.manifest.json`; no redundant nested preview patterns; admin routes remain on the production host |
| Credentials | Cloudflare API token/account ID are protected GitHub secrets scoped to the steps that need them |
| Auth | Supabase site_url and redirect allowlist include the canonical production host and native callback |
| Runtime | No unreviewed changes to DNS, routes, Worker bindings, D1 schema, Pages domains, Cron schedules or secrets |

## Production deployment ownership

.github/workflows/deploy-cloudflare.yml is the only production deployment workflow. It deploys the public Worker, admin Worker, cron dispatcher and queue gateway.

- Only protected main or an approved deploy-candidate tag whose SHA is already reachable from main.
- A failed main-history lookup or failed provenance proof refuses candidate deployment.
- The production environment protects the mutation job.
- The public/admin deployment pair remains serialized; do not cancel between uploads.
- The production mutation lock remains shared with the post-deploy rollback workflow.
- Post-deploy checks verify exact served commit, Worker health, canonical host and 100% traffic allocation.

A successful build is not a successful release. A merged commit is not a successful release. Release evidence is the exact SHA returned by the canonical production Worker after deploy and the green post-deploy verification.

## Runtime workers

| Worker | Operational check |
|---|---|
| zikr | Canonical homepage and /api/health return successfully; served SHA matches deployment |
| zikr-admin | /admin and /api/admin routes load with the same host-scoped login session |
| zikr-cron-trigger | Cron fires every five minutes; liveness monitor sees recent expected dispatches |
| zikr-queue-gateway | /health identifies the gateway; wrong secret returns 403; missing secret fails deployment |

Cloudflare Cron is the primary scheduler for repository workflows. Existing GitHub schedules are temporary fallbacks only where documented in CLOUDFLARE_SOURCE_OF_TRUTH.md. The liveness workflow is an independent monitor, not a second task scheduler. Manual dispatch remains the controlled recovery path.

## Data, storage and cache

- Supabase PostgreSQL remains the application data source of truth.
- Cloudflare D1 zikr-queue stores queue/ledger and bounded content-cache tables.
- Use one DB binding name inside the public Worker; do not add aliases such as CACHE_DB to the same database.
- The separately deployed queue gateway declares its own DB binding because Cloudflare bindings are Worker-scoped.
- Do not delete the unbound KV namespace or empty R2 bucket until external API, CI and runtime consumers have been checked.
- Cache changes preserve queue write budget, last-known-good behavior, invalidation semantics and stale ceilings.

## Security and observability

Verify the Cloudflare zone has:
- Minimum TLS 1.2 or newer.
- Always Use HTTPS enabled.
- HSTS only after confirming every served subdomain is HTTPS-ready; do not enable preload or include-subdomains without separate review.
- Managed WAF protections appropriate to the account plan, alongside existing custom rules and authentication rate limits.
- Query-string redaction enabled where values may contain location, auth or user data.
- No Worker secrets/service-role keys in public assets, logs or environment output.

Dashboard changes require a fresh read-back from Cloudflare and a recorded verification date. Do not claim a setting is enabled based only on repository config.

## Rollback and failure handling

- Use Worker version/deployment controls and the known-good artifact; do not redeploy an old local directory.
- If the public/admin pair fails part-way, preserve the production lock and restore the known-good pair; never cancel between uploads.
- If exact served SHA differs from approved SHA, release is incomplete.
- For 5xx or CPU-exceeded errors, inspect Observability by route before changing routes, cache rules or Worker bundles.
- If D1 fails, confirm queue/ledger and page-cache impacts independently before changing bindings.
- If Cloudflare Cron misses a dispatch, inspect liveness evidence before changing schedule. Do not add another primary scheduler.

## Release evidence

Record the PR and merge commit, exact Worker version IDs, served commit SHA, Cloudflare workflow run, /api/health response, public/admin smoke results, queue-gateway health check, Cron liveness window, D1 binding ID and unresolved warnings.


## Known limitation: service worker registration behind bot protection (2026-12-13)

On the production hostname, `fetch("/sw.js")` answers 200 but `navigator.serviceWorker.register("/sw.js")` answers 403 for clients the Cloudflare edge distrusts. Chrome's own netlog shows the failing request: `GET /sw.js` with `Accept: */*` and `Service-Worker: script`, answered 403 in 9 ms by the Cloudflare edge.

It is not this repository. `curl` with the same service-worker request headers answers 200 with `text/javascript`, `src/proxy.ts` excludes any path ending `.js`, and two different same-origin JavaScript paths fail registration the same way, so it is origin-level rather than file-level.

The consequence is the part worth keeping: **the offline pack may not register for those clients while every check stays green.** No gate measures service-worker registration, so a visitor can lose offline support and nothing reports it.

The Free plan's Bot Fight Mode cannot be bypassed with a WAF skip rule, so the only supported fix is a zone-wide bot-protection change, which is a larger decision than this limitation warrants. Re-test before concluding it still holds: a browser that registers successfully on the hostname means it no longer applies.
