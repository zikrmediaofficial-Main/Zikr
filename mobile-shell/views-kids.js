// ZIKR app — the kids shelf, and the one game that is playable in it today.
//
// The web has thirteen kids games. Four are Phaser scenes, eight are React
// components and one is a web activity; none of that runs inside the shell the
// app ships (plain ES modules and a WebView), so each game has to be built again
// here. This file therefore tells the truth twice: the catalogue lists all
// thirteen with what they are, and only the one that is finished is playable.
// The rest say «قريبًا» and open a page about the game rather than a fake board.

import { store, t, isAr, num, pick, load, el, escape, chev, backIcon } from "./core.js";

// Built in this shell and finished. Everything else is catalogued, not offered:
// the others need Phaser or React, and rebuilding one of those badly is worse than
// saying «قريبًا».
const PLAYABLE = new Map([
  ["zikr-memory", "memory"],
  ["zikr-quiz", "quiz"],
  ["verse-puzzle", "puzzle"],
  ["wudu-challenge", "wudu"],
  ["mosque-cleanup", "cleanup"],
  ["good-deeds", "missions"],
]);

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

// Two Arabic-Indic numbers either side of a dash reverse under RTL, so «٦–١٢»
// renders as «١٢–٦» and a parent reads the age band backwards. Spelled out, it
// cannot be read the wrong way round.
// Arabic-Indic zero is a dot, so «الخطوات الخاطئة: ٠» reads as a full stop after a
// colon. A count of nothing is said in words.
const mistakeLine = (count) =>
  count ? t("wuduMistakes").replace("{n}", num(count)) : isAr() ? "بلا أخطاء" : "No mistakes";

const ageBand = (game) =>
  game.ageMin && game.ageMax
    ? isAr()
      ? `من ${num(game.ageMin)} إلى ${num(game.ageMax)} سنة`
      : `${game.ageMin}–${game.ageMax} years`
    : "";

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
    if (PLAYABLE.has(game.slug)) nav.push(PLAYABLE.get(game.slug), { slug: game.slug });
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

  // The game's progression is three boards, not the catalogue's thirty levels,
  // because nine usable pairs cannot fill thirty boards without repeating one. The
  // three are the three difficulties the site stores for this game, and each board
  // is as large as the pool allows: four pairs, six, then eight.
  const BOARD_LADDER = [
    { difficulty: "easy", pairs: 4 },
    { difficulty: "normal", pairs: 6 },
    { difficulty: "hard", pairs: 8 },
  ].filter((board) => board.pairs <= pairs.length);
  let levelIndex = Math.min(Number(store.get("memoryLevel", 0)) || 0, Math.max(0, BOARD_LADDER.length - 1));
  let size = BOARD_LADDER[levelIndex]?.pairs || 4;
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
    draw();
  };

  const drawStatus = () => {
    const best = store.get("memoryBest", {})[String(size)] || null;
    const board = BOARD_LADDER[levelIndex];
    status.textContent = `${t("board")} ${num(levelIndex + 1)}/${num(BOARD_LADDER.length)} · ${t("moves")} ${num(moves)} · ${t("pairs")} ${num(
      matched,
    )}/${num(cards.length / 2)}${best ? ` · ${t("best")} ${num(best)}` : ""}`;
  };

  const draw = () => {
    head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"), `<button class="icon-btn" data-restart aria-label="${t("restart")}">↻</button>`);
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    head.querySelector("[data-restart]").addEventListener("click", deal);
    // The level decides the board; the chips only say what it is.
    sizes.innerHTML = `<span class="chip" aria-pressed="true">${num(size)} ${t("pairs")} · ${escape(BOARD_LADDER[levelIndex].difficulty)}</span>`;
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
    const hasNext = levelIndex + 1 < BOARD_LADDER.length;
    win.innerHTML = `<div class="card gold">
      <p class="eyebrow">${t("memoryWon")}</p>
      <p class="lead" style="margin:0">${t("memoryWonBody").replace("{n}", num(moves))}</p>
      ${hasNext ? `<button class="btn block" style="margin-top:var(--s4)" data-next>${t("nextLevel")}</button>` : ""}
      <button class="btn ghost block" style="margin-top:var(--s2)" data-again>${t("restart")}</button>
    </div>`;
    win.querySelector("[data-again]").addEventListener("click", deal);
    const next = win.querySelector("[data-next]");
    if (next)
      next.addEventListener("click", () => {
        levelIndex += 1;
        size = BOARD_LADDER[levelIndex].pairs;
        store.write({ memoryLevel: levelIndex });
        deal();
      });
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

  deal();
  return node;
}


