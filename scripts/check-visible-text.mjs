#!/usr/bin/env node
/**
 * What a reader gets with JavaScript disabled, counted.
 *
 * The instrument behind the hadith finding: /hadith/muslim/3510 answered 200 with 1,510 visible
 * characters - the site's chrome and nothing else - while /library answered with 33,573. The hadith
 * text was in the response only as streamed `<template>` content, which needs JavaScript to move into
 * the document, so a reader without it and a crawler that does not render get an empty page.
 *
 * A passing test cannot see this and neither can a green gate: the build is correct, the data is
 * there, and the page renders in a browser. The only instrument that shows it is the HTML, counted.
 *
 * Usage: node scripts/check-visible-text.mjs https://host /hadith/muslim/3510 [more paths...]
 */
const [, , base, ...paths] = process.argv;
if (!base || paths.length === 0) {
  console.error("usage: node scripts/check-visible-text.mjs <base-url> <path> [path...]");
  process.exit(2);
}

/** Drop scripts and styles, drop tags, collapse whitespace: the text a reader sees. */
export function visibleText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

// The floor, not the block count: /library carries a streamed block and still answers with 33,573
// characters, so a streamed block is not itself the defect. An empty page is.
const FLOOR = Number(process.env.VISIBLE_TEXT_FLOOR ?? 2000);
let below = 0;
for (const path of paths) {
  const url = new URL(path, base).toString();
  const response = await fetch(url, { headers: { "user-agent": UA } });
  const html = await response.text();
  const text = visibleText(html);
  const streamed = (html.match(/<template id="B/g) ?? []).length;
  console.log(
    `${response.status}  visible ${String(text.length).padStart(6)}  streamed-blocks ${streamed}  ${url}`,
  );
  if (text.length < FLOOR) below += 1;
}
if (below > 0) {
  console.error(`${below} page(s) answered with fewer than ${FLOOR} visible characters without JavaScript.`);
  process.exit(1);
}
