# ZIKR — Phase Closure and Acceptance Matrix

This file defines the minimum evidence required before a phase can be marked complete. It does not replace feature-specific tests, human review, or production authorization.

## Universal closure checklist

A phase is **OPEN** until every applicable item below is evidenced:

- [ ] Scope is explicit: requirements, acceptance criteria, exclusions, and affected routes/features.
- [ ] Change-impact list includes source files, generated files, APIs, environment variables, database tables/views/functions/triggers/policies, D1, Workers, workflows, external providers, and public/admin/mobile consumers as applicable.
- [ ] Canonical owner and source of truth are identified for every changed data flow or automation.
- [ ] Data migration, compatibility window, backfill, retention, and rollback are reviewed where applicable.
- [ ] Security review covers authentication, authorization, RLS/grants, secrets, personal data, and destructive operations as applicable.
- [ ] Tests are selected from existing contracts first; new tests are added only for uncovered behavior.
- [ ] Negative/failure-path tests prove the guard can fail for the defect it claims to prevent.
- [ ] Build, type-check, lint, unit/contract/integration tests relevant to the change pass.
- [ ] Real-provider or production-like behavior is verified where local tests cannot establish the claim.
- [ ] Resource consumption is measured before/after if requests, CPU, storage, egress, writes, or provider usage can change.
- [ ] PR states risk, evidence, release/deployment requirement, monitoring, and recovery.
- [ ] The PR is merged into `main`; the resulting `main` commit is rechecked.
- [ ] The branch is deleted after merge/close; no completed work is left on an orphaned branch.
- [ ] Required deployment, migration, and runtime verification are complete; merge is not misrepresented as deployment.
- [ ] Documentation and ownership ledgers reflect the verified final state.

## Phase acceptance criteria

| Phase | Required evidence before closure | Explicit stop condition |
|---|---|---|
| 0 — Governance and inventory | Repository/branch/PR baseline; file and workflow inventory; canonical architecture and source-of-truth map; dependency map; contradiction register; CI evidence; access limitations documented | Any critical runtime surface, automation owner, or data source remains unknown |
| 1 — Toolchain/deploy | Frozen install; toolchain pin; build artifact proof; public/admin Worker asset proof; exact-SHA release gate; route smoke; rollback proof | Build depends on hidden local artifacts, deployment artifact mismatch, or rollback is unproven |
| 2 — Database/migrations | Backup restore evidence; migration chain replay; production schema comparison; migration effect proof; type/schema contracts; data integrity checks | Unexplained migration history/schema drift, unverified restore, or destructive SQL without approval |
| 3 — Security/schedulers | RLS/grant/function/view audit; role matrix; auth/OAuth tests; secret boundary checks; scheduler ownership and liveness; duplicate/idempotency tests | Public access is broader than intended or any production job lacks a single owner and tested idempotency |
| 4 — Data/cache/queues | Entity source-of-truth map; D1/Postgres reconciliation; error/fallback tests; invalidation tests; queue retry/idempotency evidence | A mirror can silently override newer data, a failed read masquerades as empty, or writes can duplicate |
| 5 — Content | Provenance/source checks; duplicate/relationship checks; Arabic/English integrity; publication state checks; editorial approval rules | Religious/editorial source is unknown or unverified content can be published as authoritative |
| 6 — Studio/video | End-to-end generated asset; source/input trace; QA report; storage proof; failed-job recovery; idempotency; media fingerprint; cost measurement | Asset or QA state cannot be traced, failed jobs corrupt state, or child-directed gate can be bypassed |
| 7 — Social | Provider-side post verification per enabled platform; OAuth scope/readiness proof; per-target result ledger; retry-only-failure test; insights provenance | Duplicate publish is possible or provider success cannot be reconciled with internal state |
| 8 — Admin | Route and control inventory; role-by-role tests; API/server-action authorization; audit evidence; destructive action recovery | Visible controls are inert/misleading or authorization exists only in the UI |
| 9 — Public UX | Full route inventory walk; Arabic/English coverage; real-browser interaction tests; responsive/accessibility checks; graceful failure states | Any critical route/action is broken or test results rely only on HTTP 200 |
| 10 — Mobile/offline | Android/iOS build evidence as applicable; signature/version checks; offline pack integrity; online/offline transition; device smoke | Install/update/signing fails or sync can lose/duplicate user data |
| 11 — Performance/SEO | Sitemap/canonical/hreflang checks; indexability review; representative performance measurements; resource before/after; cost and privacy checks | Crawlable URLs resolve to errors/duplicates or resource cost rises without a measured justification |
| 12 — Integrated release | Full verification on exact SHA; cross-system test evidence; live commit identity; admin/public assets; smoke/health/scheduler; backup/rollback and release evidence | Any required gate is red/missing, deployment is not exact-SHA verified, or release authorization is absent |

## Phase status vocabulary

- **NOT STARTED** — work has not begun.
- **IN PROGRESS** — work is active; scope and owner are recorded.
- **BLOCKED** — a documented dependency, permission, provider, or safety issue prevents progress.
- **READY FOR REVIEW** — code and evidence are complete; PR is ready and all required checks are running or green.
- **MERGED — VERIFYING** — merged to `main`; post-merge checks/runtime evidence are still pending.
- **CLOSED** — all universal and phase-specific closure criteria are satisfied.
- **REOPENED** — a new regression, changed external contract, or new requirement affects a previously closed phase. Reopening must name the specific change; it does not erase the prior closeout evidence.

## Required PR evidence

Every PR body must answer:

1. What defect or requirement is addressed?
2. Which files, routes, data objects, providers, and automations are affected?
3. What is the source of truth and who owns the changed behavior?
4. What tests were run, and what failure case proves the guard works?
5. What changed in production behavior, cost, resource consumption, or permissions?
6. Is a migration, environment change, manual provider action, or production release required?
7. What is the rollback/recovery path?
8. What is the post-merge verification evidence?

## Prohibited closeout shortcuts

- A green build is not proof that an external provider operation worked.
- A successful deploy is not proof that the intended commit is being served.
- A migration file in `main` is not proof it was applied.
- A row in an internal audit/queue table is not proof the provider accepted the operation.
- A route returning 200 is not proof that useful content or working interactions are present.
- A skipped test/job is not a pass.
- A phase cannot be closed while a known critical defect is deferred without explicit owner acceptance.
