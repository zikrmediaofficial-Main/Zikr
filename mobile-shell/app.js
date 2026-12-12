// ZIKR app — bootstrap, the tab bar, the screen stack, and the one audio player.
//
// The navigation model is the app's own: five places a reader actually goes on a
// phone, in the order a phone is used — what is now, what I am reading, what I
// listen to, what I look things up in, and me. Everything else opens on top of
// that and closes back to it, so the reader never loses their place.

import { state, store, t, isAr, num, escape, el, bootstrapData, toast } from "./core.js";
import {
  todayScreen, readScreen, readerScreen, tafsirScreen, timesScreen, savedScreen,
} from "./views-reading.js";
import {
  listenScreen, libraryScreen, duasScreen, hadithScreen, hadithBookScreen,
  articlesScreen, articleScreen, prophetsScreen, youScreen,
} from "./views-library.js";

const TABS = ["today", "read", "listen", "library", "you"];
const GLYPHS = { today: "◔", read: "❖", listen: "♪", library: "▤", you: "☉" };

const SCREENS = {
  today: todayScreen,
  read: readScreen,
  listen: listenScreen,
  library: libraryScreen,
  you: youScreen,
  reader: readerScreen,
  tafsir: tafsirScreen,
  times: timesScreen,
  saved: savedScreen,
  duas: duasScreen,
  hadith: hadithScreen,
  "hadith-book": hadithBookScreen,
  articles: articlesScreen,
  article: articleScreen,
  prophets: prophetsScreen,
};

const screenNode = document.getElementById("screen");
const tabbarNode = document.getElementById("tabbar");

const nav = {
  async push(name, params = {}) {
    state.stack.push({ name, params });
    await nav.render();
  },
  back() {
    state.stack.pop();
    nav.render();
  },
  go(tab) {
    state.tab = tab;
    state.stack = [];
    nav.render();
  },
  async rerender() {
    state.stack = state.stack.slice(-1);
    await nav.render();
  },
  async render() {
    const top = state.stack[state.stack.length - 1];
    const name = top ? top.name : state.tab;
    const view = SCREENS[name] || SCREENS.today;
    try {
      const node = await view(nav, top ? top.params : {});
      screenNode.replaceChildren(node);
      screenNode.scrollTop = 0;
      window.scrollTo(0, 0);
    } catch (error) {
      console.error(error);
      screenNode.replaceChildren(el(`<p class="empty">${t("error")}<br><span class="meta">${escape(String(error.message || error))}</span></p>`));
    }
    nav.drawTabs();
    nav.drawPlayer();
  },
  drawTabs() {
    tabbarNode.innerHTML = TABS.map((tab) => {
      const active = state.stack.length === 0 && state.tab === tab;
      return `<button data-tab="${tab}" ${active ? 'aria-current="page"' : ""}>
        <span class="glyph">${GLYPHS[tab]}</span><span>${t(`tabs.${tab}`)}</span>
      </button>`;
    }).join("");
  },
  async playSurah(surah, ayah = null) {
    const meta = state.data.surahs.find((item) => item.n === surah);
    const index = await (await fetch("data/audio.json", { cache: "force-cache" })).json();
    const perSurah = index[surah] || {};
    const reciter = store.get("reciter", Object.keys(perSurah)[0]);
    const url = perSurah[reciter] || Object.values(perSurah)[0];
    if (!url) {
      toast(isAr() ? "لا يوجد تسجيل لهذه السورة" : "No recording for this surah");
      return;
    }
    if (!state.player) {
      const audio = new Audio();
      audio.preload = "none";
      audio.addEventListener("ended", () => {
        state.player.playing = false;
        nav.drawPlayer();
      });
      state.player = { audio, title: "", sub: "", playing: false };
    }
    const player = state.player;
    player.audio.src = url;
    player.title = isAr() ? meta.ar : meta.tr || meta.en;
    player.sub = ayah ? `${t("ayah")} ${num(ayah)}` : t("listen");
    player.playing = true;
    player.audio.play().catch(() => {
      player.playing = false;
      nav.drawPlayer();
      toast(isAr() ? "تعذر التشغيل" : "Playback failed");
    });
    nav.drawPlayer();
  },
  drawPlayer() {
    const existing = document.querySelector(".player");
    if (existing) existing.remove();
    const player = state.player;
    if (!player || !player.title) return;
    const node = el(`<div class="player">
      <button data-toggle aria-label="${player.playing ? t("pause") : t("play")}">${player.playing ? "❚❚" : "▶"}</button>
      <div class="grow"><div class="title">${escape(player.title)}</div><div class="sub">${escape(player.sub)}</div></div>
      <button data-close-player aria-label="${t("stop")}">✕</button>
    </div>`);
    node.querySelector("[data-toggle]").addEventListener("click", () => {
      if (player.playing) player.audio.pause();
      else player.audio.play();
      player.playing = !player.playing;
      nav.drawPlayer();
    });
    node.querySelector("[data-close-player]").addEventListener("click", () => {
      player.audio.pause();
      player.audio.src = "";
      player.title = "";
      player.playing = false;
      nav.drawPlayer();
    });
    document.getElementById("app").appendChild(node);
  },
};

tabbarNode.addEventListener("click", (event) => {
  const button = event.target.closest("[data-tab]");
  if (button) nav.go(button.dataset.tab);
});

async function start() {
  const savedLang = store.get("lang");
  state.lang = savedLang || (navigator.language || "ar").startsWith("ar") ? savedLang || "ar" : savedLang || "en";
  document.documentElement.lang = state.lang;
  document.documentElement.dir = isAr() ? "rtl" : "ltr";

  try {
    await bootstrapData();
  } catch (error) {
    screenNode.replaceChildren(el(`<p class="empty">${t("error")}<br><span class="meta">${escape(String(error.message || error))}</span></p>`));
    return;
  }

  nav.drawTabs();
  await nav.render();
}

start();

window.addEventListener("online", () => toast(isAr() ? "عاد الاتصال" : "Back online"));
