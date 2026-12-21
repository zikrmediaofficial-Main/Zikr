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
