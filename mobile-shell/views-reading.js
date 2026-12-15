// ZIKR app — screens for the day and for reading.

import {
  state, store, t, isAr, num, pick, load, surahName, prayerTimes, nextPrayer,
  clock, countdown, el, escape, toast, sheet, closeSheet, chev, backIcon, placeLabel,
} from "./core.js";

const CAIRO = { lat: 30.0444, lng: 31.2357, cityAr: "القاهرة", cityEn: "Cairo" };

const DAY_VERSES = [
  [2, 152], [13, 28], [94, 5], [3, 139], [65, 3], [39, 53], [2, 186], [40, 60],
  [7, 55], [17, 82], [57, 4], [33, 41],
];

export function place() {
  return store.get("place", CAIRO);
}

function todayVerseIndex() {
  const start = new Date(new Date().getFullYear(), 0, 0);
  const day = Math.floor((Date.now() - start) / 86400000);
  return day % DAY_VERSES.length;
}

async function verseOfDay() {
  const [surah, ayah] = DAY_VERSES[todayVerseIndex()];
  const list = await load(`quran/${surah}.json`);
  const record = list.find((item) => item.n === ayah) || list[0];
  const meta = state.data.surahs.find((item) => item.n === surah);
  return { surah, meta, record };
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

// ------------------------------------------------------------------ today

export async function todayScreen(nav) {
  const node = el(`<section>${header(t("appName"), new Date().toLocaleDateString(isAr() ? "ar-EG" : "en-GB", { weekday: "long", day: "numeric", month: "long" }))}<div id="today-body"></div></section>`);
  const body = node.querySelector("#today-body");
  body.innerHTML = `<p class="meta">${t("loading")}</p>`;

  const spot = place();
  const times = prayerTimes(new Date(), spot.lat, spot.lng, store.get("method", "egypt"));
  const next = nextPrayer(times);
  const verse = await verseOfDay();
  const duas = await load("duas.json");
  const dhikr = duas[new Date().getDate() % duas.length];
  const lastRead = store.get("lastRead", null);
  const saved = store.get("bookmarks", []);
  const count = store.get("dhikrCount", { day: "", value: 0 });
  const todayKey = new Date().toDateString();
  const dhikrCount = count.day === todayKey ? count.value : 0;

  body.innerHTML = `
    <div class="card gold">
      <p class="eyebrow">${t("nextPrayer")}</p>
      <div class="row between">
        <h2 class="display" style="margin:0">${t(`prayers.${next.key}`)}</h2>
        <span class="lead" style="color:var(--gold)">${clock(next.at)}</span>
      </div>
      <p class="meta">${t("remaining")} ${countdown(next.at)} · ${escape(isAr() ? spot.cityAr : spot.cityEn)}</p>
    </div>

    <div class="card" data-open-prayers>
      <div class="row between">
        <p class="eyebrow" style="margin:0">${t("times")}</p>
        <span class="meta">${isAr() ? "كل المواقيت" : "All times"}</span>
      </div>
      ${times
        .map(
          (item) => `<div class="prayer ${item.key === next.key ? "next" : ""}">
            <span class="name">${t(`prayers.${item.key}`)}</span>
            <span class="time">${clock(item.at)}</span>
          </div>`,
        )
        .join("")}
    </div>

    ${
      lastRead
        ? `<button class="card" data-continue style="text-align:start;width:100%">
            <p class="eyebrow">${t("continueReading")}</p>
            <div class="row between">
              <h3 style="margin:0">${escape(lastRead.title)}</h3>
              ${chev}
            </div>
            <p class="meta">${t("ayah")} ${num(lastRead.ayah)}</p>
          </button>`
        : `<div class="card">
            <p class="eyebrow">${t("openSurah")}</p>
            <p class="lead">${isAr() ? "ابدأ من الفاتحة، أو اختر سورة من التبويب." : "Start with Al-Faatiha, or pick a surah from the Read tab."}</p>
          </div>`
    }

    <button class="card" data-kids style="width:100%;text-align:start">
      <div class="row between">
        <div>
          <p class="eyebrow" style="margin:0">${t("kids")}</p>
          <p class="lead" style="margin:0">${isAr() ? "ثلاث ألعاب تعمل الآن" : "Three games play today"}</p>
        </div>
        ${chev}
      </div>
    </button>

    <div class="card">
      <p class="eyebrow">${t("todaysVerse")}</p>
      <p style="font-size:1.25rem;line-height:2.1;margin:0 0 var(--s3)">${escape(verse.record.ar)}</p>
      <p class="meta">${escape(surahName(verse.meta))} · ${t("ayah")} ${num(verse.record.n)}</p>
      <div class="row" style="margin-top:var(--s4)">
        <button class="btn ghost" data-read-verse="${verse.surah}:${verse.record.n}">${t("openSurah")}</button>
      </div>
    </div>

    <div class="card">
      <p class="eyebrow">${t("dhikrToday")}</p>
      <p class="lead" style="margin-bottom:var(--s3)">${escape(pick(dhikr, "ar", "en"))}</p>
      <p class="meta">${escape(pick(dhikr, "sourceAr", "sourceEn"))}</p>
      <div class="counter">
        <button class="ring" data-dhikr aria-label="${t("dhikrHint")}">
          <span class="value" id="dhikr-value">${num(dhikrCount)}</span>
        </button>
        <p class="meta">${t("dhikrHint")}</p>
      </div>
      <button class="btn ghost block" data-dhikr-reset>${t("reset")}</button>
    </div>

    <button class="card plain" data-open-saved style="width:100%;text-align:start">
      <div class="row between">
        <div>
          <p class="eyebrow" style="margin:0">${t("saved")}</p>
          <p class="lead" style="margin:0">${saved.length ? `${num(saved.length)} ${isAr() ? "محفوظ" : "saved"}` : (isAr() ? "لا شيء بعد" : "nothing yet")}</p>
        </div>
        ${chev}
      </div>
    </button>`;

  body.querySelector("[data-open-prayers]").addEventListener("click", () => nav.push("times"));
  body.querySelector("[data-open-saved]").addEventListener("click", () => nav.push("saved"));
  body.querySelector("[data-kids]").addEventListener("click", () => nav.push("kids"));
  const cont = body.querySelector("[data-continue]");
  if (cont) cont.addEventListener("click", () => nav.push("reader", { surah: lastRead.surah, ayah: lastRead.ayah }));
  body.querySelector("[data-read-verse]").addEventListener("click", (event) => {
    const [surah, ayah] = event.currentTarget.dataset.readVerse.split(":").map(Number);
    nav.push("reader", { surah, ayah });
  });
  const ring = body.querySelector("[data-dhikr]");
  ring.addEventListener("click", () => {
    const value = Number(ring.querySelector(".value").textContent.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))) + 1;
    ring.querySelector(".value").textContent = num(value);
    store.write({ dhikrCount: { day: todayKey, value } });
    if (navigator.vibrate) navigator.vibrate(8);
  });
  body.querySelector("[data-dhikr-reset]").addEventListener("click", () => {
    ring.querySelector(".value").textContent = num(0);
    store.write({ dhikrCount: { day: todayKey, value: 0 } });
  });

  return node;
}

