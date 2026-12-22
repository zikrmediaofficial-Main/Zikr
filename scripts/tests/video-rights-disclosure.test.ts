// The disclosure must say only what the page can show.
//
// The previous version of this test read the component's source and matched the Arabic copy
// with a regular expression. It kept passing on the wording of a comment after the rendered
// copy had changed, and it could not tell the two cases apart: a row that names its reciter and
// a row that does not. So it asserts the sentences that reach the reader, per case.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  VIDEO_RIGHTS_AI_POINT,
  VIDEO_RIGHTS_POLICY_LABEL,
  videoRightsPoints,
} from "../../src/components/video/video-rights-copy";

const recitation = { reciterAr: "عاقب عزيز", licence: "CC0 1.0" };

const credited = videoRightsPoints(recitation).join(" ");
const uncredited = videoRightsPoints(null).join(" ");

// A row that records its reciter gets the promise, because the block below renders the line.
assert.match(credited, /يُذكر اسمه وترخيص التلاوة/, "a credited row must say the reciter is named");
assert.match(credited, /قارئ معروف/, "the audio point names the recitation as a known reciter's");

// A row without reciter metadata must not promise a credit the page does not show. This is the
// whole point: the twenty-one published rows carry no reciter line.
assert.doesNotMatch(
  uncredited,
  /يُذكر اسمه/,
  "a row with no reciter metadata must not promise that his name is mentioned",
);
assert.match(uncredited, /التعليق الصوتي في بقية الفيديوهات فمن تسجيلنا/, "the own-narration statement stays");

// Both cases keep the statements that are true of every video.
for (const points of [credited, uncredited]) {
  assert.match(points, /أصول مجانية مرخّصة/, "own or licensed visuals");
  assert.match(points, /الأنبياء ولا الصحابة ولا الملائكة/, "the character rule");
  assert.match(points, /كأضواء أو رموز فقط/, "figures appear only as light or symbols");
}
assert.equal(
  videoRightsPoints(null).length,
  videoRightsPoints(recitation).length,
  "the same points, one of them worded for the case",
);
assert.match(VIDEO_RIGHTS_AI_POINT, /أدوات الذكاء الاصطناعي/);
assert.match(VIDEO_RIGHTS_AI_POINT, /مصدر منشور/, "source-locked religious text");
assert.match(VIDEO_RIGHTS_AI_POINT, /لا يُنشئ الذكاء الاصطناعي آية ولا حديثًا/);
assert.equal(VIDEO_RIGHTS_POLICY_LABEL, "سياسة التحرير وحقوق المحتوى");

// Structure: the page renders it, and the component stays a server component with no hooks.
const page = stripComments(readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8"));
assert.match(page, /import \{[^}]*\bVideoRightsDisclosure\b[^}]*\} from "@\/components\/video\/video-rights-disclosure"/);
assert.match(page, /<VideoRightsDisclosure[\s/>]/);
const component = stripComments(readFileSync("src/components/video/video-rights-disclosure.tsx", "utf8"));
assert.doesNotMatch(component, /"use client"/);
assert.doesNotMatch(component, /useState|useEffect/);
assert.match(component, /href="\/editorial-policy"/);

console.log("video-rights-disclosure: the copy promises a credit only where the page renders one");
