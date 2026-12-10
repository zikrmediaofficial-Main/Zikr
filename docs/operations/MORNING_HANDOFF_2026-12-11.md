# Morning handoff, 2026-12-11

Two open items from the night of 2026-12-10, in priority order.

## 1. The 2:7 video publishes at 08:00 EET. Confirm it went out with the approved reflection.

- Queue row: `6c90b7b8-f96d-4431-aff5-88e5bd784686`, `status=queued`,
  `scheduled_at=2026-12-11T06:00:00Z` (08:00 EET).
- Approved reflection, written verbatim on 2026-12-10 22:44 EET:
  `إعراض المرء عن الحق بعد وضوحه يورث خذلانًا؛ إذ قد يسلبه الله التوفيق للبصيرة جزاء عناده.`
- First check: did the row publish, and does the live video's description carry
  that exact reflection and one link to `https://zikrmediaofficial.dpdns.org`.
  Proof is the live post URL, not a readiness flag.
- If it did not publish, the stall guard should have said so (see below).

## 2. The stall guard's live issue path is still unproven.

- `publish-stall-guard.yml` runs hourly at `:23` UTC. Its rule and its
  `STALL: publishing stopped (<row id>)` issue were covered by tests against a
  stubbed GitHub API, but no real stall has fired it yet.
- If publishing stopped overnight, check whether a STALL issue was opened, and
  whether the following green run commented on it and closed it. That first live
  pass is the thing to verify; a bug in it means the alert silently never fires.
- Details and the alert-switch env names: `docs/operations/PUBLISH_STALL_GUARD.md`.

## Context that is easy to get wrong

- Publishing is drained by the app's five-minute external trigger. The GitHub
  schedule fires about once an hour and has never yet claimed a row itself.
- The queue holds three rows: one verse video (2:7) and two rows of another
  content type. Only `content_type=quran_video` rows carry reflections.
- An approved reflection is written with the `approved_row` and `approved_text`
  workflow inputs. It is never re-drafted on write.

## Next-build candidate (do not act on it without the owner)

The plan model returns a `socialCaption` field that is never written into a quran
queue row: the published description is built by `buildVerseCaption` from the
verse text, the approved reflection, the surah line, the reciter credit, the tags
and one link. The field therefore costs output tokens on every call and invites a
future reader to think it publishes. Removing it is a candidate change, not
approved. The built caption stays as it is: the owner approved that template, and
a template carrying the approved reflection is more predictable than a
model-written caption per post.

## What approval means, stated for the record

The owner approves the reflection text. The caption follows from it through the
builder, so any report of a verse should say that plainly rather than implying the
owner has read the caption.
