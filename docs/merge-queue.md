# Merge queue

The only list. Every merge edits this file in the same PR, and every restatement is a copy of
its contents rather than a reconstruction. If a patch exists and is not here, it is visibly
absent from a diff instead of invisibly absent from a sentence.

Three states, one line each: **queued** (has a slot), **held** (has a reason on the same line),
**untriaged** (exists, not yet read - judge by the change, not by whether the diff applies).

## What is in here, counted (2026-12-16)

324 table rows, and that number is not 324 decisions. Counted from this file:

| section | rows | what the state cells say |
|---|---|---|
| Merged today (15 December) | 11 | merged, with the merge commit |
| In the queue, in order | 47 | 28 untriaged, 1 queued, 1 superseded, and the rest open or merged with their own words |
| Patches named for the queue | 10 | 7 queued, 1 superseded, 1 needs a re-cut, 1 needs a rebase |
| Patches on disk | 196 | no verdict at all - an inventory of what arrived, generated 2026-12-15 19:48 EET |
| Open PRs not yet placed | 60 | unplaced, except one queued and one held |

The 196 on-disk rows are the real triage debt, and they age: that list is a snapshot from
2026-12-15 19:48 EET, not a standing statement about what is on disk now. Re-generate it or delete
it, but do not read it as a queue.

## Merged today (15 December), newest first

Verified means the deploy for that commit completed green and the site was checked by behaviour with
a browser user-agent, not by `/api/health` alone.

| # | what | merge commit | verified |
|---|---|---|---|
| #679 | a deploy step that never executed anywhere fails the gate | 2b70a494 | deploy running at time of writing |
| #678 | the coverage guard looks for test-shaped names, not its own two patterns | e96581f3 | yes |
| #677 | resolve the committed conflict in preview-contrast, and parse every workflow at the gate | 0b7704f2 | yes |
| #676 | this file | 8de42576 | yes |
| #674 | a kids game page renders its shell before the network answers | 223f5d3c | yes, all fourteen kids routes 200 |
| #675 | the contrast assert is skipped when the sweep did not run | ceba9a32 | yes |
| #672 | sharp as a devDependency | d77f0db4 | yes |
| #662 | the rollback restores the version it uploaded | aa085091 | yes |
| #657 | the image loader | 5ae95f10 | its own deploy failed at "Prebuild image variants"; #672 fixed the cause |
| #621 | (as recorded) | ec7cc03f | yes |
| #667 + #668 | contrast surface and sampler | 9a0424a8 | yes |

## In the queue, in order

**45 rows: 14 placed and still open, 3 merged (see above), 28 listed as untriaged.** The 28
have no slot and no verdict - they are listed so they cannot vanish. Read the "waiting on"
column: anything that says "untriaged" has not been read.