// ------------------------------------------------------------------ the quiz
//
// The questions are the kids corpus's own (quiz_data on twelve of its rows), not
// written here: the app serves what the site publishes.

export async function quizScreen(nav, params) {
  const games = await load("kids/games.json");
  const game = games.find((item) => item.slug === (params.slug || "zikr-quiz"));
  const rows = await load("library/kids.json");
  const questionKey = (question) => `${question.text}|${question.options.join("|")}`;
  const collected = [];
  const occurrences = new Map();
  for (const row of rows) {
    const questions = row.quiz_data && Array.isArray(row.quiz_data.questions) ? row.quiz_data.questions : [];
    for (const question of questions) {
      if (!question || !question.text || !Array.isArray(question.options) || question.options.length < 2) continue;
      const key = questionKey(question);
      occurrences.set(key, (occurrences.get(key) || 0) + 1);
      collected.push({ question, key, source: pick(row, "title_ar", "title_en") });
    }
  }
  // A question that appears under more than one content row is not that row's
  // question: eight rows share the placeholder «ما السلوك الأفضل؟» word for word,
  // and keeping one of them would attribute filler to whichever row it was filed
  // under. It is dropped, not deduped, because it teaches nothing wherever it sits.
  // What remains is the eleven questions four rows actually carry.
  const pool = collected
    .filter((item) => occurrences.get(item.key) === 1)
    .map((item) => ({
      text: item.question.text,
      options: item.question.options,
      correct: Number(item.question.correctAnswer) || 0,
      source: item.source,
    }));

  const QUESTIONS = Math.min(8, pool.length);
  let round = [];
  let index = 0;
  let score = 0;
  let picked = null;

  const node = el(`<section><div id="head"></div><div id="body"></div></section>`);
  const head = node.querySelector("#head");
  const body = node.querySelector("#body");

  const start = () => {
    round = shuffle(pool).slice(0, QUESTIONS).map((question) => {
      const options = question.options.map((text, position) => ({ text, correct: position === question.correct }));
      return { ...question, options: shuffle(options) };
    });
    index = 0;
    score = 0;
    picked = null;
    draw();
  };

  const draw = () => {
    head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"), `<span class="medallion">${num(index + 1)}/${num(round.length)}</span>`);
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    if (!round.length) {
      body.innerHTML = `<p class="empty">${t("noResults")}</p>`;
      return;
    }
    if (index >= round.length) {
      body.innerHTML = `<div class="card gold">
        <p class="eyebrow">${t("quizDone")}</p>
        <p class="lead" style="margin:0">${t("quizScore").replace("{n}", num(score)).replace("{m}", num(round.length))}</p>
        <button class="btn block" style="margin-top:var(--s4)" data-again>${t("restart")}</button>
      </div>`;
      body.querySelector("[data-again]").addEventListener("click", start);
      return;
    }
    const question = round[index];
    body.innerHTML = `<p class="meta">${isAr() ? "من" : "From"} «${escape(question.source)}»</p>
      <div class="card"><p class="lead" style="margin:0;font-size:1.25rem">${escape(question.text)}</p></div>
      <div class="list" id="options">${question.options
        .map(
          (option, position) =>
            `<button class="list-row" data-option="${position}"><span class="num">${num(position + 1)}</span><span class="grow"><span class="title" style="white-space:normal">${escape(option.text)}</span></span></button>`,
        )
        .join("")}</div>
      <div id="feedback"></div>`;
    body.querySelector("#options").addEventListener("click", (event) => {
      if (picked !== null) return;
      const button = event.target.closest("[data-option]");
      if (!button) return;
      picked = Number(button.dataset.option);
      const chosen = question.options[picked];
      if (chosen.correct) score += 1;
      body.querySelectorAll("[data-option]").forEach((node2, position) => {
        const option = question.options[position];
        node2.classList.toggle("is-right", option.correct);
        node2.classList.toggle("is-wrong", position === picked && !option.correct);
      });
      body.querySelector("#feedback").innerHTML = `<p class="lead" style="margin-top:var(--s3)">${
        chosen.correct ? t("quizRight") : t("quizWrong")
      }</p><button class="btn block" style="margin-top:var(--s3)" data-next>${t("nextQuestion")}</button>`;
      body.querySelector("[data-next]").addEventListener("click", () => {
        index += 1;
        picked = null;
        draw();
      });
    });
  };

  start();
  return node;
}

// ----------------------------------------------------------- the verse puzzle
//
// Arrange the words of a short verse back into their order. The verses are the
// pack's own Quran text, and only short ones are used, because a puzzle of forty
// words on a phone is a chore rather than a game.

