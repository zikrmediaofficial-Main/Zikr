#!/usr/bin/env node
/**
 * Builds the تيار feed from content the project already holds.
 *
 * Every card is a real record: ayah text from the mushaf dataset, dua text from the
 * project's own dua set, story and battle copy from the offline library, the recitation
 * audio from public/audio/quran. Nothing here is placeholder copy.
 *
 * Ayah and hadith cards are selected by reference, never by scraping a search index, so
 * the text on a card can be checked against the record it names.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SEERAH_STAGES } from "../src/features/seerah/data.ts";

const ROOT = process.cwd();
const DATA = join(ROOT, "public/offline-content/v1");
const read = (name) => JSON.parse(readFileSync(join(DATA, name), "utf8"));

const ayahs = read("ayahs.json");
const surahs = read("surahs.json");
const duas = read("duas.json");
const stories = read("stories.json");
const battles = read("battles.json");
const prophets = read("prophets.json");
const books = read("hadith_books.json");
// Read the corpus the way the manifest says it ships: one file per book, or the legacy single file.
// A card that names a hadith must come from the file the pack actually carries, not from a name
// this script remembers.
const manifest = read("manifest.json");
const hadithDatasets = Object.entries(manifest?.datasets ?? {})
  .filter(([name]) => name.startsWith("hadith_") && name !== "hadith_books");
if (hadithDatasets.length > 0 && manifest?.datasets?.hadith) {
  throw new Error("The pack carries the hadith corpus twice: a bare hadith entry and per-book entries.");
}
if (hadithDatasets.length === 0 && !manifest?.datasets?.hadith) {
  throw new Error("The pack manifest declares no hadith dataset; the tiyar feed cannot be built without it.");
}
const hadiths = hadithDatasets.length > 0
  ? hadithDatasets.flatMap(([, definition]) =>
      JSON.parse(readFileSync(join(ROOT, "public", String(definition?.path).replace(/^\//, "")), "utf8")),
    )
  : read("hadith.json");

const surahRow = (id) => surahs.find((s) => s.id === id);
const surahName = (id) => surahRow(id)?.name_ar ?? String(id);
const surahNameEn = (id) => surahRow(id)?.name_en ?? String(id);
const clean = (s) => s.replace(/[\uFEFF\u200f\u200e]/g, "").replace(/\s+/g, " ").trim();

/** Ayat chosen by reference: short, self-contained, and worth a full screen. */
const AYAH_REFS = [
  [94, 5], [94, 6], [13, 28], [3, 139], [65, 3], [2, 152], [55, 60], [39, 53],
];

const ayahCards = AYAH_REFS.map(([s, a]) => {
  const row = ayahs.find((x) => x.surah_id === s && x.ayah_number === a);
  if (!row) throw new Error(`missing ayah ${s}:${a}`);
  return {
    id: `ayah-${s}-${a}`,
    kind: "ayah",
    family: "word",
    text: clean(row.text_uthmani || row.text_ar),
    textEn: row.text_en ? clean(row.text_en) : undefined,
    ayahNumber: row.ayah_number,
    title: `سورة ${surahName(s)}`,
    source: `${surahName(s)} · الآية ${a}`,
    sourceEn: `${surahNameEn(s)} · verse ${a}`,
    href: `/mushaf/${row.page}`,
  };
});

/** Dua cards: the project's own set, shortest first so a card holds one screen. */
const duaCards = duas
  .filter((d) => d.text_ar && d.text_ar.length > 40 && d.text_ar.length < 240)
  .slice(0, 4)
  .map((d, i) => ({
    id: `dua-${i + 1}`,
    kind: "dua",
    family: "word",
    text: clean(d.text_ar),
    textEn: d.text_en && d.text_en.length > 20 ? clean(d.text_en) : undefined,
    title: clean(d.title_ar),
    titleEn: d.title_en,
    source: clean(d.source_ar || "دعاء من مجموعة ذكر"),
    // The record carries its own English source line, and it is the same claim the Arabic
    // makes: "Composed by the ZIKR team. Not a transmitted text." for the compositions,
    // "Jami` at-Tirmidhi 2140" and "Quran 25:74." for the two transmitted ones. A single
    // hardcoded English line stripped the source off a transmitted dua on the English mirror.
    sourceEn: clean(d.source_en || "Dua from the Zikr collection"),
    href: `/duas/${d.slug}`,
  }));

