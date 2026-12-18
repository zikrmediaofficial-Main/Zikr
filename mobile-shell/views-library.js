// ZIKR app — listening, the library, and the screen about the reader themselves.

import { state, store, t, isAr, num, pick, load, surahName, el, escape, toast, sheet, closeSheet, chev, backIcon, uniqueReferences } from "./core.js";

// A list line cut mid-word reads as a bug; cut at a space instead.
function clip(text, limit) {
  const value = String(text || "");
  if (value.length <= limit) return value;
  const cut = value.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return `${space > limit * 0.6 ? cut.slice(0, space) : cut}…`;
}

function header(title, sub) {
  return `
    <div class="topbar">
      <div>
        ${sub ? `<p class="eyebrow">${escape(sub)}</p>` : ""}
        <h1>${escape(title)}</h1>
      </div>
      <img class="mark" src="assets/mark.svg" alt="" />
    </div>`;
}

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

// ----------------------------------------------------------------- listen

export async function listenScreen(nav) {
  const reciters = await load("reciters.json");
  const ALAFASY = "f00ef793-1e1f-4adc-b65e-5151d9dd64b3";
  const current = store.get("reciter", reciters.find((r) => r.id === ALAFASY)?.id || reciters[0]?.id);
  const node = el(`<section>${header(t("listen"), t("reciter"))}
    <div class="chips" id="reciters"></div>
    <div class="list" id="surahs"></div></section>`);

  const drawReciters = () => {
    node.querySelector("#reciters").innerHTML = reciters
      .slice(0, 40)
      .map(
        (reciter) =>
          `<button class="chip" data-reciter="${reciter.id}" aria-pressed="${reciter.id === current}">${escape(pick(reciter, "ar", "en"))}</button>`,
      )
      .join("");
  };
  drawReciters();

  node.querySelector("#surahs").innerHTML = state.data.surahs
    .map(
      (surah) => `<button class="list-row" data-listen="${surah.n}">
        <span class="num">${num(surah.n)}</span>
        <span class="grow"><span class="title">${escape(isAr() ? surah.ar : surah.tr || surah.en)}</span>
        <span class="sub">${num(surah.count)} ${t("verses")}</span></span>
        <span class="glyph-play">▶</span>
      </button>`,
    )
    .join("");

  node.querySelector("#reciters").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-reciter]");
    if (!chip) return;
    store.write({ reciter: chip.dataset.reciter });
    node.querySelectorAll("[data-reciter]").forEach((item) => item.setAttribute("aria-pressed", String(item === chip)));
  });
  node.querySelector("#surahs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-listen]");
    if (!button) return;
    nav.playSurah(Number(button.dataset.listen));
  });
  return node;
}

// ---------------------------------------------------------------- library

export async function libraryScreen(nav) {
  const meta = state.meta || { hadithBooks: 0, duas: 0, articles: 0 };
  const node = el(`<section>${header(t("library"), isAr() ? "محفوظة على الجهاز" : "Stored on the device")}
    <button class="search" data-go="search" style="text-align:start;color:var(--paper-mute)">${t("searchPlaceholder")}</button>
    <div class="list">
      <button class="list-row" data-go="tiyar"><span class="num">✧</span><span class="grow"><span class="title">${t("tiyar")}</span><span class="sub">${num(meta.tiyar || 0)} ${t("tiyarCards")} · ${t("tiyarSub")}</span></span>${chev}</button>
      <button class="list-row" data-go="mushaf"><span class="num">❖</span><span class="grow"><span class="title">${t("mushaf")}</span><span class="sub">${num(meta.mushafPages || 604)} ${t("mushafUnit")} · ${t("mushafSub")}</span></span>${chev}</button>
      <button class="list-row" data-go="duas"><span class="num">◌</span><span class="grow"><span class="title">${t("duas")}</span><span class="sub">${num(meta.duas)}</span></span>${chev}</button>
      <button class="list-row" data-go="hadith"><span class="num">✽</span><span class="grow"><span class="title">${t("hadith")}</span><span class="sub">${num(meta.hadith)} · ${num(meta.hadithBooks)} ${t("collections")}</span></span>${chev}</button>
      <button class="list-row" data-go="articles"><span class="num">✎</span><span class="grow"><span class="title">${t("articles")}</span><span class="sub">${num(meta.articles)}</span></span>${chev}</button>
      <button class="list-row" data-go="prophets"><span class="num">☾</span><span class="grow"><span class="title">${t("prophets")}</span><span class="sub">${num(meta.prophets || 0)}</span></span>${chev}</button>
      <button class="list-row" data-go="kids"><span class="num">★</span><span class="grow"><span class="title">${t("kids")}</span><span class="sub">${num(13)} ${t("kidsGames")} · ${t("kidsOnePlayable")}</span></span>${chev}</button>
      <button class="list-row" data-go="battles"><span class="num">☰</span><span class="grow"><span class="title">${t("history")}</span><span class="sub">${num(meta.battles || 0)} ${t("battleUnit")} · ${num(meta.conquests || 0)} ${t("conquestUnit")}</span></span>${chev}</button>
    </div>
    <p class="meta" style="margin-top:var(--s5)">${t("offlineNote")}</p>
  </section>`);
  node.querySelectorAll("[data-go]").forEach((button) =>
    button.addEventListener("click", () => nav.push(button.dataset.go)),
  );
  return node;
}

