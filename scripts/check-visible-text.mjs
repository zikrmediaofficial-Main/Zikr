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
 *
 * A page the edge answered with its own document was not counted at all. Reading a challenge as
 * "this page has no text" is the one conclusion this check exists to avoid drawing, so it is
 * inconclusive: it does not fail, and it does not pass either.
 */
import { classify, reportEdgeVerdict, titleOf } from "./lib/edge-verdict.mjs";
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
const problems = [];
const inconclusive = [];
for (const path of paths) {
  const url = new URL(path, base).toString();
  const response = await fetch(url, { headers: { "user-agent": UA } });
  const html = await response.text();
  const title = titleOf(html);
  const verdict = classify({
    status: response.status,
    mitigated: response.headers.get("cf-mitigated") ?? "",
    title,
    body: html.slice(0, 4000),
  });
  if (verdict === "challenge" || verdict === "throttled") {
    console.log(`${response.status}  edge challenge  ${url}`);
    inconclusive.push(`${path}: the edge answered ${response.status} "${title}" instead of the page, so its text was not counted`);
    continue;
  }
  if (verdict !== "ok" && verdict !== "redirected") {
    console.log(`${response.status}  ${verdict}  ${url}`);
    problems.push(`${path}: http ${response.status} (${verdict})`);
    continue;
  }
  const text = visibleText(html);
  const streamed = (html.match(/<template id="B/g) ?? []).length;
  console.log(
    `${response.status}  visible ${String(text.length).padStart(6)}  streamed-blocks ${streamed}  ${url}`,
  );
  if (text.length < FLOOR) {
    problems.push(`${path}: ${text.length} visible characters, fewer than the ${FLOOR} floor`);
  }
}
const code = reportEdgeVerdict("[visible-text]", { problems, inconclusive }, {});
process.exit(code);
