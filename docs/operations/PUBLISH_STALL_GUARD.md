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

## The slot alarm: was anything planned for the slot

A stall is "something was due and did not publish". The other failure is "nothing was
ever due", and the stall rule cannot see it: on 2026-12-18 the Friday 16:00 Cairo
slot produced nothing, nothing was overdue, and the guard was green.

So the guard also reads `video_publish_slots` and the queue over
`SLOT_LOOKBACK_HOURS` (default 24) and lists every slot occurrence with no row
planned for it. One issue, titled
`STALL: a publish slot passed with no row (<HH:MM> Cairo, <date>)`, updated in
place rather than one per slot, so a thin calendar cannot produce four issues a
day and get the alarm muted.

**A slot is covered by a plan, never by a publish.** A publish is the outcome, and
a film created and published at once fills the channel while leaving the slot
empty. A publish with no plan for the slot is recorded as a late publish and named
in the issue body: an outcome with no plan, which does not cover the slot.

A slot has **three** states, and the third is not a failure:

- **covered** - a queue row was scheduled for it (`scheduled_at` at the slot or
  inside `SLOT_TOLERANCE_MINUTES`, default 5, *before* it; a row whose time falls
  after the slot was written to catch up, not planned), or a
  `video_generation_requests` row carries the slot's `publish_slot_id` and was
  created before the slot. A stamp covers the *next* occurrence of its slot at or
  after the moment it was created - that is what a dispatch means, and it is why a
  request written a day ahead for tomorrow's 06:30 still counts.
- **uncovered** - nothing was planned for it. This opens the issue.
- **unjudged** - the record cannot answer the question. Publishing nulls the queue
  row's `scheduled_at` on success, so the row that worked stops carrying its slot
  time; the stamp that survives only exists from 2026-12-17T03:22:20Z, the first one in the table
  (`SLOT_STAMP_FLOOR` moves it). A slot older than the floor with no row is unjudged, listed with its
  reason, and never counted as empty. A failed stamp read makes every slot in the
  window unjudged for that run rather than switching the alarm off.

Calling missing evidence a failure is the same defect as calling a late publish a
cover, pointed the other way.

That rule was reversed on 2026-12-19 at the operator's instruction. The earlier
version counted a publish within `SLOT_COVER_MINUTES` (default 90) after a slot as
coverage, and it closed #1128 on a row that published 1m51s after its slot with no
row scheduled for it. `SLOT_COVER_MINUTES` is still read, but only to decide which
slot a late publish belongs to: each publish belongs to the latest slot at or
before it and no other, never to two.

The alarm is about the transition. A run is red only when the most recent slot is
empty *and* not already on the open issue; otherwise it exits 0 and says where the
fact is recorded. If the open issue cannot be read, that is an unknown, and an
unknown stays red.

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
