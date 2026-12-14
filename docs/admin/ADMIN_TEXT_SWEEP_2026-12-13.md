# Admin text sweep, 13 December 2026

A pass over the admin panel looking for three ways a value becomes unreadable on
screen: breaking inside a word, clipping with no ellipsis, and a list or field
squeezed into a cell. The instrument is `scripts/admin-text-sweep.mjs`, which
reads computed styles rather than screenshots.

## Coverage

63 admin routes exist. Measured: **59 at 1280, 60 at 390, 59 at both.**

Never measured, three routes:

| route | why |
| --- | --- |
| /admin/kids/analytics | navigates out from under the audit, at both widths |
| /admin/omnis/growth | same |
| /admin/video/studio/curated | never included in a batch; an omission, not a failure |

A route that was not measured is not a route that passed.

## Findings

- **One real defect**: `/admin/queues` at 1280, three status counts in 36px tiles
  with 40px of text, last digit clipped. Fixed in #458.
- **By design**: 159 elements, all file paths or commit hashes with
  `word-break: break-all`. A path has no spaces to break at, and none of them clips.
- **Intentional truncation**: 6, on `/admin/sections`, `text-overflow: ellipsis` present.
- **Detector artefact**: 22 labels narrower than the input they label, because the
  input spans both grid columns. The field renders correctly.
- **No prose or name breaks inside a word** anywhere, at either width.

## Defects this pass could not measure, and why they are defects

`/admin/kids/analytics` and `/admin/omnis/growth` navigate during measurement at
both 1280 and 390. A page that leaves from under a measurement has state that is
not settled on load, which on an admin route usually means a redirect fired on a
failed query or a session check. That is worth a bug report of its own; the sweep
does not work around it.

## Instrument notes

Two rules are in the script's header because both cost a wrong reading first:
one page per route (a shared page object turns the first failure into the next
route's verdict), and `node scripts/generate-db-inventory.mjs` must run before
the sweep or every `/admin/omnis/*` route answers 500 and the sweep blames the
site for a file missing from the checkout.

The overlap test is the other reusable part: without it, four findings looked
like defects and were not, and the report would have claimed 27 defects where
there was one.
