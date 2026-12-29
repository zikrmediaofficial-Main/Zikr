# ZIKR Source of Truth

## Canonical source

- GitHub repository: zikrmediaofficial-Main/Zikr
- Production branch: main
- Web hosting and edge runtime: Cloudflare Workers (OpenNext)
- Canonical production URL: https://zikrmediaofficial.dpdns.org
- Cloudflare zone: zikrmediaofficial.dpdns.org
- Production Supabase project: ntflviervzcsrxndbpuk

The GitHub main branch is the only application source of truth. A production deployment is valid only when the served Worker reports the exact approved commit SHA.

## Cloudflare production services

| Service | Responsibility |
|---|---|
| zikr | Public Next.js/OpenNext site |
| zikr-admin | Admin UI and admin API routes on the canonical host |
| zikr-cron-trigger | Primary dispatcher for repository automation |
| zikr-queue-gateway | Secret-gated D1 queue gateway for external automation |
| zikr-static | Static preview only; not production |
| zikr-staging-pages | Secondary Pages lane under review; not production |

Detailed resource ownership, routes, shared database bindings, scheduler policy, security posture and decommission checks are maintained only in CLOUDFLARE_SOURCE_OF_TRUTH.md.

## Deployment rule

1. Changes enter through a reviewed PR targeting main.
2. Required quality checks pass on the exact PR head.
3. Merge updates main; the controlled Cloudflare workflow deploys the public Worker, admin Worker, cron dispatcher and queue gateway under one serialized production lock.
4. Post-deploy verification confirms the canonical hostname, Worker health, 100% traffic allocation and exact deployed commit SHA.
5. A merge is not deployment evidence. Do not mark a release complete until the served-commit check passes.

Cloudflare production credentials remain in protected GitHub secret storage and are scoped to steps that need them. Never commit credential values or print them in job logs.

## Legacy platforms

Vercel is legacy infrastructure/reference material only. It is not the production host, deploy target or source of truth. Do not restore Vercel Git deployment or point production DNS to a Vercel deployment. Historical project metadata and deployments may remain for forensic/rollback reference, but they are not live authority.

Cloudflare Pages is not a second production host. zikr-static is used for a controlled static preview; zikr-staging-pages is a retirement candidate pending a final consumer check.

## Runtime data

Supabase project ntflviervzcsrxndbpuk is the application's PostgreSQL/Auth authority. Cloudflare D1 database zikr-queue holds the queue/ledger and Worker-side content-cache tables; it is not a replacement for the full application database. The public Worker uses one DB binding for this D1 resource. The separately deployed queue gateway declares its own Worker-scoped DB binding to the same database.

## Change workflow

- Make non-trivial changes on an infrastructure/feature branch and open a PR.
- Merge only after tests, static/build parity and applicable security checks pass.
- Do not merge unrelated branches merely to reduce branch count.
- Do not deploy a Pages preview as production.
- Do not delete an unbound resource until repository, workflow, API and external-consumer references have been checked.
- Preserve production rollback artifacts and exact deployment SHAs.
