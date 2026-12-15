// ZIKR app — the mushaf, read page by page.
//
// The web's mushaf reader is a page, not a surah: the 604 pages of the Madinah
// mushaf, each with its own ayahs, juz and surah bands. The app already had a
// surah reader; this is the other half, and it is what a reader means by "the
// mushaf".
//
// The printed lines come from content/quran-page-lines.json, the same file the web
// builds from Quran Foundation's line numbers. A phone is narrower than the printed
// page, so the rows are fitted to the width rather than wrapped: a wrapped row is no
// longer the line the mushaf printed. When the fitted size would be too small to
// read, the same page is offered as flowing text instead, which is also what the web
// does below 600px.

import { state, store, t, isAr, num, pick, load, el, escape, toast, sheet, closeSheet, chev, backIcon } from "./core.js";

const TOTAL_FALLBACK = 604;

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

const englishName = (slug, fallback) =>
  slug ? slug.split("-").map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part)).join(" ") : fallback;

const surahLabel = (index, id, page) => {
  const row = index.surahs.find((item) => item.id === id);
  const name = page.surahs.find((item) => item.id === id)?.name || row?.name || "";
  return isAr() ? `سورة ${name}` : englishName(row?.slug, name);
};

/**
 * The page as printed: surah bands, the basmala, then words grouped by the printed
 * line lengths, with each ayah's number at its end. Ported from the web's
 * buildLeafRows (src/features/quran/components/mushaf-reader.tsx) so both products
 * put the same words on the same line.
 */
function buildRows(page, lines, index) {
  const rows = [];
  let items = [];
  let rowIndex = 0;
  let used = 0;
  let previousSurah = 0;
  const closeRow = () => {
    if (items.length) rows.push({ kind: "words", items });
    items = [];
    used = 0;
  };
  for (const ayah of page.ayahs) {
    if (ayah.s !== previousSurah) {
      closeRow();
      rows.push({ kind: "band", label: surahLabel(index, ayah.s, page) });
      if (ayah.b === 1) rows.push({ kind: "basmala" });
      previousSurah = ayah.s;
    }
    for (const word of String(ayah.t).split(/\s+/).filter(Boolean)) {
      items.push({ text: word, s: ayah.s, a: ayah.a, ayahText: ayah.t });
      used += 1;
      if (used >= (lines[rowIndex] ?? lines[lines.length - 1] ?? 10)) {
        rowIndex += 1;
        closeRow();
      }
    }
    // An ayah's number belongs on the line its last word ended on. If the words
    // filled the printed line exactly, the web's row builder starts a new row for
    // the number alone, which reads as a broken page; attach it back instead.
    const marker = { number: ayah.a, s: ayah.s, a: ayah.a, ayahText: ayah.t };
    const lastRow = rows[rows.length - 1];
    if (items.length === 0 && lastRow && lastRow.kind === "words") lastRow.items.push(marker);
    else items.push(marker);
  }
  closeRow();
  return rows;
}

