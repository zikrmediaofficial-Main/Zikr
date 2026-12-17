/**
 * The hook is appended to every title by default. A row whose title already carries its
 * own separator can say so in its content, and both builders must honour it the same way:
 * with the flag the title is the row's own line, without it the hook is appended exactly
 * as before.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { generateFacebookMetadata, generateYoutubeMetadata } from "../../src/features/videos/services/video-automation";
import { pickTitleHook } from "../../src/features/videos/services/video-seo";

const TITLE = "أنبياء الله — الحلقة ٤: هود عليه السلام | عاد والريح الصرصر";
const ID = "3e11fa9f-74bb-4caf-91fa-c3807d101813";

function request(content: Record<string, unknown>) {
  return {
    id: ID,
    title: TITLE,
    category: "story",
    description: "",
    content: { renderer: "template", type: "story", audience: "general", ...content },
  } as never;
}

test("the hook is appended by default, subject first on YouTube and hook first on Facebook", () => {
  const hook = pickTitleHook("story", ID);
  assert.equal(hook, "قصة قصيرة بمعنى يبقى معك");
  assert.equal(generateYoutubeMetadata(request({})).title, `${TITLE} | ${hook}`);
  assert.equal(generateFacebookMetadata(request({})).title, `${hook} | ${TITLE}`);
});

test("a row can suppress the hook, and both builders then use the row's own title", () => {
  assert.equal(generateYoutubeMetadata(request({ titleHook: false })).title, TITLE);
  assert.equal(generateFacebookMetadata(request({ titleHook: false })).title, TITLE);
});

test("only the boolean false suppresses it, so a stray string cannot change a title", () => {
  const hook = pickTitleHook("story", ID);
  assert.equal(generateYoutubeMetadata(request({ titleHook: "false" })).title, `${TITLE} | ${hook}`);
});