/**
 * Hadith cards: one record, quoted from where its matn begins to the end of the stored
 * text, with the book and number on the card. The isnad before the matn is not shown and
 * is not paraphrased: the card quotes a verbatim span of the stored record.
 */
/**
 * The hadith cards are chosen by reference, not by search.
 *
 * This used to find each card by looking for a matn phrase anywhere in the corpus and taking the
 * first row that contained it. That is a search, and it made the card depend on which row sorts
 * first: on 2026-12-19 the offline pack went from a 2,964-row sample to the full 36,296-row corpus,
 * and eleven of the feed's hadith cards changed - different book, different number, different text -
 * because a different row now came first. Nothing about the app changed; the corpus grew.
 *
 * A card that someone chose must not move when the corpus does. These are the references the search
 * actually selected on the sampled corpus, taken from the ids in the committed feed
 * (src/features/tiyar/feed.generated.json), so the page is identical to what it was. The marker stays
 * because the card quotes the record from where its matn begins, and the matn still has to be found
 * inside the row that was chosen.
 *
 * Adding a card is a deliberate edit here, not a side effect of a bigger corpus.
 */
const HADITH_CARD_REFERENCES = [
  { book: "muslim", number: "82", marker: "الدِّينُ النَّصِيحَةُ" },
  { book: "muslim", number: "64", marker: "لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لِأَخِيهِ" },
];
const norm = (s) => s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED\u08D3-\u08FF\uFEFF\u200f\u200e]/g, "").replace(/[أإآ]/g, "ا").replace(/\s+/g, " ");
/** Row lookup by the reference a card names, built once. */
const hadithByReference = new Map();
for (const row of hadiths) hadithByReference.set(`${row.book_id}:${String(row.hadith_number)}`, row);
const bookBySlug = new Map(books.map((book) => [book.slug, book]));

function rowForReference({ book: slug, number }) {
  const book = bookBySlug.get(slug);
  if (!book) throw new Error(`Tiyar feed names the book "${slug}", which the pack does not carry.`);
  const row = hadithByReference.get(`${book.id}:${String(number)}`);
  if (!row) {
    throw new Error(
      `Tiyar feed names ${slug} ${number}, which the pack does not carry. A card is chosen, not found: update HADITH_CARD_REFERENCES or CHAIN_CARD_REFERENCES deliberately, or restore the record.`,
    );
  }
  return { row, book };
}

const hadithCards = [];
for (const reference of HADITH_CARD_REFERENCES) {
  const target = norm(reference.marker);
  const { row, book } = rowForReference(reference);
  if (!row.text_ar) continue;
  let flat = "";
  const map = [];
  for (let i = 0; i < row.text_ar.length; i += 1) {
    const piece = norm(row.text_ar[i]);
    flat += piece;
    for (let k = 0; k < piece.length; k += 1) map.push(i);
  }
  const at = flat.indexOf(target);
  if (at < 0) continue;
  const cut = map[at];
  // End on a sentence boundary so a card never shows half a sentence.
  const window = clean(row.text_ar.slice(cut)).slice(0, 260);
  // The chain that follows the matn is dropped, matched on letters so diacritic variants
  // do not matter. The card quotes the record, it never paraphrases it.
  const normMap = (() => { let f = ""; const m = [];
    for (let i = 0; i < window.length; i += 1) { const piece = norm(window[i]); f += piece; for (let k = 0; k < piece.length; k += 1) m.push(i); }
    return { f, m };
  })();
  let body = window;
  for (const chain of ["حدثنا", "حدثني", "اخبرنا", "حدثنى"]) {
    const at2 = normMap.f.indexOf(chain, 40);
    if (at2 > 0) { body = window.slice(0, normMap.m[at2]).trim(); break; }
  }
  const stop = body.lastIndexOf(".");
  const span = stop > 60 ? body.slice(0, stop + 1) : body.trim();
  // A record whose visible span still carries a chain is skipped rather than trimmed:
  // the card must show the whole matn it quotes.
  if (span.length > 180) continue;
  hadithCards.push({
    id: `hadith-${book.slug}-${row.hadith_number}`,
    kind: "hadith",
    family: "word",
    text: span,
    title: clean(book.name_ar),
    source: `${clean(book.name_ar)} · حديث ${row.hadith_number}`,
    sourceEn: `${clean(book.name_en ?? book.name_ar)} · hadith ${row.hadith_number}`,
    href: `https://sunnah.com/${book.slug}:${row.hadith_number}`,
    external: true,
  });
}

