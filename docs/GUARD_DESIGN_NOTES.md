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