const PUZZLE_SURAHS = [1, 103, 108, 110, 112, 113, 114];

export async function puzzleScreen(nav, params) {
  const games = await load("kids/games.json");
  const game = games.find((item) => item.slug === (params.slug || "verse-puzzle"));
  const verses = [];
  for (const surah of PUZZLE_SURAHS) {
    const list = await load(`quran/${surah}.json`);
    for (const ayah of list) {
      const words = String(ayah.ar || "").split(/\s+/).filter(Boolean);
      if (words.length >= 3 && words.length <= 7) verses.push({ surah, ayah: ayah.n, words });
    }
  }

  let round = 0;
  let target = null;
  let pool = [];
  let placed = [];
  let solved = false;

  const node = el(`<section><div id="head"></div><div id="body"></div></section>`);
  const head = node.querySelector("#head");
  const body = node.querySelector("#body");

  const deal = () => {
    target = verses[Math.floor(Math.random() * verses.length)];
    pool = shuffle(target.words.map((text, position) => ({ text, position })));
    placed = [];
    solved = false;
    draw();
  };

  const draw = () => {
    head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"), `<span class="medallion">${num(round + 1)}</span>`);
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    body.innerHTML = `<p class="meta">${t("puzzleHint")}</p>
      <div class="card plain"><div class="puzzle-line" id="placed">${
        placed.length
          ? placed.map((word, i) => `<button class="puzzle-word" data-placed="${i}">${escape(word.text)}</button>`).join("")
          : `<span class="meta">${t("puzzleEmpty")}</span>`
      }</div></div>
      <div class="chips" style="flex-wrap:wrap;gap:var(--s2)" id="pool">${pool
        .map((word, i) => `<button class="puzzle-word" data-pool="${i}">${escape(word.text)}</button>`)
        .join("")}</div>
      <div id="feedback"></div>`;

    body.querySelector("#pool").addEventListener("click", (event) => {
      const button = event.target.closest("[data-pool]");
      if (!button || solved) return;
      const [word] = pool.splice(Number(button.dataset.pool), 1);
      placed.push(word);
      check();
    });
    body.querySelector("#placed").addEventListener("click", (event) => {
      const button = event.target.closest("[data-placed]");
      if (!button || solved) return;
      const [word] = placed.splice(Number(button.dataset.placed), 1);
      pool.push(word);
      draw();
    });
    if (solved) {
      body.querySelector("#feedback").innerHTML = `<div class="card gold">
        <p class="eyebrow">${t("puzzleDone")}</p>
        <p class="lead" style="margin:0">${escape(target.words.join(" "))}</p>
        <p class="meta">${t("ayah")} ${num(target.ayah)} · ${isAr() ? "سورة" : "Surah"} ${num(target.surah)}</p>
        <button class="btn block" style="margin-top:var(--s4)" data-next>${t("nextPuzzle")}</button>
      </div>`;
      body.querySelector("[data-next]").addEventListener("click", () => {
        round += 1;
        deal();
      });
    }
  };

  const check = () => {
    if (placed.length !== target.words.length) return draw();
    const right = placed.every((word, i) => word.position === i);
    if (right) {
      solved = true;
      return draw();
    }
    // A wrong order is not a loss: the words go back and the reader tries again.
    draw();
    body.querySelector("#feedback").innerHTML = `<p class="lead" style="margin-top:var(--s3)">${t("puzzleWrong")}</p>`;
    setTimeout(() => {
      pool = shuffle([...pool, ...placed]);
      placed = [];
      draw();
    }, 700);
  };

  deal();
  return node;
}


// ------------------------------------------------------------------ wudu
//
// Order the nine steps of wudu. The steps are the web's own `wudu_steps` from
// src/features/kids/data/content.ts, lifted by scripts/build-kids-wudu-steps.mjs;
// nothing here is written by hand. A wrong step is not a loss: it is counted, and
// the reader tries the next one.

