#!/usr/bin/env node
/**
 * Every hadith page must carry its own hadith text in the document, not only in a script payload.
 *
 * The defect this exists for: on 2026-12-16 the Arabic detail route streamed its content, so a reader
 * without JavaScript got the site's chrome and none of the hadith, and the page looked fine in every
 * browser. The first instrument written for it counted visible characters and floored at 2,000, which
 * failed a correct page: a single hadith is short, and the whole page is 1,479 characters. The second
 * mistake was searching for the word حدثنا, which does not match حَدَّثَنَا - the text carries tashkeel.
 *
 * So this asks the question the page can answer about itself: the text the page says it is about, from
 * its own JSON-LD, must appear in the document with scripts, styles and template blocks removed.
 * Diacritics are stripped on both sides, because that is how the text actually appears.
 *
 * Usage: node scripts/audit-hadith-text.mjs http://127.0.0.1:8787 [--limit N]
 */
const base = process.argv[2];
const limitIndex = process.argv.indexOf("--limit");
const limit = limitIndex > 0 ? Number(process.argv[limitIndex + 1]) : Infinity;
if (!base) {
  console.error("usage: node scripts/audit-hadith-text.mjs <base-url> [--limit N]");
  process.exit(2);
}

const strip = (value) =>
  value
    .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
const squash = (value) => strip(value).replace(/[\u200f\u200e]/g, "").replace(/\s+/g, "").replace(/&quot;|&#x27;|&amp;/g, "");

export function judge(html) {
  const quotation = html.match(/"@type":"Quotation","text":"([\s\S]{40,400}?)"/);
  if (!quotation) return { ok: false, why: "the page names no quotation at all" };
  const documentText = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, " ");
  const templates = (html.match(/<template\b[^>]*>([\s\S]*?)<\/template>/gi) ?? [])
    .map((block) => block.replace(/<[^>]+>/g, " "))
    .join(" ");
  const marker = squash(quotation[1]).slice(0, 40);
  if (squash(documentText).includes(marker)) return { ok: true };
  if (squash(templates).includes(marker)) return { ok: false, why: "only inside a template block, so it needs JavaScript" };
  return { ok: false, why: "not in the document at all" };
}

const sitemapUrl = new URL("/sitemap-content/0.xml", base).toString();
const sitemap = await (await fetch(sitemapUrl)).text();
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((match) => match[1])
  .filter((url) => /\/hadith\/[^/]+\/\d+$/.test(url))
  .slice(0, limit === Infinity ? undefined : limit);

if (urls.length === 0) {
  console.error(`no hadith URLs came back from ${sitemapUrl} - the audit checked nothing, which is not a pass`);
  process.exit(2);
}

const failures = [];
for (const absolute of urls) {
  // The same path on the base we were given: the list comes from whichever build answered.
  const target = new URL(new URL(absolute).pathname, base).toString();
  try {
    const response = await fetch(target);
    const html = await response.text();
    if (response.status !== 200) failures.push({ url: target, why: `HTTP ${response.status}` });
    else {
      const verdict = judge(html);
      if (!verdict.ok) failures.push({ url: target, why: verdict.why });
    }
  } catch (error) {
    failures.push({ url: target, why: `fetch failed: ${error.message}` });
  }
}

if (failures.length > 0) {
  console.error(`${failures.length} of ${urls.length} hadith pages do not carry their own text in the document:`);
  for (const failure of failures.slice(0, 10)) console.error(`  ${failure.url}  ${failure.why}`);
  if (failures.length > 10) console.error(`  ... and ${failures.length - 10} more`);
  process.exit(1);
}

console.log(`hadith-text-guard: ${urls.length} hadith pages all carry their own text in the document`);