// ------------------------------------------------------------- surah list

export async function readScreen(nav) {
  const node = el(`<section>${header(t("read"), t("surahs"))}
    <button class="card" data-mushaf style="width:100%;text-align:start">
      <div class="row between">
        <div>
          <p class="eyebrow" style="margin:0">${t("mushaf")}</p>
          <p class="lead" style="margin:0">${isAr() ? `صفحة ${num(store.get("mushafPage", 1))} من ${num(604)}` : `Page ${num(store.get("mushafPage", 1))} of ${num(604)}`}</p>
        </div>
        ${chev}
      </div>
    </button>
    <input class="search" id="surah-search" placeholder="${t("searchSurah")}" />
    <div class="list" id="surah-list"></div></section>`);
  node.querySelector("[data-mushaf]").addEventListener("click", () => nav.push("mushaf"));
  const list = node.querySelector("#surah-list");
  const lastRead = store.get("lastRead", null);

  const draw = (query = "") => {
    const needle = query.trim().toLowerCase();
    const rows = state.data.surahs.filter((surah) => {
      if (!needle) return true;
      return `${surah.ar} ${surah.en} ${surah.tr} ${surah.n}`.toLowerCase().includes(needle);
    });
    list.innerHTML =
      rows
        .map(
          (surah) => `<button class="list-row" data-surah="${surah.n}">
            <span class="num">${num(surah.n)}</span>
            <span class="grow">
              <span class="title">${escape(isAr() ? surah.ar : surah.tr || surah.en)}</span>
              <span class="sub">${num(surah.count)} ${t("verses")} · ${escape(placeLabel(surah.place))}</span>
            </span>
            ${lastRead && lastRead.surah === surah.n ? `<span class="meta">${num(lastRead.ayah)}</span>` : `${chev}`}
          </button>`,
        )
        .join("") || `<p class="empty">${t("noResults")}</p>`;
  };
  draw();
  node.querySelector("#surah-search").addEventListener("input", (event) => draw(event.target.value));
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-surah]");
    if (!button) return;
    nav.push("reader", { surah: Number(button.dataset.surah) });
  });
  return node;
}

