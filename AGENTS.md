<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Arabic numerals: a split by kind, decided on 2026-12-12

Quantities and dates are Arabic-Indic (`toLocaleString("ar-EG")`).

Ayah, surah and hadith numbers stay in Latin digits, because they are references a reader may type or match, and because the same labels are published to YouTube. This is a decision, not an oversight: do not change reference numbers to Arabic-Indic digits, and do not introduce Latin digits into counters or dates.

The video studio's description label, `quranAyahLabel`, the public ayah page title and the automation descriptions all follow this rule.

## Tests: assert the rule, not the shape, decided on 2026-12-12

`pnpm test` is one command, `node scripts/run-tests.mjs`, and that runner finds its tests in `scripts/tests`: `*.test.ts` runs under `tsx`, `*.test.mjs` under `node`, `*_test.py` under `python3`. Adding a test is adding a file. A file that needs a different command goes in `RUNNERS`, and a file that must not run goes in `SKIP` with the reason, and `test-chain-coverage.test.mjs` fails if either list is incomplete.

It used to be a 316-entry chain written into `package.json`. Every new test edited that one line, so every merge to main conflicted with every open pull request, which cost a rebase and two workflow runs per merge. Worse, the chain had drifted: 41 test files sat in `scripts/tests` that it never ran, so nothing checked them for months.

That drift is the same mistake three of this week's failures shared. A test that pins a **shape** breaks when the thing it describes grows, and it breaks in a way that looks like the code is wrong:

