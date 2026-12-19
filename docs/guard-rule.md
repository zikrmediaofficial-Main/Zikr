# What a verifier may assert

This repository has several hundred verifiers and, until 19 December 2026, no written rule for what
one is allowed to assert. The rule below is not a preference. It was written after seven verifiers in
one day failed on changes that kept every property they exist to protect.

## The rule

A verifier may assert one of three things:

1. **that a call happens** - the behaviour is reached on the path that matters;
2. **that an invariant holds** - a value is in the range it must be, two things agree, a combination
   is present;
3. **that a combination is present** - the parts that must be assembled together are assembled
   together, whatever the statement looks like.

It may **not** assert the name of a function, the exact text of a return statement, or the file a
piece of code lives in. Those are not properties of the behaviour; they are properties of the current
draft of the implementation, and they change whenever someone improves it.

A guard on the spelling of the code is not a guard on the result. It is a guard on the version of the
result that existed on the day it was written.

## Two corollaries, both proved the same day

**Delimit by content, not by a name.** A guard that slices a file from `function probeApiInvocation`
to `export default` breaks when the function is renamed, and the slice silently becomes empty - so the
guard fails on its *own* missing region rather than on the thing it checks. Delimit on something the
code must contain (a constant, a marker, a property), and assert that the region exists before
asserting anything inside it. A name is a location; a content boundary survives a refactor that keeps
the behaviour.

**The failure message carries the reason, and the message is seen to fire.** Whoever arrives at a red
test is usually chasing something else, and the fastest route to green is to edit the test. A message
that says *why the property matters* and *what to do instead* stops them; a message that says "must be
present" does not. And a message nobody has watched fire is a message that may never be reached: add
the case, watch it go red with that exact sentence, then keep it.

## What it costs to get this wrong

Each false red costs a gate cycle and a person's attention, and the person is usually mid-change on
something else. That tax is what makes teams switch guards off, and a guard that has been switched off
is worse than one that was never written, because the list of verifiers then says it is covered.

The argument for the rule is not tidiness. It is that a guard which cries wolf gets deleted, and the
next real failure arrives with nobody watching for it.

## The evidence, from one day

All seven of these failed on a change that preserved the behaviour they guard:

| verifier | what it asserted | what actually changed |
|---|---|---|
| `kids-content-visibility.test.ts` | the sitemap builder's text, read from `src/app/sitemap.ts` | the builder moved to `lib/seo/sitemap-entries` |
| `sitemap-shards.test.ts` | the same, plus the exact filter call | the same move |
| `verify-information-architecture.mjs` | three patterns in the same file | the same move |
| `api-invocation-probe-is-temporary.test.mjs` | a slice from a function name | the probe gained a done line and was renamed |
| `api-invocation-probe-is-temporary.test.mjs` | the call site by function name | the same rename |
| `native-audio-platform-assets.test.ts` | the exact return statement | a `source` field was added beside the same arrays |
| `verify-pack-paths.mjs` | read the manifest from the repo root, not from its argument | every fixture was judged against the real pack, and the failure cases passed |

The last one is the sharpest: the guard's own fixture found that the guard read its input from the
wrong place, and it had been passing for the wrong reason. Only a failing case can reveal that, which
is why the negative test is part of the guard rather than a manual run quoted in a report.

## The other side

Not every verifier is in this class. The boundary checks - `supabase-client-boundary.test.mjs` is the
one that fired on 19 December - assert rules that are real and are easy to break silently: a build-time
bake is background work, and borrowing the request path's client spends a budget twice. That is a guard
asserting a property of the design, and it caught a real mistake within a minute of it being made.

Those are the guards worth having. The rule above exists so they are not drowned out by the ones that
cry wolf.