| # | item | head / source | state | waiting on |
|---|---|---|---|---|
| #1786 | clay-series: the picker draws from the whole store, not the same ten plates | 6f320ed8 | **queued** | checks running on 6f320ed8; distribution in the body (14 films x 6 general shots = 84 shots, 84 distinct plates, 84 never used, 0 films sharing a world with the one before, coverage 10 of 185 -> 94 of 185). Written for the 00:26 lane. |
| #675 | fix(ci): the contrast assert is skipped when the sweep did not run | b9064247 | **merged** ceba9a32 | - |
| #674 | perf(kids): a game page is a file, and its shell renders before hydration | 187f9830 | **merged** 223f5d3c | fourteen routes answered 200 after the deploy; per-route CPU is not measurable from the free-tier analytics |
| #669 | fix(video): the narrow alignment-artefact guard | b7a9e1db | open | after #674 |
| #650 | adhkar card caption, rebased onto #621 | cd605d73 | open | after #669; its deploy unblocks the fifteen re-renders |
| #635 | founder card + localised release copy (two copy hunks dropped) | 8dade687 | open | after #650; body must name the dropped hunks |
| #646 | fix(hadith): a search result links to the hadith | 17a6746e | open | after #635 |
| #654 | ci(apply): quarantined files out of the list | ad609638 | open | after #646 |
| #670 | fix(taxi): the HUD stage total comes from the engine | cfc24c2f | open | after #654; screenshot of the HUD at stage 1 after deploy |
| #642 | site-health monitor can alert again | f19dbc6c | open | after #670 |
| prerender trio | guard, then timer, then the CI job that proves the guard | patches on disk | not PRs yet | after #642; open as PRs, one merge, four-file scope check |
| decision-free set | prefetch=false on header and mobile sign-in links; dua/[slug] decorative revalidate | not started | not a branch | after the trio |
| one.mjs / fail.mjs | removal of the two scratch scripts #283 landed at the repo root | removed | done, with the deploy-known-bad fix | #635 |
| #542 | video control centre + five slot migrations | 0134f87e | open, conflicted | rebased after #650; NOT merged until the user has seen it |
| name-presence check | a PR touching deploy-cloudflare.yml fails when the step name appears in no green run | **built as #679** | merged 2b70a494 | fails OPEN with a loud note; the sample is bounded at five runs and every run is named |
| #683 | app parity branch: history shelf, prophet page, mushaf page | app/web-parity db9d79cf | open, outside the merge order | app-side only, no deploy verification; merges behind #669; branch stays alive for later slices |
| web leaf rows | `buildLeafRows` leaves a row holding only an ayah number when the words fill the printed line exactly | not started | queued | the app already solves it in `views-mushaf.js`; apply the same rule to the web builder with a case pinned to a page whose last ayah fills the line exactly |
| #673 | fix(admin): a switch's last change is read on the card | 35effbbe | open | untriaged - not yet read |
| #671 | fix(admin): the control-centre schedule reads in the reader's timezone | cc1a195f | open | untriaged - not yet read |
| #665 | fix(scenes): the capture guard reads the router provider list | 084ea1db | open | untriaged |
| #664 | fix(content): the exporter cannot publish | 77afd044 | open | untriaged |
| #663 | fix(publishing): refuse to publish an article that has... | 01b3b1d0 | open | untriaged |
| #660 | fix(ci): the health monitor stops failing on its own bookkeeping | 9ec9d122 | open | untriaged |
| #659 | fix(video): a caption break never lands on a bare Arabic mark | 686c5a4a | open | untriaged; guards a live defect |
| #658 | fix(ci): resolve the committed merge conflict in preview-contrast | 54c09a31 | open, **superseded by #677** | the row stays so nobody re-cuts it; #677 resolved the same conflict and added the parse check |
| #655 | related-articles block falls back to the topic vocabulary | bedac9e8 | open | untriaged |
| #653 | an English URL for stories or lessons redirects to the Arabic one | 2dec8994 | open | untriaged |
| #652 | the dua page renders the source it already had | 75fc5fb8 | open | untriaged; red gate, diagnosed as a test asserting the old behaviour |
| #651 | the taxi HUD reads the ride's own stage count | 0fc40568 | open | overlaps #670 - whichever lands first, close the other |
| #649 | move continue-reading off the server action so /quran can be static | f0caa48e | open | untriaged; prerequisite for the prerender timer patch |
| #644 | serve the تيار pose stills as AVIF with a WebP source - pose-conversion, supersedes patch `tiyar-pose-avif-2c51c8ba` | be8e4724 | open | the tiyar pose conversion, already a PR; anyone holding the patch finds it by this row |
| #643 | a one-item group opens its item from the mobile drawer | 55ad7b58 | open | untriaged |
| #641 | refactor(admin): a failed read has no rows to read | e60d55d5 | open | untriaged |
| #639 | feat(library): bake the database shelf into the catalogue | c910e901 | open | untriaged; the seven unshelved articles depend on it |
| #636 | require explicit scope for YouTube thumbnails | 3fab7db3 | open | untriaged |
| #633 | docs: inventory workflow exits and empty inputs | 323d9f5f | open | untriaged |
| #632 | require the video generation job to have... | ddcc0b0c | open | untriaged |
| #630 | the admin probe covers the role lookup too | 52ca68a3 | open | untriaged |
| #629 | make the caption proof dispatch generation | 8ceafbdb | open | untriaged |
| #628 | restore preview contrast and validate GitHub... | 0d254076 | open | untriaged |
| #627 | quran: the English Al-Mukhtasar is held ready | 42e3f74b | open | untriaged; fails Build Android Debug APK (known db-inventory hole) |
| #626 | db(search): 20261216120000 must never be dispatched | c5a67ba9 | open | untriaged |
| #625 | pin the generation job's image and drop the apt source | 86cf8b2a | open | untriaged |
| #624 | refuse a QA request before its catalog row exists | cce154cc | open | untriaged |
| #622 | a request row records the length the file has | 5331c967 | open | untriaged |
| #620 | fix(admin): a tile that prints a sample as a total | 8bcbf7b6 | open | untriaged |
| #618 | fix(deploy): fail when the Workers or verification did not... | bd7ac7e8 | open | untriaged; fails its own guard-proof steps by design |
| #613 | feat(social): refuse a film whose recitation source... | 5155c67f | open | untriaged |

## Held, with a reason

- **the fifteen adhkar re-renders** - waiting on #650's deploy - the renderer reads the deployed script
- **the 28 quran films** - no rebuild, no delete (standing hold)
- **social_publish_queue e238ba8f** - no write, no scheduled_at change until the parent names the publish
- **بدر RqYSu2jEz4g and يونس O2BLpZv8pVE** - descriptions done, not to be touched again
- **Content ID dispute** - the user's decision
- **~150 older patches, 9-14 December** - triaged as a pass, not queued; judge by the change, not by whether the diff applies

**Two PRs may share a deploy only if a red smoke would name one of them.** The deploy cycle is the
cost of this queue - about twenty minutes each, gate included - so merging a pair before one cycle is
a real saving when the pair is chosen for its surfaces, and a false economy when it is not. The test
is not "do these two files differ"; it is whether a failure can be localised without a bisect.

Worked example: #642 touches a workflow and a decision script and renders nothing; #670 touches one
kids game component that the post-deploy smoke at 390px does render. A red smoke on a kids route
names #670, because nothing in #642 can produce a rendering failure. Counter-example: #669 and #650
both touch `src/features/videos/services` and feed the same pipeline, so a red gate would mean "one
of these two, somewhere" - which is the outcome the one-at-a-time rule existed to prevent.

