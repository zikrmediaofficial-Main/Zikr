# Cloudflare Source of Truth — ZIKR

Inventory verified: 29 December 2026  
Canonical host: https://zikrmediaofficial.dpdns.org  
Zone: zikrmediaofficial.dpdns.org (active; Free Website plan)  
Repository: zikrmediaofficial-Main/Zikr, branch main

This is the one detailed registry for ZIKR Cloudflare resources. Update it when a resource, route, binding, schedule, DNS record or deployment owner changes. Other architecture/deployment documents link here instead of keeping separate inventories.

## Production ownership

Production web traffic is served by Cloudflare Workers. GitHub main is the code source; .github/workflows/deploy-cloudflare.yml is the only production deployment pipeline.

| Resource | Sole responsibility | Decision |
|---|---|---|
| zikr | Public Next.js/OpenNext application on the canonical host | Keep |
| zikr-admin | Admin UI and /api/admin* on the same host | Keep separate to isolate the admin bundle |
| zikr-cron-trigger | Primary dispatcher for scheduled GitHub workflows; Cron every five minutes | Keep |
| zikr-queue-gateway | Secret-gated external D1 queue/ledger gateway | Keep independent of site deploy |
| zikr-static | Controlled static preview | Keep as sole documented Pages preview |
| zikr-staging-pages | Secondary branch-preview lane; no custom domain/current workflow owner found | Retirement candidate; verify consumers |

The four Workers are not four copies of the website. They have distinct request, security and lifecycle responsibilities. Do not collapse them into one Worker merely to reduce resource count.

## DNS, routes and preview

The active Zone is `zikrmediaofficial.dpdns.org`. The root host serves production; `preview.zikrmediaofficial.dpdns.org` is the preview hostname. This is a subdomain under dpdns.org, not a separately registered apex domain.

The live zone has **51 Worker routes**:
- 49 preview-host routes to `zikr`.
- 2 production routes to `zikr-admin`: `/admin*` and `/api/admin*`.

The exact audited snapshot is stored in [`cloudflare/routes.manifest.json`](../cloudflare/routes.manifest.json). Eight redundant child routes were removed after verifying each parent and child targeted the same `zikr` Worker:
- `/plans*` and `/prophets*` under `/p*`.
- `/en/prophets*`, `/en/prayer-times*`, `/en/plans*`, and `/en/poetry*` under `/en/p*`.
- `/kids/videos*` under `/kids*`.
- `/en/kids/videos*` under `/en/kids*`.

The remaining route snapshot contains no same-Worker nested-prefix duplicates. Do not replace these 49 preview routes with a blanket `preview.*/*` rule: static preview paths intentionally remain on Pages when no Worker route matches.

`zikr-static` is the canonical Pages preview. `zikr-staging-pages` is not a production/preview authority; keep it until branch links and external consumers have been checked, then retire it through a separate reversible change.

## D1, KV and R2

There is one D1 database resource:
- Name: zikr-queue
- ID: 148404f8-686e-49b0-bdf1-f885377c1e41

The public Worker uses one binding name, DB, for this database. It serves separate table contracts for queue/ledger, content_read_cache and content_cache_version. The additive `prayer_times_rate_limits` table stores only HMAC-derived actor UUIDs and atomic 60-second counters for the public prayer-times proxy; it retains one row per actor and performs best-effort hourly cleanup of actor rows inactive for more than seven days. The standalone zikr-queue-gateway Worker declares its own DB binding to the same database because bindings are configured per Worker. This is not a second database. Do not add CACHE_DB or another alias to the public Worker.

KV namespace zikr-next-inc-cache was not bound to any of the four Workers during the audit; it contained legacy incremental-cache keys. Current OpenNext configuration uses static-assets incremental caching. Treat KV as a retirement candidate, but verify external REST/API consumers before deletion.

R2 bucket zikr-opennext-cache was empty and unbound during the audit. Treat it as an unreferenced candidate, not as proof of a duplicate live cache.

No resource should be deleted only because its Worker binding is absent. Check repository references, GitHub variables/secrets, external API use, data retention and rollback needs first.

## Queue gateway

The queue translation/schema logic is shared in src/lib/queue-gateway; the business logic is not duplicated.

There are currently two ingress surfaces:
1. The standalone secret-gated zikr-queue-gateway Worker, intended for external automation that needs D1 without a full site deploy.
2. A compatibility route mounted in the public zikr Worker at /api/internal/queue.

