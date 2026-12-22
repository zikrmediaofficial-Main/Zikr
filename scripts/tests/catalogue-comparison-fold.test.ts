/**
 * Comparing a catalogue-owned string with a caller-written one.
 *
 * The instance that made this file: a layl row carried «صحيح مسلم — حديث 2766» and the season
 * catalogue carries «صحيح مسلم — حديث ٢٧٦٦». The comparison was `===`, the episode lookup returned
 * undefined, the film stopped being a layl film, and it was refused at 90.5 seconds against a
 * 60-second ceiling it should never have been measured against. One digit form.
 */
import assert from "node:assert/strict";

import { foldForCatalogueComparison, sameCatalogueValue } from "../../src/lib/search/arabic-normalization";

// The case that cost the film.
assert.equal(
  sameCatalogueValue("صحيح مسلم — حديث ٢٧٦٦", "صحيح مسلم — حديث 2766"),
  true,
  "Arabic-Indic and ASCII digits are the same reference",
);
assert.equal(
  sameCatalogueValue("صحيح مسلم — حديث ٢٧٦٦", "صحيح مسلم — حديث 2767"),
  false,
  "a different number is still a different reference",
);

// Extended Arabic-Indic (Persian) digits fold too.
assert.equal(sameCatalogueValue("حديث ۲۷۶۶", "حديث 2766"), true);

// Tatweel, alef wasla, diacritics and surrounding whitespace are presentation, not meaning.
assert.equal(sameCatalogueValue("  صحيح مسلم — حديث ٢٧٦٦  ", "صحيح مسلم — حديث 2766"), true);
assert.equal(sameCatalogueValue("الْقُرْآنِ", "القرآن"), true);
assert.equal(sameCatalogueValue("ٱلْقُرْآن", "القرآن"), true);

// Nothing that changes meaning is folded away: ta marbuta stays distinct from ha, and a
// different word stays different.
assert.equal(sameCatalogueValue("رحمة", "رحمه"), false, "ta marbuta is not folded to ha");
assert.equal(sameCatalogueValue("صحيح البخاري — حديث ١", "صحيح مسلم — حديث ١"), false);

// Null-safe: a missing value is empty, not a crash and not equal to a real one.
assert.equal(sameCatalogueValue(null, undefined), true);
assert.equal(sameCatalogueValue(null, "صحيح مسلم"), false);

console.log("catalogue comparison fold: digits, tatweel, alef wasla and whitespace fold; meaning does not");