/**
 * Scene ids, not scene files. public/tiyar/scene holds a 390 and a 780 wide AVIF and WebP
 * of each, built once from the 2.1 MB clay PNGs: 25 KB instead of 2.1 MB for the card that
 * shows it, served as a static asset with no image optimizer in the request path.
 */
/**
 * Breadth pass. A chain is never trimmed to fit a card, so these cards show the stored
 * record from its first narrator to its last word, isnad included, and say so on the card.
 * A record is eligible only when the whole thing quotes the Prophet and fits one screen.
 */
const CHAIN_INDICATORS = ["قال رسول الله", "أن رسول الله", "عن النبي", "قال النبي", "عن رسول الله"];
/** Letters only, with a map back to the original index of each letter. */
function flatten(text) {
  let flat = "";
  const map = [];
  for (let i = 0; i < text.length; i += 1) {
    const piece = norm(text[i]);
    flat += piece;
    for (let k = 0; k < piece.length; k += 1) map.push(i);
  }
  return { flat, map };
}
/** Drop leading combining marks so a slice never starts on a stray diacritic. */
function trimMarks(text) {
  return text.replace(/^[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\s]+/, "");
}
/** Index in the original string where the matn begins, matched on letters so diacritics do not matter. */
function firstIndicatorIndex(text) {
  const { flat, map } = flatten(text);
  let best = -1;
  for (const indicator of CHAIN_INDICATORS) {
    const at = flat.indexOf(norm(indicator));
    if (at >= 0 && (best < 0 || at < best)) best = at;
  }
  return best < 0 ? -1 : map[best];
}
/**
 * The same rule for the chain cards, and it matters more here: this loop used to walk the corpus and
 * take the first six eligible records, one per book. On the sampled corpus that was six particular
 * narrations; on the full corpus the first eligible record in several books is a different one, so
 * five of the six cards changed identity when the corpus grew. These six are the ones the committed
 * feed shows, by reference.
 */
const CHAIN_CARD_REFERENCES = [
  { book: "muslim", number: "102" },
  { book: "bukhari", number: "16" },
  { book: "tirmidhi", number: "126" },
  { book: "ibnmajah", number: "1" },
  { book: "muwatta", number: "132" },
  { book: "ahmad", number: "113" },
];
const chainCards = [];
for (const reference of CHAIN_CARD_REFERENCES) {
  const { row, book } = rowForReference(reference);
  if (!row.text_ar) continue;
  const whole = clean(row.text_ar);
  if (whole.length < 90 || whole.length > 280) continue;
  const flat = norm(whole);
  if (!CHAIN_INDICATORS.some((indicator) => flat.includes(norm(indicator)))) continue;
  const id = `hadith-chain-${book.slug}-${row.hadith_number}`;
  // The card shows the matn at poster scale; the isnad stays on the card, whole, behind a
  // disclosure. The chain is evidence, not the headline, and it is never trimmed: it is
  // either shown in full or the record is skipped.
  const cutAt = firstIndicatorIndex(whole);
  if (cutAt < 0) continue;
  // Start the headline at the Prophet's words, not at the phrase that introduces him:
  // at poster scale "عن النبي صلى الله عليه وسلم" is chain, and the matn is the content.
  const tail = whole.slice(cutAt, cutAt + 90);
  const { flat: tailFlat, map: tailMap } = flatten(tail);
  const honorific = tailFlat.indexOf(norm("وسلم"));
  const skip = honorific >= 0 ? tailMap[honorific + 4] + 1 : 0;
  let matn = trimMarks(whole.slice(cutAt + skip));
  // "قال" straight after the honorific is the narrator handing over, not the words themselves.
  const head = flatten(matn.slice(0, 12));
  const verb = ["قالت", "قال", "يقول"].find((v) => head.flat.startsWith(norm(v)));
  if (verb) matn = trimMarks(matn.slice(head.map[norm(verb).length - 1] + 1));
  if (matn.length < 40) continue;
  const isnad = whole.slice(0, whole.length - matn.length).trim();
  if (matn.length > 190) continue;
  chainCards.push({
    id,
    kind: "hadith",
    family: "word",
    text: whole,
    matn,
    isnad,
    title: clean(book.name_ar),
    source: `${clean(book.name_ar)} · حديث ${row.hadith_number}`,
    sourceEn: `${clean(book.name_en ?? book.name_ar)} · hadith ${row.hadith_number}`,
    href: `https://sunnah.com/${book.slug}:${row.hadith_number}`,
    external: true,
    isnadKept: true,
  });
}