The standalone Worker is the canonical external endpoint. Keep the compatibility route until every workflow, environment variable and external caller has been verified against the standalone URL; remove it only in a tested follow-up. Do not provision a second queue implementation or database.

## Scheduling

zikr-cron-trigger is the primary dispatch authority. Its Cron Trigger runs every five minutes and dispatches seven workflows: scheduler watchdog, social publisher fallback, site-content publisher, publishing stall guard, AI video generator at four daily UTC slots, video publish scheduler and site health.

The GitHub cron-worker-liveness.yml schedule is independent monitoring: it checks whether the Cloudflare dispatcher has dispatched expected work. It is not a second task scheduler.

Some target workflows still declare GitHub schedule fallbacks (including video and social publishing). These are intentional failover paths until Cloudflare dispatch reliability is proven over time. Keep them labelled and monitored as fallbacks; do not add more schedules or remove these until liveness and recovery are validated.

Manual dispatch remains the explicit recovery mechanism. Scheduler changes must include idempotency, overlap protection, missed-slot behavior and a tested recovery path.

## Security and observability baseline

Live Zone settings were read back from the Cloudflare API on 29 December 2026 after the security updates:
- SSL mode: Full; edge certificate status: Active.
- Minimum TLS: 1.2.
- Always Use HTTPS: enabled.
- `X-Content-Type-Options: nosniff`: enabled.
- HSTS: remains disabled; `include_subdomains` and `preload` remain false. Enable HSTS only after checking every served subdomain and client path.
- Custom firewall rules and an authentication rate-limit rule are active.
- Cloudflare Managed Free Ruleset (95 rules at the audit snapshot) is now attached to the `http_request_firewall_managed` entrypoint and runs at the latest Cloudflare-managed version. The custom-phase CI/TikTok verification skip rule remains in place.
- Workers Observability remains enabled at the existing 100% sampling rate. Query-string redaction is enabled and read back on all four Workers: `zikr`, `zikr-admin`, `zikr-cron-trigger`, and `zikr-queue-gateway`.
- No separate Cloudflare Access application for the admin host was found; app-level Supabase auth remains in place.
- Mail DNS records were absent (not a defect unless this Zone is used to send mail).

The repository PR adds protected-main gates to Cloudflare production operations, explicit confirmations for Pages preview and inactive Worker-version sampling, and a scan preventing the Supabase service-role key from entering public preview assets. The TLS/HTTPS/nosniff updates were applied directly to the live Zone and read back successfully; they are separate from the repository PR.

Still required:
1. Review managed-WAF event outcomes and tune only confirmed false positives; keep the existing CI/TikTok skip exception.
2. Review whether blocking GPTBot is an intentional content-discovery policy.
3. Reassess HSTS after verifying all served subdomains are HTTPS-ready; start without preload or includeSubDomains.

Any future dashboard change requires a fresh API read-back and verification date.

## Recent runtime signals

The 24-hour snapshot recorded 3,579 Worker error events, 565 warnings and 40 CPU-exceeded executions; 214 responses had status 503 and 24 had status 500. Recurring failures affected prayer-times, Kids content/video and Kids social-post routes. CPU pressure appeared on video, search, settings and reciters routes.

These counts are an incident baseline, not proof that the whole site is down. Fix route-specific failures and CPU-heavy handlers before widening routes or consolidating Worker bundles.

## Retirement queue (not yet deleted)

| Candidate | Evidence | Required proof before removal |
|---|---|---|
| zikr-staging-pages | No custom domain/current workflow owner found | No branch preview links or external consumers |
| zikr-next-inc-cache KV | No Worker binding; legacy keys remain | No REST/API/external consumer; required snapshot/export is complete |
| zikr-opennext-cache R2 | Empty and unbound | No external object API consumer or rollback dependency |
| Public Worker /api/internal/queue compatibility ingress | Duplicate ingress, shared logic | All callers target standalone gateway; smoke tests pass |
| GitHub workflow fallback schedules | Some duplicate Cloudflare primary schedule slots | Sustained liveness evidence and manual recovery validation |
| Preview route overlaps | Eight redundant nested child routes removed; 51 live routes remain with no duplicate same-Worker prefix patterns | No further action unless route ownership changes |

No deletion is part of this change. Retire each item independently with a rollback plan and fresh usage evidence.