**When one change has two homes, keep the PR and retire the patch.** The PR has a gate, a diff a
reviewer can read and a place in the queue; the patch has none of those. The patch keeps its row,
marked superseded, so it is not re-cut in a week. If the PR turns out narrower than the patch, the
remaining half becomes its own row.

## Patches named for the queue, in the parent's order

These exist on disk and are not PRs. Pose conversion first because it is the one that is measured.

| order | patch | state | note |
|---|---|---|---|
| 1 | tiyar-pose-avif-2c51c8ba (106 KB) | SUPERSEDED by #644 | the same change already has a PR (#644), and a PR carries a gate and a readable diff where a patch carries neither. Retired, not deleted - the row stays so nobody re-cuts it. Measurements copied into #644's body. Recorded: worship-512 196,971 -> 12,646 bytes (93.6%), listening-512 199,255 -> 14,555 (92.7%), RMSE 0.0119/0.0125, PSNR 38.5/38.1 dB. A recitation screen 695 KB -> 510 KB with audio playing; feed 1.03 MB -> ~658 KB. #644 may already be this change - check before opening a second. |
| 2 | tiyar-one-tap-be0cdf0c (8.8 KB) | queued | |
| 3 | zikr-quran-cc0-swap (10:22) | queued | |
| 4 | zikr-layl-shelf-reminders (12:47) | queued | |
| 5 | hadith-fallback-budget (13:00) | queued | |
| 6 | layl-page (13:49) | needs a re-cut | will not apply on main, so it is not queued until it does |
| 7 | 0011-mushaf-permission-wording (14:08) | queued | wording only |
| 8 | zikr-promo-cc0-change (5.8 MB) | needs a rebase | |
| 9 | scene-capture-guard (15:29) | queued | after #652 and #653, both still open |

## Patches on disk (`/downloads`), by arrival - generated 2026-12-15 19:48 EET

195 files. Anything named in the queue above is queued; the rest are untriaged until
someone reads the change. Nothing here is deleted by a triage pass. **This snapshot is dated: an
"untriaged" row is untriaged as of 2026-12-15, not for ever** - regenerate the section rather than
trusting its age.

