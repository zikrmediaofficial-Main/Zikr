import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

/**
 * The end-card rule, pinned where it is enforced now: the renderer's own output.
 *
 * This file exists because the rule lost its other keeper on 19 Dec 2026. The fourteen promo
 * concepts in src/features/videos/data/promotional-video-campaign.ts carried «حمّل تطبيق» and a
 * store path in their narrations, which is the call to action the end card forbids, and the set was
 * removed rather than aligned because it was a second way to make a promo next to
 * tools/promo-renderer. Deleting the file that broke the rule must not delete the only thing
 * keeping it, so the assertion moved here: it reads what the renderer draws and what the library
 * manifest says each film carries, and fails if either grows a call to action.
 *
 * The rule itself: docs/promos/PROMO_RECITATION_CREDIT_RULE_2026-12-15.md
 * The manifest restates it: src/features/promos/data/promo-library.json -> spec.end_card.
 */

type ManifestItem = {
  slug: string;
  audio: {
    reciter_ar: string;
    surah_ar: string;
    licence: string;
    ayah_range: string | null;
    ayah_range_note?: string;
    credit_line_ar: string;
  };
};

const manifest = JSON.parse(readFileSync("src/features/promos/data/promo-library.json", "utf8")) as {
  spec: {
    end_card: string[];
    end_card_forbidden: string[];
    recitation_credit: { names: string[]; forbids: string[] };
  };
  items: ManifestItem[];
};
const renderer = readFileSync("tools/promo-renderer/render.py", "utf8");
const scenes = readFileSync("tools/promo-renderer/scenes.py", "utf8");

/** The things the card and the caption may not carry, in the spellings a regression would use. */
const CTA_TOKENS = ["play.google", "apps.apple", "/api/download", "download", "store badge"];
/** `cta` on its own; the substring appears inside words like "rectangle", so it is matched as a word. */
const CTA_WORD = /\bcta\b/i;

// 1. The manifest states the rule. A re-render is compared against this, so it has to say what the
//    end card carries rather than leaving the shape to whoever edits the renderer next.
assert.deepEqual(manifest.spec.end_card, ["brand", "section_line", "domain", "recitation_credit"],
  "the end card carries the lockup, the section line, the domain and the recitation credit");
for (const forbidden of ["cta", "download_link", "badges", "store_link"]) {
  assert.ok(manifest.spec.end_card_forbidden.includes(forbidden),
    `the manifest must keep ${forbidden} off the end card`);
}
assert.deepEqual(manifest.spec.recitation_credit.names, ["reciter_ar", "surah_ar", "licence"],
  "the credit names the reciter, the surah and the licence, and nothing else");
for (const forbidden of ["quran_foundation", "cta", "download_link", "store_badge"]) {
  assert.ok(manifest.spec.recitation_credit.forbids.includes(forbidden),
    `the credit must keep ${forbidden} off the card`);
}

// 2. The renderer's end card draws those four and nothing else. Comment lines are dropped first:
//    the function explains in prose what it refuses to draw, and that prose names the banned things.
const endStart = scenes.indexOf("def end(");
assert.ok(endStart > 0, "scenes.py must still have an end() card");
const endBody = scenes.slice(endStart, scenes.indexOf("\ndef ", endStart + 1));
assert.ok(endBody.length > 0, "the end() card must not be the last function without a body");
const drawing = endBody.split("\n").filter((line) => !line.trim().startsWith("#")).join("\n");
for (const drawn of ["logo-dark.png", "text_layer(line", "text_layer(domain", "text_layer(credit"]) {
  assert.ok(drawing.includes(drawn), `the end card must still draw ${drawn}`);
}
for (const token of CTA_TOKENS) {
  assert.ok(!drawing.toLowerCase().includes(token), `the end card may not draw ${token}`);
}
assert.ok(!CTA_WORD.test(drawing), "the end card may not draw a call to action");
assert.ok(drawing.includes("CC0 1.0"), "the licence is printed on the card, not left to the description");
assert.ok(!drawing.toLowerCase().includes("quran foundation"), "the card does not name Quran Foundation");
// The credit is a parameter rather than a constant, so it travels with the file it is printed on.
assert.match(scenes, /def end\(t, dur, line, charname, credit=None, domain='zikrmediaofficial\.dpdns\.org'\):/,
  "end() must take the credit and the domain as arguments");

// 3. Every one of the ten films, in the renderer's own plan and in the manifest: the credit names
//    the reciter and the surah the film actually recites, and no film invents an ayah range.
assert.equal(manifest.items.length, 10, "the library holds ten films");
for (const item of manifest.items) {
  const planStart = renderer.indexOf(`def plan_${item.slug}(`);
  assert.ok(planStart > 0, `render.py must still plan ${item.slug}`);
  const planBody = renderer.slice(planStart, renderer.indexOf("\ndef plan_", planStart + 1) > 0
    ? renderer.indexOf("\ndef plan_", planStart + 1)
    : renderer.indexOf("\nPLANS = ", planStart));
  const credit = /credit='([^']*)'/.exec(planBody)?.[1] ?? "";
  assert.equal(credit, item.audio.credit_line_ar,
    `${item.slug}: the card's credit must be the manifest's credit line for that film`);
  assert.ok(credit.includes(item.audio.reciter_ar), `${item.slug}: the credit must name the reciter`);
  assert.ok(credit.includes(item.audio.surah_ar), `${item.slug}: the credit must name the surah`);
  assert.equal(item.audio.licence, "CC0 1.0", `${item.slug}: the licence is the bundled CC0 recording's`);
  if (item.audio.ayah_range === null) {
    assert.match(item.audio.ayah_range_note ?? "", /PROMO_RECITATION_CREDIT_RULE/,
      `${item.slug}: a null ayah range is a decision, so it carries the note that says why`);
  }
}

// 4. No scene in any film draws a call to action - the end card is where it used to be, and a plan
//    is where it would come back. render.py holds the plans, so it is the file that would grow one.
for (const token of CTA_TOKENS) {
  assert.ok(!renderer.toLowerCase().includes(token), `a promo plan may not carry ${token}`);
}
assert.ok(!CTA_WORD.test(renderer), "a promo plan may not carry a call to action");

// 5. The second way to make a promo stays gone. Each of these was a piece of the concept path, and
//    a regression that brought one back would be a second way to produce a film that breaks the rule.
assert.equal(existsSync("src/features/videos/data/promotional-video-campaign.ts"), false,
  "the promo concept set is removed, not switched off");
const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
for (const gone of ["promoCta", "campaignCtaPath", "seedWeeklyPromotionalVideoRequests", "marketing_promo"]) {
  assert.ok(!worker.includes(gone), `the video worker must not seed or caption a promo: found ${gone}`);
}
const studio = stripComments(readFileSync("src/features/admin/video-studio/components/advanced-video-generators.tsx", "utf8"));
assert.ok(studio.includes("RenderPromoButton"), "the studio's promo panel must press the renderer's own control");
assert.ok(studio.includes("promo-library.json"), "the studio's promo panel reads the library manifest, not a concept list");
assert.ok(!studio.includes('workflow: "promo-campaign"'), "the studio must not build a promo request from a concept");
const createRoute = stripComments(readFileSync("src/app/api/admin/videos/create/route.ts", "utf8"));
assert.ok(createRoute.includes("promo_rendered_from_library"),
  "the create route must refuse the removed promo request shape and name the library instead");

console.log("Promo end-card rule passed: the renderer draws brand, section line, domain and credit, and no film carries a call to action.");
