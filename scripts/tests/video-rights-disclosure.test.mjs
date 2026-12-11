import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

const page = read("src/app/(ar)/videos/[slug]/page.tsx");
const disclosure = read("src/components/video/video-rights-disclosure.tsx");

// The disclosure must render on every public video page, whatever props it carries. The
// component takes a tone, so a bare `<VideoRightsDisclosure />` match stopped testing
// anything the moment that prop was added.
assert.match(page, /VideoRightsDisclosure/);
assert.match(page, /<VideoRightsDisclosure(\s[^>]*)?\/>/);

// Rendering the tag is not the same as showing the disclosure: a component that bails out
// early would satisfy the tag match and disclose nothing to a reader. So the copy it must
// show is asserted below, and it may not return null on any path.
assert.match(disclosure, /الحقوق والإفصاح/);
assert.doesNotMatch(disclosure, /return null/);

// Rights statements: own/licensed visuals, own narration, source-locked text.
assert.match(disclosure, /أصول مجانية مرخّصة/);
assert.match(disclosure, /التعليق الصوتي من تسجيلنا/);
assert.match(disclosure, /مصدر منشور/);

// Character rule: prophets, companions and angels never appear as human figures.
assert.match(disclosure, /الأنبياء ولا الصحابة ولا الملائكة/);
assert.match(disclosure, /كأضواء أو رموز فقط/);

// AI disclosure: names what AI may touch and what it may never generate.
assert.match(disclosure, /أدوات الذكاء الاصطناعي/);
assert.match(disclosure, /لا يُنشئ الذكاء الاصطناعي آية ولا حديثًا/);

// The card links to the editorial and rights policy route.
assert.match(disclosure, /href="\/editorial-policy"/);

// It must stay a server component: no client hooks or "use client" marker.
assert.doesNotMatch(disclosure, /"use client"/);
assert.doesNotMatch(disclosure, /useState|useEffect/);

console.log("video-rights-disclosure: ok");
