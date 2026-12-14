# Audit batch 1: branch and gate state, re-read 2026-12-12 19:33 EET

This is the mechanical half of batch 1's handover, written by the plan agent because the other
half lived only in batch 1's context and was about to be deleted with it. Every row below was
re-read from the GitHub API at 19:33 EET, not taken from any message: the head sha, the file
count, the PR title, and the conclusion of each check on that head.

What this file is **not**: it is not batch 1's account of its own work. It does not say which
branches batch 1 believed green versus proved green, and it does not list the defects it found
and did not fix. Batch 1 is writing that as `docs/audit-batch-1-handover-2026-12-12.md`. Where
the two disagree, that file is the author's account and this one is the measurement.

## The eleven branches

| PR | head | files | what it fixes | gates on that head |
| --- | --- | --- | --- | --- |
| #213 | f515da5 | 9 | Bilingual chrome on the `/en` kids routes, six pages | Quality Gate success (both runs), contrast success, config-guard success |
| #214 | 53b32f3 | 3 | Detail hero owns its foreground; dark gold measured | Quality Gate success (both), contrast success, config-guard success |
| #215 | ba0defc | 4 | A reader never sees our pipeline; a chip is a label | Quality Gate success (both), contrast success, config-guard success |
| #216 | 95cda31 | 5 | Search answers in the reader's language; the cache knows it | Quality Gate success (both), contrast success, config-guard success |
| #217 | 1218aa0 | 2 | Offline library: an Arabic panel that says what it means | Quality Gate success (both), contrast success, config-guard success |
| #219 | 17b002e | 5 | English hadith: a slug is not a label; featured hadith are not translation work | Quality Gate success (both), contrast success, config-guard success |
| #220 | 1986220 | 2 | English prayer times: page language reaches the city and the map credit | Quality Gate success (both), contrast success, config-guard success |
| #221 | e46eb5b | 2 | English kids: the sub-nav wraps instead of hiding a label | Quality Gate success (both), contrast success, config-guard success |
| #222 | 03715d2 | 2 | Videos: four social cards that match each other | Quality Gate success (both), contrast success, config-guard success |
| #223 | 8904138 | 4 | Bidi: one formatter for every figure; the mushaf range uses it | Quality Gate success (both), **contrast FAILED**, config-guard success |
| #224 | fe5cc32 | 2 | The title guard fails closed; dynamic mirrors get their own assertion | Quality Gate success (both), contrast success, config-guard success |

Ten of eleven are green on every check as of that reading. #221's row is the head it reached at
18:5x with its chip fix, which took it from two files of sub-nav change to a green contrast run.

## The one red, and what it is

#223's Preview contrast failure is not its own: its `/` and `/en` rows were byte-identical to
#221's before #221 was fixed, which two unrelated diffs cannot both have introduced. The rows
were the third `ابدأ المسار ←` CTA at 3.91:1, the `#android-download` release-check error line at
1.1:1, and a `كل الفيديوهات` link that production no longer renders. All three came from the gate
comparing the branch against a nightly baseline taken at 03:49Z, before the homepage those
branches carried was live.

That mechanism is fixed on main: #236 now measures production in the same run, with the same
sweep, on the same page list, and compares element for element. #223 needs a re-run on its
current head for that to show, and it has not been re-run since #236 landed.

## What is missing here, on purpose

- Which of the eleven batch 1 considered proved rather than believed. Only it knows what it
  actually exercised.
- Defects it found and did not fix. Its own file is the place for those, with its evidence.
- Anything about the branches' content beyond the one-line title. The diffs are the diffs.
