// ZIKR app — the kids shelf, and the one game that is playable in it today.
//
// The web has thirteen kids games. Four are Phaser scenes, eight are React
// components and one is a web activity; none of that runs inside the shell the
// app ships (plain ES modules and a WebView), so each game has to be built again
// here. This file therefore tells the truth twice: the catalogue lists all
// thirteen with what they are, and only the one that is finished is playable.
// The rest say «قريبًا» and open a page about the game rather than a fake board.

import { store, t, isAr, num, pick, load, el, escape, chev, backIcon } from "./core.js";

// Built in this shell and finished. Everything else is catalogued, not offered.
const PLAYABLE = new Set(["zikr-memory"]);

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

const ageBand = (game) => (game.ageMin && game.ageMax ? `${num(game.ageMin)}–${num(game.ageMax)}` : "");

export async function kidsScreen(nav) {
  const games = await load("kids/games.json");
  const playable = games.filter((game) => PLAYABLE.has(game.slug)).length;
  const node = el(`<section>
    ${backHeader(t("kids"), t("library"))}
    <div class="card">
      <p class="eyebrow">${t("kidsCount")}</p>
      <p class="lead" style="margin:0">${t("kidsIntro").replace("{n}", num(games.length)).replace("{p}", num(playable))}</p>
    </div>
    <div class="list" id="rows"></div>
  </section>`);

  node.querySelector("#rows").innerHTML = games
    .map((game) => {
      const ready = PLAYABLE.has(game.slug);
      const facts = [ageBand(game), `${num(game.levels)} ${t("levels")}`, game.objectives[0] || ""]
        .filter(Boolean)
        .join(" · ");
      return `<button class="list-row" data-game="${escape(game.slug)}">
        <span class="num">${ready ? "★" : "◇"}</span>
        <span class="grow"><span class="title">${escape(pick(game, "titleAr", "titleEn"))}</span>
        <span class="sub">${escape(facts)}</span></span>
        ${ready ? chev : `<span class="soon">${t("soon")}</span>`}
      </button>`;
    })
    .join("");

  node.querySelector("#rows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-game]");
    if (!button) return;
    const game = games.find((item) => item.slug === button.dataset.game);
    if (PLAYABLE.has(game.slug)) nav.push("memory", { slug: game.slug });
    else nav.push("game-about", { slug: game.slug });
  });
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

/** What a game is, for the ones the app cannot play yet. Honest, not a stub. */
export async function gameAboutScreen(nav, params) {
  const games = await load("kids/games.json");
  const game = games.find((item) => item.slug === params.slug);
  if (!game) return el(`<section>${backHeader(t("kids"), t("library"))}<p class="empty">${t("noResults")}</p></section>`);
  const levels = (await load("kids/levels.json"))[game.slug] || [];
  const node = el(`<section>
    ${backHeader(pick(game, "titleAr", "titleEn"), t("kids"))}
    <div class="card">
      <p class="eyebrow">${t("soon")}</p>
      <p class="lead" style="margin:0">${escape(pick(game, "descAr", "descEn"))}</p>
    </div>
    <div class="card plain">
      <div class="prayer"><span class="name">${t("age")}</span><span class="time" style="direction:inherit">${escape(ageBand(game) || "—")}</span></div>
      <div class="prayer"><span class="name">${t("levels")}</span><span class="time">${num(levels.length)}</span></div>
      <div class="prayer"><span class="name">${t("difficulty")}</span><span class="time" style="direction:inherit">${escape(game.difficulty || "—")}</span></div>
      ${game.objectives.length ? `<div class="prayer"><span class="name">${t("objectives")}</span><span class="time" style="direction:inherit">${escape(game.objectives.join(" · "))}</span></div>` : ""}
    </div>
    <p class="meta">${t("kidsNotBuilt")}</p>
    ${levels.length
      ? `<h2 class="eyebrow" style="margin-top:var(--s5)">${t("levels")}</h2>
         <div class="list">${levels
           .slice(0, 8)
           .map(
             (level) => `<div class="list-row"><span class="num">${num(level.levelNo)}</span><span class="grow">
               <span class="title">${escape(pick(level, "titleAr", "titleEn"))}</span>
               <span class="sub">${escape(pick(level, "objectiveAr", "objectiveEn"))}</span></span></div>`,
           )
           .join("")}</div>`
      : ""}
  </section>`);
  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  return node;
}

// ------------------------------------------------------------ the memory game

const BOARD_SIZES = [
  { pairs: 4, labelAr: "٤ أزواج", labelEn: "4 pairs" },
  { pairs: 6, labelAr: "٦ أزواج", labelEn: "6 pairs" },
  { pairs: 8, labelAr: "٨ أزواج", labelEn: "8 pairs" },
];

