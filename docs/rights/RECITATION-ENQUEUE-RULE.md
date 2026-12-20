# The recitation rule at enqueue

Specification only. Nothing in this document is implemented: there is no enqueue-time check in the
codebase as of 19 December 2026, and the guard that would enforce it is written and held, not
merged. This file exists because the rule spent a day living in a message, and a rule that lives in
a conversation is a rule that is lost the next time somebody picks the work up.

## Why the rule exists

On 18 December the request row for بدر (`7d877d47`) was created with every recitation field null:
`recitationSourceId`, `audioUrl`, `reciterSource`, `reciterCode` and `hasRecitation`. Nothing
refused it. The film was held at dispatch by `assertApprovedAudioSource` in
`src/features/social/services/social-publishing.ts`, which is why the film was held rather than
published wrong - but a row that cannot say what it will play should not be creatable at all.

The path that wrote it is `placeManualEpisodeForPublish` in
`src/features/social/services/manual-episode-placement.ts`, which builds the queue row and calls
`createGenerationRequest`. Neither file mentions a recitation field. The factory's own rows come
from `scripts/jobs/template-video-automation.ts`. Two writers, no check at either.

## Where the rule bites

At creation, before a row exists - not at render, and not at dispatch. Those two already refuse;
the gap is upstream of both, which is why a row with nothing on it can sit in the queue for days
and only be caught when its slot comes round.

## The cases

Seven, each with the refusal a person should see. Every refusal names the field or the value, so
the operator does not have to guess which input was read.

| # | row | outcome | what it protects against |
| --- | --- | --- | --- |
| 1 | A film row that names no recitation source and does not declare it carries none | refused: "the row names no recitation source and does not declare that it carries none; a row that cannot say what it will play is not created" | the defect itself: 193 of the 371 published rows measured on 18 December are in this state |
| 2 | A film row naming an approved source, with the chapters it recites | accepted, and both fields written onto the created request | the ordinary path, and the reason the rule is not simply "refuse films" |
| 3 | A row naming an approved source and no chapters | refused: "the row names an approved source but does not declare which chapters it recites; the band cannot be checked without them" | a source can be approved for one chapter and excluded for another; the source id alone cannot answer the question |
| 4 | A row naming a source that is not on the approved list | refused: "the row's recitation source '<id>' is not in the approved list (scripts/clay-series/recitation/approved-sources.json)" | an unregistered source is an absence, not a permission |
| 5 | A row declaring a chapter outside the source's usable band | refused: "the row recites chapter <n>, which source '<id>' is not approved for (usable: <ranges>)" | naming an approved source while reciting a chapter that source excludes - the failure the band check exists for |
| 6 | A row that declares it carries no recitation (`hasRecitation: false`), naming no source | accepted, with the recitation fields written as null | TTS narration and written posts: "this row has no audio" is a fact, and a blank is not |
| 7 | An accepted row, later compared with what was actually rendered | the recorded source and chapters must equal the ones on the film's declaration | a pipeline that re-fetches at render time can ship a different object from the one the row named |

Case 3's refusal is the one that cost three lanes twenty minutes on 19 December, because the
publish-side message printed nothing about what it had read. The publish-side message now names the
object each half came from; the enqueue-side message must do the same from the start.

## The two assertions

Named so that a failure says which direction broke, in the shape the repo's tests already use:

- `enqueue refuses a recitation row that names no source` - cases 1, 3, 4, 5.
- `enqueue accepts a recitation row whose source is covered, and records it` - cases 2, 6, and the
  write of both fields onto the created request.

A refusal nobody has watched refuse is a comment. Both assertions must be seen to fire against a
row shaped like `7d877d47`, not only against a fixture invented for the test.

## What "accepted" must write

On the created request row, not only in a log: `recitationSourceId`, `recitationChapters`, and
`audioUrl` (or `recitationAudioUrls` where a film plays more than one file). A row accepted without
those written is indistinguishable from the row this rule exists to refuse.

## Open question: a constraint instead of a guard

A code guard holds only while every writer goes through it, and `7d877d47` exists because a writer
went through a path nobody had checked. The durable form is a database constraint on
`video_generation_requests`: for any row whose content type is a film, either a source id or an
explicit `hasRecitation: false`.

That is a schema decision with a migration and a failure mode of its own, and it is not the rights
lane's to make. The hazard to name before anyone writes it: a `NOT NULL` on these columns, or a
check that requires a value, would refuse the 193 existing rows on their next write rather than
refusing only the new bad ones. A constraint added now needs a backfill decision for that backlog
first, or it turns a mapped problem into a blocked queue.

## What this does not cover

The 193 rows already in the backlog. This rule closes the next 193; it does not repair the ones
already there. The backlog is mapped and not costed: the 371-row verdict table of 18 December says
which rows are in what state, and nothing has counted what each one needs.
