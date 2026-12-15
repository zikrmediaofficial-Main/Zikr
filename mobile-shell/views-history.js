// ZIKR app — the history shelf: battles and conquests.
//
// On the web this is one section with two shelves: /battles lists the battles,
// /battles/conquests lists the conquests, and one detail route serves either
// slug. The app carries the same records, in the same order, with the same
// narrative and source notes the web shows — as a list and a page, which is
// what a phone is good at, instead of the web's grid of cards.

import { t, isAr, num, pick, load, el, escape, chev, backIcon, uniqueReferences } from "./core.js";

// The web labels each event by its kind. The labels live here rather than in the
// pack because they are interface words, not content: the same event type must
// read the same way on every battle.
const EVENT_LABELS = {
  context: ["السياق", "Context"],
  preparation: ["الاستعداد", "Preparation"],
  battle: ["الأحداث", "The battle"],
  story: ["الأحداث", "The account"],
  "turning-point": ["التحول", "Turning point"],
  outcome: ["النتيجة", "Outcome"],
  miracle: ["الجانب الإيماني", "The spiritual dimension"],
  lessons: ["الدروس والعبر", "Lessons"],
  lesson: ["الدروس والعبر", "Lessons"],
  campaign: ["الحملة", "The campaign"],
  transition: ["التحول", "Transition"],
  administration: ["الإدارة", "Administration"],
  governance: ["الإدارة", "Administration"],
  significance: ["الأهمية", "Significance"],
};

const eventLabel = (type) => {
  const pair = EVENT_LABELS[type];
  return pair ? (isAr() ? pair[0] : pair[1]) : "";
};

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

const factsLine = (record) =>
  [record.date_hijri, pick(record, "location_ar", "location_en")].filter(Boolean).join(" · ");

// A list line cut at a word boundary reads as a short sentence; one cut mid-word
// reads as a bug.
const clip = (text, limit) => {
  const value = String(text || "");
  if (value.length <= limit) return value;
  const cut = value.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return `${space > limit * 0.6 ? cut.slice(0, space) : cut}…`;
};

// ------------------------------------------------------------------ index

export async function battlesScreen(nav) {
  const [battles, conquests] = await Promise.all([load("library/battles.json"), load("library/conquests.json")]);
  const published = battles.filter((item) => item.published !== false);
  const publishedConquests = conquests.filter((item) => item.published !== false);

  const node = el(`<section>${backHeader(t("history"), t("library"))}
    <div class="chips" id="shelf">
      <button class="chip" data-shelf="battles" aria-pressed="true">${t("battles")} · ${num(published.length)}</button>
      <button class="chip" data-shelf="conquests" aria-pressed="false">${t("conquests")} · ${num(publishedConquests.length)}</button>
    </div>
    <div class="list" id="rows"></div>
    <p class="meta" style="margin-top:var(--s5)">${t("historyNote")}</p>
  </section>`);

  let shelf = "battles";

  const draw = () => {
    const list = shelf === "battles" ? published : publishedConquests;
    node.querySelector("#rows").innerHTML = list
      .map((record, index) => {
        const facts = factsLine(record);
        return `<button class="list-row" data-slug="${escape(record.slug)}">
          <span class="num">${num(index + 1)}</span>
          <span class="grow"><span class="title">${escape(pick(record, "name_ar", "name_en"))}</span>
          <span class="sub">${escape(clip(facts || pick(record, "description_ar", "description_en"), 72))}</span></span>
          ${chev}
        </button>`;
      })
      .join("");
    node.querySelectorAll("[data-shelf]").forEach((chip) =>
      chip.setAttribute("aria-pressed", String(chip.dataset.shelf === shelf)),
    );
  };
  draw();

  node.querySelector("#shelf").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-shelf]");
    if (!chip || chip.dataset.shelf === shelf) return;
    shelf = chip.dataset.shelf;
    draw();
  });
  node.querySelector("#rows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-slug]");
    if (button) nav.push("history-detail", { slug: button.dataset.slug });
  });
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

// ----------------------------------------------------------------- detail

