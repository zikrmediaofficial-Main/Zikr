// ZIKR app — تيار الذكر: one card fills the screen, the next one arrives by scrolling.
//
// The website renders this feed from a React page. The app is its own product, so this is
// a screen in the shell's own idiom — template strings, one delegated listener, nothing
// fetched to draw a card. It reads data/tiyar.json, which scripts/build-app-pack.mjs
// writes from the same committed feed the website renders, so the two surfaces cannot
// disagree about what a card says.

import { t, isAr, num, escape, el, load, backIcon } from "./core.js";

const FAMILIES = ["all", "word", "tale", "voice", "question"];

/**
 * A card points at a record. Where the app already holds that record the card opens it;
 * where it does not, the card prints its source and offers no button. A button that lands
 * on a list without the record in it is worse than no button at all.
 */
const TARGETS = [
  [/^\/mushaf\/(\d+)$/, (match) => ({ name: "mushaf", params: { page: Number(match[1]) } })],
  [/^\/prophets\/([a-z0-9-]+)$/, (match) => ({ name: "prophet", params: { slug: match[1] } })],
  [/^\/battles\/([a-z0-9-]+)$/, (match) => ({ name: "history-detail", params: { slug: match[1] } })],
  [/^\/duas?\//, () => ({ name: "duas", params: {} })],
];

function targetOf(item) {
  const href = String(item.href || "");
  for (const [pattern, make] of TARGETS) {
    const match = href.match(pattern);
    if (match) return make(match);
  }
  return null;
}

// The record's own English field when it has one; otherwise the Arabic, marked as Arabic.
const bodyOf = (item) => (!isAr() && item.textEn ? item.textEn : item.text);
const bodyLang = (item) => (!isAr() && item.textEn ? "en" : "ar");
const titleOf = (item) => (!isAr() && item.titleEn ? item.titleEn : item.title);
const sourceOf = (item) => (!isAr() && item.sourceEn ? item.sourceEn : item.source);

/**
 * The honest note. The feed carries English text on ten of its thirty-seven cards; the
 * rest are Arabic. An English reader is told that on the card itself rather than being
 * handed Arabic under an English heading with no explanation.
 */
const isArabicOnly = (item) => !isAr() && !item.textEn;

// A verse or a dua that runs long has to step down a size or it overflows the screen.
function scaleOf(item) {
  const letters = String(bodyOf(item) || "").replace(/[\u064B-\u0652]/g, "").length;
  if (letters <= (bodyLang(item) === "en" ? 70 : 30)) return "is-short";
  if (letters <= 140) return "is-mid";
  return "";
}

/**
 * The counter reads "١ من ٣٧" in Arabic and "1 / 37" in English. A slash between two
 * Arabic-Indic numbers renders reversed inside an LTR isolate in this engine — measured,
 * not assumed — so the Arabic form names the two numbers instead of separating them.
 */
function positionOf(index, total) {
  return isAr() ? `${num(index + 1)} ${t("tiyarOf")} ${num(total)}` : `${index + 1} / ${total}`;
}

function answersOf(item) {
  if (item.kind !== "question" || !Array.isArray(item.options)) return "";
  return `<div class="tiyar-answers" data-answers="${escape(item.id)}">
    <p class="eyebrow">${t("tiyarPick")}</p>
    ${item.options
      .map(
        (option, index) =>
          `<button class="tiyar-answer" data-answer="${index}" data-correct="${index === Number(item.correctAnswer)}">${escape(option)}</button>`,
      )
      .join("")}
    <p class="tiyar-verdict" hidden></p>
  </div>`;
}

function cardOf(item, index, total) {
  const target = targetOf(item);
  const recitation = item.kind === "recitation" ? Number(String(item.id).replace("recitation-", "")) : null;
  const listen = Number.isFinite(recitation) && recitation > 0 && recitation <= 114;
  const seconds = item.teaserSeconds ? `${num(item.teaserSeconds)}${isAr() ? " ثانية" : "s"}` : "";
  return `<article class="tiyar-card ${scaleOf(item)}" data-kind="${escape(item.kind)}" data-family="${escape(item.family || "")}">
    <div class="tiyar-main">
      <div class="tiyar-top">
        <span class="tiyar-kind">${escape(t(`tiyarKinds.${item.kind}`))}</span>
        <span class="tiyar-pos" dir="${isAr() ? "rtl" : "ltr"}">${positionOf(index, total)}</span>
      </div>
      ${titleOf(item) && titleOf(item) !== t(`tiyarKinds.${item.kind}`) ? `<h2 class="tiyar-title" lang="${bodyLang(item)}">${escape(titleOf(item))}</h2>` : ""}
      <p class="tiyar-body" lang="${bodyLang(item)}" dir="${bodyLang(item) === "ar" ? "rtl" : "ltr"}">${escape(bodyOf(item))}</p>
      ${isArabicOnly(item) ? `<p class="tiyar-note">${escape(t("tiyarArabicOnly"))}</p>` : ""}
      ${answersOf(item)}
    </div>
    <div class="tiyar-foot">
      <p class="tiyar-source">${escape(t("tiyarSource"))}: ${escape(sourceOf(item) || "")}${seconds ? ` · ${seconds}` : ""}</p>
      <div class="tiyar-actions">
        ${listen ? `<button class="tiyar-open" data-listen="${recitation}">${escape(t("tiyarListen"))}</button>` : ""}
        ${target ? `<button class="tiyar-open" data-open="${index}">${escape(t("tiyarOpen"))}</button>` : ""}
      </div>
    </div>
  </article>`;
}

export async function tiyarScreen(nav) {
  const feed = await load("tiyar.json");
  const items = Array.isArray(feed.items) ? feed.items : [];
  let family = "all";
  const targets = items.map(targetOf);

  const node = el(`<section class="tiyar">
    <div class="tiyar-bar">
      <button class="icon-btn" data-back aria-label="${t("back")}">${backIcon}</button>
      <div class="grow">
        <p class="eyebrow">${escape(t("tiyarSub"))}</p>
        <h1>${escape(t("tiyar"))}</h1>
      </div>
      <span class="tiyar-total">${num(items.length)}</span>
    </div>
    <div class="tiyar-chips" role="group" aria-label="${escape(t("tiyar"))}">
      ${FAMILIES.map(
        (key) => `<button class="chip" data-family="${key}" aria-pressed="${key === "all"}">${escape(t(`tiyarFamilies.${key}`))}</button>`,
      ).join("")}
    </div>
    <div class="tiyar-feed" id="tiyar-feed" tabindex="0"></div>
  </section>`);

  const feedNode = node.querySelector("#tiyar-feed");

  const draw = () => {
    const shown = items.filter((item) => family === "all" || item.family === family);
    feedNode.innerHTML = shown.length
      ? shown.map((item, index) => cardOf(item, items.indexOf(item), items.length)).join("")
      : `<p class="empty">${escape(t("tiyarEmpty"))}</p>`;
    feedNode.scrollTop = 0;
  };
  draw();

  node.querySelector("[data-back]").addEventListener("click", () => nav.back());

  node.querySelector(".tiyar-chips").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-family]");
    if (!chip) return;
    family = chip.dataset.family;
    node.querySelectorAll("[data-family]").forEach((item) => item.setAttribute("aria-pressed", String(item === chip)));
    draw();
  });

  feedNode.addEventListener("click", (event) => {
    const answer = event.target.closest("[data-answer]");
    if (answer) {
      const group = answer.closest("[data-answers]");
      const correct = answer.dataset.correct === "true";
      group.querySelectorAll("[data-answer]").forEach((button) => {
        button.classList.toggle("is-chosen", button === answer);
        button.classList.toggle("is-right", button.dataset.correct === "true");
      });
      const verdict = group.querySelector(".tiyar-verdict");
      const item = items.find((candidate) => candidate.id === group.dataset.answers);
      verdict.hidden = false;
      verdict.className = `tiyar-verdict ${correct ? "is-right" : "is-wrong"}`;
      verdict.textContent = `${correct ? t("tiyarRight") : t("tiyarNotQuite")} ${item?.reason || ""}`.trim();
      return;
    }
    const open = event.target.closest("[data-open]");
    if (open) {
      const target = targets[Number(open.dataset.open)];
      if (target) nav.push(target.name, target.params);
      return;
    }
    const listen = event.target.closest("[data-listen]");
    if (listen) nav.playSurah(Number(listen.dataset.listen));
  });

  return node;
}
