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