| file | bytes | arrived |
|---|---|---|
| supabase-403-docs-f6d83c4f.patch | 1,788 | 12-09 06:46 |
| admin-query-budget-7e96f95f.patch | 20,078 | 12-12 01:19 |
| admin-query-budget-272ec511.patch | 22,344 | 12-12 01:21 |
| taxi-3d-pilot-ab43168d.patch | 131,414 | 12-12 01:25 |
| ramadan-section-ba192ae9.patch | 164,179 | 12-12 01:31 |
| ramadan-section-46cc7e36.patch | 234,312 | 12-12 01:33 |
| taxi-3d-pilot-baafe567.patch | 133,486 | 12-12 01:33 |
| homepage-restructure-7c88f333.patch | 76,159 | 12-12 01:39 |
| ramadan-section-79cd3c6b.patch | 253,978 | 12-12 01:39 |
| ramadan-section-8fa4fc3a.patch | 273,080 | 12-12 01:42 |
| settings-hub-a7efc2d0.patch | 187,660 | 12-12 01:52 |
| settings-hub-f6efe0e0.patch | 206,635 | 12-12 01:52 |
| taxonomy-branch-cf1cb9e4.patch | 177,876 | 12-12 01:52 |
| settings-hub-03845ae4.patch | 210,468 | 12-12 01:55 |
| taxonomy-api-check-38dd8cfc.patch | 4,516 | 12-12 01:55 |
| taxonomy-core-b084bd29.patch | 157,078 | 12-12 01:55 |
| homepage-restructure-be69ce13.patch | 76,463 | 12-12 02:14 |
| settings-hub-8f1fc451.patch | 264,953 | 12-12 02:19 |
| taxonomy-api-check-5f8e1f43.patch | 4,315 | 12-12 02:19 |
| taxonomy-core-7462fafc.patch | 173,211 | 12-12 02:19 |
| taxonomy-kids-moves-06454325.diff | 22,980 | 12-12 02:19 |
| identity-founder-portrait-aa0e208d.patch | 104,471 | 12-12 03:18 |
| admin-guard-dedupe-b05c4918.patch | 37,794 | 12-12 04:35 |
| taxi-3d-pilot-8ef3452f-a882973b.patch | 160,842 | 12-12 11:34 |
| layl-poses-649a37d6.patch | 8,926,705 | 12-12 12:02 |
| 0001-feat-home-rebuild-the-homepage-in-the-approved-order-42af6175.patch | 74,209 | 12-12 12:18 |
| layl-poses-v2-c129db91.patch | 9,079,615 | 12-12 12:20 |
| settings-hub-4b704891.patch | 232,582 | 12-12 12:35 |
| 0001-feat-about-founder-page-inside-the-platform-section-b504fac2.patch | 395,721 | 12-12 15:12 |
| ramadan-font-and-recipe-d7592b4c.patch | 252,325 | 12-12 15:28 |
| 0001-feat-home-rebuild-the-homepage-in-the-approved-order-8c21effb.patch | 74,213 | 12-12 15:39 |
| 0002-fix-home-ink-follows-the-surface-and-the-two-dark-ba-537d42c5.patch | 23,184 | 12-12 15:39 |
| 0003-fix-home-an-English-reader-gets-the-brand-in-Latin-c-7fa168e9.patch | 1,411 | 12-12 15:39 |
| 0004-fix-home-the-today-block-fits-390-and-the-location-f-c27201a6.patch | 5,101 | 12-12 15:39 |
| ramadan-clips-complete-8479d4d8.patch | 264,476 | 12-12 16:15 |
| ramadan-clips-complete-13a6c6de.patch | 264,782 | 12-12 16:22 |
| taxonomy-109-ci-fix-aa993e63.patch | 6,767 | 12-12 17:42 |
| taxonomy-109-rebased-50263b75.patch | 223,740 | 12-12 17:52 |
| taxonomy-230-english-titles-45987607.patch | 6,788 | 12-12 17:57 |
| 0002-feat-platform-link-to-the-founder-and-localize-the-g-5274d3ea.patch | 27,557 | 12-12 18:07 |
| 0002-feat-platform-link-to-the-founder-and-finish-localiz-f53963c6.patch | 7,543 | 12-12 18:11 |
| taxonomy-230-compatibility-c1041f9b.patch | 53,524 | 12-12 18:26 |
| taxonomy-230-tabs-contrast-f11dd76b.patch | 1,247 | 12-12 18:47 |
| 0001-fix-about-keep-the-inherited-loading-skeleton-headin-0414b9fc.patch | 858 | 12-12 19:01 |
| kids-single-page-b825e2b8.patch | 8,172 | 12-12 19:31 |
| admin-structure-phase1-490ea557.patch | 47,498 | 12-12 19:41 |
| layl-fullbody-9667bfdb.patch | 2,463,526 | 12-12 21:21 |
| props-draws-e4f5904a.patch | 31,309 | 12-12 23:22 |
| rebuild-on-8522255-5933f1ca.patch | 154,064 | 12-12 23:25 |
| rebuild-on-8522255-8ae51acc.patch | 156,797 | 12-12 23:26 |
| rebuild-on-8522255-47c58f27.patch | 159,981 | 12-12 23:31 |
| rebuild-on-8522255-0e7c2b48.patch | 160,328 | 12-12 23:33 |
| rebuild-on-8522255-caaf125b.patch | 167,021 | 12-12 23:35 |
| rebuild-on-8522255-4865390c.patch | 170,893 | 12-12 23:37 |
| rebuild-on-8522255-d6194e42.patch | 177,328 | 12-12 23:42 |
| rebuild-on-8522255-c7afb357.patch | 179,025 | 12-12 23:43 |
| rebuild-on-8522255-c38f744b.patch | 180,327 | 12-12 23:48 |
| rebuild-on-8522255-eded8c96.patch | 182,453 | 12-12 23:53 |
| rebuild-on-8522255-8b5fb264.patch | 182,656 | 12-12 23:54 |
| basmala-strip-3bdd30b-fe42b1f8.patch | 10,325 | 12-12 23:55 |
| rebuild-on-8522255-f074c709.patch | 186,257 | 12-12 23:56 |
| basmala-dagger-fix-af11d15-2ace1999.patch | 7,762 | 12-12 23:57 |
| caption-word-boundaries-04a3531-76e4c3d6.patch | 9,757 | 12-13 00:00 |
| tokenise-harness-2patches-12a84a57.patch | 31,754 | 12-13 00:00 |
| tokenise-harness-5585457-0b2c7fc8.patch | 27,908 | 12-13 00:00 |
| rebuild-on-8522255-753ff9a9.patch | 196,325 | 12-13 00:05 |
| taxi-2-04c70e59.patch | 22,132 | 12-13 00:18 |
| taxi-3-b075f7f3.patch | 13,994 | 12-13 00:25 |
| taxi-4-6427d334.patch | 4,102 | 12-13 00:31 |
| taxi-5-42396738.patch | 7,845 | 12-13 00:34 |
| taxi-6-4837fd47.patch | 4,965 | 12-13 00:35 |
| taxi-7-a6d9fb73.patch | 5,927 | 12-13 00:37 |
| taxi-8-0f032891.patch | 4,078 | 12-13 00:40 |
| taxi-9-6d2acd71.patch | 2,310 | 12-13 00:41 |
| taxi-10-88e7cbd1.patch | 9,951 | 12-13 00:43 |
| taxi-11-06d56e04.patch | 6,970 | 12-13 00:48 |
| taxi-12-2fa7583e.patch | 3,200 | 12-13 00:52 |
| taxi-13-78c705f6.patch | 2,735 | 12-13 00:55 |
| taxi-14-368b8e99.patch | 5,475 | 12-13 00:58 |
| ramadan-section-final-5-commits-bf854238.patch | 282,361 | 12-13 01:38 |
| 0001-feat-platform-link-to-the-founder-and-finish-localiz-d43f012a.patch | 8,407 | 12-13 01:39 |
| generator-topic-dedupe-67b9b3f4.patch | 9,464 | 12-13 01:39 |
| taxonomy-cross-links-83adaf13.patch | 6,803 | 12-13 01:39 |
| related-articles-fallback-edf86226.patch | 20,416 | 12-13 01:41 |
| related-articles-fallback-8276f6df.patch | 20,930 | 12-13 01:42 |
| expander-duplicate-twin-7e5317b3.patch | 2,676 | 12-13 01:43 |
| related-content-schedule-f9e3c540.patch | 3,077 | 12-13 01:43 |
| kids-games-depth-and-pressure-4bfeb0b0.patch | 57,582 | 12-13 01:51 |
| settings-inventory-eb35bf8-dd4882e0.patch | 60,289 | 12-13 01:51 |
| kids-games-overhaul-full-9312c01b.patch | 112,826 | 12-13 01:55 |
| taxi-15-d677868a.patch | 57,793 | 12-13 01:56 |
| tiyar-feed-2-perf-40e7bb93.patch | 1,189,681 | 12-13 01:56 |
| tiyar-feed-3-hadith-7c793772.patch | 11,016 | 12-13 01:56 |
| tiyar-feed-e25b83a6.patch | 52,803 | 12-13 01:56 |
| settings-lane-4-commits-db4dbadf.patch | 179,822 | 12-13 01:57 |
| kids-games-overhaul-full-6c13c801.patch | 159,442 | 12-13 02:00 |
| layl-character-states-0ea53b02.patch | 10,548,046 | 12-13 02:00 |
| taxi-16-86338c60.patch | 67,191 | 12-13 02:00 |
| settings-lane-5-commits-e50680eb.patch | 237,480 | 12-13 02:01 |
| taxi-17-7de5780a.patch | 11,524 | 12-13 02:07 |
| ramadan-clip-licence-and-waqf-b0d9bcd6.patch | 24,652 | 12-13 02:11 |
| ramadan-clip-licence-waqf-and-verses-36028ce3.patch | 29,177 | 12-13 02:13 |
| taxi-19-1515e482.patch | 14,727 | 12-13 02:15 |
| article-covers-c07ddeb2.patch | 550,405 | 12-13 02:59 |
| article-covers-6f0a64f4.patch | 550,950 | 12-13 03:00 |
| remove-views-badge-c92c35a8.patch | 1,557 | 12-13 03:01 |
| content-taxonomy-docs-37509b29.patch | 3,469 | 12-13 03:02 |
| seerah-narratives-import-84919e84.patch | 860,474 | 12-13 05:37 |
| quran-verified-timing-allowlist-7b2b566e.patch | 26,152 | 12-13 07:05 |
| zikr-video-providers-66bbe737.patch | 9,377 | 12-13 07:05 |
| seerah-badr-numbers-fix-fd4f303c.patch | 854,376 | 12-13 07:13 |
| seerah-numbers-sweep-1-2126f6e9.patch | 1,679,040 | 12-13 07:13 |
| quran-verified-timing-allowlist-v2-8ab9eead.patch | 11,474 | 12-13 07:24 |
| quran-verified-timing-allowlist-v3-24c3cddb.patch | 13,399 | 12-13 07:24 |
| zikr-visuals-copy-9fd521bc.patch | 2,006 | 12-13 07:24 |
| zikr-hf-providers-off-ddbc5554.patch | 2,029 | 12-13 07:29 |
| seerah-numbers-sweep-2-5a8aa8ec.patch | 2,527,878 | 12-13 07:50 |
| battles-page-and-badr-189a5dd4.patch | 76,724 | 12-13 07:52 |
| seerah-khandaq-gap-45e7082b.patch | 823,325 | 12-13 07:52 |
| battles-uhud-only-35c2879a.patch | 45,684 | 12-13 07:54 |
| battles-uhud-only-a9824872.patch | 49,334 | 12-13 07:54 |
| battles-khandaq-e57e960e.patch | 46,891 | 12-13 08:12 |
| battles-khaybar-512f12c3.patch | 40,654 | 12-13 08:14 |
| battles-khaybar-ca906230.patch | 39,530 | 12-13 08:14 |
| battles-khaybar-c71052b3.patch | 44,702 | 12-13 08:32 |
| zikr-covers-ec219ab0.patch | 260,776 | 12-13 09:35 |
| zikr-covers-3c7e5054.patch | 260,887 | 12-13 09:36 |
| kids-games-fixes-bd75938f.patch | 20,309 | 12-13 11:33 |
| taxi-20-21-19b652bf.patch | 8,204 | 12-13 11:45 |
| taxi-20-22-ac781be3.patch | 12,895 | 12-13 11:47 |
| 0002-feat-video-a-door-for-handmade-films-and-the-rights--b6e37b7e.patch | 183,293 | 12-13 11:59 |
| narrative-corpus-b533672f.patch | 1,173,202 | 12-13 13:24 |
| kids-runner-1102-fix-44be5dfb.patch | 7,684 | 12-13 14:05 |
| kids-runner-1102-fix-1047c0a0.patch | 15,011 | 12-13 14:06 |
| supabase-request-budget-5db8643d.patch | 35,778 | 12-13 14:12 |
| supabase-request-budget-94401855.patch | 35,924 | 12-13 14:12 |
| kids-game-page-paint-first-0852fd91.patch | 15,011 | 12-13 14:19 |
| tiyar-feed-cumulative-from-96cd804-1032a67e.patch | 47,215 | 12-13 15:12 |
| 0001-section-type-widen-ff76a8ff.patch | 6,083 | 12-13 15:14 |
| prophets-quran-layer-20261213-e5da108a.patch | 539,828 | 12-13 16:57 |
| 0001-prophets-migration-1a0603df.patch | 453,306 | 12-13 17:00 |
| tiyar-feed-cumulative-from-96cd804-210a6098.patch | 56,543 | 12-13 17:51 |
| dev-hostname-trap-77fb4931.patch | 1,539 | 12-13 19:20 |
| zikr-prerender-before-deploy-1f300f80.patch | 10,930 | 12-13 19:27 |
| pr1-body-overflow-064b2d5a.patch | 1,636 | 12-13 19:29 |
| pr2-chain-sticky-6e76ec4f.patch | 6,109 | 12-13 19:29 |
| pr2-kids-chain-sticky-fb2f9262.patch | 28,628 | 12-13 19:38 |
| durable-no-body-overflow-018c1c74.patch | 7,075 | 12-13 19:45 |
| 0001-prophets-content-en-fallback-9ef4b716.patch | 1,899 | 12-13 20:22 |
| tiyar-content-and-rhythm-fe813aa6.patch | 17,798 | 12-13 21:56 |
| 0001-prophets-corpus-to-140-83ad599c.patch | 69,343 | 12-13 21:59 |
| 0001-prophets-page-audit-and-migration-1488b02a.patch | 70,943 | 12-13 22:05 |
| zikr-arabic-marks-follow-up-0ba0a778.patch | 11,409 | 12-13 22:26 |
| prophets-exceptions-and-class-table-4efb401d.patch | 109,680 | 12-13 23:11 |
| prophets-defects-a3df11ea.patch | 6,003 | 12-13 23:15 |
| prophets-shape-pass-and-four-repairs-33bf0acf.patch | 162,423 | 12-13 23:16 |
| prophets-ambiguity-report-b1e6c552.patch | 165,672 | 12-13 23:25 |
| prophets-audit-instrument-v3-182cd768.patch | 22,292 | 12-13 23:27 |
| prophets-audit-instrument-v3-81c63865.patch | 20,438 | 12-13 23:27 |
| prophets-repairs-and-instrument-c11f012f.patch | 477,563 | 12-14 01:03 |
| zikr-english-prophets-assets-74f4d1d7.patch | 1,125 | 12-14 01:40 |
| prophets-tail-9f1a8169-7fee48da.patch | 639,457 | 12-14 02:04 |
| zikr-publish-en-footer-1f2b395c.patch | 984 | 12-14 02:51 |
| zikr-publish-en-hadith-3ad9acd7.patch | 654 | 12-14 02:51 |
| zikr-resource-gate-push-base-e6d1976e.patch | 8,967 | 12-14 11:00 |
| prophets-section-labels-d2f141ad.patch | 8,423 | 12-14 11:14 |
| tiyar-publish-web-5ff3e01e.patch | 6,099 | 12-14 11:52 |
| tiyar-publish-web-29086a05.patch | 8,070 | 12-14 11:56 |
| tiyar-publish-web-408dc487.patch | 12,188 | 12-14 11:58 |
| zikr-static-action-guard-23c2d276.patch | 24,646 | 12-14 17:34 |
| zikr-static-action-guard-ab8f6e21.patch | 33,028 | 12-14 17:35 |
| adhkar-pool-and-tripwire-45b0153a.patch | 20,043 | 12-14 18:14 |
| pr608-wiring-tests.patch | 8,104 | 12-14 21:03 |
| zikr-quran-cc0-swap-91ad245a.patch | 46,297 | 12-15 10:22 |
| zikr-layl-shelf-reminders-e5ed58d2.patch | 19,316 | 12-15 12:47 |
| hadith-fallback-budget-0b09b602.patch | 7,593 | 12-15 13:00 |
| tiyar-one-tap-be0cdf0c.patch | 8,830 | 12-15 13:23 |
| tiyar-pose-avif-2c51c8ba.patch | 105,985 | 12-15 13:35 |
| continue-reading-route-3de0e35d.patch | 8,694 | 12-15 13:43 |
| layl-page-990157ef.patch | 13,986 | 12-15 13:49 |
| 0011-mushaf-permission-wording-fed1c5a7.patch | 4,117 | 12-15 14:08 |
| zikr-promo-cc0-change-4a72c882.patch | 5,856,628 | 12-15 14:08 |
| dua-source-render-8f6ecbb3.patch | 17,698 | 12-15 14:51 |
| en-redirect-stories-lessons-6fad236b.patch | 15,228 | 12-15 14:53 |
| dua-source-render-f8884b96.patch | 22,236 | 12-15 15:14 |
| en-redirect-stories-lessons-73380518.patch | 17,774 | 12-15 15:14 |
| related-articles-fallback-70098e1c.patch | 12,602 | 12-15 15:25 |
| scene-capture-guard-28cbbe8a.patch | 8,586 | 12-15 15:29 |
| image-variants-444b84a4.patch | 35,909 | 12-15 15:34 |
| quran-credit-by-audio-067dbe54.patch | 18,093 | 12-15 15:57 |
| static-game-pages-eeff87c2.patch | 58,015 | 12-15 16:42 |
| zikr-game-pages-both-35908bd1.patch | 61,188 | 12-15 16:53 |
| zikr-game-pages-combined-fa6516aa.diff | 56,400 | 12-15 16:53 |
| 0013-video-film-spec-refuses-unresolved-alignment-1c4786dd.patch | 5,071 | 12-15 18:28 |
| contrast-assert-skip-9650c49e.patch | 1,161 | 12-15 19:41 |

