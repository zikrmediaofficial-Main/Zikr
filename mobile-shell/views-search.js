// ZIKR app — one search over everything the pack carries.
//
// The web's /search answers across surahs, verses, hadith, duas, articles,
// prophets, companions, scholars and stories, at most six results per kind. The
// app searches the same rows from one index built into the pack
// (search-index.json), normalized exactly as the web normalizes: no diacritics,
// alef and ya folded, hamza dropped, so «ادم» finds «آدم» and «قران» finds «قرآن».

import { state, t, isAr, num, pick, load, el, escape, toast, sheet, closeSheet, chev, backIcon, placeLabel } from "./core.js";

const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/gu;

// Same transformation as src/lib/search/arabic-normalization.ts, and as the pack
// builder applies to the indexed text. Never used for rendering.
export function normalizeSearch(value) {
  return String(value || "")
    .toLocaleLowerCase("ar")
    .normalize("NFKC")
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/[ىئ]/gu, "ي")
    .replace(/ؤ/gu, "و")
    .replace(/ء/gu, "")
    .replace(/[ـ\s]+/gu, " ")
    .trim();
}

const TYPE_WORDS = {
  ayah: ["آية", "Verse"],
  surah: ["سورة", "Surah"],
  hadith: ["حديث", "Hadith"],
  dua: ["دعاء", "Supplication"],
  article: ["مقال", "Article"],
  prophet: ["نبي", "Prophet"],
  companion: ["صحابي", "Companion"],
  scholar: ["عالم", "Scholar"],
  story: ["قصة", "Story"],
  battle: ["غزوة", "Battle"],
  conquest: ["فتح", "Conquest"],
  kids: ["أطفال", "Kids"],
};

const typeWord = (type) => {
  const pair = TYPE_WORDS[type];
  return pair ? (isAr() ? pair[0] : pair[1]) : type;
};

const GLYPHS = { ayah: "❖", surah: "▤", hadith: "✽", dua: "◌", article: "✎", prophet: "☾", companion: "☉", scholar: "◇", story: "❧", battle: "☰", conquest: "⚑", kids: "★" };

// The web shows six per kind and a total, so one very common word cannot bury
// every other kind of answer.
const PER_TYPE = 6;

function backHeader(title, sub, extra = "") {
  return `<div class="reader-head">
    <button class="icon-btn" data-back aria-label="${t("back")}">${backIcon}</button>
    <div style="flex:1;min-width:0">
      ${sub ? `<p class="eyebrow" style="margin:0">${escape(sub)}</p>` : ""}
      <h1 style="font-size:var(--t-title);margin:0">${escape(title)}</h1>
    </div>
    ${extra}
  </div>`;
}

const snippet = (text, needle) => {
  const at = needle ? text.indexOf(needle) : -1;
  if (at < 0) return text.slice(0, 120);
  const start = Math.max(0, at - 40);
  return `${start > 0 ? "…" : ""}${text.slice(start, start + 140)}${text.length > start + 140 ? "…" : ""}`;
};

async function openVerse(nav, surah, ayah, text) {
  const tafsir = await load(`tafsir/${surah}.json`).catch(() => []);
  const entry = tafsir.find((item) => item.n === ayah);
  const body = entry ? (isAr() ? entry.ar : entry.en || entry.ar) : "";
  const panel = sheet(`
    <p class="eyebrow">${num(surah)} · ${t("ayah")} ${num(ayah)}</p>
    <p style="font-size:1.25rem;line-height:2.1;margin:0 0 var(--s4)">${escape(text)}</p>
    ${body ? `<p style="margin:0 0 var(--s3)">${escape(body)}</p>` : `<p class="meta">${isAr() ? "لا تفسير مسجَّل لهذه الآية." : "No tafsir recorded for this verse."}</p>`}
    <div class="hr"></div>
    <button class="btn ghost block" data-open-surah>${isAr() ? "افتح السورة كاملة" : "Open the whole surah"}</button>
    <button class="btn block" style="margin-top:var(--s2)" data-close>${t("close")}</button>`);
  panel.querySelector("[data-close]").addEventListener("click", closeSheet);
  panel.querySelector("[data-open-surah]").addEventListener("click", () => {
    closeSheet();
    nav.push("reader", { surah });
  });
}

async function openHadith(book, number) {
  // A book that fails to load is not a hadith that does not exist. The old `.catch(() => [])` made
  // the two identical, so a reader was told scripture was absent when the file had not arrived -
  // the same defect as a pack that held 8 percent of the corpus and called itself a pack.
  let list;
  try {
    list = await load(`hadith/${book}.json`);
  } catch (error) {
    console.error(`[search] could not load hadith/${book}.json:`, error);
    return toast(isAr() ? "تعذّر تحميل هذا الكتاب، وليست هذه إشارة إلى عدم وجود الحديث" : "This book could not be loaded - that is not the same as the hadith not existing");
  }
  const row = list.find((item) => item.n === number);
  if (!row) return toast(isAr() ? "لم يُعثر على الحديث" : "Hadith not found");
  const panel = sheet(`
    <p class="eyebrow">${num(number)}</p>
    <p style="font-size:1.1875rem;line-height:2.1;margin:0 0 var(--s3)">${escape(row.ar)}</p>
    ${!isAr() && row.en ? `<p class="translit">${escape(row.en)}</p>` : ""}
    <p class="meta">${escape(row.grade || "")}${row.narrator ? ` · ${escape(row.narrator)}` : ""}</p>
    <div class="hr"></div>
    <button class="btn block" data-close>${t("close")}</button>`);
  panel.querySelector("[data-close]").addEventListener("click", closeSheet);
}

