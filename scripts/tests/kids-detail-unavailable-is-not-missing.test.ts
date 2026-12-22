/**
 * A database that cannot be reached is not a page that does not exist.
 *
 * On 2026-12-22 the Supabase project was restricted for exceeding its egress quota and every
 * kids content slug answered 404: /kids served 200 with 126 KB and each item under it answered
 * 404 with 30 KB, including slugs that are in the bundled content and never needed the database
 * at all. Nothing had been deleted. The Arabic detail layout read the row with
 * `.catch(() => null)` and then called notFound(), so a failed read and a missing row produced
 * the same status, and the status said "gone".
 *
 * The decision now lives in one pure function, and this test pins the three outcomes apart. A
 * test that only asserted "the page 404s sometimes" would have passed all day on the defect.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  KidsContentUnavailableError,
  classifyKidsDetailRead,
  isKidsContentUnavailableError,
} from "../../src/features/kids/services/kids-content-visibility";

const LAYOUT = "src/app/(ar)/kids/[slug]/layout.tsx";
const SERVICE = "src/features/kids/services/kids-content.ts";

// The row came back: the page renders it.
assert.equal(classifyKidsDetailRead({ ok: true, item: { slug: "wudu-steps" } }), "item");

// The read answered and there was no row: this is the only case that may answer 404.
assert.equal(classifyKidsDetailRead({ ok: true, item: null }), "missing");

// The read failed: an outage, a restricted project, a gateway answering 402 or 503.
assert.equal(
  classifyKidsDetailRead({ ok: false, error: new KidsContentUnavailableError() }),
  "unavailable",
);
// An untyped failure is still a failure. Guessing "missing" from an error nobody classified is
// how the 404 came back.
assert.equal(classifyKidsDetailRead({ ok: false, error: new Error("fetch failed") }), "unavailable");

// The one case that still falls through to not-found: the read never ran, because this route
// prerenders the registry games and a dynamic call inside that context is a bailout rather than
// a read (2026-12-17).
assert.equal(
  classifyKidsDetailRead({ ok: false, error: Object.assign(new Error("static"), { digest: "DYNAMIC_SERVER_USAGE" }) }),
  "missing",
);

// The typed error survives an instanceof check through a rethrow, which is what the layout does.
const thrown = new KidsContentUnavailableError();
assert.ok(isKidsContentUnavailableError(thrown));
assert.ok(!isKidsContentUnavailableError(new Error("something else")));

// The layout must decide the status through that function, and must not swallow the failure into
// null on the way to notFound().
const layout = stripComments(readFileSync(LAYOUT, "utf8"));
assert.match(layout, /classifyKidsDetailRead\(read\)/, "the layout must classify the read");
// generateMetadata keeps its own catch: a failed read there can only fall back to a generic
// title, and it decides no status. The layout's read is the one that must not become a null row.
assert.doesNotMatch(
  layout,
  /\.catch\(\(\) => null\);\s*if \(!item\) notFound\(\)/,
  "the layout must not collapse a failed read into a null row and then call notFound()",
);
// The unavailable read answers with its own card rather than notFound(). The card is bundle-only:
// no read, no client component, no error boundary - the failure path is the one that has to be
// cheap, because it is the same invocation that answered 1102 while it was doing more work.
assert.match(
  layout,
  /outcome === "unavailable"\) return <KidsUnavailableCard/,
  "an unavailable read must answer its own state, not the not-found page",
);
assert.doesNotMatch(
  layout,
  /outcome === "unavailable"\) notFound\(\)/,
  "an unavailable read must never borrow the 404's words",
);

// The service must throw the typed error, not a bare Error, or the layout cannot tell them apart.
const service = stripComments(readFileSync(SERVICE, "utf8"));
assert.match(service, /throw new KidsContentUnavailableError\(\)/);
assert.doesNotMatch(service, /throw new Error\("Kids content lookup is temporarily unavailable\."\)/);

console.log("kids detail: a failed read is not a missing page");
