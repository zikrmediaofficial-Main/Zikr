# AI reflection attribution policy (v2)

`AI_VISUAL_POLICY_VERSION` moves from `2026-10-02-source-locked-v1` to
`2026-12-10-source-locked-v2`. The change is one added grounding line, carried in
`src/features/videos/providers/ai-visual-policy.ts` as `AI_DIVINE_ATTRIBUTION_RULE`
and injected into the video-plan system instruction through
`aiDivineAttributionPromptLine()` whenever tafsir grounding is supplied.

## Why

The tafsir for البقرة 2:7 grounds the sealing in the people's rejection after the
truth was clear. The first generated reflection kept the causal chain but dropped
the actor: it read as if veiling happens by itself to whoever is stubborn. In
this verse the طبع and the غطاء are Allah's own act, given as the consequence of
their rejection. On a religious platform, dropping the actor changes the claim.

## The rule

When the tafsir attributes an act to Allah, sealing, veiling, guidance,
withholding success or punishment, the reflection and the caption must keep that
attribution and must not restate it as a self-acting rule of nature. The lesson
may still name the human cause; it may not remove the divine actor.

## What did not change

The source-locked rules, the caption limits, the token budget
(`maxOutputTokens` 1200), and the review gate: every reflection is reviewed by the
owner, verse by verse, before anything is written to the queue.

## Owner notes for the next generations (recorded 2026-12-10, not yet applied to the prompt)

Both notes came from reviewing the approved 2:7 reflection. They are guidance for
future generations, not a rework of that one.

1. Use the tafsir's own collocations where it has them. The tafsir says
   `فلم يوفقهم للهدى`; the approved reflection paraphrased it as `التوفيق للبصيرة`,
   where `التوفيق للهدى` would have been closer and more idiomatic.
2. Do not hedge a definitive statement. `قد يسلبه` reads as "may sometimes
   deprive", while the verse states it plainly. Caution belongs in staying inside
   the source, not in softening what the source states.

Applying these needs a policy v3 and a fresh dry-run review, so the prompt is
unchanged until the owner approves the wording.