export async function wuduScreen(nav, params) {
  const games = await load("kids/games.json");
  const game = games.find((item) => item.slug === (params.slug || "wudu-challenge"));
  const { steps, afterDhikr } = await load("kids/wudu-steps.json");

  let placed = [];
  let pool = [];
  let mistakes = 0;
  let done = false;

  const node = el(`<section><div id="head"></div><div id="body"></div></section>`);
  const head = node.querySelector("#head");
  const body = node.querySelector("#body");

  const deal = () => {
    placed = [];
    pool = shuffle(steps);
    mistakes = 0;
    done = false;
    draw();
  };

  const draw = () => {
    head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"), `<span class="medallion">${num(placed.length)}/${num(steps.length)}</span>`);
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    body.innerHTML = `
      <p class="meta">${t("wuduHint")}</p>
      <div class="card plain"><div id="placed">${
        placed.length
          ? placed
              .map(
                (step, i) => `<div class="wudu-step"><span class="medallion">${num(i + 1)}</span><span>${escape(step.text)}</span></div>`,
              )
              .join("")
          : `<span class="meta">${t("wuduEmpty")}</span>`
      }</div></div>
      <div class="chips" style="flex-wrap:wrap;gap:var(--s2)" id="pool">${pool
        .map((step, i) => `<button class="puzzle-word" data-step="${i}">${escape(step.label)}</button>`)
        .join("")}</div>
      <div id="feedback">${mistakes ? `<p class="meta">${mistakeLine(mistakes)}</p>` : ""}</div>`;

    if (done) {
      body.querySelector("#feedback").innerHTML = `<div class="card gold">
        <p class="eyebrow">${t("wuduDone")}</p>
        <p class="lead" style="margin:0 0 var(--s3)">${afterDhikr ? escape(afterDhikr) : ""}</p>
        <p class="meta">${mistakeLine(mistakes)}</p>
        <button class="btn block" style="margin-top:var(--s4)" data-again>${t("restart")}</button>
      </div>`;
      body.querySelector("[data-again]").addEventListener("click", deal);
    }

    body.querySelector("#pool").addEventListener("click", (event) => {
      const button = event.target.closest("[data-step]");
      if (!button || done) return;
      const step = pool[Number(button.dataset.step)];
      if (step.order === placed.length + 1) {
        pool.splice(Number(button.dataset.step), 1);
        placed.push(step);
        if (placed.length === steps.length) done = true;
      } else {
        mistakes += 1;
      }
      draw();
    });
  };

  deal();
  return node;
}


// ------------------------------------------------------------ mosque cleanup
//
// Put sixteen everyday things into the four places they belong. The items and the
// zones are the web's own CLEANUP_ITEMS and CLEANUP_ZONES from
// src/features/kids/components/games/kids-values-coloring.tsx, lifted by
// scripts/build-kids-cleanup.mjs; the app sorts the same sixteen things into the
// same four corners. A wrong corner is counted and the item stays where it was.

export async function cleanupScreen(nav, params) {
  const games = await load("kids/games.json");
  const game = games.find((item) => item.slug === (params.slug || "mosque-cleanup"));
  const { zones, items } = await load("kids/cleanup.json");

  let tray = [];
  let placed = {};
  let selected = null;
  let mistakes = 0;

  const node = el(`<section><div id="head"></div><div id="body"></div></section>`);
  const head = node.querySelector("#head");
  const body = node.querySelector("#body");

  const deal = () => {
    tray = shuffle(items);
    placed = {};
    selected = null;
    mistakes = 0;
    draw();
  };

  const draw = () => {
    const done = Object.keys(placed).length;
    head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"), `<span class="medallion">${num(done)}/${num(items.length)}</span>`);
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    if (done === items.length) {
      body.innerHTML = `<div class="card gold">
        <p class="eyebrow">${t("cleanupDone")}</p>
        <p class="lead" style="margin:0 0 var(--s3)">${t("cleanupDoneBody")}</p>
        <p class="meta">${mistakeLine(mistakes)}</p>
        <button class="btn block" style="margin-top:var(--s4)" data-again>${t("restart")}</button>
      </div>`;
      body.querySelector("[data-again]").addEventListener("click", deal);
      return;
    }
    body.innerHTML = `
      <p class="meta">${t("cleanupHint")}</p>
      <div class="chips" style="flex-wrap:wrap;gap:var(--s2)" id="tray">${tray
        .map(
          (item, i) =>
            // No emoji: the web's icons are emoji, and a glyph the device's font does
            // not carry draws as an empty box next to every word. The label is the
            // item, so the word alone is the honest chip.
            `<button class="puzzle-word${selected === item.id ? " is-selected" : ""}" data-item="${i}">${escape(pick(item, "name", "nameEn"))}</button>`,
        )
        .join("")}</div>
      <div class="list" id="zones" style="margin-top:var(--s4)">${zones
        .map((zone) => {
          const inZone = Object.entries(placed).filter(([, target]) => target === zone.id);
          return `<button class="list-row" data-zone="${zone.id}">
            <span class="num">${inZone.length ? num(inZone.length) : "◇"}</span>
            <span class="grow"><span class="title">${escape(pick(zone, "title", "titleEn"))}</span>
            <span class="sub">${inZone.length ? inZone.map(([id]) => escape(pick(items.find((item) => item.id === id) || {}, "name", "nameEn"))).join(" · ") : t("cleanupEmptyZone")}</span></span>
          </button>`;
        })
        .join("")}</div>
      ${mistakes ? `<p class="meta" style="margin-top:var(--s3)">${mistakeLine(mistakes)}</p>` : ""}`;

    body.querySelector("#tray").addEventListener("click", (event) => {
      const button = event.target.closest("[data-item]");
      if (!button) return;
      selected = tray[Number(button.dataset.item)].id;
      draw();
    });
    body.querySelector("#zones").addEventListener("click", (event) => {
      const button = event.target.closest("[data-zone]");
      if (!button || !selected) return;
      const item = tray.find((row) => row.id === selected);
      if (item.target === button.dataset.zone) {
        placed[item.id] = item.target;
        tray = tray.filter((row) => row.id !== item.id);
        selected = null;
      } else {
        mistakes += 1;
      }
      draw();
    });
  };

  deal();
  return node;
}


