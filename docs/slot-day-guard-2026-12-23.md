# One generation request per publish slot per Cairo day

**2026-12-23.** The rule, the writer that survives it, and what four red builds taught about the
guards that caught this change. Written down because the branch will be squash-merged and the commit
messages that carry this account will not survive it.

## The rule

`video_publish_slot_dispatches` is unique on `(slot_id, slot_date)`, so the scheduler cannot dispatch
one slot twice. Nothing protected `video_generation_requests`, the table that dispatch writes into.
The worker's own six-hourly run never reads the dispatch ledger, and its automation key is
`type:day:ordinal` with an ordinal that moves as the day fills, so a second writer could mint a second
row for the same slot and day without colliding with anything. Two rows for one slot are two films for
one publish time, and the scheduler's reconcile check would then report the slot as covered.

So the rule is a partial unique index - the only form of it that holds whichever path writes:

```sql
create unique index video_generation_requests_slot_day_unique
  on public.video_generation_requests (publish_slot_id, ((created_at at time zone 'Africa/Cairo')::date))
  where publish_slot_id is not null;
```

The Cairo day, not the UTC day: a slot's publish date is a Cairo wall-clock fact while the table stores
instants, and a UTC key would split one Cairo evening across two days and let the second film through.

## The writer

A unique violation thrown out of a generation run is a silent slot, which is the failure nobody can
see. So `src/features/videos/services/slot-request-guard.ts` gives the writers `isSlotDayConflict`,
matched on the index name (a content-hash or automation-key violation must still fail the run), and
`describeSlotCovered`, which prints:

```
slot <id> is already covered by request <id> (<status>) on <date>; this is not a second film
```

The insert's catch records a skip as well, so the run's accounting - attempted equals produced plus
explained - still adds up and the slot is never silent.

## A dispatch now means the slot it names

`PUBLISH_SLOT_ID` used to be only a stamp. The publish minute still came from the programme's four
minutes, so a dispatch for a 14:00 slot seeded films at 08:00, 06:30 and 20:00, stamped every one of
them as that slot, and the reconcile check then treated the slot as done. With `loadDispatchedSlot`
the dispatched run publishes at the slot's own minute and `budget` caps it at one film. The `allowed`
expression is untouched, because the all-types rule is locked by a test that is right to lock it.

## What the index does not fix

- It does not stop two *distinct* films being aimed at the same publish minute by the worker's own
  runs: every run starts at batch index 0, so two runs on one day can both place a film at 08:00 under
  different automation keys. Different defect, different owner.
- It does not make the scheduler's coverage claim true. It stops a second row; making the first row
  the right film is `loadDispatchedSlot`'s job.
- It does not decide who owns slot dispatch. That is still open.

## Applying the migration

The migration makes one data change: it clears the slot stamp on request `229adcea-1e36-46cc-af3a-551b66647992`
(`cancelled`, `friday-quran:2026-12-18:superseded-no-longform`), the superseded placeholder beside the
completed Friday film `9cd628ae-66d3-4979-be9b-c2efb679e816` on Cairo day 2026-12-18. No row is
deleted, nothing is unpublished, no content changes. It declares `requires-row`, so the replay gate
skips it and still checks version, filename and rollback.

Two conditions at apply time, both deliberate:

1. **A deliberate dispatch.** The apply is a `workflow_dispatch` with the filename typed, never a side
   effect of something else.
2. **Read the pair first.** Before dispatching, confirm from the rows that both requests are present on
   2026-12-18 and both still carry the slot, and confirm the rollback file names the same row id. If
   either does not match, do not apply, and say so.

The migration refuses on its own as well: any conflicting pair it was not written for, a pair that is
no longer both present, or two rows that no longer fall on that day, raise and change nothing.

Rollback: `supabase/rollbacks/20261223053000_video_request_one_per_slot_day.rollback.sql` - drop the
index, then put the stamp back by id. The index goes first because with it in place that update is
exactly the pair it forbids.

## Four red builds, and what each one was

This branch was red four times before it was green. Three were the repository catching the change, and
that is the argument for the guards being worth what they cost.

1. **The source-text ratchet** (`source-text-guards-strip-comments.test.mjs`). The new test read a
   migration raw, and a `--` comment can satisfy an assertion about a statement. Fixed by adopting
   `stripSqlComments`. The ratchet counts raw migration reads as offenders precisely because this is
   the easy mistake.
2. **The all-types lock** (`video-publish-slot-and-prophet-review.test.ts:115`). The first version
   folded the dispatch branch into `const allowed`, breaking a lock that exists so an all-types batch
   never quietly becomes a paced batch. Fixed by restoring that expression exactly and adding a
   separate `budget` term. The lock was right; the change moved.
3. **A stale pull-request test-merge.** Quality Gate red on "migration version prefixes must be
   unique" because the merge ref still carried `20261221150000_textar_is_the_verse_body.sql`, which
   main had since renamed to `20261221150100`. Not this change. Rebuilding the branch on main's tip
   is also what surfaced that a day-old copy of `template-video-automation.ts` would have reverted
   main's recitation-declaration and credit-ink work - a `+109/-148` diff where ~100 additions were
   expected. That deletion count is the only reason it was caught.
4. **The migration replay gate.** The guard refused an empty replay, exactly as designed. Fixed by
   declaring `requires-row` - the class the gate already recognises - and shipping a real rollback,
   which is a better home for the reversal than the comment it replaced.

The pattern worth keeping: every one of these failed loudly and named the thing it was about. None of
them needed a person to notice something missing.
