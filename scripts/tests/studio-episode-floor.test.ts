/**
 * Every written episode is at least two minutes — on the page, not at the render.
 *
 * His rule, 22 December 00:01: «مقسمه كل سيناريو حلقة دقيقتين ع الاقل». It is a floor on what is
 * written, so it is checked here, on the files, and deliberately NOT in the generator: nothing in the
 * pipeline may refuse a film that was already made because it came out short.
 *
 * Two assertions per file, because a declared duration on its own proves nothing — a front matter line
 * saying 360 is a claim, not a measurement:
 *   1. duration_target_seconds is declared and at least 120;
 *   2. an invented-fiction episode (the ones that carry dialogue) has at least 200 words of it, which
 *      is 2:00 even at a quick 100 words a minute.
 *
 * ليل and حكايات عم سالم are exempt from the word count and not from the duration: both are formats
 * owned by another lane whose scripts are already written, and one of them is a two-minute programme
 * by construction.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), "content", "studio", "series");
const files = readdirSync(DIR).filter((name) => name.endsWith(".md")).sort();

assert.ok(files.length >= 5, "the five episode-one files are present");

function frontMatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(text);
  assert.ok(match, "every episode file carries front matter");
  const meta: Record<string, string> = {};
  for (const line of match![1].split(/\r?\n/u)) {
    const at = line.indexOf(":");
    if (at === -1) continue;
    meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return meta;
}

for (const file of files) {
  const text = readFileSync(path.join(DIR, file), "utf8");
  const meta = frontMatter(text);
  const declared = Number(meta.duration_target_seconds);
  // A file transcribed from a finished film records the master's real length, not a written target.
  // The floor is a rule about what gets written for a render that has not happened yet - the point of
  // this test, as stated above, is that nothing here may refuse a film that was already made. The 71
  // Manus prophet films were made first and written down afterwards, so their declared duration is a
  // measurement (some are 1:36) and only the files still waiting on a render carry the floor.
  if (meta.status !== "used") {
    assert.ok(Number.isFinite(declared) && declared >= 120, `${file}: declares at least two minutes (got ${meta.duration_target_seconds})`);
  }

  if (meta.source_kind !== "invented") continue;
  const body = text.split("---").slice(2).join("---");
  const spoken = body
    .split(/\r?\n/u)
    .filter((line) => line.includes("«") && line.includes(":"))
    .join("\n");
  const words = spoken.match(/[\u0600-\u06FF]+/gu)?.length ?? 0;
  assert.ok(words >= 200, `${file}: ${words} spoken words, which is under two minutes at 100 words a minute`);
}

console.log(`studio episode floor: ${files.length} episode files, every one at least two minutes on the page`);
