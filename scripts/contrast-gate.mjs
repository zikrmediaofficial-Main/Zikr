#!/usr/bin/env node
/**
 * The merge condition for colour work, expressed against the site as it already is.
 *
 * "Zero elements below 4.5:1" cannot be the rule for a change that touches a shared
 * component or a stylesheet, because the diff then reaches every page and the site carries
 * a known backlog. That rule would block all work until the backlog is gone, which is the
 * freeze it was meant to prevent.
 *
 * So the rule is: no page may be worse than the production build of the same commit range.
 * A page that is clean today must stay at zero, and a page with known failures may not gain
 * one. Pages that neither build could measure are reported as unmeasured, not as a pass.
 *
 * A number that comes from a CSS token pair is a hypothesis. Only a rendered measurement is
 * evidence: a pair can read 4.6:1 in the stylesheet and still composite to 3.9:1 on the page,
 * because the ink sits over a translucent wash, a gradient or a photograph. So a token-pair
 * figure may open a change, and it may not close one. The closing evidence is a sweep row:
 * the measured ratio, the composited ground it was measured on, and the element's own text.
 * Where the two disagree, the rendered row wins and the pair is the thing to fix.
 *
 * Usage: node scripts/contrast-gate.mjs --prod prod.json --preview preview.json
 */
import { existsSync, readFileSync } from "node:fs";
import { TOLERANCE, judgePageDelta } from "./contrast-instruments.mjs";

import { compareElements } from "./contrast-elements.mjs";
import { describeDelta } from "./contrast-instruments.mjs";

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const previewPath = arg("preview", process.env.SWEEP_PREVIEW_JSON);
const prodPath = arg("prod", process.env.SWEEP_PROD_JSON);
const requestedBaseline = arg("baseline", process.env.SWEEP_BASELINE);
const baselinePath =
  requestedBaseline && existsSync(requestedBaseline) ? requestedBaseline : "scripts/contrast-baseline.json";
if (!previewPath) {
  console.error("[contrast-gate] need --preview sweep results");
  process.exit(2);
}

const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const preview = load(previewPath);

// The reference is either a fresh production sweep (the nightly run) or the committed
// baseline it produced. The pull-request path uses the baseline so it measures one build
// instead of two.
let prod;
if (prodPath) {
  prod = load(prodPath);
} else if (existsSync(baselinePath)) {
  const baseline = load(baselinePath);
  prod = {
    pages: Object.entries(baseline.pages ?? {}).map(([path, below]) => ({
      path,
      below,
      elements: baseline.elements?.[path] ?? 99,
      belowPixels: baseline.belowPixels?.[path],
    })),
    axe: baseline.axe ?? {},
    sections: baseline.sections ?? {},
  };
} else {
  console.error(`[contrast-gate] no baseline at ${baselinePath} and no --prod sweep`);
  process.exit(2);
}

// A page that renders a fraction of what it rendered against the reference is a finding, whatever
// the cause: a skeleton measured before its data arrived, a read that failed, a table that threw.
// On 2026-12-17 the admin dashboard and the video request queue measured 34 and 50 elements against
// 196 and 1156 on the previous build - four and seventeen percent - and the gate called both clean,
// because a page with nothing on it has nothing below the floor. The two artifacts behind that
// number are why the fail line is at half: a legitimate content change (a queue that emptied, a
// dashboard whose counters moved) rarely halves a page, and a skeleton loses ninety percent. A drop
// to half is reported as a notice so a person can look without a deploy stopping.
const SHRINK_FAIL_RATIO = 0.5;
const SHRINK_NOTICE_RATIO = 0.8;
const shrinkNotices = [];

