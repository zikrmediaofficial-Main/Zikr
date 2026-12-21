# Guards that were pinned to a name or a sentence

One cause, seven guards, one day. Every one of them asserted an exact piece of text - a comment, a
message string, a variable name - instead of the rule that text was supposed to stand for. Five were
passing when they should have failed, because the text was still there after the behaviour was gone.
One was failing when it should have passed, because the behaviour was right and the text had
legitimately changed. The fix in every case was the same: assert the rule, and let the prose move.

This list sits next to the ratchet (`scripts/tests/source-text-guards-strip-comments.test.mjs`) and
its baseline (`scripts/source-text-guards-baseline.json`), because it is the argument for both. The
strippers themselves (`stripComments`, `stripSqlComments`) and the ratchet landed ahead of this
series in their own commits; what follows is the census they were built to find, and the sweep that
applied them.

| # | Guard | Failed in which direction | What it asserted | What it asserts now |
|---|-------|---------------------------|------------------|---------------------|
| 1 | `github-user-agent-everywhere.test.mjs` | passing when it should fail | the literal `User-Agent` anywhere in a file, satisfied by a comment reading "no User-Agent" on a file whose real header key was lowercase and whose header was missing | a header key in code - an object key or `Headers.set(...)` - matched case-insensitively, with comments stripped first |
| 2 | `app-timeouts-below-role-limits.test.mjs` | passing when it should fail | a `timeoutMs` with a request helper somewhere in the 400 characters before it, so a three-line comment hid nine real request timeouts; and a remembered `search_public_content` ceiling of 20 000 that had been 5 000 for two days | the call the option belongs to, resolved by balancing brackets, against the ceiling read from `supabase/migrations` |
| 3 | `no-settings-read-without-a-session.test.mjs` | passing when it should fail | `return true; // unreadable is not proof of expiry` - the code and the comment together, so the comment alone carried it | the branch itself: `if (expiresAt === null) return true;` |
| 4 | `video-media-divergence-workflow.test.mjs` | passing when it should fail | the job's header sentence, "Write-capable catalog reconciler, not a publication-discovery job" | the write that makes it true: a `PATCH` carrying the row version as a compare-and-set filter |
| 5 | `kids-detail-and-home-titles.test.mjs` | passing when it should fail | the literal `ZIKR Runner` appearing in the builder - it appears in the doc comment | the title coming straight from the registry entry, plus the absence of any rewrite of it |
| 6 | `layl-program-contract.test.ts` | passing when it should fail | the text of a Python error message, "generic Arabic fallback is disabled" | inside the `ar-eg-` branch: it raises, and it does not reassign the voice |
| 7 | `detail-route-cache-contract.test.ts` | failing when it should pass | the literal `response.clone()`, so renaming the binding to `sourced` - a change with no behaviour in it - turned it red | whichever response is cloned, and a requirement that the same original is what reaches the reader |

The count has held at seven through the whole sweep. That is the answer to the question the sweep
existed to ask: the class is bounded, and the remaining offenders are ordinary token assertions over
files that read raw source, not more guards answering to comments.

## Fixing an offender

Read the file through the stripper in `scripts/lib/source-code.mjs`:

```js
import { stripComments } from "../lib/source-code.mjs";
const read = (path) => stripComments(readFileSync(path, "utf8"));
```

**Put the stripper in the helper, not at the call site.** This is the part that catches people, and
it caught the first fix of this very ratchet:

```js
// does NOT clear the file
const waiter = stripComments(read("scripts/wait-for-release-gates.mjs"));
```

The ratchet decides whether a file strips by asking whether any source read is still unwrapped. A
`read` / `readSource` helper's own `readFileSync(path, "utf8")` is one of those reads, so wrapping
the call site leaves the helper plain, the file still counts as not stripping, and every assertion
in it stays an offender. The diff looks like a fix, the ratchet still fails, and the failure is a
line number that moved rather than a line that changed. Strip inside the helper and the whole file
is cleared at once.

Three smaller rules that come from the same instrument:

- A read of a migration `.sql` file needs `stripSqlComments`, because the stripper understands `//`
  and `/* */` and not `--`. That read is judged by the text before the path rather than the line the
  path sits on, since the read is routinely written across four lines.
- A file that only reads workflows or JSON has nothing to strip and is not counted, so its assertions
  do not need the wrapper.
- An annotation that must be inert at runtime - `resource-gate: cost ...` in
  `video-library-read-is-bounded`, the note in `src/lib/types/video.ts` - can only live in a comment,
  so it cannot be stripped. Read the file twice: stripped for behaviour, raw only for the annotation,
  with the reason at the second read. The ratchet keeps counting that read rather than excusing it.

## The baseline fails closed in both directions

`scripts/source-text-guards-baseline.json` records the offenders that existed when the ratchet
landed. A **new** offender is red, and a recorded offender that has **stopped** offending is red
too, because an entry nobody removes is a baseline that only grows - a graveyard rather than a
ratchet.

So a fix regenerates the baseline in the same change:

```sh
node scripts/tests/source-text-guards-strip-comments.test.mjs --write-baseline
```

and the change says which entries it dropped and why. The number moves for two different reasons and
they must not be confused: it falls when a file is fixed, and it rises when the instrument widens. On
21 December it went 1392, 1457, 1053, 1010, 1346, 990, 618, then 173 after the sweep.

## When it goes red on main

A new offender on main fails every pull request, not just the one that introduced it: each PR's merge
commit contains main, so the Quality Gate fails on all of them at once. The lane that reproduces it
reports the whole list - run the ratchet on a clean checkout and read every offender, not the first
line of the failure - and one lane carries the fix. A red main is one problem with one owner, not a
race between lanes.

## The instrument was wrong twice, and a guard caught it both times

`stripComments` did not understand regular-expression literals and its doc comment claimed no file in
the repository had one. `scripts/verify-project-integrity.mjs` does -
`/versionName\s+"([^"]+)"/` - and the misread blanked the rest of that line, so
`service-worker-ads-scope` went red on a true assertion. Regex is now told from division by what
precedes it, and a `<` before a `/` is read as a JSX closing tag rather than a regex start, because
`</p>` was swallowing the markup after it and ate a link's `href` in `adhkar-page.tsx`.

Both were found by running the guards, not by reading them. An unexecuted guard is not a passing
one, and the fix for "cannot execute" is usually two package installs rather than a caveat.

## What this is not

It is not an argument for loosening assertions. Three of the five that were passing are now
*stricter* than they were, and none of the seven got vaguer: each one names a rule the code must
satisfy rather than a string the file must contain. The lesson a reviewer should take is not "write
weaker checks" - it is that a check on text is only worth writing when the text *is* the rule, and
that everything else is a check waiting to be satisfied by a comment.
