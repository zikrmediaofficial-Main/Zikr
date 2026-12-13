# Handing a patch over, and applying one

Written 2026-12-12, after four patches in one day were each verified against a tree
that had already moved. Every one of those verifications was true about the old tree
and false about main.

What went wrong, so the rule is not abstract:

- Homepage patches were tested on `5b51f66` and, by the time they were wanted, applied
  nowhere: the set no longer matched the tree it was cut from.
- `0001-feat-about-founder-page-inside-the-platform-section` no longer applied because
  the portrait files it adds had already landed through #209.
- `0002-feat-platform-link-to-the-founder` was cut on top of that founder patch, on a
  base that no longer exists in that shape, and conflicted across a whole page on main.
- #109 was handed over with a clean local run and arrived with four conflicts after
  main had moved five merges.

## The rule

1. **Before a patch is handed over, it names the base commit it was cut on.** The
   commit sha, not a branch name, not "current main". If a patch cannot name its base,
   it is not ready to be handed over.
2. **Before a patch is applied, the applier confirms that base is still an ancestor of
   main.** `git merge-base --is-ancestor <base> origin/main` is the whole check. If it
   is not an ancestor, the patch is rebased by whoever wrote it, and the rebase is
   reported with the new base — not resolved by hand by the applier.
3. **A patch that needs another patch underneath it says so**, and the whole chain is
   rebased together. Two patches with an implied order is how `0002` ended up cut on a
   tree nobody could reconstruct.

## Why not just let the applier resolve it

Because a conflict resolution is a change nobody reviewed. On 2026-12-12 the honest
answer to `0002` was "rebase it", not "make it fit": main had already localised the
platform page by another route, so a hand resolution would have quietly decided which
of two localisations survived. The applier can read the tree; only the author knows
what the patch meant.

## A test asserts the rule, not the shape

Four guards on 2026-12-12 were written to catch a class and ended up asserting a shape:

- a blocklist of internal-pipeline strings, which missed the next wording;
- an English-route metadata guard that exempted any file it could not parse;
- a contrast-tokens test that reads the stylesheet, so it cannot see a scoped `!important`;
- two social tests that pinned the literal argument list of `buildWrittenSocialQueuePayload`,
  one of them with a regex over the exact call, and both broke the moment the signature grew.

Each of those fails when the code changes and passes when the behaviour is wrong. That is the
inverse of a guard.

Pin the rule:

- not "the payload takes three arguments", but "the target list is resolved from the connection".
- not "this function was called", but "no element on this page is below 4.5:1".
- not "the string does not contain X", but "no pipeline vocabulary reaches a reader".

Ask of every guard: if the behaviour were wrong, would this test fail? If the answer is "only
if the shape were also wrong", it is not a guard yet.

A related case, because it looks like the opposite and is the same mistake: a test that asserts
a number a human chose by eye. The contrast gate's own header says a token pair is a hypothesis
and a rendered row is the evidence. The same holds here: pin what the reader sees, not what the
stylesheet says.

## A bundle carries the branch under its own ref name, and a plain fetch will not move yours

`git fetch some.bundle home-rebuild:home-rebuild` against a local branch that already exists
will not update it when the bundle's tip is not a descendant of yours. It does not fail. It
leaves the old branch in place, and the diff you then read is the pre-rebase branch: on
2026-12-12 that showed 132 files of stale work instead of the 9 the rebase actually contained,
which reads exactly like "the rebase never happened" rather than like a mistake.

Fetch the bundle into a ref you do not already have, and check the base before anything is
pushed:

    git bundle list-heads work.bundle             # what the bundle really carries
    git fetch work.bundle '+refs/heads/topic:refs/heads/topic-from-bundle'
    git rev-parse topic-from-bundle^              # the base, before it goes anywhere

The `+` matters, and so does the check: a force-push into a shared branch is the moment a stale
read becomes someone else's broken branch.

## A prefix rule quietly extends to every child a route move creates

`NOINDEX_PATHS` in `src/lib/site.ts` matches by prefix: an entry blocks the path and everything
under it. On 2026-12-12 the taxonomy moved the poetry page to `/tawasheeh/poetry`, whose parent
`/tawasheeh` is on that list. The child inherited noindex and dropped out of the sitemap.

Nothing failed. The page returned 200, every moved route resolved, every retired route answered
a redirect, the gate was green, and the deploy's own post-deploy checks passed. The only place
the loss was visible was the sitemap: 3,006 URLs, zero of them tawasheeh, while the retired
`/poetry` was correctly absent. A page can be reachable, correct and invisible at the same time.

The shape is the one that recurred all day: a rule written for one page quietly deciding
another's fate, with nothing to notice it. It is the same failure as a guard that exempts what
it cannot parse, and as a blocklist that misses the next wording.

Two things to do about it, and the first one is the one that mattered here:

- Check the rule's blast radius when a route moves. If a page's path gains or loses a parent,
  ask what that parent's rules now say about it. `isNoindexPath` is not the only prefix rule.
- Prefer an explicit exception over loosening the parent. A child that needs indexing is not a
  reason to open a whole section, so `/tawasheeh/poetry` is named in its own set rather than
  `/tawasheeh` being removed from the list.

And check the artifact, not the status code. "The page returns 200" was true the whole time.
