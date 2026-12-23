# Guards that can block

A guard that can block must carry three sentences in its own file:

1. **The property it measures.** Not the field it reads: the thing about the world that has to be true.
2. **A correct change it would wrongly reject.**
3. **An incorrect change it would wrongly accept.**

The wrong-accept sentence must have a test behind it that fails when the guard is removed. A guard that cannot write the first sentence is a shape guard: it may report, it may not block. A guard that cannot write the third is not measuring anything.

This applies to guards that can block a merge, a deploy or a migration. It does not apply to assertions inside a test suite: a test that fails is a test that fails, it blocks nothing on its own, and asking every assertion to carry three sentences would trade one kind of noise for another.

## Why the third sentence is the one that matters

The first two sentences are easy to write and easy to be wrong about, because both are about what the guard sees. The third is about what it cannot see, and that is where guards fail quietly: the guard goes green, everyone reads green as "checked", and the thing it did not check is exactly the thing that happened.

## The three outcomes

**Rewrite it to the property.** The guard is right to block, and it is measuring the wrong thing. The article floor is the worked example. `PUBLIC_CONTENT_THRESHOLDS.article` refused any article body under 1,800 characters, which is a measurement of length. The property was "a person read this and decided it may be published". Fifteen articles written in this repository and merged through review sat between 1,313 and 1,621 characters and were dark while a sixteenth at 1,827 served: the guard was rejecting correct changes on a number. It now reads where the body came from - a body in the repository, merged through review, is approved by construction; a body that arrives at runtime still has to clear the floor - and it still refuses an empty body and a placeholder, because those are the incorrect changes it exists to accept nothing about.

**Reclassify it as a monitor.** The guard cannot state a property, so it stops blocking and starts reporting, and its output says what it measured rather than "ok". The site health monitor is the worked example. It does not decide whether the site is healthy; it probes two routes that fail differently, keeps the decision in a script the tests can reach, and refuses to count its own failure as evidence about the site: the first genuine failed probe is recorded and not alerted, and only a second consecutive one opens an issue. That is a monitor that **reports less than a blocking guard would**, on purpose. Nobody should read that as a regression and turn the volume back up: the louder version alerted on the monitor's own brokenness, which is how a real outage goes unnoticed behind a familiar red.

**Keep the shape, and write down that the shape is the requirement.** Some guards cannot name a property because the shape *is* the requirement: a rule that is about what a writer records rather than about the world. The recitation guard's exemption list is that case. Two paths are exempt from stating a recitation - the manual episode placement writer, which records `placement: "manual"` with a file hash and an approver, and the claymation renderer, which records its provider - because those two doors were counted and the exemption is the decision, not an approximation of one. The file says so in its header, names both doors, and names what would have to change for the exemption to stop being true. A shape kept without that paragraph is a shape nobody can review.

## The third sentence in practice

Tonight's wrong-accept, and it is the reason this document exists. The database's before-insert recitation guard reads one question: does this row state its recitation. The declaration written at render answered it with `hasRecitation: false` plus `audioKind: "arabic_tts_narration"`, and the module's own condition was "the row is typed hadith, the verse check matched, and this module says the audio is TTS". That is a label plus an assertion. A hadith row carrying `recitationAudioUrls` - an actual recording of a reciter - would have declared that it carries no recitation, which is the exact hole the register exists to close, with a green test over it.

The fix was not a better sentence in the comment. The function now reads the row's own audio URLs and refuses to declare when any of them is set: the audio kind is observed from the audio rather than asserted beside it, and the test that carries it fails if that read is removed.

## Scope

Blocking guards: the merge gate, the deploy gate, migration validation, the before-insert and before-publish database guards, and any script whose non-zero exit stops a pipeline. For those, the three sentences are the review checklist, and a guard that cannot write them does not get to block.

Reporting guards: monitors, sweeps, health checks, and anything that files an issue or prints a report. For those the requirement is the opposite one: say what was measured, say what was not, and never let "could not measure" read as "measured fine".