function openText(title, text, note) {
  const panel = sheet(`
    <h2 style="margin:0 0 var(--s3)">${escape(title)}</h2>
    <p style="margin:0 0 var(--s3)">${escape(text)}</p>
    ${note ? `<p class="meta">${escape(note)}</p>` : ""}
    <div class="hr"></div>
    <button class="btn block" data-close>${t("close")}</button>`);
  panel.querySelector("[data-close]").addEventListener("click", closeSheet);
}

export async function searchScreen(nav) {
  const index = await load("search-index.json");
  // A hadith's key is its collection slug, which is Latin by design; the reader
  // needs the collection's own name, so it is looked up once per search screen.
  const books = await load("hadith-books.json");
  const bookName = new Map(books.map((book) => [book.slug, pick(book, "ar", "en")]));
  const node = el(`<section>
    ${backHeader(t("searchTitle"), t("searchIntro"))}
    <input class="search" id="q" type="search" placeholder="${t("searchPlaceholder")}" aria-label="${t("searchTitle")}" />
    <div class="chips" id="suggest"></div>
    <p class="meta" id="count"></p>
    <div id="results"></div>
  </section>`);

  const input = node.querySelector("#q");
  const countNode = node.querySelector("#count");
  const results = node.querySelector("#results");
  const suggest = node.querySelector("#suggest");

  const suggestions = isAr() ? ["الفاتحة", "الكهف", "موسى", "إبراهيم", "الرحمن"] : ["Al-Fatihah", "Al-Kahf", "Musa", "Ibrahim", "Ar-Rahman"];
  suggest.innerHTML = suggestions.map((word) => `<button class="chip" data-suggest="${escape(word)}">${escape(word)}</button>`).join("");

  let timer = 0;
  const run = (raw) => {
    const query = normalizeSearch(raw);
    if (query.length < 2) {
      countNode.textContent = raw.trim() ? t("searchTooShort") : "";
      results.innerHTML = "";
      return;
    }
    const byType = new Map();
    const total = { value: 0 };
    for (const [type, key, title, text] of index) {
      const titleHit = title && normalizeSearch(title).includes(query);
      if (!titleHit && !text.includes(query)) continue;
      total.value += 1;
      const bucket = byType.get(type) || [];
      if (bucket.length >= PER_TYPE) continue;
      bucket.push({ type, key, title, text, titleHit });
      byType.set(type, bucket);
    }
    countNode.textContent = total.value ? t("searchResults").replace("{n}", num(total.value)) : "";
    if (!total.value) {
      results.innerHTML = `<p class="empty">${escape(t("searchNoResults").replace("{q}", raw.trim()))}</p>`;
      return;
    }
    // A title that matches is a better answer than a body that mentions the word,
    // and a short text that contains it is better than a long one. Within each kind,
    // that is the order.
    for (const rows of byType.values()) rows.sort((a, b) => Number(b.titleHit) - Number(a.titleHit) || a.text.length - b.text.length);
    results.innerHTML = [...byType.entries()]
      .map(([type, rows]) => `<h2 class="eyebrow" style="margin-top:var(--s5)">${escape(typeWord(type))}</h2>
        <div class="list">${rows
          .map((row) => {
            const label =
              row.title ||
              (type === "hadith"
                ? `${bookName.get(row.key.split(":")[0]) || row.key.split(":")[0]} · ${row.key.split(":")[1]}`
                : type === "ayah"
                  ? row.key.replace(":", " · ")
                  : row.key);
            const meta = state.data.surahs?.find((item) => item.n === Number(row.key));
            const sub =
              type === "surah" && meta
                ? `${num(meta.count)} ${t("verses")} · ${escape(placeLabel(meta.place))}`
                : escape(snippet(row.text, query));
            return `<button class="list-row" data-type="${type}" data-key="${escape(row.key)}" data-title="${escape(row.title)}">
              <span class="num">${GLYPHS[type] || "•"}</span>
              <span class="grow"><span class="title" style="white-space:normal">${escape(label)}</span>
              <span class="sub" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${sub}</span></span>
              ${chev}
            </button>`;
          })
          .join("")}</div>`,
      )
      .join("");
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => run(input.value), 160);
  });
  suggest.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-suggest]");
    if (!chip) return;
    input.value = chip.dataset.suggest;
    run(input.value);
  });

  results.addEventListener("click", async (event) => {
    const row = event.target.closest("[data-type]");
    if (!row) return;
    const type = row.dataset.type;
    const key = row.dataset.key;
    if (type === "ayah") {
      const [surah, ayah] = key.split(":").map(Number);
      const list = await load(`quran/${surah}.json`);
      const record = list.find((item) => item.n === ayah);
      openVerse(nav, surah, ayah, record?.ar || "");
      return;
    }
    if (type === "hadith") {
      const [book, number] = key.split(":");
      openHadith(book, Number(number));
      return;
    }
    if (type === "dua") {
      const duas = await load("duas.json");
      const dua = duas.find((item) => item.id === key);
      if (dua) openText(dua.titleAr || dua.titleEn, dua.ar || dua.en, dua.sourceAr || dua.sourceEn);
      return;
    }
    if (type === "surah") return nav.push("reader", { surah: Number(key) });
    if (type === "article") return nav.push("article", { slug: key });
    if (type === "prophet") return nav.push("prophet", { slug: key });
    if (type === "battle" || type === "conquest") return nav.push("history-detail", { slug: key });
    openText(row.dataset.title || typeWord(type), snippet(row.text, normalizeSearch(input.value)), typeWord(type));
  });

  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  requestAnimationFrame(() => input.focus());
  return node;
}
