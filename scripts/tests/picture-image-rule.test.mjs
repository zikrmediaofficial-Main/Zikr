import assert from "node:assert/strict";
import { imageRuleProblems } from "../lib/picture-image-rule.mjs";

const suppression = "{/* eslint-disable-next-line @next/next/no-img-element */}";
const img = '<img src="/a-390.webp" alt="" width={390} height={693} />';

const artDirection = [
  "<picture>",
  '  <source type="image/avif" srcSet="/a-390.avif 390w, /a-780.avif 780w" />',
  '  <source type="image/webp" srcSet="/a-390.webp 390w, /a-780.webp 780w" />',
  `  ${suppression}`,
  `  ${img}`,
  "</picture>",
].join("\n");

assert.deepEqual(imageRuleProblems("ok.tsx", artDirection), [], "art direction with a suppression above the img is allowed");

const oneSource = [
  "<picture>",
  '  <source type="image/webp" srcSet="/a-390.webp 390w, /a-780.webp 780w" />',
  `  ${suppression}`,
  `  ${img}`,
  "</picture>",
].join("\n");
assert.equal(imageRuleProblems("one.tsx", oneSource).length, 2, "a single source fails, and so does its suppression");

const sameType = [
  "<picture>",
  '  <source type="image/avif" srcSet="/a-390.avif 390w" />',
  '  <source type="image/avif" srcSet="/a-780.avif 780w" />',
  `  ${suppression}`,
  `  ${img}`,
  "</picture>",
].join("\n");
assert.equal(imageRuleProblems("same.tsx", sameType).length, 2, "two sources with the same type fail");

assert.equal(imageRuleProblems("bare.tsx", '<img src="/x.png" alt="" />').length, 1, "a bare img fails");

const mixed = `${artDirection}\n<img src="/teaser.png" alt="" />\n`;
const mixedProblems = imageRuleProblems("mixed.tsx", mixed);
assert.equal(mixedProblems.length, 1, "one failure for the second img in the same file");
assert.match(mixedProblems[0], /mixed\.tsx:7 /, "the failure names the line of the second img");

const parked = [
  "<picture>",
  '  <source type="image/avif" srcSet="/a.avif" />',
  '  <source type="image/webp" srcSet="/a.webp" />',
  `  ${suppression}`,
  "  <div />",
  "</picture>",
].join("\n");
assert.equal(imageRuleProblems("parked.tsx", parked).length, 1, "a suppression not above a qualifying img fails");

console.log("picture-image-rule: ok");