## Open PRs not yet placed

A PR number is not a queue position. Anything in this table is visible and unplaced, which is
the state that lost #635 and the kids-games change on 15 December.

| PR | head | title |
|---|---|---|
| #612 | 8315c2ff | fix(videos): prune the feed cache for videos YouTube no longer serves  |
| #611 | 6fa442a9 | docs(queue): a held row is recognisable by three keys and is not a sta |
| #609 | 13421952 | chore(check): the type-check generates the db inventory it imports |
| #608 | 4fd27fe6 | fix(social): a verified manual approval is what a handmade film is sel |
| #607 | dd9bbc22 | fix(deploy): a rollback names the last good deployment, and the commit |
| #606 | 6df14d8f | fix(video): the adhkar pool carries the dhikr, not the brief that desc |
| #604 | da842c63 | fix(ci): the stall guard gets a trigger that does not go missing, and  |
| #602 | 08b8c7d1 | fix(quran): search reads both vector folds, so dagger-alef words are f |
| #599 | 1e969816 | docs: the defect classes, with the guard column and a correction on th |
| #598 | a6a573f9 | ci(db): the sweep issue carries the check output, not a link to a log |
| #596 | d682bdf4 | fix(releases): the release cache key moves to a host this Worker serve |
| #595 | ef4e4af9 | test(search): an app timeout must sit below the limit of the role it c |
| #594 | 857076b1 | fix(health): a counter that reports zero reports what it looked at |
| #593 | 01f774cb | ci: wire the two guards that were written and running nowhere |
| #590 | 733d2324 | ci(deploy): the contrast net says what it measured, and a missing arti |
| #587 | cedf997c | db(search): the RPC gets its own 20s timeout, so the app decides inste |
| #583 | e95af958 | fix(search): an answer from the snapshot says so, and how many rows it |
| #582 | ea45308c | docs(db): what a migration ledger row proves, and the limits of the ef |
| #580 | 033fc946 | db(search): the vector repair ledger is recorded as a migration |
| #577 | 3fd32a18 | Show the real stage count and last settled fare in Alexandria Taxi |
| #576 | 89b9e417 | Gate Android release builds on a verified offline snapshot |
| #575 | 6f368eba | fix(pwa): the manifest carries the site's palette, not the old dark id |
| #569 | eecfc073 | fix(contrast): a baseline built from the sweep, so the net has one on  |
| #564 | 319ed1e7 | fix(video): start the processing lease fence from the claimed row vide |
| #496 | 6838a6d3 | feat(library): English body for zikr-article-expansion-01 (batch of on |
| #442 | d8423536 | fix(kids): a game page renders from the bundle, not from a Worker requ |
| #439 | e9932932 | docs(agents): name the live host, the build proof and the height asser |
| #430 | f9d3229d | ci(deploy): a deploy fails when search answers with no rows |
| #420 | 0599d8f6 | fix(search): a bare Arabic word now matches its prefixed forms in the  |
| #407 | 6eea2376 | ci(deploy): the post-deploy check pins its target, and a failed one bl |
| #364 | 28950060 | fix(prerender): a page whose published read failed is not prerendered |
| #326 | 327cc87c | test(pages): a page that is a client component cannot name itself |
| #325 | 7d2731d8 | feat(i18n): the small English routes, one commit each |
| #315 | f59e6ee5 | fix(reciters): the reciter route gets a server shell, so it can name i |
| #312 | ba757ece | fix(kids): the detail route gets a server shell, so it can name itself |
| #270 | 9b16fb61 | ci: read the smoke header token from a secret, not a public variable ( |
| #255 | 9e5abc58 | fix(admin): one kids content screen, one URL |
| #240 | 2202798d | fix(admin): an unmeasured platform reads as unknown, not as zero |
| #239 | 0508ab71 | fix(social): a written post is queued only for a platform that can pub |
| #233 | bdf23a3a | feat(platform): link to the founder and finish localization |
| #224 | fe5cc32b | test(i18n): the title guard fails closed, and dynamic mirrors get thei |
| #221 | 95d13583 | fix(en-kids): the sub-nav wraps instead of hiding a label |
| #219 | 17b002e3 | fix(en-hadith): a slug is not a label, and the featured hadith are not |
| #216 | 95cda317 | fix(search): search answers in the reader's language, and the cache kn |
| #215 | ba0defc1 | fix(prophets): a reader never sees our pipeline, and a chip is a label |
| #211 | 951ff3ea | feat(settings): one settings hub, onboarding, and a second account tha |
| #203 | c5873603 | fix(i18n): the remaining chrome routes speak English on /en |
| #176 | a1d3c9ad | db: the book sort index loses the predicate that made it unusable |
| #147 | 5643cefd | db: drop the four generated tsvectors nothing matches against |
| #145 | 6753a09a | db: drop three indexes no query can read |
| #132 | 34a882ad | fix(home): prefetch, content-visibility and the section washes |
| #124 | 59af6252 | feat(cost): count the request classes, one in a hundred |
| #122 | 77ed6d17 | feat(identity): the founder portrait, cropped from his own reference |
| #113 | 11a90ea0 | feat(about): the founder page inside the platform section |
| #103 | 132e7469 | perf(admin): stop selecting whole JSON blobs into admin list views |
| #98 | ea1690b5 | feat(quran): verse spans of whole ayahs, with the thirty-second floor  |
| #85 | 79bccc13 | feat(assets): publish the mushaf and prophet pages, with the check tha |
| #73 | ca607749 | test(contrast): measure the admin surface separately, without the sess |
| #68 | 3adb4f0a | fix(prophets): raise the card tint so the gold text clears the floor |


