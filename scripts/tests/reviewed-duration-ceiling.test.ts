/**
 * The reviewed duration ceiling, decided in one place.
 *
 * On 2026-12-20 a 90.5-second layl film was refused with «الحد الأقصى المراجع لهذا النوع 60 ثانية» -
 * a sentence naming a ceiling the gate never used. The gate had honoured the layl programme's 120
 * seconds; the block message had its own ternary that knew nothing about layl. The fix is one
 * function with two call sites, and the layl case keyed on the format the row declares rather than on
 * the verification result.
 */
import assert from "node:assert/strict";

import { reviewedDurationCeilingSeconds } from "../../scripts/jobs/template-video-automation";
import { QURAN_MAX_VIDEO_SECONDS } from "../../src/features/videos/services/render-duration";

// The layl programme's format is two minutes, and the ceiling follows the declared format.
assert.equal(
  reviewedDurationCeilingSeconds({
    category: "other",
    content: { workflow: "layl-program", programId: "dakitayn-ma3-layl" },
    verifiedHadyEditorial: false,
  }),
  120,
  "a declared layl film gets the programme's 120-second ceiling",
);

// …whether or not its source verification passed. The verification is its own gate.
assert.equal(
  reviewedDurationCeilingSeconds({
    category: "other",
    content: { workflow: "layl-program", programId: "dakitayn-ma3-layl", sourceType: "editorial" },
    verifiedHadyEditorial: false,
  }),
  120,
);

// A layl row missing the program id is not a layl film and keeps the default.
assert.equal(
  reviewedDurationCeilingSeconds({
    category: "other",
    content: { workflow: "layl-program" },
    verifiedHadyEditorial: false,
  }),
  60,
);

// The other classes are unchanged by this patch.
assert.equal(reviewedDurationCeilingSeconds({ category: "quran", content: {}, verifiedHadyEditorial: false }), QURAN_MAX_VIDEO_SECONDS);
assert.equal(reviewedDurationCeilingSeconds({ category: "story", content: {}, verifiedHadyEditorial: false }), 60);
assert.equal(reviewedDurationCeilingSeconds({ category: "other", content: null, verifiedHadyEditorial: true }), 135);

console.log("reviewed duration ceiling: layl follows the declared format, the other classes are unchanged");