export async function duasScreen(nav) {
  const duas = await load("duas.json");
  const node = el(`<section>${backHeader(t("duas"), t("library"))}<div class="list" id="rows"></div></section>`);
  node.querySelector("#rows").innerHTML = duas
    .map(
      (dua) => `<button class="list-row" data-dua="${dua.id}">
        <span class="num">◌</span>
        <span class="grow"><span class="title">${escape(pick(dua, "titleAr", "titleEn"))}</span>
        <span class="sub">${escape(pick(dua, "occasionAr", "occasionEn")).slice(0, 60)}</span></span>
        ${chev}
      </button>`,
    )
    .join("");
  node.querySelector("#rows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-dua]");
    if (!button) return;
    const dua = duas.find((item) => item.id === button.dataset.dua);
    sheet(`<h2 style="margin:0 0 var(--s3)">${escape(pick(dua, "titleAr", "titleEn"))}</h2>
      <p style="font-size:1.25rem;line-height:2.1;margin:0 0 var(--s4)">${escape(pick(dua, "ar", "en"))}</p>
      <p class="meta">${escape(pick(dua, "sourceAr", "sourceEn"))}</p>
      <div class="hr"></div>
      <button class="btn block" data-close>${t("close")}</button>`).querySelector("[data-close]").addEventListener("click", closeSheet);
  });
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

export async function hadithScreen(nav) {
  const books = await load("hadith-books.json");
  const node = el(`<section>${backHeader(t("hadith"), t("collections"))}<div class="list" id="rows"></div></section>`);
  node.querySelector("#rows").innerHTML = books
    .map(
      (book) => `<button class="list-row" data-book="${book.slug}">
        <span class="num">✽</span>
        <span class="grow"><span class="title">${escape(pick(book, "ar", "en"))}</span><span class="sub">${num(book.count)}</span></span>
        ${chev}
      </button>`,
    )
    .join("");
  node.querySelector("#rows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-book]");
    if (button) nav.push("hadith-book", { slug: button.dataset.book });
  });
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

export async function hadithBookScreen(nav, params) {
  const books = await load("hadith-books.json");
  const book = books.find((item) => item.slug === params.slug);
  const list = await load(`hadith/${params.slug}.json`);
  const node = el(`<section>${backHeader(pick(book, "ar", "en"), t("hadith"))}<div class="list" id="rows"></div></section>`);
  node.querySelector("#rows").innerHTML = list
    .slice(0, 400)
    .map(
      (hadith) => `<button class="list-row" data-hadith="${hadith.n}">
        <span class="num">${num(hadith.n)}</span>
        <span class="grow"><span class="title" style="white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${escape(hadith.ar).slice(0, 120)}</span>
        <span class="sub">${escape(hadith.grade).slice(0, 48)}</span></span>
        ${chev}
      </button>`,
    )
    .join("");
  node.querySelector("#rows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-hadith]");
    if (!button) return;
    const hadith = list.find((item) => item.n === Number(button.dataset.hadith));
    sheet(`<p class="eyebrow">${num(hadith.n)} · ${escape(pick(book, "ar", "en"))}</p>
      <p style="font-size:1.1875rem;line-height:2.1;margin:0 0 var(--s3)">${escape(hadith.ar)}</p>
      ${!isAr() && hadith.en ? `<p class="translit">${escape(hadith.en)}</p>` : ""}
      <p class="meta">${escape(hadith.grade)}${hadith.narrator ? ` · ${escape(hadith.narrator)}` : ""}</p>
      <div class="hr"></div>
      <button class="btn block" data-close>${t("close")}</button>`)
      .querySelector("[data-close]").addEventListener("click", closeSheet);
  });
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