## How a branch works here (2026-12-16)

Six long-lived area branches, each holding the work for one part of the app. A change lands on
the branch for the part it belongs to; a new branch per change is what left 25 names behind
today that nobody could account for.

| branch | what lives in it |
| --- | --- |
| `area/site` | the pages: homepage, search, hadith, quran, prophets, library, kids - and the content data itself |
| `area/feed` | tiyar |
| `area/studio` | video generation, promo, the publish queue |
| `area/admin` | the admin surfaces and the control centre |
| `area/brand` | the mark, the art, identity, avatars |
| `area/infra` | deploy, workflows, guards, CI, and the native shell (android, ios, capacitor, push) |

Two branches were deleted on 2026-12-16 for reasons worth keeping in the log:

- `test/thumbnail-default-negative` was a negative fixture: it flipped the thumbnail scope to
  "all" and stripped steps out of `quality-gate.yml` to prove the new guard fires. Its content was
  deliberately wrong and must never be read later as a fix. It was removed for being correct.
- `feat/home-rebuild` was a four-day-old revert of the homepage, deleted rather than merged.

Content data lives in `area/site`, and that is a rule, not a folder: the studio renders what the
site serves, so a studio change that edits the rows looks local and is not. It goes through site
first.

Kids is inside site and is the largest thing there. It splits out the day site needs a rebase per
merge because two streams are in it, not before.

