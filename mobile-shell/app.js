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
  articlesScreen, articleScreen, prophetsScreen, prophetScreen, youScreen,
} from "./views-library.js";
import { downloadsScreen, downloadSurah, runQueue } from "./views-downloads.js";
import { battlesScreen, historyDetailScreen } from "./views-history.js";
import { mushafScreen } from "./views-mushaf.js";
import { tiyarScreen } from "./views-tiyar.js";
import { searchScreen } from "./views-search.js";
import { kidsScreen, gameAboutScreen, memoryScreen, quizScreen, puzzleScreen, wuduScreen, cleanupScreen, missionsScreen } from "./views-kids.js";
import { isStored, objectUrl, storedSize } from "./audio-store.js";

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
  prophet: prophetScreen,
  battles: battlesScreen,
  tiyar: tiyarScreen,
  mushaf: mushafScreen,
  search: searchScreen,
  kids: kidsScreen,
  "game-about": gameAboutScreen,
  memory: memoryScreen,
  quiz: quizScreen,
  puzzle: puzzleScreen,
  wudu: wuduScreen,
  cleanup: cleanupScreen,
  missions: missionsScreen,
  "history-detail": historyDetailScreen,
  downloads: downloadsScreen,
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
    const ALAFASY = "f00ef793-1e1f-4adc-b65e-5151d9dd64b3";
    const reciter = store.get("reciter", perSurah[ALAFASY] ? ALAFASY : Object.keys(perSurah)[0]);
    const remote = perSurah[reciter] || Object.values(perSurah)[0];
    if (!remote) {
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
    // A surah already on the phone plays from the phone; otherwise it streams and
    // the player says so, so the reader knows what the network is doing.
    const local = await objectUrl(reciter, surah);
    player.audio.src = local || remote;
    player.reciter = reciter;
    player.surah = surah;
    player.remote = remote;
    player.local = Boolean(local);
    player.title = isAr() ? meta.ar : meta.tr || meta.en;
    player.sub = `${local ? (isAr() ? "من الجهاز" : "on device") : isAr() ? "بث" : "streaming"}${ayah ? ` · ${t("ayah")} ${num(ayah)}` : ""}`;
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
    const downloadLabel = player.local ? "" : player.downloading ? `${player.progress || 0}%` : "⤓";
    const node = el(`<div class="player">
      <button data-toggle aria-label="${player.playing ? t("pause") : t("play")}">${player.playing ? "❚❚" : "▶"}</button>
      <div class="grow"><div class="title">${escape(player.title)}</div><div class="sub">${escape(player.sub)}</div></div>
      ${player.local ? "" : `<button data-download aria-label="${isAr() ? "نزّل هذه السورة" : "Download this surah"}">${downloadLabel}</button>`}
      <button data-close-player aria-label="${t("stop")}">✕</button>
    </div>`);
    node.querySelector("[data-toggle]").addEventListener("click", () => {
      if (player.playing) player.audio.pause();
      else player.audio.play();
      player.playing = !player.playing;
      nav.drawPlayer();
    });
    const downloadButton = node.querySelector("[data-download]");
    if (downloadButton)
      downloadButton.addEventListener("click", async () => {
        console.info("[audio] download clicked", player.reciter, player.surah);
        if (player.downloading) return;
        player.downloading = true;
        player.progress = 0;
        // Stop streaming the same file while it is being fetched to disk: two
        // transfers of one recording compete for the same link, and the reader
        // hears the network twice. It resumes from the stored copy when done.
        player.resumeAfterDownload = player.playing;
        player.audio.pause();
        player.playing = false;
        nav.drawPlayer();
        try {
          await downloadSurah(player.reciter, player.surah, (progress) => {
            if (progress.total) player.progress = Math.round((progress.received / progress.total) * 100);
            nav.drawPlayer();
          });
          player.local = true;
          player.downloading = false;
          player.sub = isAr() ? "من الجهاز" : "on device";
          if (player.resumeAfterDownload) {
            player.playing = true;
            player.resumeAfterDownload = false;
          }
          toast(isAr() ? "نُزّلت السورة" : "Surah downloaded");
          const local = await objectUrl(player.reciter, player.surah);
          if (local) {
            player.audio.src = local;
            if (player.playing) player.audio.play().catch(() => {});
          }
        } catch (error) {
          player.downloading = false;
          // A failed download says why. Silence here reads as "nothing happened".
          console.error("[audio] download failed", error);
          toast(`${isAr() ? "تعذر التنزيل" : "Download failed"}: ${String(error?.message || error).slice(0, 60)}`);
        }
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
