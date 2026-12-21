# Guards that read source text

`scripts/tests/source-text-guards-strip-comments.test.mjs` is a ratchet over the tests that assert
something by matching tokens in a file they read off disk. A guard like that can be satisfied by
writing *about* the thing instead of doing it: a comment containing `missing.push` passes a test
that exists to prove the code records an unposted gate as missing. Six guards were found answering
to prose rather than to behaviour on 21 December; five were passing when they should have failed and
one was failing when it should have passed.

The rule is not "do not match source text". Some things genuinely can only be checked as text. The
rule is: strip the comments before you match.

## Fixing an offender

Read the file through the stripper in `scripts/lib/source-code.mjs`:

```js
import { stripComments } from "../lib/source-code.mjs";
const read = (path) => stripComments(readFileSync(path, "utf8"));
```

**Put the stripper in the helper, not at the call site.** This is the part that catches people, and
it caught the first fix of this very ratchet:

```js
// does NOT fix the file
const waiter = stripComments(read("scripts/wait-for-release-gates.mjs"));
```

The ratchet decides whether a file strips by looking for an unwrapped `readFileSync` behind a
`read` / `readSource` helper. Wrapping the call site leaves the helper plain, the file still counts
as not stripping, and every assertion in it stays an offender - so the diff looks like a fix, the
ratchet still fails, and the failure is a line number that moved rather than a line that changed.
Strip inside the helper and the whole file is cleared at once.

Two smaller rules that come from the same instrument:

- A read of a migration `.sql` file needs `stripSqlComments`, because the stripper understands `//`
  and `/* */` and not `--`. That read is judged by the text before the path rather than the line the
  path sits on, since the read is routinely written across four lines.
- A file that only reads workflows or JSON has nothing to strip and is not counted, so its assertions
  do not need the wrapper.

## The baseline fails closed in both directions

`scripts/source-text-guards-baseline.json` records the offenders that existed when the ratchet
landed. A **new** offender is red, and a recorded offender that has **stopped** offending is red
too, because an entry nobody removes is a baseline that only grows - a graveyard rather than a
ratchet.

So a fix regenerates the baseline in the same PR:

```sh
node scripts/tests/source-text-guards-strip-comments.test.mjs --write-baseline
```

and the PR names which entries it dropped and why. On 21 December the two that dropped were both
`clip-library-admin-contract.test.mjs` assertions naming `/admin/video/clips`, stale because #1599
moved the clips library to `/admin/video/library`.

## When it goes red on main

A new offender on main fails every pull request, not just the one that introduced it: each PR's merge
commit contains main, so step 49 of the Quality Gate fails on all of them at once. The lane that
reproduces it reports the whole list - run the ratchet on a clean checkout and read every offender,
not the first line of the failure - and one lane carries the fix. A red main is one problem with one
owner, not a race between lanes.

On 21 December that red was ten offenders across two files, contributed by two separate merges
(#1599 and the release-gate-wait test), and it took both lanes reporting what they had to see the
size of it.
