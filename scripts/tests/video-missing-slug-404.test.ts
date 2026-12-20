import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A film that is not public must answer 404, not 200 with a not-found card. Both the metadata
// phase and the page itself must throw, because on 20 December the metadata throw alone left a
// missing slug answering 200 while the page rendered its "not found" card.
const page = readFileSync(new URL("../../src/app/(ar)/videos/[slug]/page.tsx", import.meta.url), "utf8");

const componentStart = page.indexOf("export default async function VideoDetailPage");
assert.ok(componentStart > 0, "the page component must exist");
const component = page.slice(componentStart);

assert.ok(
  component.includes("if (!video) {") && /if \(!video\) \{\s*(\/\/[^\n]*\n\s*)*notFound\(\);/.test(component),
  "the page must throw notFound() when the row is missing or hidden, not render a card",
);
assert.ok(
  !component.includes("الفيديو غير موجود"),
  "the inline not-found card must be gone: it is what made a missing page answer 200",
);

console.log("Missing-slug status passed: a page that is not there throws instead of rendering a 200.");