### Seven things that are true here and are not true of git in general

1. **A branch name is not evidence of what it holds.** `test/thumbnail-default-negative` sounds
   like a test and is a negative fixture whose whole content is a reverted guard.
   `feat/home-rebuild` was 581 lines and would have reverted main. Read the diff against main
   before deciding, every time.

2. **Ancestry cannot answer "merged".** Every merge to main is a squash, so the branch commit is
   never an ancestor of main and `git merge-base --is-ancestor` says every branch is unmerged.
   Use the PR that carried it.

3. **A fetch without `--prune` shows deleted branches as live.** The repository deletes a head
   branch when its PR merges. On 2026-12-16 a stale tracking list said 44 branches when the remote
   had 19. Check `gh api repos/{owner}/{repo}/branches` or fetch with `--prune` before counting.

4. **An area branch reaches main only through a pull request, never a direct push - and an area
   branch is written to the same way.** Which lane covers what: a push to a branch runs the
   insurance job only - workflow syntax, db inventory, lint and type-check - while a pull request
   runs the full suite. So a change merged locally into an area branch and pushed gets lint and
   types and nothing else; the same change arriving as a PR into the area gets everything. On
   2026-12-16 the adhkar render driver arrived by direct push, so the first run that saw its
   content-model break was a later PR against a base nobody had tested.

   The rule is the route, not a workflow line: adding the suite to pushes on `area/*` would run it
   twice for every area change, because a PR merged into an area produces a push event to that
   branch - the duplication `quality-gate.yml` already refuses at a cost of 590 runs and 2,727
   minutes in the repository's first three days.