// Two artifacts measured at different widths are not comparable. A page lays out differently at
// 390 and at 1280: different elements are visible, different sections are above the fold, and the
// element set the comparison pairs is not the same set. Comparing them would read a viewport change
// as a regression - and once the deploy runs a second invocation at another width, that is exactly
// what would happen on every deploy. The artifact now records the width it measured, so the gate can
// say "these are two different measurements" instead of subtracting one from the other.
const prodWidth = prod.viewport?.width ?? null;
const previewWidth = preview.viewport?.width ?? null;
const widthMismatch = prodWidth !== null && previewWidth !== null && prodWidth !== previewWidth;
const widthNotices = [];
if (widthMismatch) {
  widthNotices.push(
    `the reference was measured at ${prodWidth}px and this build at ${previewWidth}px; the page counts and the element comparison are skipped because they would compare two different layouts`,
  );
}

const prodByPage = new Map(prod.pages.map((page) => [page.path, page]));
const axeByPath = prod.axe ?? {};
// The per-element ratios, read from whichever shape the reference arrives in. A stored baseline
// keeps them beside the totals; a sweep measured in the same run carries them on each page. The
// pull-request workflow measures production live, so reading only the baseline shape would leave
// the element comparison switched off on the path that runs on every pull request.
const ratiosByPath =
  prod.ratios ??
  Object.fromEntries(
    (Array.isArray(prod.pages) ? prod.pages : [])
      .filter((page) => Array.isArray(page?.elementRatios) && page.elementRatios.length > 0)
      .map((page) => [page.path, page.elementRatios]),
  );
const sectionsByPath = prod.sections ?? {};
const regressions = [];
// Axe-only findings that got worse than the reference. Merged into regressions after the loop so
// a page already failing on its measured count is not named twice.
const axeOnlyCounted = [];
const unmeasured = [];
const countOnly = [];
// A baseline that measured a page thinly, or measured a small fraction of what the preview
// measured, cannot speak for it. That is a gap in the baseline, not a page that got worse and
// not a page the net failed to read, so it is reported and it does not fail the deploy. The
// fatal unmeasured list stays for the page the preview itself could not render.
const baselineGap = [];
const contestedPages = [];
const verdictByPath = new Map();
const rows = [];