// ----------------------------------------------------------------- reader

export async function readerScreen(nav, params) {
  const surah = Number(params.surah);
  const meta = state.data.surahs.find((item) => item.n === surah);
  const ayahs = await load(`quran/${surah}.json`);
  const bookmarks = store.get("bookmarks", []);

  const node = el(`<section>
    <div class="reader-head">
      <button class="icon-btn" data-back aria-label="${t("back")}">${backIcon}</button>
      <div style="flex:1;min-width:0">
        <p class="eyebrow" style="margin:0">${num(surah)} · ${num(meta.count)} ${t("verses")}</p>
        <h1 style="font-size:var(--t-title);margin:0">${escape(surahName(meta))}</h1>
      </div>
      <button class="icon-btn" data-tafsir aria-label="${t("tafsir")}">${isAr() ? "ت" : "T"}</button>
    </div>
    <div id="ayahs"></div>
  </section>`);

  const container = node.querySelector("#ayahs");
  container.innerHTML = ayahs
    .map((ayah) => {
      const key = `${surah}:${ayah.n}`;
      const isSaved = bookmarks.some((item) => item.key === key);
      return `<article class="ayah" id="ayah-${ayah.n}" data-ayah="${ayah.n}">
        <p class="text">${escape(ayah.ar)}</p>
        ${!isAr() && ayah.en ? `<p class="translit">${escape(ayah.en)}</p>` : ""}
        <div class="ayah-foot">
          <span class="medallion">${num(ayah.n)}</span>
          <div class="ayah-actions">
            <button class="icon-btn" data-save="${key}" aria-pressed="${isSaved}" aria-label="${t("save")}">★</button>
            <button class="icon-btn" data-play="${surah}" aria-label="${t("play")}">▶</button>
          </div>
        </div>
      </article>`;
    })
    .join("");

  container.addEventListener("click", async (event) => {
    const saveBtn = event.target.closest("[data-save]");
    if (saveBtn) {
      const key = saveBtn.dataset.save;
      const [s, a] = key.split(":").map(Number);
      const current = store.get("bookmarks", []);
      const exists = current.some((item) => item.key === key);
      const next = exists
        ? current.filter((item) => item.key !== key)
        : [...current, { key, surah: s, ayah: a, title: isAr() ? meta.ar : meta.tr || meta.en, at: Date.now() }];
      store.write({ bookmarks: next });
      saveBtn.setAttribute("aria-pressed", String(!exists));
      toast(exists ? t("removedToast") : t("savedToast"));
      return;
    }
    const playBtn = event.target.closest("[data-play]");
    if (playBtn) {
      const ayahNode = playBtn.closest("[data-ayah]");
      nav.playSurah(surah, Number(ayahNode.dataset.ayah));
    }
  });

  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  node.querySelector("[data-tafsir]").addEventListener("click", () => nav.push("tafsir", { surah }));

  store.write({
    lastRead: { surah, ayah: Number(params.ayah) || 1, title: isAr() ? meta.ar : meta.tr || meta.en, at: Date.now() },
  });
  if (params.ayah) {
    requestAnimationFrame(() => {
      const target = container.querySelector(`#ayah-${params.ayah}`);
      if (target) target.scrollIntoView({ block: "center" });
    });
  }
  return node;
}

// ----------------------------------------------------------------- tafsir

