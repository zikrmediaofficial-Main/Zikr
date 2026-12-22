# Guard design notes

Two gates failed correct work on 2026-12-16, in the same shape from opposite ends. These are the
properties that would have caught both, written down so the next person writing a gate reads them
first.

## A gate that rejects is doing its job, so nobody looks inside it

The tell is not the failure. The tell is a failure that is impossible to satisfy: correct input,
rejected identically, with no way to comply.

The adhkar render gate compared a narration against a curated entry's own `text`, which the corpus
conversion had left as the empty string. Two rows whose narration matched the corpus character for
character were rejected three times each for not matching it. Nobody looked, because a gate rejecting
things is what a gate is for; and the symptom read as a content problem - three videos failing to
generate - which reads as "the provider is flaky".

Before blaming the input, check whether the gate can pass at all: run the known-good case through it,
and if it fails, the gate is the defect.

## An instrument that answers a question about the wrong footage

The negative burned-in text screen exists to catch someone else's lettering inside footage we
licensed. On our own clay art it answers yes to texture - the source comment in
`video-text-artifact-detection.ts` already said so. On 2026-12-16 it rejected three correct renders,
and a scan of all 29 approved clips flagged 9; looking at the frames showed no lettering in any of
them. Slats, beads, rug borders and fronds read as strokes at 96x54.

A screen is only an instrument for the population it was built for. When the footage in play is ours,
the right question is the positive one: are the captions there, in the band we recorded?

Related property, measured the same day: the same clip, unchanged, scored 10 of 24 sampled frames at
00:08 and 11 of 24 at 04:03. The screen moves with the encode as well as the picture, so it is
reliable as a flag and not as a threshold. Anyone wanting to tune it should read that first.

## What to do instead

- Record the instrument's verdict on the row, once, with the frame counts and the band it reacted to.
- Record the human verdict beside it. A flag is not a decision.
- Have the render read the stored verdict, and fail closed on null so an unscreened input keeps the
  full screen.
- Keep the screen itself. It earns its place the moment third-party footage is back in the pool.

## A derived number is a guess until something independent confirms it

2026-12-17 produced five of these in one day, all the same shape: a figure that read as measured but
was arithmetic on other figures, or a sample standing in for a population.

- 27 "unexplained" database clients, arrived at by subtracting two counts. Grouping the log by client
  showed 35 builds and 15 scheduled jobs, all of them ours, and no unexplained client at all.
- A heavy build "reading hadiths", read off the first three paths of a truncated list. The full
  breakdown by table had videos at 618 and hadiths not in the top nine.
- A probe labelled "network fetches" that counted calls, because it incremented before the fetch.
- 23 builds, counted from the workflow API. The database log showed 35. The API knows what was asked
  to run; the log knows what actually connected. When they disagree about volume, the log is the truth.
- A share that could not fall, because removing the cause removed the numerator and the denominator
  together.

What to do instead:

- Take the breakdown, not the head of the list. A conclusion that rests on the first few rows rests on
  the sample, not the population.
- Treat a number produced by subtracting two other numbers as unverified until a source that measures
  it directly agrees.
- Keep the allowance attached: Supabase bytes, Cloudflare requests and Postgres buffer hits are three
  different budgets, and a number without its allowance is not evidence about any of them.
- When an instrument turns out to have measured something else, withdraw the headline and write the
  correction where the next person will read it.

## A cached failure turns a transient fault into a day-long outage

22 December, and it is the reason a correct purge appeared to do nothing twice.

The chain: the deploy purged the zone at 00:20:58Z. The warm step requested `/videos` in the same
minute. The origin answered 402. The page rendered its "unavailable" state, with a 200. The Worker
stored it for the page TTL. Every later request was answered from that stored verdict, so fixing the
read, purging again, and re-seeding the cache all changed nothing a reader could see.

Two instruments hid it. `cf-cache-status: HIT` with no `x-zikr-cache` header said the response never
reached the Worker, which read as "the Worker purge missed it" when the truth was "the edge is serving
a page the Worker itself stored". And a purge that returns 200 says what it deleted, not what the next
request will store.

The rule: **a response that reports a failure must not be storable.** `worker.ts` refuses to store a
200 that carries `data-zikr-unavailable`, which the failure branch renders; the response handed to the
reader still streams, and only the copy that was going to be stored pays for the read. A failure should
be cheap and self-correcting, not sticky - the next request tries again instead of inheriting a verdict.

## A positional assertion must fail when you rename the thing it watches

2026-12-22: a test asserting that the deploy's cache steps sit above the step that needs the origin
passed three times in a row while being unable to tell those steps apart.

- It searched the whole workflow file, so a step in another job could have answered for the deploy
  job's step.
- It matched a prefix. `Deploy` is a prefix of `Deploy the admin worker`, so the assertion about
  `Deploy` was reading the position of a different step and passing on it.
- A renamed step would have been a silent zero matches, and a positional check that finds nothing is
  usually written to pass.

Each of the three is the same defect the note above describes: a passing output indistinguishable from
a failing one. It was caught by trying to break the test rather than by running it.

A positional assertion must match a whole line, be scoped to the job it is about, refuse duplicate
names, and fail by naming the step it could not find. The proof that it works is not that it passes on
the real file; it is that it fails when you rename the thing it is watching.