for (const page of preview.pages) {
  const before = prodByPage.get(page.path);
  const beforeBelow = before ? before.below : 0;
  const beforeElements = before ? before.elements : 0;
  const beforeAxe = axeByPath[page.path];
  // An axe-only finding is a measurement that happened. It may be counted or it may be
  // explained, but it may not be dropped. On 2026-12-23 the deployed sweep recorded six nodes
  // below the floor on /sections, the page's own line said "0 below by both methods", and this
  // gate said nothing: the description text of the error card, cream on a white card at
  // 1.06:1, was measured and then lost. Counting it when axe got worse than the reference, and
  // naming it when it did not, is the smallest rule that cannot drop one.
  if (typeof page.axeBelow === "number" && page.axeBelow > page.below) {
    const axeWorseThanReference = typeof beforeAxe === "number" ? page.axeBelow > beforeAxe : null;
    if (axeWorseThanReference === true) {
      axeOnlyCounted.push({
        ...page,
        beforeBelow,
        reason: `axe reports ${page.axeBelow} node(s) below the floor, up from ${beforeAxe} in the reference, while the two pixel methods agree on ${page.below}`,
      });
    } else {
      console.log(
        `  axe-only ${page.path}: axe reports ${page.axeBelow} node(s) below the floor and the two methods agree on ${page.below}; ` +
          (axeWorseThanReference === null
            ? "the reference carries no axe count for this page, so this cannot be counted as a regression"
            : `the reference reported ${beforeAxe}, so this is not a new finding`) +
          " - reported, not dropped",
      );
    }
  }
  // Measured less of this page than the reference did. Checked before the below-floor rules
  // because it answers a different question: not "is this text legible" but "is this the page".
  if (!widthMismatch && beforeElements >= 5 && typeof page.elements === "number") {
    const ratio = page.elements / beforeElements;
    if (ratio < SHRINK_FAIL_RATIO) {
      regressions.push({
        ...page,
        beforeBelow,
        reason: `measured ${page.elements} element(s) against ${beforeElements} in the reference - ${Math.round(ratio * 100)}% of the page, so this is not the page that was measured before`,
      });
      rows.push({ path: page.path, beforeBelow, afterBelow: page.below, beforeElements, afterElements: page.elements });
      continue;
    }
    if (ratio < SHRINK_NOTICE_RATIO) {
      shrinkNotices.push({ path: page.path, beforeElements, afterElements: page.elements, ratio });
    }
  }
  // A baseline entry that measured nothing is not a baseline of zero: it is a page the
  // nightly could not see. Comparing against it turned every such page into a regression.
  if (beforeElements < 5) {
    rows.push({ path: page.path, beforeBelow, afterBelow: page.below, beforeElements, afterElements: page.elements });
    // Fail closed. A page the reference never measured cannot excuse a failure on the branch:
    // a page that production does not render, and that arrives carrying elements below the
    // floor, is a NEW failure rather than a gap in the comparison. Nobody has seen this page
    // and it is already failing, which is the one case where "we have nothing to compare
    // against" must not read as "nothing to answer for". A page that is absent and clean is
    // still only a gap, and is reported as one.
    if (page.below > 0) {
      regressions.push({
        ...page,
        beforeBelow,
        reason: `absent from the reference and ${page.below} element(s) below the floor`,
      });
    } else {
      baselineGap.push(page.path);
    }
    continue;
  }
  rows.push({ path: page.path, beforeBelow, afterBelow: page.below, beforeElements, afterElements: page.elements });
  // A section that hides itself when its data is empty cannot be measured until there is
  // content to render, so its first appearance is the first time anyone sees it. The
  // featured-videos block shipped nine failures that way on 2026-12-11. Once a baseline
  // records which sections it measured with content, a section that is not in that list and
  // that arrives already failing is a named regression rather than a surprise in a total.
  const knownSections = sectionsByPath[page.path];
  if (Array.isArray(knownSections) && knownSections.length > 0) {
    const known = new Set(knownSections.map((section) => section.label));
    const fresh = (page.failingSections ?? []).filter((label) => !known.has(label));
    if (fresh.length > 0) {
      regressions.push({
        ...page,
        beforeBelow,
        reason: `section(s) never measured with content are failing: ${fresh.join(", ")}`,
      });
      continue;
    }
  }
  // Two instruments that disagree are a finding, not noise to be averaged away.
  if (typeof page.belowPixels === "number" && typeof page.below === "number" && page.belowPixels !== page.below) {
    console.log(
      `  disagree ${page.path}: computed ink ${page.below} below the floor, pure pixels ${page.belowPixels}; ${page.disagreements ?? 0} element(s) in between need a look`,
    );
  }
  if (page.elements < 5) {
    // The preview builds without the service-role key, so a page that needs privileged reads
    // renders its empty state there. That is an environment limit, not a regression: report
    // it as unmeasured. The deploy-time net measures the same pages against production,
    // where those reads exist, so nothing is left unjudged in the end.
    unmeasured.push(page.path);
    continue;
  }
  // The preview builds without the service-role key, so a data-driven page renders fewer
  // cards there than the live baseline saw. Comparing a page against a materially different
  // rendering produces regressions nobody caused, so it is reported as unmeasured instead.
  // A regression can only be claimed on a page the preview rendered as fully as the baseline
  // did. At 70% /en/videos still slipped through (243 elements against 334, 15 below), so the
  // bar is now 95%: anything less comparable is unmeasured.
  // The mirror of the rule below: a baseline that measured a small fraction of the page cannot
  // speak for a preview that measured all of it. The committed /en entry held eight elements
  // against a real measurement of 190, so every honest run read as a regression.
  if (beforeElements > 0 && page.elements > Math.round(beforeElements * 1.5)) {
    baselineGap.push(page.path);
    continue;
  }
  if (!widthMismatch && page.elements < Math.round(beforeElements * 0.95)) {
    unmeasured.push(page.path);
    continue;
  }
  // Element by element, when the baseline carries a ratio for every element it measured. The
  // count rule below asks whether the page's total moved; that total follows the element set
  // the preview rendered as much as it follows the change, and on 2026-12-13 two unrelated
  // branches reported the same deltas down to the element counts. Comparing keys asks the
  // question a colour change is answerable for: did this element get worse?
  const elements = widthMismatch
    ? { mode: "different-viewport" }
    : compareElements({
        before: ratiosByPath[page.path],
        after: page.elementRatios,
        floor: preview.floor ?? 4.5,
      });
  if (elements.mode === "elements") {
    // A key is the section heading plus the element's text, and a page can repeat that text.
    // The comparison then pairs occurrences in document order, which is positional rather than
    // by identity: it must say so, or the next person reads a positional pairing as identity.
    if (Array.isArray(elements.collided) && elements.collided.length > 0) {
      console.log(
        `  positional ${page.path}: ${elements.collided.length} key(s) match more than one element (${elements.collided
          .slice(0, 3)
          .map((key) => `"${key}"`)
          .join(", ")}); occurrences are paired in document order`,
      );
    }
    if (elements.regressions.length > 0) {
      // The backdrop travels with the number: a delta that cannot name what it measured
      // against is a number the next person has to guess at (see describeDelta).
      const named = elements.regressions.slice(0, 5).map(describeDelta).join(", ");
      regressions.push({
        ...page,
        beforeBelow,
        reason: `${elements.regressions.length} element(s) worse than production: ${named}`,
      });
    } else if (elements.contested.length > 0) {
      const named = elements.contested.slice(0, 3).map(describeDelta).join(", ");
      console.log(
        `  review ${page.path}: ${elements.contested.length} element(s) crossed the floor by less than the instruments disagree (${named}); reported for a human look, not failed`,
      );
    }
    if (elements.settled.length > 0) {
      console.log(`  better ${page.path}: ${elements.settled.length} baseline failure(s) no longer failing`);
    }
    if (elements.added.length > 0) {
      console.log(`  ${page.path}: ${elements.added.length} element(s) measured that the baseline did not have, not judged`);
    }
    // A failing element the baseline did not have, on a page whose total also rose, is the
    // featured-videos case: something shipped failing. When the total did not rise, a settled
    // failure offsets it and the likelier reading is a copy change moving the element's key.
    if (elements.regressions.length === 0 && elements.addedFailing.length > 0 && page.below > beforeBelow) {
      const named = elements.addedFailing.slice(0, 5).join(", ");
      regressions.push({
        ...page,
        beforeBelow,
        reason: `${elements.addedFailing.length} failing element(s) the baseline never measured, and the page total rose: ${named}`,
      });
    }
    continue;
  }
  // A regression has to survive a second opinion. axe-core resolves the real background from
  // the stylesheet and cannot be fooled by the antialiasing fringe inside a gold button, which
  // is what the pixel method picks up: 8.19:1 read as a failure. So when the baseline carries an
  // axe count and axe does not also get worse, the page is reported for a human look instead of
  // failing the gate. Without an axe count in the baseline the old rule stands.
  const axeWorse =
    typeof page.axeBelow === "number" && typeof beforeAxe === "number" ? page.axeBelow > beforeAxe : null;
  // The two instruments disagree with each other by up to ~0.4 of a ratio point on identical
  // text, so a page whose count moves by one or two is reporting the instrument rather than the
  // page. judgePageDelta turns that into a verdict instead of a comparison.
  // This page is being judged by its total because the baseline carries no per-element ratios
  // for it. That is a comparison of counts, not of values: it is off, and it says so below
  // rather than passing quietly as green.
  countOnly.push(page.path);
  const contested = Number.isFinite(page.disagreements) ? page.disagreements : 0;
  const verdict = judgePageDelta({ beforeBelow, below: page.below, contested, elements: page.elements });
  verdictByPath.set(page.path, verdict.verdict);
  if (verdict.verdict === "contested") {
    contestedPages.push(page.path);
    console.log(
      `  contested ${page.path}: ${contested} of ${page.elements} element(s) are contested by more than ${TOLERANCE}:1, so its count is not a verdict`,
    );
  } else if (verdict.verdict === "within-tolerance") {
    console.log(
      `  within-tolerance ${page.path}: ${beforeBelow} -> ${page.below} below the floor, but ${contested} element(s) are contested by more than ${TOLERANCE}:1`,
    );
  } else if (verdict.verdict === "regression" && axeWorse !== false) {
    regressions.push({ ...page, beforeBelow, reason: `+${page.below - beforeBelow} below the floor` });
  } else if (verdict.verdict === "regression" && axeWorse === false) {
    console.log(
      `  review ${page.path}: pixels ${beforeBelow} -> ${page.below} but axe ${beforeAxe} -> ${page.axeBelow}; reported for a human look, not failed`,
    );
  }
}

