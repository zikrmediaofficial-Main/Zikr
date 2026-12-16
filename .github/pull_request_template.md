<!--
Two things happen with this template, and they are the point of it:
  1. a human sees the numbers BEFORE approving, not after being blocked;
  2. the resource gate (scripts/resource-gate.mjs) blocks on the same rules, so the checklist and
     the check cannot drift apart. If a box here is unchecked, the gate is what stops the merge.
Delete nothing. If a line does not apply, say why it does not apply.
-->

## What this changes, and why

<!-- One paragraph. What was wrong, what it does now, and how you know. -->

## Resource checklist

Rules the user set as a hard gate, not a guideline. Every box needs a number or a reason, not a tick.

- [ ] **Measured before and after.** I have the numbers for what this touches, from the source that
      owns them, not from an estimate:
      - worker size and startup time: <!-- handler MB and startup ms, or "no build change" -->
      - Supabase reads and writes: <!-- rows/requests, or "none added" -->
      - Cloudflare requests: <!-- extra requests/day, or "none added" -->
      - image and video storage and bandwidth: <!-- bytes, or "none added" -->
- [ ] **Nothing crosses an agreed ceiling.** The ceilings live in `scripts/resource-budget.json`
      with the reason for each. If this change needs a ceiling moved, say so here and quote the
      provider limit at the line: <!-- which ceiling, which limit -->
- [ ] **Any new service has a free tier that covers our use, with the arithmetic shown.**
      <!-- service, free-tier limit, our expected use, the division --> Paid only with a written
      reason at the point of decision.
- [ ] **No new dependency without its weight measured**, bundle and install.
      <!-- package, unpacked KB, direct deps. The gate reads this from the npm registry. -->
- [ ] **No unbounded query, no polling under the floor interval, no write per row in a loop.**
      <!-- the query or loop, and the bound it now carries; or "none added" -->

## Attribution and provenance

- [ ] Any source, credit or attribution this change touches still appears where it did, including
      in exports and teasers that travel off our page.

## Fiqh, where this touches religious content

- [ ] Schools named. No disputed ruling decided here.
- [ ] Every hadith carries its degree and its grader, taken from the source, not written by hand.

## Operating rules

Seven questions from `docs/OPERATING_RULES.md`, the ones a machine cannot answer. Short on purpose:
if one of these starts being skipped, cut it rather than reword it.

- [ ] **One lane.** Which lane owns this, and does another lane already have the same work? <!-- rule 2 -->
- [ ] **Seen it fail.** Did you watch this guard fail on the case that motivated it? <!-- rule 5 -->
- [ ] **Asks the provider.** Does any check here read our own record instead of asking the provider? <!-- rule 6 -->
- [ ] **Behaviour, not status.** What did you look at to know it works, rather than what did it report? <!-- rule 7 -->
- [ ] **Attribution verbatim.** Is every credit or attribution string copied from the rights holder, not paraphrased? <!-- rule 9 -->
- [ ] **His word.** Does this deploy, and has he given it? <!-- rule 10 -->
- [ ] **Consumption measured.** If this changes what we spend, both numbers are in the resource checklist above. <!-- rule 11 -->

## Evidence

<!-- The run link for the gate that ran, and the number it printed. Not "tests pass". -->
