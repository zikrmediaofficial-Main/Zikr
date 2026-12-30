import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { bookendViolations, resolveFilmBookends } from "../../src/features/videos/services/film-bookends";
import { checkCompositionAgainstSpec } from "../../src/features/videos/services/video-production-spec";
import type { VideoCompositionProfile } from "../../src/features/videos/services/video-composition";

// The bookends were declared by the spec and read by nothing. These assertions are the difference between a
// declaration and a rule: the cards are objects, the check refuses a film without them, and the renderer asks
// for both before it draws a line.

// A profile that passes everything the spec checks, so a failure below is the bookends and not the panel.
const goodProfile = {
  panelX: 0.095, panelY: 0.295, panelWidth: 0.81, panelHeight: 0.43,
  bodySizeVertical: 48, titleSizeVertical: 44, lineCharsVertical: 28,
  panelOpacity: 0.62, contrast: 1.1, saturation: 1.0,
} as unknown as VideoCompositionProfile;

assert.deepEqual(checkCompositionAgainstSpec(goodProfile), [], "the profile alone must pass, or the rest proves nothing");

// The enforcement path: a number the spec forbids now fails the same call the renderer makes.
const opaque = { ...goodProfile, panelOpacity: 0.9 } as VideoCompositionProfile;
const opaqueViolations = checkCompositionAgainstSpec(opaque);
assert.ok(opaqueViolations.some((violation) => violation.rule === "panel-opacity"), "a panel at 0.9 opacity must be refused");

// A quran film: the renderer's own EndCard style is the closing bookend, so the module does not draw a second.
const quran = resolveFilmBookends({ category: "quran", durationSeconds: 44, hasEndCard: true, closingLineAr: "tanzil.net" });
assert.equal(quran.closing.drawnBy, "end-card-style", "a quran film closes on the licence card it already draws");
assert.deepEqual(quran.closing.linesAr, [], "and this module must not draw a second closing card over it");
assert.deepEqual(quran.opening.linesAr, ["زِكر", "قرآن"], "the opening card carries the mark and the family");
assert.equal(quran.opening.startSeconds, 0, "the opening is the first thing in the film");
assert.ok(quran.opening.endSeconds - quran.opening.startSeconds >= 1.5, "and it clears the spec's floor");

// A story film has no end card, so its closing bookend is its own source line - never another family's words.
const story = resolveFilmBookends({ category: "story", durationSeconds: 60, hasEndCard: false, closingLineAr: "سورة يوسف ٤-١٠" });
assert.equal(story.closing.drawnBy, "bookend-card", "a story film draws its own closing card");
assert.deepEqual(story.closing.linesAr, ["سورة يوسف ٤-١٠"], "on its own source line");
assert.notDeepEqual(story.opening.linesAr, quran.opening.linesAr, "no two families share an opening card");

// Kids is its own family, not the editorial default.
assert.deepEqual(resolveFilmBookends({ category: "story", audience: "kids", durationSeconds: 30, hasEndCard: false }).opening.linesAr, ["زِكر", "أطفال"]);

// What is refused.
const noOpening = { ...quran, opening: { ...quran.opening, linesAr: [] } };
assert.ok(bookendViolations(noOpening, 44).some((violation) => violation.rule === "bookend-opening-missing"), "a film that opens on nothing is refused");

const shortCard = { ...quran, opening: { ...quran.opening, endSeconds: 0.5 } };
assert.ok(bookendViolations(shortCard, 44).some((violation) => violation.rule === "bookend-opening-short"), "a card under the floor is refused");

const shortFilm = resolveFilmBookends({ category: "dua", durationSeconds: 1.2, hasEndCard: false, closingLineAr: "x" });
assert.ok(bookendViolations(shortFilm, 1.2).some((violation) => violation.rule === "bookend-closing-short"), "a film shorter than its cards cannot have both");

// And the same refusals travel through the one call the renderer makes.
const withBadBookends = checkCompositionAgainstSpec(goodProfile, { bookends: noOpening, durationSeconds: 44 });
assert.ok(withBadBookends.some((violation) => violation.rule === "bookend-opening-missing"), "the renderer's own call must refuse it");
const withGoodBookends = checkCompositionAgainstSpec(goodProfile, { bookends: quran, durationSeconds: 44 });
assert.deepEqual(withGoodBookends, [], "and a film with both cards must pass");

// ---- the renderer asks for them ----------------------------------------------------------------
const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
assert.ok(worker.includes("resolveFilmBookends({"), "the renderer must resolve the bookends itself");
assert.ok(worker.includes("checkCompositionAgainstSpec(composition, { bookends, durationSeconds: duration })"), "and refuse on the spec's answer before drawing");
assert.ok(worker.includes("[bookends.opening, bookends.closing]"), "and draw both cards from the same value the check approved");

console.log("Film bookends: declared, checked, and refused when absent.");