- a **count**: "245 pages exist" failed the moment a route was added, though nothing was broken. Assert what a route must have, not how many routes there are.
- a **literal list**: the enumerated test chain, and a page's exact markup (`<VideoRightsDisclosure />` when the page passes a tone). Assert that the thing is rendered, not the characters it was rendered with.
- an **import**: a test that imported a component to reach a pure function pulled a server-only module into the test and threw before any assertion ran. Import the pure module; if a component is what you need, assert it from source text or render it, do not import it into Node.
- a **distance**: a guard that measures how far apart two strings sit. `scripts/tests/contrast-tokens.test.ts` allowed 220 characters between a selector and its colour, so a comment above the declaration growing past that window failed the test with the alpha unchanged at 0.9 on both sides (#260). Read the rule's own block, not the space around it.
- an **exact expression**: a guard that matches the literal a change exists to alter. `scripts/tests/videos-route-cache-without-sync.test.ts` pinned `const SYNC_LOCK_MS = 10 * 60 * 1000`, so the PR whose whole purpose was to change that interval failed the test that describes it (#88). Assert the rule — a lock of at least thirty minutes — not the number of the day.
- a **single spelling**: two correct implementations, one accepted. `scripts/tests/admin-role-resolution.test.ts` matched `Boolean(assignmentRes.error)` inline and refused a named `roleUnresolved`, so extracting the variable for readability would have been reported as broken role resolution (#287). Accept both, and if the name is used, check where the name comes from.

So: a test should fail when a rule is broken and keep passing when unrelated things are added. If a guard needs a number or a list to pass, that number or list is the thing that will next break, and it belongs in the code as a rule instead.

## Running a test file directly

Most test files run with `tsx scripts/tests/<file>.test.ts`, and the `.mjs` ones with `node scripts/tests/<file>.test.mjs`.

A test that imports a server-only module fails on import, not on an assertion, with "This module cannot be imported from a Client Component module". Run it the way the repository runs those: `node --conditions=react-server --import tsx scripts/tests/<file>.test.ts`. `youtube-oauth-actor` and `youtube-oauth-credentials` both need this, and the error message does not say so.



## The pull request queue: four rules, decided on 2026-12-13

On 13 December this repository held 93 open pull requests, 24 of them drafts, and main had taken 130 first-parent commits on 12 December against 14 pull request merges. The queue was not a review backlog. It was the record of work that had already reached main by another road. These four rules close that road.

### Main moves only by merging an open pull request

Nothing is applied to main directly and described in a pull request afterwards. Between 9 and 33 commits reached main for every one that arrived through a merge: 9 December, 4 commits and 0 merges; 11 December, 66 and 2; 12 December, 130 and 14. Several pull request bodies from tonight say the mechanism out loud, for example #310: "Applied to main at f256b0a ... applied here with `git apply` and committed on `ia-cross-links`."

A branch that lands by `git apply` leaves its pull request behind, and the next agent reads a queue of 93 pieces of work when most of it is already in the tree. If a change is worth a pull request, the pull request is how it reaches main. If it is not worth a pull request, it is not worth merging.

### The conflict magnets leave the merge path

`src/features/admin/omnis/db-inventory.generated.json` is generated in CI rather than committed. Dependency bumps arrive as one weekly pull request rather than four. A `package.json` edit belongs in the pull request that needs it and nowhere else. Until the CI generation lands, a change to the inventory file is regenerated as the last commit of the pull request that changes the inventory, never edited by hand.

On 13 December, 28 of the 93 open pull requests conflicted with main, and 17 of those conflicts sat in two files nobody writes by hand: `package.json` (11 pull requests) and `db-inventory.generated.json` (6). This is the 316-entry test chain again, one file over: "Every new test edited that one line, so every merge to main conflicted with every open pull request, which cost a rebase and two workflow runs per merge." The chain was removed for that reason, and the inventory file inherited the job.

A generated file belongs in CI rather than in the repository, and the generator has to be safe to run in every build that runs its hook, including a build that deletes the directory it writes into. On 13 December main was undeployable for two and a half hours because the inventory generator wrote into `src/features/admin` after the pruned public build had deleted that directory, and the Quality Gate stayed green the whole time because it runs the generator in a different order from the build. A green gate over a tree that cannot build is the most expensive kind of green there is.

### A route change touches the route inventory in the same commit

`public/manus-routes.json` and `EXPECTED_PLATFORM_PAGES` / `EXPECTED_PLATFORM_APIS` in `scripts/platform-route-baseline.mjs` are an inventory every page and API route change has to update, and nothing tells you until `pnpm routes:check` fails in the gate. It is the same class as the two files above: a generated inventory in the merge path of every route change.

It is also the file that goes stale fastest, because two branches that each add a route disagree about a single integer. When a branch is red only here, the fix is a rebase onto current main and then the number the checker discovers, not a hand-merged constant: on 13 December #211 carried 245 pages against main's 240 and #281 carried 95 API routes against a tree with 97, and in both cases the correct value existed only on the rebased tree.

### A gate finishes or fails fast

A run with no conclusion 30 minutes after it starts is red, and it is re-dispatched. It is never left to sit, and a branch is never merged on the argument that its gate is probably fine.

On 12 December the `pull_request` event stopped firing altogether: two pushes to `settings-hub` at 00:24 and 00:25 UTC produced no run, while a hand dispatch on the same commit did. That is why `quality-gate.yml` also runs on every push now. On 13 December six pull requests were still waiting on runs that had started the previous day (#310's run 1425, #308's run 1421, #296's run 1426). A verdict that never arrives is worse than a verdict of no: it looks like patience and behaves like a wall.

A run on an older commit does not deploy. A superseded run skips with a notice rather than failing red, because a red run on a healthy push trains people to ignore red. The deploy queue is kept shallow by that skip, not by cancelling a running deploy: the public and admin Workers upload as a pair, and a cancellation between them leaves /admin asking for chunks nobody serves.

A guard that reports a conclusion it cannot see is worse than no guard, because it produces confidence rather than silence. On 13 December this repository produced five of them in one night:

- the deploy verification read Cloudflare's daily-allowance page (error 1027) as a failed deploy, so three deploys that had in fact uploaded were marked failed;
- a merge check read a cached mergeable field and called a conflicting branch clean;
- a contrast sweep disagreed with itself between two runs on the same commit;
- a test that compared a generated file against a fresh generation would have passed vacuously the moment the file stopped existing;
- `src/lib/github/workflow-dispatch-policy.ts` decides whether a workflow may be dispatched by first asking whether the runtime is Vercel-shaped, and returns true when it is not. Production is a Cloudflare Worker, where neither VERCEL nor VERCEL_URL is set, so the early return fires and the rule never reaches its own requirement that VERCEL_GIT_COMMIT_REF be main. That half of the policy has never been applied on any runtime since it was written, and the code reads as careful.

Before trusting a green, ask what the check would have to see in order to fail.

### `mergeable_state` is a word, not a verdict

GitHub's `mergeable_state` is computed from every check on the commit and from the
review state, not from the required checks alone. `unstable` means at least one
non-required check is not green. It does not mean a required check failed, and it
does not mean the branch conflicts. `dirty` means it conflicts; `behind` means
main moved.

On 13 December #491 sat with `ZIKR / Quality Gate` and `CI mirror: config-guard`
both green and was held because the field said `unstable`. The two pull requests
behind it merged first, and by the time anyone looked, three branches conflicted
in `public/content-bundles/article-files.json` - a generated file, so the cost was
three rebases and a regeneration each. The hold caused the conflict it was
avoiding.

The rule: both required checks success, and the only non-green check is the
contrast sweep's no-baseline delta, which this repository has decided is not a
real failure - that is a merge. Any other non-green check is read and named
before merging. Never merge on the field alone and never hold on the field alone;
read the check runs, which say which check and why.

### Merging past a red check: three conditions, decided on 2026-12-21

"Read the check and name it" is not the same as "merge on doubt". Without a clause, the
second becomes the first, and then it becomes "merge". A red check may be merged past only
when all three of these hold, and the lane merging writes all three down:

1. **The failure is named.** The failing job and step are read, and the log's own words are
   quoted, not paraphrased. "Red but probably fine" is not a named failure.
2. **The evidence shows it is not the change.** The failing subject is identified (a route,
   a file, a lookup) and the diff does not touch it.
3. **The check is not the one the change touches.** A red check over the thing you changed
   is a stop, whatever else the evidence says, because that is the only instrument that was
   looking at your work.

Never merge past a red that could be yours. On 2026-12-21 #1639 (admin video quality, two
pages into one) was red only on `ZIKR / Static pages match the build`, whose own words were
`[relations] related content lookup failed Error [AbortError]`, then
`Error occurred prerendering page "/en/videos/quran-duas-collection"`, then
`Export encountered an error on /en/videos/[slug]/page ... exiting the build`. The diff
touched neither the page nor the lookup, and the same check is `skipped` on main's own tip,
so main had never run it and production was serving the previous commit while it was red on
a pull request.

The same day the same pull request went red on `ZIKR / Quality Gate` for a guard that read
source text without stripping comments, in a file that came in with an earlier merge. That
one was fixed rather than merged past: a red in the gate is a red in the gate, whoever put
it there.

### A lane's `origin/main` is not main, decided on 2026-12-21

Fetch before cutting a branch, and fetch again before diagnosing a red gate. A red on a base
cut two hours ago is a red about a tree that no longer exists.

On 2026-12-21 two lanes in one morning diagnosed the same defect twice for this reason. One
read `ZIKR / Quality Gate` red on a branch cut from `2b860d86` and concluded main was red;
`#1652` had fixed it at `ffd6acc7` and main was green, so the branch it cut was simply older
than the fix. The other lane's clone sat at `cd267cc7` and had to compare through the API
rather than a local merge-base. Twice in one morning is a rule, not an accident.

The cheap version of the check, before any claim about main:
`git fetch origin main && git rev-parse origin/main`, then
`git merge-base --is-ancestor <the commit you think fixed it> origin/main`. A local
merge-base against a stale ref answers a question about the past.

This paragraph was paid for three times in one morning, the third time four minutes after it
was written, so there is now a mechanism beside it: the Quality Gate's first step merges the
base branch into the checked-out tree and runs the suite against that, and a branch that does
not merge cleanly fails there with its own line instead of somewhere inside the suite (#1672).
Read the gate log's `gate tree: head ... on main ..., N commit(s) behind` before arguing with
a verdict. The advice above stays for the person; the step is what makes it true.

The clause after it: a merge that cannot deploy has not happened. A red check that does not
gate the deploy is not a reason to hold a green change, and it is also not a reason to
pretend the check is fine.

### After a rebase, fetch before you push

`git push --force-with-lease` refusing with `stale info` means the remote is not
where your remote-tracking ref says it is, which is exactly what the lease exists
to catch. A stale tracking ref is the thing it protects you from, not a reason to
override it. Fetch, read the actual remote sha, then decide with that number in
front of you. On 13 December the reflex was to retry with plain `--force` on three
of this repository's own branches; nothing was lost, and on a branch another lane
has touched the same reflex deletes work silently.

### No drafts

Work is either ready to review or it is not opened. A pull request is opened when its branch is ready for the gate; a branch that is not ready stays a branch.

All 24 drafts open on 13 December had their work already committed and no commit after creation. The flag cost the queue 24 slots and told a reader nothing about the work: #214 through #251 were one census batch of finished fixes, each waiting for someone to press a button.

## Main is closed until 7 January, with two named exceptions (decided 2026-12-19 00:45 EET)

From 00:45 EET on 19 December 2026 until the free quotas renew on 7 January 2027, `main` takes no
new merges. Everything else lands on `integration`, cut from main at `91d6038d`. This is the one
place that decision is written down, so that nobody has to reconstruct the reasoning later.

**The exception is exactly two commits, both about the 25 December Cloudinary credit deadline, and
nothing else is inside it:**

- **#1370**, merged as `a29cf98a` on 19 December at 23:08Z - the 72 assets the public pages serve,
  moved off Cloudinary and onto the deployment. The bytes.
- **#1383** - the pages and the code that point at those local paths instead of Cloudinary. The
  references. Without it the deadline is not met: on 25 December every page still asking Cloudinary
  breaks while the moved files sit unused. Bytes without references is half a move.

The exception is closed. A third commit on main before 7 January is a new decision, not a
continuation of this one.

**What happens on 7 January:** `plan/2027-01-07` merges into `integration` first, as one unit; its
stacked children follow once their parent has landed; then `integration` merges to `main` in one
sequence, one deploy, verified live with every main check green; then every branch except `main` is
deleted from GitHub.

**One cleanup owed after that merge:** #1370 added four zero-byte `.jpg` files under
`public/audio/library/` - `zikr_audio_dhikr_astaghfirullah-variant.jpg`,
`zikr_audio_dhikr_tasbih-spotless-variant.jpg`, `zikr_audio_dhikr_tasbih-zinou-variant.jpg`,
`zikr_audio_salawat_ba-salawat-variant.jpg`. All four are git's empty blob and nothing references
them; they are the leftover siblings of the four dead audio entries #1383 removes. They are not
worth an exception of their own, so they go with the merge: a file that answers 200 with
`content-length: 0` looks alive to a checker and is dead to a reader.

## Main is the deploy target; the 00:46 freeze is lifted (decided 2026-12-20 03:23 EET)

At 00:45 EET on 19 December `main` was closed to new merges, with everything landing on
`integration`. The stated reason was the free quotas: keep the work off main so the site could not
fall before they renew on 7 January.

**That freeze is lifted, by the same authority that set it, and the reason is in the record rather
than in anyone's memory.** The premise did not survive measurement. The quota pressure was traced to
the content-backup job and the build fan-out, not to deploys - so a deploy is not what threatens the
quota. And the failures that looked like the site falling were a three-minute burst after each
deploy, caused by our own cold probes, not a site that fails for readers.

Against that stands a standing instruction from the owner, given directly and repeated:
«لا النشر ولا التوليد يقف ابدا» - publishing and generation never stop, before or after anything. A
rule this repository invented for one night, on a premise since disproved, does not outrank it. What
it produced was twenty-seven finished articles, a merged mushaf and a merged clip mode sitting off
the site behind a condition nobody could point at a number for.

**What is true now, so the next reader does not have to reconstruct it:**

- `main` is the deploy target. Work lands there through a pull request once its gate is green.
- `integration` stays as a staging ref for work that has to be combined before it can be gated as
  one unit. It is not a holding pen, and nothing waits on a calendar date to leave it.
- Merging is not deploying. The push trigger on `deploy-cloudflare` stays removed (2026-12-16), so a
  batch of merges costs nothing until one dispatch is made; one dispatch then carries the whole
  batch. That is the shape that keeps the per-window burst to one.
- The 7 January quota renewal is an ordinary calendar fact, not a gate. And the plan's date is an
  output of the plan's own measurement, not an input to it (02:41 EET on 20 December).

The merges made under the old rule - the Cloudinary bytes and references, the hidden cards, the
translation slugs, the cache patch, the published articles, the defect-class ledger - are history and
carry no permission of their own.

## A deploy carries a batch, and the ceiling is two dispatches a day (decided 2026-12-20 03:31 EET)

The deploy is the thing that makes readers see 503s: each window costs about three minutes of cold
bursts. Between 19 and 20 December there were twenty deploy dispatches in twenty-four hours, which is
roughly an hour of failures a day spread across twenty windows. The site was never falling; we were
hammering it.

So, as a rule rather than a preference:

- **A deploy carries a batch, not a commit.** Merge what is ready, then dispatch once.
- **The default ceiling is two dispatches in twenty-four hours.** `scripts/lib/dispatch-decision.mjs`
  already enforces this for the automatic path; a person dispatching by hand is held to the same
  number.
- **A dispatch is deliberate and has a stated reason.** Never "let us see whether that fixed it" -
  that is the most expensive way to find out. To learn whether something works, use a preview deploy
  or a local proof. Production is not a test harness.

## A hydration failure in this sandbox is not a defect (2026-12-13)

Every page served by `next dev` inside the agent sandbox renders its server HTML and then never
hydrates: no React props land on any DOM node, clicks do nothing, and the HMR websocket fails its
handshake with `ERR_INVALID_HTTP_RESPONSE`. It is every page, not one route - `/quran` and
`/ramadan` behave identically - and the client chunks themselves answer 200. The same build
hydrates in production.

So this is the sandbox's HTTP layer, not this repository's dev configuration. An interaction test
run against a local dev server here proves nothing about the client: run it against a deployed
build instead.

## A merged migration IS an applied migration, corrected on 2026-12-31

This section said the opposite until 2026-12-31, and the opposite was wrong. This project applies
migrations from the repository: a push to `main` that carries `supabase/migrations` files writes to
production, and no dispatch of ours is involved.

The evidence, on 2026-12-31: pull request #2220 merged at 16:22:23 with three migration files
(`20261231180000` battles, `20261231180001` companions, `20261231180002` prophets). At 16:23:40 -
seventy-seven seconds later - 297 of 304 `prophet_sections` rows, all 229 `battle_events` and 101 of
109 `companion_stories` carried the same `updated_at` to the microsecond, which is one transaction, and
all three versions were in `supabase_migrations.schema_migrations`. No workflow applied them:
`apply-corpus-narrative-migrations.yml` had not run since 2026-12-29, `apply-supabase-migration.yml` is
dispatch-only and did not run, and `deploy-cloudflare.yml` has no migration step. The same is true of
`20270107120000` through `20270107150000`, recorded as applied although nobody dispatched them.

What follows from it:

- **A PR carrying a migration file states the scope in its body**: the tables and rows it writes, what
  it replaces, and the fact that merging is the write. Where any statement is destructive it carries
  dry-run evidence in the body. The pull request and its review are the last control before production
  changes; the gate reviews code, and a green gate says nothing about a write.
- **The `apply-*` workflows are not the switch.** They are a manual path, and the management query
  endpoint they use has refused this project before. That refusal never meant the migration was
  dormant, and treating it that way is how 627 rows were rewritten by a merge that everyone believed
  was inert.
- **The risk this arrangement carries, named rather than assumed:** what the integration does with a
  migration that fails halfway - whether it records the version, and whether it retries - is not
  documented in this repository and has not been observed here. Write every migration so that a partial
  failure cannot commit: one transaction, guards before any write, and a read-back before the commit.
  That is the shape `scripts/generate-narrative-corpus-load.py` emits, and the reason it does.
- **A migration that cannot be undone says so in its own body and in the PR.** A drop, a delete, a
  rewrite of a column that is not derived from anything - anything where a failed merge is not a no-op
  - carries that sentence at the top of the file, so the reviewer knows what the merge costs if the
  integration applies half of it. The rule is not "do not merge destructive migrations"; it is "say
  which ones they are, in the file, where the person reading the diff will see it".

## Building a commit without a checkout: one call, and compare the tree, added 2026-12-31

Commits here are sometimes built without a checkout - `GIT_INDEX_FILE=/tmp/idx`, `git read-tree <base>`,
`git update-index` the changed blobs, `git write-tree`, `git commit-tree`, `git push` - because a blobless
clone with no working tree is faster than one that has to fetch everything.

On 2026-12-31 that produced a commit whose tree was git's empty tree (`4b825dc6`): the pull request would
have deleted every file in the repository. The cause was a shell boundary. `GIT_INDEX_FILE` was set in the
call that built the index, and `git write-tree` ran in a *later* call, where the variable was gone, so it
wrote the repository's default index - which in a clone with no checkout is empty. The correct one-file
diff had been printed a minute earlier, from the index that existed at the time.

Three rules, and the last two are what catch the first:

- **write-tree and commit-tree in the same shell invocation**, with `GIT_INDEX_FILE` exported there.
- **Compare the new tree to the base before the commit**: `git rev-parse <base>^{tree}` against the tree
  about to be committed, and `git diff --stat <base> <tree>` from that same call. A tree that differs from
  the base by exactly the files you meant is the only evidence that the commit is the change you described.
- **After the pull request exists, read its `changed_files` and `mergeable_state`.** A pull request with no
  checks is not always a busy queue; "dirty" with a five-figure diff is an accident.

`pr-diff-guard.yml` fails a pull request that removes more than 25 files or touches more than 400 unless
its body carries `bulk-diff: <why>`, so the same accident is caught when the pull request opens rather than
by whoever happens to look.

The 2026-12-14 observations below still hold, with one correction: the effect is still what answers
"did this change anything", but the merge now answers "was it applied".

## A data write after a deploy is invisible until something purges, added 2026-12-31

`deploy-cloudflare.yml` purges the whole zone after every deploy and then warms it. So a content write
that lands *after* the purge and the warm leaves a cache holding the previous render, and nothing in the
pipeline notices: on 2026-12-31 the corpus was written to the database at 16:23:40, eleven minutes after
the last deploy's purge, and `/prophets/nuh` kept serving the pre-correction page for two hours - through
a named purge of its own path, which reported success.

The rule is therefore: a data write either bumps `content_cache_version` (`scripts/ci/bump-cache-version.mjs`)
or is followed by a purge of the paths it changed. Nothing else counts as done, and "the deploy will pick
it up" is not a statement about the cache.

Two traps when checking production:

- **The schema is part of the name.** `normalize_arabic_search_text` lives in **`private`**, not
  `public`. A `where nspname = 'public'` filter reports it missing while it is there and
  working, which is what happened to a lane reading it that way on 2026-12-14.
- **`supabase_migrations.schema_migrations` did not record what this workflow applied.** Until
  2026-12-14 it held 546 rows and none for any `20261216` migration, including files that had
  been applied and proved. The workflow now writes the version row inside the same transaction
  as the file, and rows reconstructed afterwards are marked `[backfilled YYYY-MM-DD]` in `name`.
  Rows without that mark were written when the file ran.

So "is this migration applied" is answered by the merge and by the table, and "did it do
anything" is answered only by the effect - the function, the trigger, the column, the rows. Applied is
not the same as effective.

**The count and the gap, as of 2026-12-14.** The repository holds **576** migration files. The
table holds **552** rows, **6** of them marked `[backfilled 2026-12-14]`. So **26 files have no
row**, and every row dated before 2026-12-14 was written by a migration tool, not by this
workflow - the workflow only started recording today. The 26 are:

- **13 corpus files** (the twelve per-prophet `2026121600000X_*_narrative_corpus` files and
  `20261216000017_prophets_corpus_full`). Their only observable effect is a prophet that has
  `metadata ? 'narrative'`, and sixteen prophets have it either way, so which file wrote what
  cannot be told. Unproven, deliberately not recorded.
- **`20261216120000_arabic_search_hamza_fold`**, the full version. Its point is the table
  rewrite that recomputes stored vectors, and that rewrite never ran - the vectors are still
  stale. Recording it would say the rewrite had happened.
- **12 files from 13-14 December** (battles corpus and search/settings changes) that have not
  been examined by effect yet.

The gap is a number rather than a feeling, and the next batch closes it the same way: prove by
effect, or leave it out and say so.

## Verifying the live site: the host, the build, the height, decided on 2026-12-13

Three checks in one day measured a reference that had moved rather than the thing being described: a stale local branch, a stale pull request base, and a stale host. Read the reference from its source before pointing anything at it.

- **The live origin is `https://zikrmediaofficial.dpdns.org`**, from `src/lib/site.ts` (`PRODUCTION_URL`, `CUSTOM_DOMAIN_URL`, `canonicalPublicOrigin()`). Read it from that file. A host typed into a script goes stale silently.
- **`zikrmediaofficial.vercel.app` is not the site.** Every path answers 404 with `x-vercel-error: DEPLOYMENT_NOT_FOUND`. That answer means the check is pointed at the wrong host, not that the site is down.
- **`/api/health` says which build is live.** It returns `commit`, `runtime` and `generatedAt`. Compare `commit` against `git log origin/main` before calling a change deployed.
- **A gate you call red is red as of the fetch you just did.** Re-fetch at the moment you decide, not
  when you started looking. On 2026-12-21 a lane fetched at 11:48, the fix merged at 11:57, and it
  reported main red for eight minutes after it was green - right when it looked, wrong by the time
  it concluded. The same window produced the other two entries in this section.
- **A push that answers "Everything up-to-date" while the pull request page shows an old head is a
  stale view, not a failed push.** Check `git ls-remote origin <branch>` before pushing again or
  rebasing again; believing the page costs a second rebase over a conflict that does not exist.
- **Assert a layout fix on page height, not on a screenshot of the top of the page.** A page 38,554px tall and a page 5,709px tall look identical in their first 900px. `/admin/social` measured 38,554 @1280 and 55,347 @390 with all 142 published-log entries rendered, and 5,709 @1280 and 8,729 @390 with the newest-eight preview. `document.documentElement.scrollHeight` is the assertion; the screenshot is the illustration.
