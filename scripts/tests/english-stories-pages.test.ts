/**
 * The English stories pages are pages, not redirects.
 *
 * They were permanentRedirects to /stories and /stories/<slug> until 19 December 2026: the
 * argument was that the stories are Arabic and an English address answering in Arabic tells
 * the reader the wrong thing. That part was true and still is - which is why these pages do
 * not translate anything - but a redirect left the English address with no page at all, so an
 * English reader following an English story link was dropped onto Arabic with no explanation.
 *
 * The test asserts the shape that makes the difference: no redirect, an English introduction
 * that says what the section holds, a link to the Arabic story, and an empty-read state that
 * does not claim the section is empty. It also asserts the generator still treats both files
 * as hand-written, because a generator run that mirrors the Arabic page over them would undo
 * this silently.
 *
 * A 308 to the Arabic path answers "does the URL respond" perfectly well. That is exactly how
 * the old behaviour survived, so the assertions here are about what the page says.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const INDEX = "src/app/en/stories/page.tsx";
const DETAIL = "src/app/en/stories/[slug]/page.tsx";
const GENERATOR = "scripts/generate-en-routes.mjs";

function main() {
  const index = readFileSync(INDEX, "utf8");
  const detail = readFileSync(DETAIL, "utf8");
  const generator = readFileSync(GENERATOR, "utf8");

  for (const [name, source] of [
    [INDEX, index],
    [DETAIL, detail],
  ] as const) {
    assert.ok(
      !/permanentRedirect\s*\(/.test(source),
      `${name} must not redirect: the English URL is a page, not a hop to the Arabic one`,
    );
    assert.ok(
      source.includes('lang="ar"') && source.includes('dir="rtl"'),
      `${name} shows the Arabic title as the story's own name, isolated so it reads right to left`,
    );
    assert.ok(
      source.includes("Read the story in Arabic"),
      `${name} must offer the Arabic story rather than pretending to hold it`,
    );
  }

  assert.ok(
    index.includes("This is the stories section of ZIKR"),
    "the index opens with an English introduction: a bare list of Arabic titles is a doorway page",
  );
  assert.ok(
    index.includes("The stories themselves are written in Arabic"),
    "the index states in English that the stories are Arabic, so a reader is not surprised by the titles",
  );
  assert.ok(
    index.includes("${story.slug}") || index.includes("/stories/"),
    "each row links to its Arabic story",
  );
  assert.ok(
    index.includes("could not be read just now"),
    "a failed read says so and points at the Arabic section instead of claiming zero stories",
  );

  assert.ok(
    detail.includes("has not been translated"),
    "the detail page says the story is untranslated rather than implying it was translated",
  );

  assert.ok(detail.includes("getStoryBySlug"), "the detail page reads the story it is about");
  assert.ok(detail.includes("notFound"), "an unknown or thin story is a 404, not an empty page");

  assert.ok(
    /join\(enDir, "stories", "page\.tsx"\)/.test(generator) &&
      /join\(enDir, "stories", "\[slug\]", "page\.tsx"\)/.test(generator),
    "the generator must keep both files hand-written, or a mirror run would overwrite them",
  );
  assert.ok(
    /ARABIC_ONLY_ROUTES[\s\S]*"stories"/.test(generator),
    "the generator must not mirror the Arabic stories routes into /en",
  );

  console.log("english-stories-pages: OK — pages, not redirects, and nothing translated that is not");
}

main();