// ------------------------------------------------------------- good deeds
//
// A mission the family does, not a board to win. The missions and their steps are
// the kids corpus's own metadata.activitySteps (four rows carry them), each with
// the family prompt written beside it. The app checks the steps off for today and
// keeps them for the day: a checklist that forgets overnight is not a habit.

export async function missionsScreen(nav, params) {
  const games = await load("kids/games.json");
  const game = games.find((item) => item.slug === (params.slug || "good-deeds"));
  const rows = await load("library/kids.json");
  const missions = rows
    .map((row) => ({
      slug: row.slug,
      title: pick(row, "title_ar", "title_en"),
      steps: (row.metadata && Array.isArray(row.metadata.activitySteps) ? row.metadata.activitySteps : []).map(String),
      prompt: (row.metadata && row.metadata.familyPrompt) || "",
    }))
    .filter((mission) => mission.steps.length > 0);

  const today = new Date().toDateString();
  const stored = store.get("missions", {});
  const todayState = stored.day === today ? stored.done || {} : {};

  let index = 0;
  let done = { ...todayState };

  const node = el(`<section><div id="head"></div><div id="body"></div></section>`);
  const head = node.querySelector("#head");
  const body = node.querySelector("#body");

  const save = () => {
    store.write({ missions: { day: today, done } });
  };

  const draw = () => {
    if (!missions.length) {
      head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"));
      head.querySelector("[data-back]").addEventListener("click", () => nav.back());
      body.innerHTML = `<p class="empty">${t("noResults")}</p>`;
      return;
    }
    const mission = missions[index];
    const ticked = done[mission.slug] || [];
    const stars = Object.values(done).filter((list) => list.length >= mission.steps.length).length;
    head.innerHTML = backHeader(pick(game, "titleAr", "titleEn"), t("kids"), `<span class="medallion">${stars ? num(stars) : "◇"}</span>`);
    head.querySelector("[data-back]").addEventListener("click", () => nav.back());
    body.innerHTML = `
      <div class="chips" id="missions">${missions
        .map((row, i) => `<button class="chip" data-mission="${i}" aria-pressed="${i === index}">${escape(row.title)}</button>`)
        .join("")}</div>
      <div class="card">
        <p class="eyebrow">${t("missionSteps")}</p>
        <div class="list" style="margin-top:var(--s2)">${mission.steps
          .map(
            (step, i) => `<button class="list-row" data-step="${i}" aria-pressed="${ticked.includes(i)}">
              <span class="num">${ticked.includes(i) ? "✓" : num(i + 1)}</span>
              <span class="grow"><span class="title" style="white-space:normal">${escape(step)}</span></span>
            </button>`,
          )
          .join("")}</div>
        ${mission.prompt ? `<p class="meta" style="margin-top:var(--s3)">${escape(mission.prompt)}</p>` : ""}
      </div>
      ${ticked.length >= mission.steps.length
        ? `<div class="card gold"><p class="eyebrow">${t("missionDone")}</p><p class="lead" style="margin:0">${t("missionDoneBody")}</p></div>`
        : ""}`;

    body.querySelector("#missions").addEventListener("click", (event) => {
      const chip = event.target.closest("[data-mission]");
      if (!chip) return;
      index = Number(chip.dataset.mission);
      draw();
    });
    body.querySelector(".list").addEventListener("click", (event) => {
      const button = event.target.closest("[data-step]");
      if (!button) return;
      const step = Number(button.dataset.step);
      const list = done[mission.slug] || [];
      done[mission.slug] = list.includes(step) ? list.filter((item) => item !== step) : [...list, step];
      save();
      draw();
    });
  };

  draw();
  return node;
}