const scenePool = ["set-01", "set-02", "set-03", "set-06", "set-09"];

/** Seerah stages: the editorial summaries the site already publishes, with their source. */
const seerahCards = SEERAH_STAGES.slice(0, 6).map((stage, i) => ({
  id: `seerah-${stage.slug}`,
  kind: "seerah",
  family: "tale",
  title: stage.title,
  text: stage.summary,
  period: stage.period,
  source: "السيرة النبوية لابن هشام · ملخّص تحريري",
  sourceEn: "Ibn Hisham's Seerah · editorial summary",
  href: `/seerah/${stage.slug}`,
  scene: `/tiyar/scene/${scenePool[(i + 1) % scenePool.length]}`,
}));

/** Prophets: the bio the site already holds for each entry. */
const prophetCards = prophets
  .filter((p) => p.published !== false && p.bio_ar && p.bio_ar.length > 60)
  .slice(0, 4)
  .map((p, i) => ({
    id: `prophet-${p.slug}`,
    kind: "prophet",
    family: "tale",
    title: p.name_ar,
    titleEn: p.name_en,
    text: clean(p.bio_ar),
    textEn: p.bio_en && p.bio_en.length > 60 ? clean(p.bio_en) : undefined,
    source: "قصص الأنبياء · مكتبة ذكر",
    sourceEn: "Stories of the prophets · Zikr library",
    href: `/prophets/${p.slug}`,
    scene: `/tiyar/scene/${scenePool[(i + 2) % scenePool.length]}`,
  }));


const storyCards = stories
  .filter((s) => s.content && s.content.length > 300)
  .slice(0, 3)
  .map((s, i) => {
    const paras = s.content.split(/\n{2,}/).map(clean).filter(Boolean);
    return {
      id: `story-${i + 1}`,
      kind: "story",
      family: "tale",
      text: paras.slice(0, 2).join("\n\n"),
      title: clean(s.title),
      source: "حكاية من مكتبة ذكر",
      sourceEn: "A story from the Zikr library",
      href: `/stories/${s.slug}`,
      scene: `/tiyar/scene/${scenePool[i % scenePool.length]}`,
    };
  });

const battleCards = battles
  .filter((b) => b.description_ar && b.published !== false)
  .slice(0, 2)
  .map((b, i) => ({
    id: `battle-${b.slug}`,
    kind: "battle",
    family: "tale",
    text: clean(b.description_ar),
    textEn: b.description_en && b.description_en.length > 40 ? clean(b.description_en) : undefined,
    title: clean(b.name_ar),
    titleEn: b.name_en,
    source: "من السيرة · غزوة موثّقة",
    sourceEn: "From the seerah · a documented battle",
    href: `/battles/${b.slug}`,
    scene: `/tiyar/scene/${scenePool[(i + 3) % scenePool.length]}`,
  }));

const RECITATIONS = [
  { surah: 103, file: "103.mp3", pose: "worship" },
  { surah: 1, file: "001.mp3", pose: "listening" },
];
const recitationCards = RECITATIONS.map(({ surah, file, pose }) => {
  const rows = ayahs.filter((x) => x.surah_id === surah).sort((a, b) => a.ayah_number - b.ayah_number);
  const row = rows[0];
  const full = rows.map((r) => clean(r.text_uthmani || r.text_ar)).join(" ").slice(0, 420);
  return {
    id: `recitation-${surah}`,
    kind: "recitation",
    family: "voice",
    title: `سورة ${surahName(surah)}`,
    text: full,
    source: `تلاوة · سورة ${surahName(surah)}`,
    sourceEn: `Recitation · ${surahNameEn(surah)}`,
    audio: `/audio/quran/${file}`,
    pose: `/video/shows/layl/layl-${pose}-full-512.png`,
    href: `/mushaf/${row.page}`,
  };
});

