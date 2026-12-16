# Publish stall guard

Publishing is drained by two triggers: the publisher's own GitHub schedule, which
GitHub delivers far less often than its cron asks (21 runs on 2026-12-10 against
288 ticks), and the app's five-minute external trigger, which is the one that
actually keeps the cadence. If both go quiet, nothing announces it. The guard
watches the queue itself.

- Workflow: `.github/workflows/publish-stall-guard.yml`, hourly at `:23` UTC plus
  manual dispatch. Runs on the `production` environment.
- Script: `scripts/jobs/publish-stall-guard.ts`.
- Tests: `scripts/tests/publish-stall-guard.test.ts` (the rule),
  `scripts/tests/publish-stall-guard-auth.test.ts` (the credential rule) and
  `scripts/tests/publish-stall-guard-issue.test.ts` (the issue path).

## The rule

A stall is either of:

1. a queued row more than `STALL_GRACE_MINUTES` (default 90) past its
   `scheduled_at`, or
2. rows waiting in the queue and nothing published for `STALL_SILENCE_HOURS`
   (default 14, longer than the biggest gap in the daily schedule: 18:00 to 06:30).

An empty queue is never a stall.

### A held row is not a stall

A row that was deliberately held sits at `scheduled_at` 2099-01-01 and carries `metadata.heldAt`, `metadata.heldFromScheduledAt` and `metadata.holdReason`. It is not due, so it is not late, and this guard should not name it. If a report does name one, the hold is showing through rather than a new stall: read `metadata.holdReason` before touching the row, and never restore the schedule just to make the guard quiet.

## What a stall does

- Opens one GitHub issue titled `STALL: publishing stopped (<row id>)`, with the
  guard's JSON, the row's `scheduled_at` and the last publish time in the body.
  Later stalls comment on that same issue instead of opening another one.
- Requests one publisher run as a self-heal.
- Fails the run, so it also shows red in Actions.

The next green guard run closes the STALL issue automatically.

## A rejected credential alerts on the failed attempt

The stall rule waits for a row to be overdue, which is at least
`STALL_GRACE_MINUTES` of nothing publishing. A credential that has been revoked
never gets there on its own: the publisher retries, gets the same refusal, and
every run reports success. On 2026-12-16 a revoked YouTube refresh token went
unnoticed for hours that way.

So the guard also reads rows that failed or partially published in the last
`STALL_AUTH_LOOKBACK_HOURS` (default 6) and alerts when a platform refused the
stored credential: `invalid_grant`, an expired page token, a 401. The alert
names the platform, the provider's error and where to reconnect, comments on the
same single STALL issue, and fails the run.

Two deliberate choices:

- **A transient error does not alert.** A timeout, a 502, a rate limit or a
  quota blip usually clears on the next attempt, and an alarm that fires on them
  is an alarm people switch off. Those stay with the stall rule, which notices if
  they stop clearing.
- **No publisher run is requested for it.** A retry cannot fix a rejected
  credential, so the guard does not ask for one. The stall self-heal is unchanged.

If the failed-row read itself fails, the guard says so in its log line and runs
the stall rule anyway: a read that broke must not hold back the alarm that works.

The issue uses the workflow's own `GITHUB_TOKEN` (`issues: write`), so no secret
is needed. That is the alert that reaches a person today.

## Switching on email or webhook alerts

The guard already tries both. Either one starts working as soon as these
environment names are set as repository or `production`-environment secrets, with
no code change:

- Webhook: `ADMIN_QUEUE_ALERT_WEBHOOK_URL` and `ADMIN_QUEUE_ALERT_WEBHOOK_SECRET`
  (sent as the `X-Zikr-Alert-Secret` header). `ADMIN_ALERT_WEBHOOK_URL` also works
  for the URL.
- Email (Resend): `RESEND_API_KEY`, plus `ADMIN_QUEUE_ALERT_EMAIL_TO` and
  `ADMIN_QUEUE_ALERT_EMAIL_FROM`.

The guard prints which of these it found on every run, under `channels` in its log
line, so the day a key is added it is visible in one run's log.