// The ayah sheet: the verse, its tafsir from the pack, and the way into the surah.
async function openAyah(nav, surah, ayah, text) {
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

/** Shrink the page until every printed row fits the width, and say what size that is. */
function fitPage(node) {
  const lines = [...node.querySelectorAll(".m-line[data-fit]")];
  const frame = node.querySelector(".m-lines");
  if (!lines.length || !frame) return;
  let size = 1.05;
  const min = 0.42;
  frame.style.fontSize = `${size}rem`;
  let guard = 0;
  const overflows = () => lines.some((line) => line.scrollWidth > line.clientWidth + 1);
  while (overflows() && size > min && guard < 40) {
    size = Math.max(min, size - 0.03);
    frame.style.fontSize = `${size}rem`;
    guard += 1;
  }
  const fitted = !overflows();
  frame.dataset.fitted = fitted ? "yes" : "no";
  const note = node.querySelector("[data-fit-note]");
  if (note) {
    const px = Math.round(size * 16);
    note.textContent = fitted
      ? isAr()
        ? `حُمّلت الصفحة على عرض الشاشة بحجم ${num(px)} بكسل للحرف`
        : `Page fitted to the screen at ${px}px`
      : isAr()
        ? "الصفحة أوسع من الشاشة؛ اقرأها نصًا متدفقًا"
        : "The page is wider than the screen; read it as flowing text";
  }
}

export async function mushafScreen(nav, params) {
  const index = await load("mushaf/index.json");
  const total = index.total || TOTAL_FALLBACK;
  let pageNumber = Number(params.page || store.get("mushafPage", 1));
  if (!Number.isFinite(pageNumber) || pageNumber < 1) pageNumber = 1;
  if (pageNumber > total) pageNumber = total;

  let mode = store.get("mushafMode", "page"); // page | flow
  let page = await load(`mushaf/${pageNumber}.json`);
  const meta = state.data.surahs || [];

  const node = el(`<section>
    <div id="mushaf-head"></div>
    <div id="mushaf-body"></div>
    <div class="row between" style="margin-top:var(--s4);gap:var(--s2)">
      <button class="btn ghost" data-prev>${isAr() ? "السابقة" : "Previous"}</button>
      <button class="btn ghost" data-jump>${isAr() ? "انتقل إلى صفحة" : "Go to page"}</button>
      <button class="btn ghost" data-next>${isAr() ? "التالية" : "Next"}</button>
    </div>
    <p class="meta" style="margin-top:var(--s3)" data-fit-note></p>
  </section>`);

  const head = node.querySelector("#mushaf-head");
  const body = node.querySelector("#mushaf-body");

  const draw = () => {
    store.write({ mushafPage: pageNumber, mushafMode: mode });
    const label = page.surahs.map((row) => surahLabel(index, row.id, page)).join(isAr() ? " · " : " · ");
    head.innerHTML = backHeader(
      isAr() ? "المصحف الشريف" : "The Mushaf",
      `${label} · ${isAr() ? "جزء" : "Juz"} ${num(page.juz ?? 0)} · ${isAr() ? "صفحة" : "Page"} ${num(page.page)} / ${num(total)}`,
      `<button class="icon-btn" data-mode aria-pressed="${mode === "flow"}" aria-label="${isAr() ? "تبديل طريقة العرض" : "Switch layout"}">${mode === "flow" ? "≡" : "▤"}</button>`,
    );
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    head.querySelector("[data-mode]").addEventListener("click", () => {
      mode = mode === "page" ? "flow" : "page";
      draw();
    });

    if (mode === "flow") {
      // The surah bands travel with the text in flowing mode too: a page can hold
      // three surahs, and without the bands the reader cannot see where one ends.
      let previousSurah = 0;
      body.innerHTML = `<div class="card paper mushaf-flow">${page.ayahs
        .map((ayah) => {
          const band =
            ayah.s !== previousSurah
              ? `<span class="m-flow-band">${escape(surahLabel(index, ayah.s, page))}</span>${
                  ayah.b === 1 ? `<span class="m-flow-basmala">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</span>` : ""
                }`
              : "";
          previousSurah = ayah.s;
          return `${band}<span class="m-flow-ayah" data-ayah="${ayah.a}" data-surah="${ayah.s}" data-text="${escape(ayah.t)}">${escape(ayah.t)}<span class="m-flow-num">${num(ayah.a)}</span></span> `;
        })
        .join("")}</div>`;
    } else {
      const rows = buildRows(page, page.lines || [], index);
      body.innerHTML = `<div class="mushaf-leaf"><div class="mushaf-frame">
        <div class="m-lines">${rows
          .map((row) => {
            if (row.kind === "band") return `<div class="m-line m-band-row"><span class="m-band">${escape(row.label)}</span></div>`;
            if (row.kind === "basmala") return `<div class="m-line m-basmala-row"><span class="m-basmala">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</span></div>`;
            return `<div class="m-line" data-fit>${row.items
              .map((item) =>
                item.number
                  ? `<button class="m-num" data-ayah="${item.a}" data-surah="${item.s}" data-text="${escape(item.ayahText)}">${num(item.number)}</button>`
                  : `<span class="m-word" data-ayah="${item.a}" data-surah="${item.s}" data-text="${escape(item.ayahText)}">${escape(item.text)}</span>`,
              )
              .join("")}</div>`;
          })
          .join("")}</div>
        <div class="m-foot"><span>${num(page.page)}</span><span class="m-mark">ذِكرٌ</span><span>${num(total)}</span></div>
      </div></div>`;
      requestAnimationFrame(() => fitPage(node));
    }

    body.querySelectorAll("[data-ayah]").forEach((target) =>
      target.addEventListener("click", () => openAyah(nav, Number(target.dataset.surah), Number(target.dataset.ayah), target.dataset.text)),
    );
    node.querySelector("[data-prev]").disabled = pageNumber <= 1;
    node.querySelector("[data-next]").disabled = pageNumber >= total;
  };

  const go = async (next) => {
    const target = Math.min(total, Math.max(1, next));
    if (target === pageNumber) return;
    pageNumber = target;
    page = await load(`mushaf/${pageNumber}.json`);
    draw();
    window.scrollTo(0, 0);
  };

  node.querySelector("[data-prev]").addEventListener("click", () => go(pageNumber - 1));
  node.querySelector("[data-next]").addEventListener("click", () => go(pageNumber + 1));
  node.querySelector("[data-jump]").addEventListener("click", () => {
    const panel = sheet(`<h2 style="margin:0 0 var(--s3)">${isAr() ? "انتقل إلى صفحة" : "Go to a page"}</h2>
      <p class="meta">${isAr() ? `من ١ إلى ${num(total)}` : `1 to ${total}`}</p>
      <input class="search" data-page-input inputmode="numeric" value="${pageNumber}" aria-label="${isAr() ? "رقم الصفحة" : "Page number"}" />
      <button class="btn block" data-go>${isAr() ? "افتح" : "Open"}</button>`);
    const input = panel.querySelector("[data-page-input]");
    input.focus();
    input.select();
    panel.querySelector("[data-go]").addEventListener("click", async () => {
      const value = Number(input.value);
      closeSheet();
      if (Number.isFinite(value) && value >= 1 && value <= total) await go(value);
      else toast(isAr() ? "رقم غير صالح" : "Not a page number");
    });
  });

  draw();
  return node;
}
