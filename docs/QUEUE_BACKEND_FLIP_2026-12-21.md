# Queue backend flip: what to settle before switching

Written 2026-12-21T00:10Z, after the D1 mirror was reconciled to exact parity and the
fallback's claim path was proven with real writes. Nothing here is flipped.

## The switch

`queueStoreMode()` in `src/lib/queue-d1/client.ts` reads `QUEUE_BACKEND`:

- `postgres` - the runner talks to Postgres directly. This is the factory's path and the one
  proven end to end on a runner.
- `d1` - the Worker gateway over a D1 binding. The fallback.
- `supabase` - the old path.
- unset - D1 when a gateway URL is configured for the process, Supabase otherwise.

The flip is two lines in both workflow files, `publish-social.yml` and
`generate-ai-video.yml`:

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

## What is proven, and what is not

Proven on a runner against the live database: the Postgres connection, a read, and a write inside
a transaction that rolled back with the row unchanged. Proven on the deployed D1 gateway: a
throwaway row inserted, read back, claimed twice (1 row then 0 rows), deleted, with the table count
139 before and after. Proven earlier: the duplicate guard refusing a live film, the gateway secret
enforced, the worker writing every transition.

Not proven: a film rendering through the new path end to end, and a real publish through it. Both
are blocked on renderable content, not on the queue.

## What would bite us if Supabase stopped tomorrow

The claim is proven. Everything downstream of it on D1 is not: no film has rendered through the
new path on either backend, and no publish has run through it. The transitions the worker writes
after a claim, and the verdicts it stores, have been exercised on Postgres only, never against D1.

In the order they would bite:

1. A status transition writing a version the next reader does not expect. D1 has no `updated_at`
   trigger, so the version bump depends on the writer setting it explicitly. The claim does - a
   probe claimed the same row twice and the second claim matched zero rows - but the other
   transitions have not been shown to.
2. A render or a publish that has never run through the new path at all, so the queue would hand
   out work whose downstream path is untested on both backends.
3. The publisher's connection pattern against session mode, which is the port note above.

The fallback would serve correct rows and correct claims. The gap starts at the first transition
after a claim.

## Is the hourly refresh safe while the factory is running?

Yes, and the reason is structural rather than careful. The refresh reads Postgres and writes D1,
and D1 is not the live store, so a stale copy landing in D1 cannot affect a run that is in
progress: the worker reads Postgres. Each write also re-reads its rows from Postgres at write
time, so what lands in D1 is the row as of the write, not as of the earlier diff.

The one case worth a guard is the day D1 becomes the live store, when an unconditional upsert
would overwrite a newer D1 row with an older Postgres copy. Every statement now carries

```sql
WHERE excluded.<version> >= <table>.<version>
```

so a write is skipped whenever D1 already holds a newer version. The mirror can move a row forward
only. Verified by compiling one guarded statement per table on D1: six of six compile.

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
