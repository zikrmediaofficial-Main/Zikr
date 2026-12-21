# Queue backend flip: the order, and what to settle before switching

Written 2026-12-21T00:10Z, revised 00:30Z after review. It records what the flip needs to know
where whoever performs it will look. Nothing here is flipped.

## The flip order

Do these in this order. The order is the safety, not a formality.

1. **Drain in-flight work on the old backend.** Let running publishes and generations finish, or
   stop the schedulers that start new ones, so nothing is mid-transition when the store changes.
2. **Stop the hourly D1 refresh.** It copies Postgres into D1. A mirror must not run in that
   direction once the store it copies to becomes the store that writes.
3. **Take the final zero-diff copy.** `repair.py --apply` until the dry run reports missing 0,
   extra 0, changed 0 on all six queue tables, and `counts21.py` reports 21 of 21 exact.
4. **Switch both consumers together.** `QUEUE_BACKEND=postgres` plus `SUPABASE_DB_URL` in
   `publish-social.yml` and `generate-ai-video.yml`, in the same window, so the admin and the
   publisher never read different stores.

In plain words: **once D1 takes a write, do not restart the old-direction mirror.** And do not
call a switch back safe without reconciling the transitions D1 wrote while it was live. A mirror
that resumes after D1 has been live will overwrite those transitions with older Postgres rows,
because the two stores do not share a version counter.

## The switch

`queueStoreMode()` in `src/lib/queue-d1/client.ts` reads `QUEUE_BACKEND`:

- `postgres` - the runner talks to Postgres directly. This is the factory's path and the one
  proven end to end on a runner.
- `d1` - the Worker gateway over a D1 binding. The fallback.
- `supabase` - the old path.
- unset - D1 when a gateway URL is configured for the process, Supabase otherwise.

The flip is two lines in both workflow files:

```
QUEUE_BACKEND: postgres
SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}
```

## Settle this before flipping: the pooler port

`SUPABASE_DB_URL` connects to `aws-0-eu-west-2.pooler.supabase.com` on port **5432**, session
mode. That works: a GitHub runner read `select count(*) from video_generation_requests` (139) and
ran an update inside a transaction that rolled back cleanly at 00:08:30Z.

Session mode holds a server connection for the life of the client connection. The publisher opens
short-lived connections per run, so a burst of runs will exhaust session mode long before
transaction mode would. The transaction pooler is the same host on port **6543**. Move the secret
to 6543, or confirm the connection count stays low, before the flip rather than during it.

## What the proofs cover, and what they do not

The claimed-row probe proves the **claim operation**: a throwaway row was inserted through the
gateway, read back, claimed twice (1 row, then 0), deleted, with the table at 139 rows before and
after. It does not prove the boundary this document is about - the moment two stores can both take
writes. Nothing measured tonight covers that.

Proven on a runner against the live database: the Postgres connection, a read, and a write inside
a transaction that rolled back with the row unchanged. Proven on the deployed D1 gateway: the
claim above. Proven earlier: the duplicate guard refusing a live film, the gateway secret
enforced, the worker writing every transition.

Not proven: a film rendering through the new path end to end, and a real publish through it. Both
are blocked on renderable content, not on the queue.

## What would bite us if Supabase stopped tomorrow

The claim is proven. Everything downstream of it on D1 is not: no film has rendered through the
new path on either backend, and no publish has run through it. The transitions the worker writes
after a claim, and the verdicts it stores, have been exercised on Postgres only, never against D1.

In the order they would bite:

1. A status transition writing a version the next reader does not expect. D1 has no `updated_at`
   trigger, so the version bump depends on the writer setting it explicitly. The claim does - the
   probe claimed the same row twice and the second claim matched zero rows - but the other
   transitions have not been shown to.
2. A render or a publish that has never run through the new path at all, so the queue would hand
   out work whose downstream path is untested on both backends.
3. The publisher's connection pattern against session mode, which is the port note above.

The fallback would serve correct rows and correct claims. The gap starts at the first transition
after a claim.

## Is the hourly refresh safe while the factory is running?

While D1 is dormant, yes, and the reason is structural rather than careful: the refresh reads
Postgres and writes D1, and the live worker reads Postgres, so a copy landing in D1 cannot affect
a run in progress. Each write also re-reads its rows from Postgres at write time, not at diff
time, so what lands is the row as of the write.

The refresh also carries a write guard:

```sql
WHERE excluded.<version> >= <table>.<version>
```

It is a net, not a version system, and the difference matters. `video_generation_requests`,
`social_publish_queue`, `videos` and `content_publish_queue` carry a real `updated_at` that moves
on every write. `video_automation_runs` and `video_branch_skips` do not: the column used there is
`started_at` and `created_at`, which are stable timestamps that do not move when a row changes
state. After a D1-side status change on one of those two tables, a mirror row can compare equal
and the `>=` lets an older Postgres copy over a newer transition. Perfectly normalised timestamps
do not save that; the column simply is not a version.

That is exactly why stopping the refresh is step 2 of the flip rather than a cleanup afterwards.

Worst-case staleness at the hourly cadence is one hour plus the length of a run.

## Keeping the D1 fallback fresh

D1 is only worth having if it is hours stale, not a day. The refresh is selective - it diffs
Postgres against D1 row by row and upserts only rows that differ, so a quiet hour costs nothing
and a busy one costs tens of writes, not thousands:

```
python3 repair.py            # report the diff, writes nothing
python3 repair.py --apply    # upsert the differing rows, then verify counts
python3 counts21.py          # counts on both sides, all 21 boundary tables
```

Budget: the D1 free tier allows 100,000 rows written and 5,000,000 rows read per day. The night
this was written, 11 hours of drift across the six queue tables came to 649 rows, and an hourly
cadence reads about 1,600 rows per run. That leaves the daily allowance largely untouched.

Note the statement limit: D1 rejects any statement over 100KB, and a queue row carrying a large
`metadata` object runs to several KB, so statements must be packed by byte budget, not row count.
