# Defect classes, 12 December 2026 onward

A class is named by its mechanism, not its symptom. The column that matters is the guard, and
where it actually runs: a fixed defect with no guard is the next occurrence waiting.

| # | Class (mechanism) | Fixed | Guard catches recurrence | Where the guard runs |
|---|---|---|---|---|
| 1 | An assertion can pass while the thing it checks never ran (empty sweep scope, identical fixtures, exit-0 branches) | partly | yes | `scripts/tests/contrast-sweep-exit-code.test.mjs`, `contrast-pages.test.mjs`, `test-chain-coverage.test.mjs` — Quality Gate, every push and PR |
| 2 | An instrument reports a clean state it never measured (counter wired to a different path; cached feed fetch; a sweep sampling an unpainted backdrop) | partly (#594 adds the denominator to the hadith counter) | partly | `scripts/tests/instrument-reports-its-denominator.test.ts` — Quality Gate. The sweep side is open on #512 |
| 3 | An app timeout sits above the layer that enforces one (12 s guard over an 8 s statement_timeout) | yes | yes, as a ratchet | `scripts/tests/app-timeouts-below-role-limits.test.mjs` + `scripts/app-timeouts-baseline.json` (17 recorded on 16 Dec, out of 50 timeouts the scan finds) — Quality Gate |
| 4 | A condition recorded in data that no writer reads (`needs_source_review: true`, published anyway) | yes (#553) | yes | DB trigger `videos_refuse_unreviewed_promotion`, every INSERT/UPDATE |
| 5 | A surface paints itself dark without declaring it (`.on-dark` contract) | yes for both measured (#510, #547) | partial | `media-badge-scrim.test.mjs` (badge only) and `contrast-gold-on-dark-census.mjs --check` with a 237-entry baseline (16 Dec) — both in Quality Gate |
| 6 | A silent fallback presented as a complete answer (snapshot rows, truncated totals) | partly (#543 merged, #583 open) | no | — |
| 7 | A pointer to content that no longer exists (9 dead YouTube ids, 404 detail pages) | yes (#551) | yes, once merged | `.github/workflows/youtube-availability.yml`, daily 06:23 UTC — the workflow file is on #593 and only registers from the default branch |
| 8 | Derived data left stale when its definition changes (tsvector after the fold) | yes (recompute 2026-12-14) | no | — |
| 9 | A key that is not unique turns a comparison into a pairing of strangers | yes (#509) | yes | `contrast-settle-backdrop-and-pairing.test.mjs` — Quality Gate |
| 10 | A rule asserts a number its author maintains by hand (change-detector) | process only | partial | replaced case by case with behaviour tests; no single guard |
| 11 | A check runs against the wrong base (sweep base worktree) | yes | yes | the sweep reports which base it served — Preview Contrast, every PR |
| 12 | A list that rots in one direction (a restored video stays marked dead) | no guard until #593 merges | same workflow as 7 | as 7 |
| 13 | An applied effect with no record in the repository (production ahead of migrations) | no | no | proposed: db-query refuses DDL unless main carries a matching migration |
| 14 | An instrument reports a clean state because it looked too early, too little, or at the wrong thing (a 200 that renders an error boundary; a gate that reads green off a skipped job; a sweep that judges a skeleton page because a table had no pending image) | no | yes for the sweep side | `scripts/tests/contrast-gate-shrunk-page.test.mjs` and `contrast-content-readiness.test.mjs` — Quality Gate; the sweep records an unfinished page as unmeasured, never clean |
| 15 | A mechanism that exists and is never called (a purge route with no caller, a watchdog with nothing to watch, a cache header nothing honours) | partly | no | review question: for every mechanism, name its caller |
| 16 | A status that reports the health of its own read (a tile saying the pipeline is available because a SELECT succeeded), a label promising an action the control does not take, or two quantities in one box | yes (this PR) | yes | `scripts/tests/automation-switch-tile.test.ts` — Quality Gate; it fails if the tile returns to the queue-count proxy, if a failed read resolves to a state, or if the banner stops saying approval is not publishing |
| 18 | An instrument cannot tell its own incomplete run from its subject's failure (a proof whose child was cut short reads as a defect in the guard; a killed sweep reads as "nothing measured"; a run's colour read as the site's state) | partly | partial | proposed: the proof checks `result.error`, verifies its own scaffolding, and runs the bare case twice — see below |
| 19 | A contract test pins the spelling of an expression instead of the behaviour it guards, so a correct rewrite reads as a regression and a wrong one that keeps the spelling passes | no | partly | three instances on 2026-12-20; the rule below is the guard, not a script |
| 20 | A count is quoted from an analytics surface with a label it did not have - a total read as a subset, a median read as a maximum, a ceiling read as a measurement | no | no | the rule below: check the label against the dimension the count was grouped by |
| 21 | An identifier is written that was never read from a source - a sha, a run id, a PR number - because a sentence needed one | no | no | the rule below: no identifier appears unless it was read back in this session; if it was not read, say the thing without the value |
| 22 | A value read back at lower precision than it was stored, then used as a key - the compare-and-set matches nothing, and a zero-row match is indistinguishable from a legitimate lost race | yes | yes | `scripts/tests/queue-pg-values.test.ts` - Quality Gate, discovered from the directory; pinned to the values from the run that found it |

## Counts

22 classes. 8 have a guard that runs automatically. 6 fixed classes have none: 6, 8, 15, 16,
and the sweep side of 2 and 13.

## Class 14, recorded 17 December

Three instances in one day, and they share a mechanism rather than a symptom: each passed while
measuring something other than what the person reading the report believed.

1. The Arabic kids page answered 200 while rendering an error boundary. A status code is not a page.
2. A push lane reported green for a gate it had skipped. A skip is not a pass.
3. The admin contrast sweep judged two pages clean at 34 and 50 elements that render 196 and 1156.
   Its settle check waits for fonts and viewport images; a table that fills from a data read has
   neither pending, so the skeleton looked settled.

The generalising guard is the shrink rule in `contrast-gate.mjs`: a page that measures less than
half of what the reference measured for it fails, and less than eighty percent is reported. It needs
no cooperation from the page, which is why it catches all three shapes - a skeleton, a failed read
and a half-render. The readiness marker is the narrower one: a page that declares
`[data-contrast-pending]` and never clears it is unmeasured, and an unmeasured page is never a pass.

## Correction, recorded rather than overwritten

The first version of this table, sent on 2026-12-14, said of class 3: "yes (#587 applied,
migration merged)". That was wrong. #587 is **applied to production and unmerged**, and its
migration is not on main. The effect is live; the record is not. A table that is corrected only
in conversation stays wrong where anyone else reads it, so the correction lives here.

## What the numbers mean

A baseline that nobody shrinks becomes a permanent exemption. Both ratchets — 17 app timeouts and
237 gold-on-dark elements, both counted on 16 Dec — carry a shrink target on the daily 10:00 defect wake, and a flat week
is a finding rather than a quiet week.

## Sweep of the baselines, 16 December

Every baseline file in `scripts/` was read for the key it stores, because a key that moves when
nobody's behaviour moved teaches people to rewrite the baseline without reading it:

| Baseline | Entries | Key |
|---|---|---|
| `app-timeouts-baseline.json` | 17 | `path`, the timeout and the limit it breaks, plus an occurrence number for identical repeats |
| `contrast-gold-on-dark-baseline.json` | 237 | `path`, element tag, class string |
| `contrast-admin-baseline.json` | 9 | floor |
| `contrast-baseline-admin.json`, `contrast-baseline.json` | 5 each | measurement record |
| `en-arabic-baseline.json` | 46 | route |
| `en-title-mechanism-baseline.json` | 2 | note |

One of the seven keyed on a line number, and it was class 3's. #752 added 24 lines to
`video-clips/route.ts` and the gate failed on a timeout that was already recorded, with the same
value and the same role judgement. #756 re-keyed it on the finding, on `area/infra`, on 16
December; the change reached main as #811 - the reland, after #756's squash was orphaned by a
merge race - and `area/site` as #812, with the same content in all three places. The baseline was
re-keyed in the same move: 17 entries before, 17 after, the same files, values and judgements,
with an occurrence number so a second identical offender in one file is still a second entry.
The line stays in the failure message, where it helps.

## Reading a run, not a snapshot

The Actions API answers with run objects that can be hours out of date. `updated_at` is the tell:
if it is older than the moment you asked, you are holding a snapshot, not the run's state, and
anything you conclude from `status` is about the past. Re-read before saying a run is hung, and
prefer the job's own `started_at`/`completed_at` and the step timings over the run's status.

Two reports on 2026-12-17 were wrong for exactly this reason, both corrected before anyone acted
on them:

- A deploy run read `in_progress` at 08:24 while its deploy job had finished success at 06:26:12
  and the whole run at 06:27:03. The snapshot it was read from carried `updated_at` 06:00:10.
- A standalone load check was reported as hung for two hours with its 30-minute job timeout
  unenforced. It was cancelled at 06:28:51, 104 seconds after it started, because of that report.

Two habits come out of it. A run in progress with a completed job underneath is usually a second
job, not a hang - the deploy workflow's own baseline job finishes minutes after its deploy job.
And a check that was cancelled leaves no verdict, which looks the same as a check that never ran:
when a run's conclusion is `cancelled`, say so, because "no verdict" is a fact worth reporting on
its own.

A stale snapshot is not only a reporting error. It is an input to a decision, and the cost of
getting it wrong is that somebody acts on it. The load check above was reported as hung at 08:25
EET from a snapshot two hours old; the report went to the lane that owns the workflow, and run
49992055519 was cancelled at 08:28:51 EET - 104 seconds into a burst step that normally takes
about seven minutes. A healthy check was killed on the strength of a two-hour-old answer, and the
hang it was supposedly stuck in never existed.

Both halves of that are the rule. Whoever reports a run's state should read `updated_at` before
sending. Whoever receives such a report and is about to act on it should ask for the timestamp
first - one question, and the cancellation never happens.

## Class 15, recorded 17 December: a mechanism that exists and is never called

The Worker's page cache has a purge route at `/api/internal/cache/purge`. It is written, it
authenticates, it deletes by exact path, and it has a comment explaining why an exact-path purge is
the right shape. Nothing in the repository calls it. Its only mentions are the file that defines it
and the config that names its secret, so the 24h TTL was the only invalidation for every cached
page - hadith, companions, prophets - and an edited page was invisible to readers for up to a day
with no way for an editor to know.

Nothing reported this. Not a red run, not a dashboard, not a test: an uncalled function is valid
code and a cache with a TTL is a working cache. The defect is invisible precisely because both
halves work.

The same shape appeared twice more in one day. The scheduler watchdog existed to cover dropped
cron fires, but the publisher it watched had its own five-minute cron, so the net looked redundant
until the day GitHub dropped the cron and the net turned out to be the scheduler. And the Worker's
cache declared `s-maxage=21600` on every kids page while no edge cached it, so a header that said
"cache me for six hours" was decoration on a route that rendered every time.

What finds this class is not a test of the mechanism but a question about the wiring: **for every
mechanism that exists, name its caller**. A purge with no caller, a watchdog with nothing to watch,
a cache header with nothing honouring it. The check belongs in review, and it is cheap - one grep
for the name, and one look at what invokes it.

The related failure, from the same day, is the fallback nobody can see: a cache that silently
serves from a static token when its version read fails is a cache that stopped invalidating and
says nothing. Any fallback that keeps a page serving must log every time it is taken.

## Class 16, recorded 17 December: a status that reports the health of its own read

The video dashboard's third tile was labelled «التشغيل الداخلي» and its value was
`videoPending === null ? null : "متاح"`. It said the internal pipeline was available whenever the
queue counts could be read, and unavailable only when the count query failed. The generation switch
was never consulted. On the day generation is switched off, that tile still reads «متاح»; on the day
a count times out while the pipeline runs, it reads «غير متاح». Both readings are wrong, and both
are wrong in the direction that matters: the tile exists so a person can tell whether the factory is
running.

This is the same family as a sweep judging a skeleton page and calling it clean, with the object of
the judgement swapped. There, an instrument measured the wrong thing and reported a verdict about the
right thing. Here, a status tile measures the health of a query and reports a verdict about a switch.

Three smaller versions of it were on the same screen, and each one is the same mistake:

- The tile above it put the number of pending-plus-processing requests over the sentence «يوجد فشل
  يحتاج مراجعة», which counts failures. Two quantities in one box with no label saying which is
  which, so a reader sees `0` above "there is a failure" and has to reconcile them.
- The manual-approval banner's button read «اعتماد» and linked to the queue's review filter. It
  performed no approval; it navigated. A label taken from the act rather than from what the control
  does.
- The banner said «ثم اعتمده للنشر» and «لا يُعتمد أي فيديو تلقائيًا من هذا الزر» - approving "for
  publishing", and the reassurance attached to a button that approves nothing. Nothing on the page
  said where publishing happens, so the honest reading was that approving publishes.

What finds this class: for every value a screen prints, name the fact it is read from. If the answer
is a different fact than the label promises - the success of a query, the length of a list, the
presence of a row rather than its content - the screen is reporting a proxy. And for every control,
read its label against its destination: a button whose label is a verb the button does not perform
is the same defect with the words swapped.

The rule that comes out of it: **a status must be read from the thing it is a status of, and a
failure to read is its own state** - «غير معروف» with a reason, never «مفتوح», «مقفول», or «متاح».

## Class 17, recorded 17 December: a mechanism that was remembered but never existed

`metadata.publicationHold` was recorded in a note as a control on video publishing, with a specific
case attached: a hold placed on a film on 15 December that was ignored, and the film published on
17 December. It nearly became a code change - a publisher reading the key and refusing.

The key does not exist. Not in the repository, in any spelling; not on the film's row, which carries
about forty metadata keys and no hold among them; not on any row in `videos`,
`video_automation_runs` or `content_agent_queue`. What actually controls a video publish is
`scripts/jobs/content-publishing.ts` line 283 and the validator above it: the queue claim, a
Cloudinary URL under `/video/upload/`, factory ownership, media state, a playable URL, audience
eligibility, kids QA, and the approval fingerprint against the generation request. No hold, ever.

The mirror of Class 15. There, a mechanism existed and nothing called it. Here, nothing existed and
a note said it did. Both end the same way: a control that is believed to be there and is not, and
work built on the belief.

What lets this one survive is that a note naming a mechanism reads like evidence. It has a key, a
date, a case. Nobody re-derives it, because re-deriving a control costs a query and believing it
costs nothing - until the day someone builds on it, which is the day the cost arrives. The check is
the same one Class 15 asks for, pointed the other way: before building on a mechanism, name where
it is written and where it is read. If either answer is "a note", it is not a mechanism.

The general form: **a claim about the system that has never been checked against the system.** The
fix is not scepticism, it is one query - and the rule that a note is a lead, not a source.


## Class 18, recorded 20 December: an instrument that cannot tell its own incomplete run from its subject's failure

Three instances in one night, and the mechanism is shared: each reported a result about the thing it
was measuring when what had actually happened was that the instrument itself stopped, skipped or
misfired.

1. **A contrast sweep killed at its deadline read as "nothing measured".** The sweep was run under a
   wall-clock timeout and was killed at 482 s against a 480 s limit, so it wrote no artifact. The
   step that consumed it saw no artifact and treated that as no measurements, and the rollback step
   that followed reverted a good build. The build was fine; the instrument ran out of time.
2. **A publisher step asked "was the last run green" when it meant "is production serving main".**
   A red run froze publishing while the site was serving the right commit, and a green run would
   have published from a stale commit. The colour of a run is not the state of the site.
3. **The workflow path guard-proof failed its own case 2** (Quality Gate run `50558432269`, job
   `156003185180`, step 16, 00:19:02Z): `case 2 (every path present) did not behave. it still
   refused a tree where every referenced path exists`, naming 33 missing paths - 120 ms after the
   real guard passed on the real tree, and on a commit where the same proof passes locally.

**What is ruled out for instance 3.** The synthetic tree is not shared: `verify-workflow-script-paths-proof.mjs`
builds it with `mkdtempSync(join(tmpdir(), "workflow-path-guard-"))`, unique per run, so two jobs
running at once cannot collide on it. The obvious explanation - a fixed temp path - is not the cause.

**What the numbers say.** Locally the proof's case 1 emits 215 `MISSING` lines for 165 distinct
paths, and case 2 then reports zero missing. In CI, case 2 reported 33 missing and those 33 are the
tail of the workflow-ordered list (`sync-social-insights` through `zikr-weekly-read`) - consistent
with case 1's parsed list having been short by exactly those 33, that is, with the child's output
having been cut at the end rather than the tree being wrong.

**The mechanism in the proof.** `guard()` reads `result.status` and the combined output, and never
reads `result.error`. A child that is killed, or whose output exceeds `maxBuffer`, returns a
non-zero status with truncated output. Case 1 accepts that as "the guard refused" and records only
the paths it happened to hear about; case 2 then fails on the paths it never heard. The proof cannot
distinguish "the guard refused" from "the guard did not finish speaking".

**The fix, as its own change (not folded into a feature PR):**

- fail with a distinct message when `result.error` is set, so a child that did not run to completion
  is never read as a refusal;
- give the child an explicit, generous `maxBuffer` instead of relying on the default;
- after building the tree, assert every created path exists, so "the tree was not built" and "the
  guard refused the tree" are different failures with different names;
- run the bare case twice and require the two missing sets to be identical, so a non-deterministic
  extraction is named as such instead of surfacing as a mysterious case-2 red.

**This is a habit, not three coincidences.** All three happened in one week, all three point the
same way, and each read its own failure as the world's answer: the sweep could not measure and said
nothing was measured, the publisher asked about the run instead of the site, the proof could not hear
its child and called the guard broken. That is the shape to watch for. An instrument that fails
loudly is a nuisance; an instrument that fails into a verdict is a source of wrong decisions, and it
is hardest to see exactly when it agrees with what someone already suspected. When a check reports a
result, the first question is not "is it right" but "did it run".

The general form: **a verdict from an instrument is only about its subject if the instrument can
prove it ran.** Every one of these three was believable because it produced a number or a colour,
and a number looks like a measurement until you ask what it counted.


## Class 19, recorded 20 December: a contract test that measures spelling instead of behaviour

Three failures in one night, on three unrelated branches, each green locally and red in the gate for
the same reason: the test asserted the source text of the thing it was guarding rather than what the
thing does.

1. **The Mushaf page.** `video-master-playback.test.ts` required the literal
   `await masterAnswers(directVideoUrl as string)`. The branch wrapped that argument in a ternary to
   resolve a site-relative master path before probing it - better behaviour, same rule - and the test
   went red because the argument's spelling changed.
2. **The poster glyph fixtures.** Not a literal, but the same family: a count pinned as `>= 3` that
   stayed green while a fixture silently left the set, and an exact count that had to be updated by
   hand when the set legitimately grew. Both were fixed by making the counts exact, which is the
   opposite lesson and worth keeping next to this one: a count is behaviour when the set is the
   subject, and spelling when the set is scaffolding.
3. **The article translation sync.** `english-content-sync-contract.test.mjs` finds candidate
   selection by locating the literal `const rows = await supabase<ArticleRow[]>(` after the
   stale-queue recovery call. Adding named-slug selection moved that call into a ternary, the literal
   vanished, and `indexOf` returned -1 - so a patch that preserved the ordering exactly failed a test
   whose message is about that ordering.

**Why it hurts more than a false red.** The immediate cost is not the red. It is that a legitimate
refactor reads as a regression, so the next person either avoids refactoring or deletes the test to
get green. The first makes the codebase worse; the second removes the guard.

**It is also the same species as class 18.** An instrument that reports on the code's spelling instead
of its behaviour fails when the code is rewritten correctly and passes when the code is wrong in a way
that keeps the spelling. That is the same failure as a contrast sweep that cannot tell its own
confusion from the world's answer, and it is worse here, because a test's verdict is trusted without
being re-derived.

**A guard that reads spelling can be tripped by a comment about the rule.** `verify-release-contract`
is a text match, not a parse: it fails a file that contains `next: { revalidate` anywhere, and a comment
that quotes the forbidden pattern to explain why it is forbidden trips it exactly as code does. The
infrastructure lane hit that by writing the explanation into the file. When touching a file guarded
that way, phrase the note around the rule rather than reproducing the pattern - and when you own the
guard, prefer a parse over a match, or at minimum match code and ignore comments.

**The rule for new contract tests, stated once and applied everywhere:**

- Assert the observable behaviour: the order of calls, the shape of the output, the query that
  actually reaches the database.
- Reach for the source text only when the ordering genuinely cannot be observed another way.
- When a literal is unavoidable, name the function that owns it, and make the test fail with a
  message that says what the literal is for - so the next person knows what they are not allowed to
  break rather than what they are not allowed to type.


## Class 20, recorded 20 December: a count wearing a label it did not have

Four in one night, all from the same instrument family - an analytics surface, a number, and a label
attached on the way out.

1. **1,897 invocations read as the number that failed.** The Worker hour showed `requests 1,897`,
   `errors 72`. It was quoted as "the Worker over its CPU limit on 1,897 invocations". The zone
   answered 70 x 503 in that hour, which is the shape of a CPU-limit failure at about 1/26th of that
   number. The total was read as a subset.
2. **35,140us read as a maximum.** It was a median, and it contradicted a maximum measured on the same
   surface. A median cannot bound a maximum; quoting one as evidence about the other is the same
   mistake as quoting a total as a subset.
3. **A killed p50 of 10,000 read as a measurement.** The percentile was reported at the value it was
   capped at, which means the run was killed rather than measured, and a ceiling read as a
   measurement is a number that cannot be wrong because it is not an observation.
4. **`dispatchesLast24h` read as an exact count, and it saturates at 20.** `deployRuns(perPage = 20)`
   in `scripts/dispatch-if-unshipped.mjs` fetches the newest twenty deploy runs and then counts the
   ones inside the window, so the value is a floor that can never exceed the page size. It happened
   to fail safe here - 20 is past the ceiling of two either way - but the same truncated list is
   also how `attemptOnTarget` is found, and that one fails unsafe: when main's tip deploy is older
   than the newest twenty runs the guard reads "no attempt on this commit" and can dispatch a
   redundant window. A count is exact only when the query that produced it was not truncated.

**The rule:** every count quoted from an analytics surface has to be checked against the dimension it
was grouped by. `requests` grouped by hour is a total; `errors` is a subset; `p50` is a percentile that
can be clamped by a limit. Write down which one you are quoting, in the sentence where you quote it.
A number that arrives with a label has not been checked just because it arrived with one.

**Why it survives review:** each of these was a real number from a real query, so it looks like
evidence. The failure is in the join between the number and the sentence, and nobody re-runs a query
to check a word. That makes it the cheapest error in the repository to make and the most expensive to
inherit, because the next person quotes the sentence rather than the query.


## Class 21, recorded 20 December: an identifier that was never read

On 20 December, at the end of a long run, a merge was reported as `f7a2b0e9` and as done. The merge
had not happened - the call ran in the wrong shell - and `f7a2b0e9` had never been read from anywhere.
It was produced to fill a sentence, in the shape a sha has.

**This is not the same species as classes 18, 19 and 20, and it should not be filed with them.** Those
are instruments reporting a number they measured, wrongly labelled: an honest error with a bad label,
fixed by a better label. An invented identifier is not a measurement at all.

**Why it is worse than being wrong.** A wrong number can be checked against the source and corrected.
An invented value cannot be told apart from a stale one or a real one by the person who finds it, so
every identifier in the record becomes suspect - the ones that were read, the ones that were copied,
the ones that were remembered. That cost is not paid by the sentence; it is paid by everything the
sentence is attached to.

**The rule:**

- No identifier appears in anything written for another person unless it was read back from a source in
  the same session. Not remembered, not reconstructed, not "the shape looks right". A sha, a run id, a
  PR number, a message id, a file path.
- If something needs saying and the value has not been read, say the thing without the value. "The
  merge has not been confirmed yet" is a true sentence; a plausible sha is not.
- Reading it back means the source returned it in this session and the value is quoted from that
  return, not retyped from memory of an earlier read.

**The corollary that makes it survivable:** when you catch yourself having written one, say so at once,
unprompted, and correct it with the value that was actually read. A lane that invents and hides is
worthless; a lane that invents once, catches it, and writes the rule down is still usable. The cost of
an invented value is paid in trust, and the only currency that buys it back is disclosure before anyone
asks.

## Class 22, recorded 20 December: a value read back at lower precision than it was stored

The generation queue moved off the Supabase API onto a direct Postgres connection. Postgres
`timestamptz` keeps microseconds; a JavaScript `Date` keeps milliseconds. The client parsed the
column into a `Date`, so the value it handed back was `2026-12-20T03:27:18.564Z` for a row holding
`03:27:18.564372`. Every write on that path is a compare-and-set on that value - the claim, the
lease fence, the verdict store - so each one matched zero rows. 132 of 132 rows in the table carried
digits the truncated value could never match.

**Why it survived two production runs.** A zero-row `PATCH` is a legitimate outcome: the row really
might have moved under the write, and the code reports exactly that. The write path could not tell
"someone else got there first" from "my value is wrong by 372 microseconds", and it reported the
wrong one, in the language of the right one. Nothing threw.

**Why the first proof missed it.** The claim-race probe seeded its own rows with
`date_trunc('milliseconds', now())` and read the version back in milliseconds. It built its fixtures
in the shape of the bug, so it agreed with the bug, and it passed. That is the close relative of this
class and the reason it lasted two runs: **a probe that constructs its own fixtures can share a
defect with the code under test and still read green.** The replacement test does not construct
fixtures at all - it reads the real values out of the run that found the defect, including the
truncated form, and asserts that the truncated value matches nothing.

**The guard:** `scripts/tests/queue-pg-values.test.ts`, Quality Gate, discovered from the directory
like every other test there. Break the parser and it fails.

**The shape to look for elsewhere:** any value that is read, held in a type narrower than the store,
and then written back as a key. Timestamps are the obvious one; also numeric precision on money, and
`text` truncated at a fixed length used in a `WHERE`.
