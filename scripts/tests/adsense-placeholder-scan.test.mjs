/**
 * The placeholder rule, in both directions.
 *
 * A check that forbids a true sentence gets worked around, and the next author writes worse
 * copy to satisfy it. A check that stops looking where a placeholder would hide protects
 * nothing. These cases hold both edges: the sentence that must pass, the placeholder that
 * must fail, in application source and in a catalogue.
 */
import assert from "node:assert/strict";
import { isMessageCatalogue, placeholderProblem } from "../lib/placeholder-scan.mjs";

const CATALOGUE = "src/lib/i18n/messages.ts";
const PAGE = "src/app/(ar)/lessons/page.tsx";

assert.equal(isMessageCatalogue(CATALOGUE), true);
assert.equal(isMessageCatalogue("src/lib/i18n/messages/seerah.ts"), true);
assert.equal(isMessageCatalogue(PAGE), false);
assert.equal(isMessageCatalogue("src/lib/i18n/en-route.ts"), false);

// The sentence that failed #325: a real UI state, in the catalogue, must pass.
assert.equal(
  placeholderProblem(CATALOGUE, '"lessons.page.soon": { ar: "هننشر أول درس قريب", en: "The first lesson is coming soon" }'),
  null,
);

// "under construction" is also a state a page may honestly report, so it passes there too.
assert.equal(placeholderProblem(CATALOGUE, '"x": { ar: "قيد الإنشاء", en: "Under construction" }'), null);

// A real placeholder cannot hide in a catalogue.
assert.match(String(placeholderProblem(CATALOGUE, '"x": { ar: "نص", en: "lorem ipsum dolor" }')), /catalogue/);
assert.match(String(placeholderProblem(CATALOGUE, '"x": { ar: "نص", en: "TODO: translate" }')), /catalogue/);
assert.match(String(placeholderProblem(CATALOGUE, '"x": { ar: "نص", en: "FIXME" }')), /catalogue/);

// Application source keeps the full list, including the words the catalogue may now use.
assert.match(String(placeholderProblem(PAGE, "export default () => <p>Coming soon</p>")), /application code/);
assert.match(String(placeholderProblem(PAGE, "const x = 'lorem ipsum'")), /application code/);
assert.match(String(placeholderProblem(PAGE, "// TODO: wire this")), /application code/);
assert.match(String(placeholderProblem(PAGE, "const host = 'example.com'")), /application code/);

// A hyphenated identifier is one token, not a placeholder, in either file.
assert.equal(placeholderProblem(PAGE, 'import { ListTodo } from "lucide-react"; // list-todo'), null);
assert.equal(placeholderProblem(CATALOGUE, '"x": { ar: "قائمة", en: "list-todo" }'), null);

// Clean source in both kinds of file.
assert.equal(placeholderProblem(PAGE, "export const a = 1;"), null);
assert.equal(placeholderProblem(CATALOGUE, '"x": { ar: "مرحبا", en: "Hello" }'), null);

console.log("adsense-placeholder-scan: all cases pass");
