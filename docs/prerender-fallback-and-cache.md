# Prerendered pages, fallback content, and how long a bad build can be served

Written 2026-12-13, after a deploy shipped green while 384 content reads inside it had failed.

## What happened

The public build prerenders 1748 pages. On 2026-12-13 between 03:28 and 03:44 UTC the database
reads behind those pages aborted 384 times, and the build rendered each of them from the repo's
fallback data instead of the published record. The deploy went green, the post-deploy checks
passed, and the site served fallback content.

The same build step took 2m25s at 01:54 UTC and 16m25s at 03:28 UTC, with 1799 and 1748 pages
respectively. The page count did not change; the aborted reads did. Waiting out 384 aborted reads
is where the missing quarter hour went.

## You cannot tell a fallback page from a published page by looking

The fallback is authored content, not an empty shell. `/prophets/adam` served a biography that is
verbatim from `src/features/prophets/data/fallback.ts`, and the published row in the database has
the same text. So a page check cannot distinguish the two, and "the page looks right" is not
evidence that the build read the database.

Any guard for this has to come from the build: which pages could not be read, counted and named.
A guard that samples pages will pass on fallback content that is indistinguishable from the real
thing.

## How long a bad build can be served

Measured on `/battles/conquests`, 2026-12-13:

```
x-nextjs-cache: HIT
x-nextjs-prerender: 1,1
cache-control: s-maxage=900, stale-while-revalidate=2592000
```

`x-nextjs-prerender: 1` says the response is the build's prerendered HTML. The revalidate window is
15 minutes, but `stale-while-revalidate=2592000` lets the edge keep serving that copy for **thirty
days** while it tries to revalidate in the background.

So a defect frozen into a prerender is not a fifteen-minute defect. It is a month-long defect, and
the only thing that reliably heals it is a new deploy that renders the page again. That number was
chosen deliberately and this note is not an argument to change it; it is a statement of what it
costs.

## Request-time rendering is not a safe fallback today

Dropping a page the build could not read, so that the first request renders it at the Worker, is
the right shape in principle: publishing continues and no fallback is frozen. It was not safe on
2026-12-13, because the Worker's own database path was failing at request time: `/api/quran/reciters`,
`/api/duas` and `/api/hadith/books` each timed out at 20 seconds with no bytes.

Moving a page from "authored fallback" to "a request that hangs" is worse for the reader. Until the
request-time read path is healthy or bounded by a short timeout that renders the fallback, dropping
pages from the static output is not a fix.