5. **A whole-file checkout from an old branch is a revert with a merge's clothes on.** `git checkout
   <branch> -- <file>` takes the file, not the change. On 2026-12-16 that brought 532 lines of an
   older `template-video-automation.ts` into an area branch and deleted main's QA-only refusal
   ordering; the gate caught it because the test pins a property - the refusal must come before the
   catalog row is touched - rather than a wording. Take the hunk, not the file.

6. **A branch whose diff is mostly deletions against main is a revert, not a change.** `feat/home-rebuild`
   was 581 lines and would have un-shipped three merges: it deleted main's home title,
   `HomeEssentials`, `HomePersonal`, the card-grammar module, the catalog anchor and the prefetch
   comment, and put back an older `HomeHeroArt`. 511 lines deleted, 184 added. Line count said it
   carried work main lacked; the diff said it carried work main had already replaced. Read the
   direction of the diff, not its size.

7. **A rebase before each merge is the price, not a broken gate.** Area branches fall behind, the
   gate fails on the generated baselines (db inventory, route inventory) until they are rebased,
   and that is the check working. An area merge that fails its post-deploy load check is bisected,
   not excused: clearing a failed batch in `docs/release/load-check-clear.json` is not a route.

Merge an area branch when it has something coherent, not when it is finished: main becomes one
squash commit per area merge, so a batch that holds a week of work is a batch that cannot be
bisected. Merging and deleting are one step - `gh pr merge --squash --delete-branch` - so a
finished branch cannot be left behind.