export async function historyDetailScreen(nav, params) {
  const [battles, conquests] = await Promise.all([load("library/battles.json"), load("library/conquests.json")]);
  const battle = battles.find((item) => item.slug === params.slug);
  const conquest = battle ? null : conquests.find((item) => item.slug === params.slug);
  const record = battle || conquest;

  if (!record) {
    return el(`<section>${backHeader(t("history"), t("library"))}<p class="empty">${t("noResults")}</p></section>`);
  }

  const events = await load(battle ? "library/battle-events.json" : "library/conquest-events.json");
  const list = events[record.id] || [];
  const isBattle = Boolean(battle);

  const facts = [
    [t("hijriDate"), record.date_hijri],
    [t("gregorianDate"), record.date_gregorian],
    [isBattle ? t("location") : t("leader"), isBattle ? record.location_ar : record.leader_ar],
    ...(isBattle ? [] : [[t("location"), record.location_ar]]),
  ].filter(([, value]) => Boolean(value));

  const narrative = (record.metadata && record.metadata.narrative) || null;
  const references = uniqueReferences((record.metadata && record.metadata.references) || []).filter((item) => item && (item.title_ar || item.title_en));

  const node = el(`<section>
    ${backHeader(pick(record, "name_ar", "name_en"), isBattle ? t("battles") : t("conquests"))}
    ${pick(record, "description_ar", "description_en")
      ? `<p class="lead" style="margin-bottom:var(--s4)">${escape(pick(record, "description_ar", "description_en"))}</p>`
      : ""}
    ${
      facts.length
        ? `<div class="card plain">${facts
            .map(
              ([label, value]) =>
                `<div class="prayer"><span class="name">${escape(label)}</span><span class="time" style="direction:inherit">${escape(value)}</span></div>`,
            )
            .join("")}</div>`
        : ""
    }

    <h2 class="eyebrow" style="margin-top:var(--s6)">${t("stages")}</h2>
    <div id="stages"></div>

    <div id="extra"></div>
  </section>`);

  node.querySelector("#stages").innerHTML = list.length
    ? list
        .map(
          (event, index) => `<article class="card">
            <div class="row" style="gap:var(--s2);align-items:flex-start">
              <span class="medallion">${num(index + 1)}</span>
              <div class="grow">
                <h3 style="margin:0">${escape(pick(event, "titleAr", "titleEn"))}</h3>
                ${eventLabel(event.type) ? `<p class="meta">${escape(eventLabel(event.type))}</p>` : ""}
              </div>
            </div>
            <p style="margin:var(--s3) 0 0;white-space:pre-wrap">${escape(pick(event, "contentAr", "contentEn"))}</p>
          </article>`,
        )
        .join("")
    : `<p class="empty">${t("noStages")}</p>`;

  // What the web says about the record itself: what it covers, where the sources
  // disagree, what is transmitted verbatim, what was left out, and the works it
  // rests on. Dropping this is what makes an app feel like a summary of the site.
  const blocks = [];
  if (narrative) {
    if (narrative.covers) blocks.push(`<div class="card plain"><p class="meta">${escape(narrative.covers)}</p></div>`);
    if (Array.isArray(narrative.contested) && narrative.contested.length)
      blocks.push(`<div class="card plain"><h3>${t("contested")}</h3>${narrative.contested
        .map(
          (item) =>
            `<p class="lead" style="margin-top:var(--s3)"><strong>${escape(item.claim || "")}</strong> ${escape(item.positions || "")}${
              item.resolution ? `<span class="meta" style="display:block">${escape(item.resolution)}</span>` : ""
            }</p>`,
        )
        .join("")}</div>`);
    if (Array.isArray(narrative.weakReports) && narrative.weakReports.length)
      blocks.push(`<div class="card plain"><h3>${t("weakReports")}</h3>${narrative.weakReports
        .map(
          (item) =>
            `<p class="lead" style="margin-top:var(--s3)">${escape(item.report || "")}<span class="meta" style="display:block">${escape(
              [item.grading, item.source].filter(Boolean).join(" — "),
            )}</span></p>`,
        )
        .join("")}</div>`);
    if (Array.isArray(narrative.notRecorded) && narrative.notRecorded.length)
      blocks.push(`<div class="card plain"><h3>${t("notRecorded")}</h3>${narrative.notRecorded
        .map((item) => `<p class="meta" style="margin-top:var(--s2)">• ${escape(item)}</p>`)
        .join("")}</div>`);
    if (Array.isArray(narrative.sources) && narrative.sources.length)
      blocks.push(`<div class="card plain"><h3>${t("sources")}</h3>${narrative.sources
        .map(
          (source) =>
            `<p class="meta" style="margin-top:var(--s2)">${escape([source.work, source.locator].filter(Boolean).join(" — "))}</p>`,
        )
        .join("")}</div>`);
  }
  if (references.length) {
    blocks.push(`<div class="card plain"><h3>${t("references")}</h3>${references
      .map(
        (item) =>
          `<p class="lead" style="margin-top:var(--s3)">${escape(pick(item, "title_ar", "title_en"))}<span class="meta" style="display:block">${escape(
            [pick(item, "locator_ar", "locator_en"), pick(item, "note_ar", "note_en")].filter(Boolean).join(" — "),
          )}</span></p>`,
      )
      .join("")}</div>`);
  }
  node.querySelector("#extra").innerHTML = blocks.join("");
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}