export async function articlesScreen(nav) {
  const articles = await load("articles.json");
  const node = el(`<section>${backHeader(t("articles"), t("library"))}<div class="list" id="rows"></div></section>`);
  node.querySelector("#rows").innerHTML = articles
    .map(
      (article) => `<button class="list-row" data-article="${article.slug}">
        <span class="num">✎</span>
        <span class="grow"><span class="title" style="white-space:normal">${escape(article.title)}</span>
        <span class="sub">${escape(article.summary).slice(0, 70)}</span></span>
        ${chev}
      </button>`,
    )
    .join("");
  node.querySelector("#rows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-article]");
    if (button) nav.push("article", { slug: button.dataset.article });
  });
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

export async function articleScreen(nav, params) {
  const articles = await load("articles.json");
  const article = articles.find((item) => item.slug === params.slug);
  const node = el(`<section>${backHeader(article.title, t("articles"))}
    <p class="lead" style="margin-bottom:var(--s4)">${escape(article.summary)}</p>
    <div style="line-height:2.05;white-space:pre-wrap">${escape(article.content)}</div></section>`);
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

export async function prophetsScreen(nav) {
  const prophets = await load("library/prophets.json");
  const node = el(`<section>${backHeader(t("prophets"), t("library"))}<div class="list" id="rows"></div></section>`);
  node.querySelector("#rows").innerHTML = prophets
    .map(
      (prophet) => `<button class="list-row" data-prophet="${escape(prophet.slug)}">
        <span class="num">${num(prophet.order)}</span>
        <span class="grow"><span class="title">${escape(pick(prophet, "ar", "en"))}</span>
        <span class="sub">${escape(clip(pick(prophet, "bioAr", "bioEn"), 70))}</span></span>
        ${chev}
      </button>`,
    )
    .join("");
  node.querySelector("#rows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-prophet]");
    if (button) nav.push("prophet", { slug: button.dataset.prophet });
  });
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

// The web's own labels for a section's kind, from
// src/features/prophets/section-type-labels.json. A type the corpus adds without a
// label here shows no chip rather than the raw key.
const SECTION_TYPE_LABELS = {
  story: ["القصة", "Story"],
  stories: ["القصة", "Story"],
  miracles: ["المعجزة", "Miracle"],
  biography: ["السيرة", "Life"],
  miracle: ["المعجزة", "Miracle"],
  lesson: ["الدروس والعبر", "Lessons"],
  teachings: ["الدروس والعبر", "Lessons"],
  context: ["السياق", "Context"],
  legacy: ["ملاحظات ومراجع", "Notes and references"],
  death: ["الوفاة", "Death"],
  virtues: ["الفضائل والمناقب", "Virtues"],
  weak_reports: ["روايات ضعيفة", "Weak reports"],
  contested: ["موضع خلاف", "Contested point"],
};

const sectionLabel = (type) => {
  const pair = SECTION_TYPE_LABELS[type];
  return pair ? (isAr() ? pair[0] : pair[1]) : "";
};