export async function tafsirScreen(nav, params) {
  const surah = Number(params.surah);
  const meta = state.data.surahs.find((item) => item.n === surah);
  const [ayahs, tafsir] = await Promise.all([load(`quran/${surah}.json`), load(`tafsir/${surah}.json`).catch(() => [])]);
  const byAyah = new Map(tafsir.map((item) => [item.n, item]));

  const node = el(`<section>
    <div class="reader-head">
      <button class="icon-btn" data-back aria-label="${t("back")}">${backIcon}</button>
      <div style="flex:1"><p class="eyebrow" style="margin:0">${t("tafsir")}</p><h1 style="font-size:var(--t-title);margin:0">${escape(surahName(meta))}</h1></div>
    </div>
    <div id="tafsir-list"></div>
  </section>`);

  node.querySelector("#tafsir-list").innerHTML =
    ayahs
      .map((ayah) => {
        const entry = byAyah.get(ayah.n);
        const text = entry ? (isAr() ? entry.ar : entry.en || entry.ar) : "";
        return `<article class="ayah">
          <p class="text" style="font-size:1.0625rem;color:var(--paper-dim)">${escape(ayah.ar)}</p>
          ${text ? `<p style="margin:var(--s3) 0 0">${escape(text)}</p>` : `<p class="meta">${isAr() ? "لا تفسير مسجّل لهذه الآية." : "No tafsir recorded for this verse."}</p>`}
          <div class="ayah-foot"><span class="medallion">${num(ayah.n)}</span></div>
        </article>`;
      })
      .join("") || `<p class="empty">${t("noResults")}</p>`;

  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

// ------------------------------------------------------------ prayer sheet

export function timesScreen(nav) {
  const spot = place();
  const times = prayerTimes(new Date(), spot.lat, spot.lng, store.get("method", "egypt"));
  const node = el(`<section>
    <div class="reader-head">
      <button class="icon-btn" data-back aria-label="${t("back")}">${backIcon}</button>
      <div style="flex:1"><p class="eyebrow" style="margin:0">${t("prayerCity")}</p><h1 style="font-size:var(--t-title);margin:0">${escape(isAr() ? spot.cityAr : spot.cityEn)}</h1></div>
    </div>
    <div class="card plain">
      ${times.map((item) => `<div class="prayer"><span class="name">${t(`prayers.${item.key}`)}</span><span class="time">${clock(item.at)}</span></div>`).join("")}
    </div>
    <p class="meta">${isAr() ? "تُحسب المواقيت على الجهاز من الإحداثيات المحفوظة، بلا اتصال." : "Times are computed on the device from the saved coordinates, with no connection."}</p>
  </section>`);
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

// ------------------------------------------------------------------ saved

export function savedScreen(nav) {
  const bookmarks = store.get("bookmarks", []);
  const lastRead = store.get("lastRead", null);
  const node = el(`<section>
    <div class="reader-head">
      <button class="icon-btn" data-back aria-label="${t("back")}">${backIcon}</button>
      <div style="flex:1"><p class="eyebrow" style="margin:0">${t("progress")}</p><h1 style="font-size:var(--t-title);margin:0">${t("saved")}</h1></div>
    </div>
    ${
      lastRead
        ? `<button class="card gold" data-resume style="width:100%;text-align:start">
            <p class="eyebrow">${t("continueReading")}</p>
            <div class="row between"><h3 style="margin:0">${escape(lastRead.title)}</h3>${chev}</div>
            <p class="meta">${t("ayah")} ${num(lastRead.ayah)}</p>
          </button>`
        : ""
    }
    <div class="list">
      ${
        bookmarks.length
          ? bookmarks
              .slice()
              .reverse()
              .map(
                (item) => `<button class="list-row" data-jump="${item.surah}:${item.ayah}">
                  <span class="num">${num(item.ayah)}</span>
                  <span class="grow"><span class="title">${escape(item.title)}</span><span class="sub">${t("ayah")} ${num(item.ayah)}</span></span>
                  ${chev}
                </button>`,
              )
              .join("")
          : `<p class="empty">${t("savedEmpty")}</p>`
      }
    </div>
  </section>`);

  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  const resume = node.querySelector("[data-resume]");
  if (resume) resume.addEventListener("click", () => nav.push("reader", { surah: lastRead.surah, ayah: lastRead.ayah }));
  node.querySelectorAll("[data-jump]").forEach((button) => {
    button.addEventListener("click", () => {
      const [surah, ayah] = button.dataset.jump.split(":").map(Number);
      nav.push("reader", { surah, ayah });
    });
  });
  return node;
}
