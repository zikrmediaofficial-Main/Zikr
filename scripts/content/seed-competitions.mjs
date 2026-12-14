#!/usr/bin/env node
/**
 * Generates the competition series from data instead of hand-written files.
 *
 *   hifz-juz    · 30 competitions, one per juz
 *   hifz-surah  · 114 competitions, one per surah
 *   tafsir-juz  · 30 competitions, one per juz
 *   seerah      · one per stage in content/competitions/data/seerah-stages.json
 *
 * Every generated competition is a draft: hidden, no prize, no dates, and
 * published only when the admin runs the publish command.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const INDEX = path.join(root, "public/mushaf/index.json");
const STAGES = path.join(root, "content/competitions/data/seerah-stages.json");
const OUT = path.join(root, "content/competitions/series");

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const ar = (value) => String(value).split("").map((d) => AR_DIGITS[Number(d)] ?? d).join("");

const index = JSON.parse(await readFile(INDEX, "utf8"));
const stages = JSON.parse(await readFile(STAGES, "utf8")).stages;

function record({ id, slug, series, title, target }) {
  return {
    id,
    slug,
    series,
    title,
    target,
    description: null,
    prize: null,
    rules: null,
    imageUrl: null,
    starts_at: null,
    ends_at: null,
    published: false,
  };
}

const series = {};

series["hifz-juz"] = Array.from({ length: 30 }, (_, i) => {
  const juz = i + 1;
  return record({
    id: `hifz-juz-${String(juz).padStart(2, "0")}`,
    slug: `hifz-juz-${juz}`,
    series: "hifz-juz",
    title: `مسابقة حفظ الجزء ${ar(juz)}`,
    target: { kind: "juz", juz },
  });
});

series["tafsir-juz"] = Array.from({ length: 30 }, (_, i) => {
  const juz = i + 1;
  return record({
    id: `tafsir-juz-${String(juz).padStart(2, "0")}`,
    slug: `tafsir-juz-${juz}`,
    series: "tafsir-juz",
    title: `مسابقة تفسير الجزء ${ar(juz)}`,
    target: { kind: "juz", juz },
  });
});

series["hifz-surah"] = index.surahs.map((surah) =>
  record({
    id: `hifz-surah-${String(surah.id).padStart(3, "0")}`,
    slug: `hifz-surah-${surah.slug || surah.id}`,
    series: "hifz-surah",
    title: `مسابقة حفظ سورة ${surah.name}`,
    target: { kind: "surah", surah: surah.id, ayahs: surah.ayahs, page: surah.page ?? null },
  }),
);

series.seerah = stages.map((stage, i) =>
  record({
    id: `seerah-${String(i + 1).padStart(2, "0")}`,
    slug: `seerah-${stage.id}`,
    series: "seerah",
    title: `مسابقة السيرة: ${stage.title}`,
    target: { kind: "seerah", stage: stage.id },
  }),
);

await mkdir(OUT, { recursive: true });
let total = 0;
for (const [name, rows] of Object.entries(series)) {
  await writeFile(path.join(OUT, `${name}.json`), `${JSON.stringify(rows, null, 2)}\n`, "utf8");
  console.log(`${name}: ${rows.length} drafts`);
  total += rows.length;
}
console.log(`total: ${total} competitions (all drafts)`);
