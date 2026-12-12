import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

const page = read("src/app/(ar)/videos/[slug]/page.tsx");
const disclosure = read("src/components/video/video-rights-disclosure.tsx");

// The disclosure must render on every public video page, whatever props it carries. The
// component takes a tone, so a bare `<VideoRightsDisclosure />` match stopped testing
// anything the moment that prop was added.
assert.match(page, /VideoRightsDisclosure/);
// The disclosure must render on every public video page. Two rules, both kept: the page must
// import it, and it must be rendered whatever props it is handed.
assert.match(page, /import \{[^}]*\bVideoRightsDisclosure\b[^}]*\} from "@\/components\/video\/video-rights-disclosure"/);
assert.match(page, /<VideoRightsDisclosure[\s/>]/);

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
