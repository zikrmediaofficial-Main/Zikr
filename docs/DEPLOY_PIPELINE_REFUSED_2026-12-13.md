# The deploy pipeline was refused for 23 minutes, and the record of it

## What happened

At 16:45:01Z #479 merged as `8ffcd22d`. Its edit to
`.github/workflows/deploy-cloudflare.yml` left three steps carrying a second
`env:` key: "Deploy the admin worker", "Prove the admin Worker can read its
data", and "Assert the public worker serves this commit".

A duplicate key in a YAML mapping is not a parse error. Most loaders keep the
last value and carry on, so nothing in the repo objected. GitHub's own parser
refuses the whole workflow file, so from that merge every run of the workflow
was created, matched its trigger, and then executed nothing at all.

## Timeline, measured from the Actions API

- 16:42:52Z run 49135799795 on main at `e2f45520` - the last deploy run with
  jobs, and it succeeded.
- 16:45:01Z #479 merged as `8ffcd22d`.
- 16:45:06Z run 49136031747 on main at `8ffcd22d` - zero jobs, failure. This is
  the first run created against a tree carrying the duplicate keys.
- 16:45:06Z to 17:07:23Z - 27 deploy-cloudflare runs, every one of them with
  zero jobs, across eleven branches. Not one had a step to read.
- 17:07:51Z #488's `ZIKR / Quality Gate` completed success on `26b1d8ba`.
- 17:08:09Z #488 merged as `c89c66b3`.
- 17:08:14Z run 49138473660 on main at `c89c66b3` - two jobs, `freshness`
  success and `gate` running. The file parses again.
- 17:23Z that run completed: `freshness` success, `gate` success, `deploy`
  failed at step 43, the post-deploy load check. Both Worker uploads succeeded
  (3,236 files, then 12), the admin asset checks and the contrast sweep passed.
  The load check failed because the edge answered every route with "Attention
  Required! | Cloudflare" - Bot Fight Mode challenged the runner, so the step
  says nothing about the Worker. Two earlier steps had already warned that the
  health endpoint and search answered error 1027, the account's daily Worker
  allowance, and that the served commit stays unverified until 00:00Z.

  Run 49138473660 is the proof that the pipeline was alive again. "A deploy ran
  with steps inside it" is the thing that was false for twenty-three minutes and
  that no run could show.

## The failure shape

A red run that contains no steps is worse than a broken build. A broken build
names the file, the line and the reason; this one produces a run whose only
readable fact is that its job count is zero, and the run itself looks like a
deploy that failed on the Worker side. Anything watching for "deploy failed"
sees a deploy failing, and nothing in the run says otherwise.

The class is worth closing with a check rather than a comment: load every
`.github/workflows/*.yml` with a loader that rejects duplicate keys. The repo
has no such check, and neither `js-yaml` nor `yaml` is a direct dependency
today, so adding one is a dependency decision rather than a one-line edit. It
is recorded here as a follow-up, not fixed by this document.

## The unverified deploy window

Between 16:45:06Z and 17:08:14Z no deploy executed. Every statement made in
that window - by any lane, in any report - that something was deployed, or that
a deploy was running and would soon print its output, is unverified and should
be read as wrong. That includes this lane's own statements.

Two specific consequences:

- The prerender-cache question was open and unmeasured until run 49138473660,
  the first run that could print the diagnostic added in #481. It printed, and
  the answer is not "sparse": `.open-next/assets/cdn-cgi/_next_cache` is absent
  from the build output, while the build's incremental cache holds 1,749 entries
  (the prerender-floor guard counted assets 4, cache 1749, server functions 4).
  Nothing carries those 1,749 entries into the deployed asset set, so every page
  MISSes and renders per request. Separately, the step that writes prerendered
  pages onto the asset layer ran at 17:16:43 and wrote 20 files, after the
  Deploy step uploaded at 17:15:30, so those 20 are not in that deploy either.
  The fix is the order: extract before Deploy, or upload again after it.
- A green deploy conclusion before 16:45:06Z describes the tree it deployed,
  not the tree on main now. The two are not interchangeable.

## A claim that outlived its evidence: "a guard whose alarm cannot speak"

#483's body and commit message state that the publish stall guard's issue
fallback was dead code, "which is why the repo has no STALL issue in any state,
ever". The code reading was correct and the conclusion was wrong.

The guard has been speaking all evening:

- #466 is titled `STALL: publishing stopped (a194a874-ccd4-4538-b4e6-62430a085daa)`,
  opened 2026-12-13T14:40:32Z, with comments at 16:29:30Z and 16:58:34Z.
- All three are authored by `zikrmediaofficial-Main`. An issue opened with the
  workflow's own `GITHUB_TOKEN` is authored by `github-actions[bot]`; this one is
  authored by the owner account, so it came through the `GH_TOKEN` secret. The
  secret is set and it works.
- The "no STALL issue in any state" observation came from a `label:STALL`
  search. The guard sets no labels. It identifies its own issues by title
  prefix, so that query could not have found them.

So the fallback was unreachable - a real defect - and it was latent, not
causal. #483 stays merged: a dead fallback is still a dead fallback. `issue_only`
stays as a convenience for proving the alarm, not as a repair.

The 16:58:34Z comment is that proof: a dispatch with `grace_minutes: 0` and
`issue_only: true` commented on #466 rather than opening a second issue, so
both the issue path and the dedup path work.

The instrument lesson, and it is the fifth of the day: reading the code answers
"is this reachable". The question was "is the alarm firing". Both answers are
true, and they are different questions.

## What this changes about how the day is read

- Deploys were real until 16:42:52Z and stopped being real at 16:45:06Z.
- The prerender-cache diagnostic has never run.
- The stall alarm has been working since 14:40Z. The gap was never detection on
  that path; nothing was watching the site itself, which is what the health
  check in #489 is for.