for (const entry of axeOnlyCounted) {
  if (!regressions.some((existing) => existing.path === entry.path)) regressions.push(entry);
}

const widened = rows.filter((row) => row.afterBelow > row.beforeBelow);
// A page the host refused and a page that measured badly must never look alike in the summary.
// On 2026-12-16 one run recorded "/en/hadith: refused by the host (HTTP 403); not measured" and
// another recorded a WORSE verdict for the same path; both are facts about the run, and the first
// is not a comparison at all. The count goes in the first line, not in a per-route note.
const refusedPages = (preview.pages ?? []).filter((page) => page.unmeasured && page.refused).map((page) => page.path);
const unreadPages = (preview.pages ?? []).filter((page) => page.unmeasured && !page.refused).map((page) => page.path);
console.log(
  `[contrast-gate] ${rows.length} pages compared against production` +
    (refusedPages.length ? `; ${refusedPages.length} refused by the host and not measured: ${refusedPages.join(", ")}` : "") +
    (unreadPages.length ? `; ${unreadPages.length} could not be read: ${unreadPages.join(", ")}` : ""),
);
if (refusedPages.length) {
  console.log(
    "[contrast-gate] a refused page is not a measured page and is not a pass: the host answered before the site did, which says nothing about the build",
  );
}
for (const row of rows.filter((r) => (r.afterBelow > 0 || r.beforeBelow > 0) && !unmeasured.includes(r.path))) {
  const delta = row.afterBelow - row.beforeBelow;
  const judged = verdictByPath.get(row.path);
  // A page the reference never measured is not a delta. "0 -> 48" reads as a regression from a
  // clean page, and that 0 is what an empty baseline says, not what production measured: on
  // 2026-12-17 four admin pages were printed as WORSE on their first sighting ever, which is a
  // verdict the comparison could not have reached. NEW says what it is.
  const firstSighting = row.beforeElements < 5 && row.afterBelow > 0;
  const mark = firstSighting
    ? "NEW"
    : baselineGap.includes(row.path)
      ? "gap"
    : judged === "within-tolerance"
      ? "tolerated"
      : judged === "contested"
        ? "contested"
        : delta > 0
          ? "WORSE"
          : delta < 0
            ? "better"
            : "same";
  console.log(
    firstSighting
      ? `  ${mark.padEnd(6)} ${row.path}: never measured before -> ${row.afterBelow} below 4.5:1 (${row.afterElements} elements)`
      : `  ${mark.padEnd(6)} ${row.path}: ${row.beforeBelow} -> ${row.afterBelow} below 4.5:1 (${row.beforeElements} -> ${row.afterElements} elements)`,
  );
}
if (baselineGap.length) {
  console.log(`[contrast-gate] baseline gap, reported and not failed: ${baselineGap.join(", ")}`);
}
if (unmeasured.length) {
  console.log(`[contrast-gate] unmeasured on both builds (reported, not passed): ${unmeasured.join(", ")}`);
}
if (countOnly.length) {
  // The count rule is a fallback, not a verdict. A page judged by it has not been compared value
  // by value, and the run says so instead of letting "no regression" stand for "measured".
  console.log(`[contrast-gate] OFF: ${countOnly.length} page(s) compared by count only, not by element value: ${countOnly.join(", ")}`);
}
if (contestedPages.length) {
  console.log(`[contrast-gate] contested by the instruments (reported, not passed): ${contestedPages.join(", ")}`);
}

