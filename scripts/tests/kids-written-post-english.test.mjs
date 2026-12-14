/**
 * An English kids page must not show Arabic where the English already exists.
 *
 * On 2026-12-12 /en/kids carried 18 Arabic text nodes: six "little lessons from our stories"
 * cards, whose rows in the social queue are Arabic-only, while the stories they were written
 * from had published English in kids_content. The page rendered the post's Arabic because
 * nothing else was on the wire.
 *
 * These assertions are the half a browser cannot check on a schedule: the API must ask the
 * database for the English columns, and the card must prefer them when the page is English.
 * The live chrome guard catches the visible symptom; this catches the wiring.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync(new URL("../../src/app/api/kids/social-posts/route.ts", import.meta.url), "utf8");
const service = readFileSync(new URL("../../src/features/social/services/written-content.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../../src/app/(ar)/kids/page.tsx", import.meta.url), "utf8");

test("the kids feed asks for the story's English columns", () => {
  assert.match(route, /select=id,slug,title_ar,title_en,content_en/, "the kids_content query must select title_en and content_en");
});

test("the public post carries the source story's English", () => {
  assert.match(service, /sourceTitleEn:/, "the built post must expose the source story's English title");
  assert.match(service, /sourceBodyEn:/, "the built post must expose the source story's English body");
});

test("an English kids page prefers the story's English over the post's Arabic", () => {
  assert.match(
    page,
    /isEnglish \? \(item\.sourceTitleEn \?\? item\.title\) : item\.title/,
    "the written-post title must fall back from English to Arabic, not always render Arabic",
  );
  assert.match(
    page,
    /isEnglish \? \(item\.sourceBodyEn \?\? item\.body\) : item\.body/,
    "the written-post body must fall back from English to Arabic",
  );
});