const shuffle = (list) => {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/**
 * The memory game: turn two cards and match each situation to the dhikr that
 * belongs to it. The pairs are the web's own verified pairs, from
 * content/kids/memory-pairs.json. Two of them share the same dhikr wording
 * («الحمد لله» after food and after a sneeze), and a board carrying both would
 * have two identical faces belonging to different pairs, which cannot be matched
 * fairly, so a repeated dhikr is dropped.
 */
export async function memoryScreen(nav, params) {
  const games = await load("kids/games.json");
  const game = games.find((item) => item.slug === (params.slug || "zikr-memory"));
  const allPairs = await load("kids/memory-pairs.json");
  const seen = new Set();
  const pairs = allPairs.filter((pair) => {
    const key = pair.dhikr.trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  let size = Number(store.get("memorySize", 4)) || 4;
  let cards = [];
  let first = null;
  let second = null;
  let locked = false;
  let moves = 0;
  let matched = 0;
  let won = false;

  const node = el(`<section>
    <div id="head"></div>
    <div class="chips" id="sizes"></div>
    <p class="meta" id="status"></p>
    <div class="mem-grid" id="grid"></div>
    <div id="win"></div>
    <p class="meta" style="margin-top:var(--s5)">${t("memoryHint")}</p>
  </section>`);

  const head = node.querySelector("#head");
  const grid = node.querySelector("#grid");
  const status = node.querySelector("#status");
  const sizes = node.querySelector("#sizes");
  const win = node.querySelector("#win");

  const deal = () => {
    const chosen = shuffle(pairs).slice(0, Math.min(size, pairs.length));
    cards = shuffle(
      chosen.flatMap((pair) => [
        { pairId: pair.id, kind: "situation", text: pick(pair, "situation", "situationEn") },
        { pairId: pair.id, kind: "dhikr", text: pair.dhikr },
      ]),
    );
    first = null;
    second = null;
    locked = false;
    moves = 0;
    matched = 0;
    won = false;
    store.write({ memorySize: size });
    draw();
  };

  const drawStatus = () => {
    const best = store.get("memoryBest", {})[String(size)] || null;
    status.textContent = `${t("moves")} ${num(moves)} · ${t("pairs")} ${num(matched)}/${num(cards.length / 2)}${
      best ? ` · ${t("best")} ${num(best)}` : ""
    }`;
  };

  const draw = () => {
    head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"), `<button class="icon-btn" data-restart aria-label="${t("restart")}">↻</button>`);
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    head.querySelector("[data-restart]").addEventListener("click", deal);
    sizes.innerHTML = BOARD_SIZES.map(
      (option) => `<button class="chip" data-size="${option.pairs}" aria-pressed="${option.pairs === size}">${isAr() ? option.labelAr : option.labelEn}</button>`,
    ).join("");
    grid.innerHTML = cards
      .map(
        (card, index) => `<button class="mem-card" data-card="${index}" aria-pressed="false">
          <span class="mem-face mem-front">${isAr() ? "ذِكر" : "ZIKR"}</span>
          <span class="mem-face mem-back">${escape(card.text)}</span>
        </button>`,
      )
      .join("");
    drawStatus();
    win.innerHTML = "";
  };

  const flip = (index, open) => {
    const card = grid.querySelector(`[data-card="${index}"]`);
    if (!card) return;
    card.classList.toggle("is-open", open);
    card.setAttribute("aria-pressed", String(open));
  };

  const finish = () => {
    won = true;
    const best = store.get("memoryBest", {});
    const previous = Number(best[String(size)]) || 0;
    if (!previous || moves < previous) {
      best[String(size)] = moves;
      store.write({ memoryBest: best });
    }
    win.innerHTML = `<div class="card gold">
      <p class="eyebrow">${t("memoryWon")}</p>
      <p class="lead" style="margin:0">${t("memoryWonBody").replace("{n}", num(moves))}</p>
      <button class="btn block" style="margin-top:var(--s4)" data-again>${t("restart")}</button>
    </div>`;
    win.querySelector("[data-again]").addEventListener("click", deal);
    drawStatus();
  };

  grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-card]");
    if (!button || locked || won) return;
    const index = Number(button.dataset.card);
    const card = cards[index];
    if (button.classList.contains("is-open")) return;

    flip(index, true);
    if (first === null) {
      first = index;
      return;
    }
    second = index;
    moves += 1;
    const a = cards[first];
    const b = cards[second];
    if (a.pairId === b.pairId) {
      matched += 1;
      first = null;
      second = null;
      drawStatus();
      if (matched === cards.length / 2) finish();
      return;
    }
    locked = true;
    drawStatus();
    const wrong = [first, second];
    setTimeout(() => {
      wrong.forEach((item) => flip(item, false));
      first = null;
      second = null;
      locked = false;
    }, 850);
  });

  sizes.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-size]");
    if (!chip || Number(chip.dataset.size) === size) return;
    size = Number(chip.dataset.size);
    deal();
  });

  deal();
  return node;
}
