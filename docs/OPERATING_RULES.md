# Operating rules

The reason the other ten exist, stated once:

> A check that cannot be made to fail by breaking the thing it claims to check is decoration.

Every defect in the run-up to these rules was an instrument reporting a state it never measured: a
health endpoint reporting its own commit, a post-deploy check comparing a secret the same step had
just written, an audit row written at the end of the run it was auditing, a test asserting the shape
of a command rather than what the command did. All of them were green. None of them knew anything.

So each rule below says how it is held. **Mechanical** means a check fails when the rule is broken.
**Question** means a person answers it on the pull request, because the thing to be judged cannot be
decided by a machine - and saying so is better than a check that pretends.

## Branches and merging

1. **Merge as you go.** A pull request is opened and merged the same day; there is no queue.
   *Held mechanically, as a report:* `repo-health-report` names pull requests older than three days
   with their age. It reports and never blocks, because a hard block on age teaches people to open
   pull requests later rather than smaller.
2. **One branch per job, one lane per job.** Two lanes on the same work is how twelve contrast
   branches happened. *Question* on the pull request: which lane owns this, and does another lane
   already have it.
3. **`main` is green, always.** A red `main` blocks every merge until it is fixed.
   *Held mechanically:* `repo-health-report` reads the check runs on `main`'s tip on a schedule,
   fails the run and opens one issue naming the failing check. A red `main` that nobody reads is a
   log, not an alarm.
4. **A branch is deleted when its pull request is merged or closed.** No orphans.
   *Held mechanically:* the same report names branches whose pull request is merged or closed and
   which still exist. Naming is the part people forget; deleting stays a decision.

## Verification

5. **Every guard is tested against the case that motivated it, and against the case that actually
   shipped.** *Question:* did you see this guard fail on the case that motivated it? The
   test-coverage guard proves a test file runs; nothing can prove it would have failed.
6. **A check that reads our own record of a permission is not a check. Ask the provider.**
   *Question:* does any check here read our own record instead of asking the provider?
7. **Green is not working.** Verify behaviour, not status.
   *Question:* what did you look at to know it works, rather than what did it report?

## Content and rights

8. **Anything that reaches a reader addresses the reader.** No production notes in a public field.
   *Held mechanically* for the fields a card or a listing shows - `title_*`, `summary_*`, `excerpt`,
   `description` across `content/articles/*.json` - by
   `scripts/tests/curated-content-no-production-notes.test.mjs`, which fails naming the file and the
   marker. The limit is stated in that test: body prose is editorial and can legitimately discuss a
   video, so it stays a review question rather than a scan.
9. **Attribution is exactly as the rights holder wrote it.**
   *Question:* is every attribution string copied from the rights holder, not paraphrased?

## Publishing and cost

10. **Deploy happens on his word, never automatically.**
    *Question:* has he given it? The deploy workflow is not the place to hold this - it fires on
    every merge by design, and a rule that contradicts the mechanism is a rule that gets ignored.
11. **Any change to consumption is measured before and after, and both numbers are reported.**
    *Question*, already carried by the resource checklist in the pull request template.
12. **Normalise a value before the insert, never as a bulk `UPDATE` afterwards.**
    A bulk `UPDATE` on an indexed table costs a row write plus every index entry on every row. On
    2026-12-20 a timestamp normalisation run as a bulk `UPDATE` spent about 132k row writes against a
    free-tier allowance of 100k: more than a day's budget, fixing a column that could have been right
    on the way in. *Question* on the pull request: does this write a value it could have computed
    before the insert? There is no script for this one, and it does not belong in the defects table
    until there is - a row there promises a guard that fails when the thing happens again, and a rule
    with no script is a sentence, not a guard.

## Where the mechanical ones live

| Rule | Check | Runs |
| --- | --- | --- |
| 1 | `repo-health-report` - pull requests older than 3 days | every 6 hours |
| 3 | `repo-health-report` - check runs on `main`'s tip | every 6 hours |
| 4 | `repo-health-report` - branches with merged or closed pull requests | every 6 hours |
| 8 | `curated-content-no-production-notes.test.mjs` | every gate run |

Rules 2, 5, 6, 7, 9, 10, 11 and 12 are questions on the pull request. Eight questions is a lot to answer;
that is deliberate. A short list that people answer beats a long one they skip, so if a question here
starts being skipped, cut it rather than reword it.