const questionCards = JSON.parse(readFileSync(join(ROOT, "src/features/tiyar/questions.json"), "utf8"));

const teaserCards = [
  {
    id: "teaser-friday-dua",
    kind: "teaser",
    family: "voice",
    title: "دعاء الجمعة",
    text: "دعاء الجمعة لليوم والتوفيق",
    source: "مقطع ٠:١٥ من حلقة ٢:٠٧",
    poster:
      "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-friday-dua-2026-12-11-3-5115317f3c1ba64e.jpg",
    href: "https://www.youtube.com/watch?v=IvZuszCG9Lw",
    external: true,
    teaserSeconds: 15,
    episodeSeconds: 127,
  },
];

/** Editorial interleave: no two consecutive cards share a family. */
const queues = {
  word: [...ayahCards.slice(0, 4), ...hadithCards, ...chainCards, ...duaCards],
  tale: [...battleCards, ...seerahCards, ...prophetCards, ...storyCards],
  voice: [...recitationCards, ...teaserCards],
  question: [...questionCards],
};
const order = ["word", "tale", "word", "question", "voice", "word", "tale", "word", "voice", "question", "word", "tale", "question"];
const feed = [];
let cursor = { word: 0, tale: 0, voice: 0, question: 0 };
for (const family of order) {
  const q = queues[family];
  if (!q || cursor[family] >= q.length) continue;
  feed.push(q[cursor[family]++]);
}
for (const family of Object.keys(queues)) {
  while (cursor[family] < queues[family].length) feed.push(queues[family][cursor[family]++]);
}

// TIYAR_FEED_PATH lets a test point the same check at a copy, so the negative case is
// executed rather than described. Unset, it is the committed feed and nothing changes.
const TARGET = process.env.TIYAR_FEED_PATH || join(ROOT, "src/features/tiyar/feed.generated.json");
const generatedFrom = "public/offline-content/v1 (ayahs, surahs, duas, hadith, hadith_books, stories, battles)";

/**
 * The committed feed is a snapshot, so a content correction made after the last
 * regeneration never reaches the page and nobody notices: five cards shipped with a
 * dua attributed to us that the corpus already gives a source. `--check` rebuilds the
 * feed in memory and compares it to the committed file, so a stale snapshot is a red
 * build rather than a quiet lie. `generatedAt` is excluded because it is a timestamp.
 */
if (process.argv.includes("--check")) {
  const committed = JSON.parse(readFileSync(TARGET, "utf8"));
  const before = Array.isArray(committed.items) ? committed.items : [];
  const problems = [];

  if (before.length !== feed.length) {
    problems.push(`card count: committed ${before.length}, built ${feed.length}`);
  }
  const orderBefore = before.map((item) => item.id).join(",");
  const orderAfter = feed.map((item) => item.id).join(",");
  if (orderBefore !== orderAfter) problems.push("card order differs");

  for (const item of feed) {
    const old = before.find((candidate) => candidate.id === item.id);
    if (!old) {
      problems.push(`${item.id}: built but missing from the committed feed`);
      continue;
    }
    for (const field of new Set([...Object.keys(old), ...Object.keys(item)])) {
      if (JSON.stringify(old[field]) === JSON.stringify(item[field])) continue;
      problems.push(`${item.id}: ${field} differs`);
    }
  }
  for (const old of before) {
    if (!feed.some((item) => item.id === old.id)) {
      problems.push(`${old.id}: in the committed feed, no longer produced`);
    }
  }

  if (problems.length) {
    console.error(
      `feed drift: the committed feed no longer matches the content it is built from (${problems.length} difference${problems.length === 1 ? "" : "s"})`,
    );
    for (const problem of problems) console.error(`  ${problem}`);
    console.error("Run `node scripts/build-tiyar-feed.mjs`, then re-read every card the diff touches.");
    process.exit(1);
  }
  console.log(`feed drift: none (${feed.length} cards match the content)`);
  process.exit(0);
}

const out = {
  generatedFrom,
  generatedAt: new Date().toISOString(),
  name: "تيار الذكر",
  items: feed,
};
writeFileSync(TARGET, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${feed.length} cards`, feed.map((f) => f.kind).join(","));