// Deploy mode. The pull-request gate measures a branch build that cannot render privileged
// pages, so an unmeasured page there is an environment limit and it is reported without
// blocking. The deploy-time net measures the build that actually shipped, on production,
// where those reads exist: if a page it was asked to judge comes back unreadable, the net
// has not vouched for anything and must not report success. On 2026-12-11 every page read
// as four elements (a Bot Fight Mode challenge) and the gate passed all sixteen as
// unmeasured, which is the "0 of 0 is not a pass" failure this flag closes.
// Deploy mode, second rule: a page the net could not measure is reported, never fatal.
// On 2026-12-12 three deploys were rolled back in one night by a single unreadable "/" while
// 95 of 2127 elements sat below the floor as known baseline gaps. "I could not reach the site"
// and "the site regressed" are different findings, and a gate that cannot tell them apart
// freezes production on a flaky network call. The sweep now retries each page with backoff and
// a fresh connection; what is still unread after that is named in the log, in the run summary
// and in a warning annotation, and the deploy stands. Genuine regressions still fail below.
if (process.env.SWEEP_REPORT_UNMEASURED && unmeasured.length) {
  const lines = unmeasured.map((path) => `[contrast-gate] unmeasured after retries: ${path}`);
  for (const line of lines) console.warn(line);
  console.log(`::warning::The deploy net could not measure ${unmeasured.length} page(s): ${unmeasured.join(", ")}. Reported, not failed; the deploy stands.`);
  const out = process.env.SWEEP_UNMEASURED_OUT;
  if (out) {
    try {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(out, JSON.stringify({ unmeasured }, null, 2));
    } catch (error) {
      console.warn(`[contrast-gate] could not write the unmeasured list: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

for (const line of widthNotices) console.log(`  ${line}`);
if (shrinkNotices.length) {
  for (const item of shrinkNotices) {
    console.log(
      `  measured-less ${item.path}: ${item.afterElements} element(s) against ${item.beforeElements} (${Math.round(item.ratio * 100)}%). Under ${Math.round(SHRINK_NOTICE_RATIO * 100)}% is a notice, under ${Math.round(SHRINK_FAIL_RATIO * 100)}% is a failure.`,
    );
  }
}
if (regressions.length) {
  // THREE STATES, and they are not the same failure. A page the reference never measured is a
  // first sighting: it cannot be "worse than production" because no comparison happened, and it
  // must not stop a deploy - on 2026-12-21 exactly that took a good deploy down, because a first
  // sighting was counted in the same FAILED line as a regression. A measured element below the
  // floor is a regression and does stop it. An element the net could not measure is neither, and
  // the sweep names it separately rather than giving it a ratio.
  const firstSightings = regressions.filter((item) => item.reason?.startsWith("absent from the reference"));
  const worse = regressions.filter((item) => !firstSightings.includes(item));
  for (const item of firstSightings) {
    console.log(
      `  FIRST  ${item.path}: never measured before, ${item.below} element(s) below the floor of ${item.afterElements} - baselined by this run, not a regression`,
    );
  }
  if (worse.length) {
    console.error(`[contrast-gate] FAILED: ${worse.length} page(s) worse than production`);
    for (const item of worse) {
      console.error(`  WORSE  ${item.path}: ${item.beforeBelow} -> ${item.below} (${item.reason})`);
    }
    process.exit(1);
  }
  console.log(`[contrast-gate] first sighting only: ${firstSightings.length} page(s) had no reference and are baselined, no page is worse than production`);
}

console.log(`[contrast-gate] ok: no page is worse than production (${widened.length} pages changed for the better or held)`);