// The prophet page. On the web this is the record's profile, its places, every
// published section in order, then the references and the narrative notes the
// corpus carries. The app's version of the prophets screen used to be a sheet with
// a name and a summary that was empty in the pack; this is the page the record
// actually has.
export async function prophetScreen(nav, params) {
  const prophets = await load("library/prophets.json");
  const prophet = prophets.find((item) => item.slug === params.slug);
  if (!prophet) return el(`<section>${backHeader(t("prophets"), t("library"))}<p class="empty">${t("noResults")}</p></section>`);

  const sections = (await load("library/prophet-sections.json"))[prophet.id] || [];
  // The web shows a place only in the language it has: an English page whose record
  // has no English place prints nothing rather than an Arabic place under an English
  // label. Same rule here.
  const places = [
    [t("birthPlace"), isAr() ? prophet.birthAr : prophet.birthEn],
    [t("deathPlace"), isAr() ? prophet.deathAr : prophet.deathEn],
  ].filter(([, value]) => Boolean(value));

  const metadata = prophet.metadata || {};
  const references = uniqueReferences(metadata.references).filter((item) => item && (item.title_ar || item.title_en));
  const narrative = metadata.narrative || null;

  const node = el(`<section>
    ${backHeader(pick(prophet, "ar", "en"), t("prophets"), `<span class="medallion">${num(prophet.order)}</span>`)}
    ${places.length
      ? `<div class="card plain">${places
          .map(([label, value]) => `<div class="prayer"><span class="name">${escape(label)}</span><span class="time" style="direction:inherit">${escape(value)}</span></div>`)
          .join("")}</div>`
      : ""}
    ${pick(prophet, "bioAr", "bioEn")
      ? `<div class="card"><p class="eyebrow">${t("profile")}</p><p class="lead" style="margin:0">${escape(pick(prophet, "bioAr", "bioEn"))}</p></div>`
      : ""}

    <h2 class="eyebrow" style="margin-top:var(--s6)">${t("storySections")}</h2>
    <div id="sections"></div>
    <div id="extra"></div>
  </section>`);

  node.querySelector("#sections").innerHTML = sections.length
    ? sections
        .map(
          (section, index) => `<article class="card">
            <div class="row" style="gap:var(--s2);align-items:flex-start">
              <span class="medallion">${num(index + 1)}</span>
              <div class="grow">
                <h3 style="margin:0">${escape(pick(section, "titleAr", "titleEn"))}</h3>
                ${sectionLabel(section.type) ? `<p class="meta">${escape(sectionLabel(section.type))}</p>` : ""}
              </div>
            </div>
            <p style="margin:var(--s3) 0 0;white-space:pre-wrap">${escape(pick(section, "contentAr", "contentEn"))}</p>
          </article>`,
        )
        .join("")
    : `<p class="empty">${t("noSections")}</p>`;

  // What the web prints under the story: the works the record rests on, then what
  // the corpus is careful about (disputed points, reports quoted as they stand,
  // what came from the Isra'iliyyat, what was not recorded).
  const blocks = [];
  if (references.length)
    blocks.push(`<div class="card plain"><h3>${t("references")}</h3>${references
      .map(
        (item) =>
          `<p class="lead" style="margin-top:var(--s3)">${escape(pick(item, "title_ar", "title_en"))}<span class="meta" style="display:block">${escape(
            [pick(item, "locator_ar", "locator_en"), pick(item, "note_ar", "note_en")].filter(Boolean).join(" — "),
          )}</span></p>`,
      )
      .join("")}</div>`);
  if (narrative) {
    if (narrative.covers) blocks.push(`<div class="card plain"><p class="meta">${escape(narrative.covers)}</p></div>`);
    const listBlock = (title, items, line) => {
      if (!Array.isArray(items) || !items.length) return "";
      return `<div class="card plain"><h3>${title}</h3>${items
        .map((item) => `<p class="lead" style="margin-top:var(--s3)">${line(item)}</p>`)
        .join("")}</div>`;
    };
    blocks.push(
      listBlock(
        t("contested"),
        narrative.contested,
        (item) =>
          `<strong>${escape(item.claim || "")}</strong> ${escape(item.positions || "")}${
            item.resolution ? `<span class="meta" style="display:block">${escape(item.resolution)}</span>` : ""
          }`,
      ),
      listBlock(
        t("weakReports"),
        narrative.weakReports,
        (item) =>
          `${escape(item.report || "")}<span class="meta" style="display:block">${escape([item.grading, item.source].filter(Boolean).join(" — "))}</span>`,
      ),
      listBlock(
        t("israiliyyat"),
        narrative.israiliyyat,
        (item) =>
          `${escape(item.report || "")}<span class="meta" style="display:block">${escape([item.grading, item.source].filter(Boolean).join(" — "))}</span>`,
      ),
      listBlock(t("notRecorded"), narrative.notRecorded, (item) => `• ${escape(item)}`),
    );
  }
  node.querySelector("#extra").innerHTML = blocks.join("");
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

// -------------------------------------------------------------------- you

export async function youScreen(nav) {
  const meta = state.meta || {};
  const sizeMb = meta.totalBytes ? (meta.totalBytes / 1024 / 1024).toFixed(1) : null;
  const size = sizeMb ? (isAr() ? `${num(sizeMb.replace(".", "٫"))} ميجابايت` : `${sizeMb} MB`) : "—";
  const node = el(`<section>${header(t("you"), t("settings"))}
    <div class="card">
      <p class="eyebrow">${t("language")}</p>
      <div class="lang-switch" id="lang">
        <button data-lang="ar" aria-pressed="${isAr()}">${t("arabic")}</button>
        <button data-lang="en" aria-pressed="${!isAr()}">${t("english")}</button>
      </div>
    </div>

    <button class="card" data-saved style="width:100%;text-align:start">
      <div class="row between">
        <div><p class="eyebrow" style="margin:0">${t("saved")}</p><p class="lead" style="margin:0">${store.get("bookmarks", []).length ? `${num(store.get("bookmarks", []).length)} ${isAr() ? "محفوظ" : "saved"}` : (isAr() ? "لا شيء بعد" : "nothing yet")}</p></div>
        ${chev}
      </div>
    </button>

    <button class="card" data-downloads style="width:100%;text-align:start">
      <div class="row between">
        <div><p class="eyebrow" style="margin:0">${isAr() ? "الاستماع على الجهاز" : "Audio on this device"}</p><p class="lead" style="margin:0">${isAr() ? "ما نزّلته ومساحته" : "what you downloaded, and its size"}</p></div>
        ${chev}
      </div>
    </button>

    <button class="card" data-times style="width:100%;text-align:start">
      <div class="row between">
        <div><p class="eyebrow" style="margin:0">${t("prayerCity")}</p><p class="lead" style="margin:0">${escape(isAr() ? store.get("place", { cityAr: "القاهرة" }).cityAr : store.get("place", { cityEn: "Cairo" }).cityEn)}</p></div>
        ${chev}
      </div>
    </button>

    <div class="card plain">
      <p class="eyebrow">${t("offlinePack")}</p>
      <div class="prayer"><span class="name">${t("surahs")}</span><span class="time">${num(meta.surahs || 0)}</span></div>
      <div class="prayer"><span class="name">${t("verses")}</span><span class="time">${num(meta.ayahs || 0)}</span></div>
      <div class="prayer"><span class="name">${t("hadith")}</span><span class="time">${num(meta.hadith || 0)}</span></div>
      <div class="prayer"><span class="name">${t("duas")}</span><span class="time">${num(meta.duas || 0)}</span></div>
      <div class="prayer"><span class="name">${isAr() ? "الحجم" : "Size"}</span><span class="time">${size}</span></div>
      <p class="meta" style="margin-top:var(--s3)">${t("offlineNote")}</p>
    </div>

    <div class="card plain">
      <p class="eyebrow">${t("about")}</p>
      <p class="lead">${t("aboutBody")}</p>
      <p class="meta" style="margin-top:var(--s2)">${num("1.1.23")} · ${escape(meta.version || "")}</p>
    </div>
  </section>`);

  node.querySelector("#lang").addEventListener("click", (event) => {
    const button = event.target.closest("[data-lang]");
    if (!button) return;
    store.write({ lang: button.dataset.lang });
    state.lang = button.dataset.lang;
    document.documentElement.lang = state.lang;
    document.documentElement.dir = isAr() ? "rtl" : "ltr";
    nav.rerender();
  });
  node.querySelector("[data-saved]").addEventListener("click", () => nav.push("saved"));
  node.querySelector("[data-downloads]").addEventListener("click", () => nav.push("downloads"));
  node.querySelector("[data-times]").addEventListener("click", () => nav.push("times"));
  return node;
}
