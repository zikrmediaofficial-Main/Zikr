// ZIKR app — the download manager the reader can see and control.

import { state, store, t, isAr, num, load, surahName, el, escape, toast, chev, backIcon, sheet, closeSheet } from "./core.js";
import {
  storedSurahs, storedSize, deleteStored, deleteAll, download, readQueue, writeQueue,
} from "./audio-store.js";

export function bytes(size) {
  if (!size) return isAr() ? "٠ م.ب" : "0 MB";
  const mb = size / 1024 / 1024;
  if (mb < 1) return isAr() ? `${num((size / 1024).toFixed(0))} ك.ب` : `${(size / 1024).toFixed(0)} KB`;
  const text = mb < 10 ? mb.toFixed(1) : mb.toFixed(0);
  return isAr() ? `${num(text.replace(".", "٫"))} م.ب` : `${text} MB`;
}

export async function reciterName(reciters, id) {
  const found = reciters.find((item) => item.id === id);
  return found ? (isAr() ? found.ar : found.en) : "";
}

// ------------------------------------------------------- before it starts
// A 1.6 GB queue is a decision about someone's data plan and someone's disk.
// Both are checked before a byte is fetched, not after.

export function connectionKind() {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!connection) return "unknown";
  if (connection.type) return connection.type;
  if (connection.effectiveType && /^(slow-)?2g$|^3g$/.test(connection.effectiveType)) return "cellular";
  return "unknown";
}

export async function freeSpace() {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate) return null;
    return Math.max(0, (estimate.quota || 0) - (estimate.usage || 0));
  } catch {
    return null;
  }
}

export async function preflight(neededBytes) {
  const wifiOnly = store.get("wifiOnly", true);
  const kind = connectionKind();
  if (wifiOnly && kind === "cellular") {
    return { ok: false, reason: isAr() ? "التنزيل موقوف على بيانات الموبايل. شغّل الواي فاي أو اسمح بالتنزيل على البيانات." : "Downloads are set to wifi only. Join wifi or allow mobile data." };
  }
  const free = await freeSpace();
  if (free !== null && neededBytes && free < neededBytes * 1.05) {
    return {
      ok: false,
      reason: isAr()
        ? `المساحة لا تكفي: تحتاج ${bytes(neededBytes)} والمتاح ${bytes(free)}.`
        : `Not enough space: needs ${bytes(neededBytes)}, ${bytes(free)} free.`,
    };
  }
  return { ok: true, free, kind };
}

// --------------------------------------------------------------- the queue

export async function runQueue(nav) {
  const queue = readQueue();
  if (!queue || queue.state !== "running") return;
  const audio = await load("audio.json");
  const reciter = queue.reciter;
  while (true) {
    const next = queue.pending.find((item) => !queue.done.includes(item));
    if (!next) {
      writeQueue({ ...queue, state: "done", current: null });
      nav.refreshDownloads?.();
      toast(isAr() ? "اكتمل تنزيل المكتبة" : "Library download finished");
      return;
    }
    const url = audio[next]?.[reciter] || Object.values(audio[next] || {})[0];
    if (!url) {
      queue.done.push(next);
      writeQueue(queue);
      continue;
    }
    queue.current = next;
    writeQueue(queue);
    nav.refreshDownloads?.();
    try {
      await download(reciter, next, url, (progress) => {
        nav.onDownloadProgress?.(next, progress, queue);
      });
      queue.done.push(next);
      writeQueue(queue);
    } catch (error) {
      if (error?.name === "AbortError") return;
      writeQueue({ ...queue, state: "paused", error: String(error.message || error) });
      nav.refreshDownloads?.();
      return;
    }
  }
}

export function startQueue(reciter, surahs) {
  const queue = { reciter, pending: surahs, done: [], state: "running", current: null, startedAt: Date.now() };
  writeQueue(queue);
  return queue;
}

export function stopQueue() {
  const queue = readQueue();
  if (queue) writeQueue({ ...queue, state: "paused", current: null });
}

// ------------------------------------------------------------- the screen

export async function downloadsScreen(nav) {
  const [audio, reciters, sizes] = await Promise.all([
    load("audio.json"),
    load("reciters.json"),
    load("audio-sizes.json").catch(() => ({})),
  ]);
  const ALAFASY = "f00ef793-1e1f-4adc-b65e-5151d9dd64b3";
  const reciter = store.get("reciter", reciters.find((r) => r.id === ALAFASY)?.id || reciters[0]?.id);
  const node = el(`<section>
    <div class="reader-head">
      <button class="icon-btn" data-back aria-label="${t("back")}">${backIcon}</button>
      <div style="flex:1"><p class="eyebrow" style="margin:0">${t("library")}</p><h1 style="font-size:var(--t-title);margin:0">${isAr() ? "الاستماع على الجهاز" : "Audio on this device"}</h1></div>
    </div>
    <div id="dl-body"><p class="meta">${t("loading")}</p></div>
  </section>`);

  const totalAll = Object.values(sizes).reduce((sum, value) => sum + Number(value || 0), 0);

  const draw = async () => {
    const body = node.querySelector("#dl-body");
    const [rows, used, free] = await Promise.all([storedSurahs(), storedSize(), freeSpace()]);
    const queue = readQueue();
    const storedSet = new Set(rows.filter((row) => row.reciter === reciter).map((row) => row.surah));
    const progress =
      queue && queue.state !== "done"
        ? Math.round(((queue.done.length || 0) / Math.max(1, queue.pending.length)) * 100)
        : null;

    body.innerHTML = `
      <div class="card gold">
        <p class="eyebrow">${isAr() ? "المساحة المستخدمة" : "Space used"}</p>
        <div class="row between">
          <h2 class="display" style="margin:0">${bytes(used)}</h2>
          <span class="meta">${num(rows.length)} ${isAr() ? "سورة" : "surahs"}</span>
        </div>
        <p class="meta">${isAr() ? "المكتبة كاملة" : "Whole library"}: ${bytes(totalAll)} · ${escape(await reciterName(reciters, reciter))}</p>
        ${
          queue && queue.state === "running"
            ? `<p class="meta" style="margin-top:var(--s3)">${isAr() ? "جارٍ التنزيل" : "Downloading"} ${num(queue.done.length)}/${num(queue.pending.length)} · ${num(progress)}%</p>
               <button class="btn ghost block" style="margin-top:var(--s3)" data-stop>${isAr() ? "إيقاف مؤقت" : "Pause"}</button>`
            : queue && queue.state === "paused"
              ? `<p class="meta" style="margin-top:var(--s3)">${isAr() ? "متوقف عند" : "Paused at"} ${num(queue.done.length)}/${num(queue.pending.length)}</p>
                 <button class="btn block" style="margin-top:var(--s3)" data-resume>${isAr() ? "أكمل التنزيل" : "Resume"}</button>`
              : `<button class="btn block" style="margin-top:var(--s4)" data-download-all>${isAr() ? "نزّل المكتبة كاملة" : "Download the whole library"}</button>`
        }
        <p class="meta" style="margin-top:var(--s3)">${
          isAr()
            ? "التلاوات ليست داخل التطبيق: كل سورة تُنزَّل من مصدرها عند طلبك، ويُكمل التنزيل من حيث توقف لو أغلقت التطبيق."
            : "The recordings are not inside the app: each surah is downloaded from its source when you ask, and it resumes where it stopped if you close the app."
        }</p>
        <label class="row between" style="margin-top:var(--s4);gap:var(--s3)">
          <span class="lead" style="margin:0">${isAr() ? "على الواي فاي فقط" : "Wifi only"}</span>
          <input type="checkbox" data-wifi ${store.get("wifiOnly", true) ? "checked" : ""} style="width:24px;height:24px;accent-color:#d8b75b" />
        </label>
        <p class="meta">${isAr() ? "المتاح على الجهاز" : "Free on this device"}: ${free === null ? "—" : bytes(free)}</p>
      </div>

      <div class="list" id="stored"></div>
      ${rows.length ? `<button class="btn ghost block" style="margin-top:var(--s4)" data-delete-all>${isAr() ? "احذف كل ما نُزّل" : "Delete everything downloaded"}</button>` : ""}
    `;

    const stored = body.querySelector("#stored");
    if (!rows.length) {
      stored.innerHTML = `<p class="empty">${isAr() ? "لم تنزّل شيئًا بعد. نزّل سورة من شاشة الاستماع أو من المشغّل." : "Nothing downloaded yet. Download a surah from Listen or from the player."}</p>`;
    } else {
      const surahs = state.data.surahs;
      stored.innerHTML = rows
        .slice()
        .sort((a, b) => a.surah - b.surah)
        .map((row) => {
          const meta = surahs.find((item) => item.n === row.surah);
          return `<div class="list-row">
            <span class="num">${num(row.surah)}</span>
            <span class="grow"><span class="title">${escape(meta ? surahName(meta) : row.surah)}</span><span class="sub">${bytes(row.size)}</span></span>
            <button class="icon-btn" data-delete="${row.surah}" aria-label="${isAr() ? "حذف" : "Delete"}">✕</button>
          </div>`;
        })
        .join("");
    }

    body.querySelectorAll("[data-delete]").forEach((button) =>
      button.addEventListener("click", async () => {
        await deleteStored(reciter, Number(button.dataset.delete));
        draw();
      }),
    );
    const wifi = body.querySelector("[data-wifi]");
    if (wifi)
      wifi.addEventListener("change", () => {
        store.write({ wifiOnly: wifi.checked });
        toast(isAr() ? (wifi.checked ? "التنزيل على الواي فاي فقط" : "التنزيل مسموح على البيانات") : wifi.checked ? "Wifi only" : "Mobile data allowed");
      });
    const delAll = body.querySelector("[data-delete-all]");
    if (delAll)
      delAll.addEventListener("click", async () => {
        await deleteAll();
        writeQueue(null);
        draw();
      });
    const all = body.querySelector("[data-download-all]");
    if (all)
      all.addEventListener("click", async () => {
        const pending = state.data.surahs.map((surah) => surah.n).filter((n) => !storedSet.has(n));
        const needed = pending.reduce((sum, n) => sum + Number(sizes[n] || 0), 0);
        const check = await preflight(needed);
        if (!check.ok) {
          toast(check.reason);
          return;
        }
        const queue = startQueue(reciter, pending);
        toast(isAr() ? `بدأ تنزيل ${num(pending.length)} سورة` : `Downloading ${pending.length} surahs`);
        draw();
        void runQueue(nav);
      });
    const stop = body.querySelector("[data-stop]");
    if (stop)
      stop.addEventListener("click", () => {
        stopQueue();
        draw();
      });
    const resume = body.querySelector("[data-resume]");
    if (resume)
      resume.addEventListener("click", () => {
        const queue = readQueue();
        if (queue) writeQueue({ ...queue, state: "running" });
        draw();
        void runQueue(nav);
      });
  };

  node.querySelector("[data-back]").addEventListener("click", () => nav.back());
  await draw();
  return node;
}

// ------------------------------------------------- a surah's own download

export async function downloadSurah(reciter, surah, onProgress) {
  const audio = await load("audio.json");
  const url = audio[surah]?.[reciter] || Object.values(audio[surah] || {})[0];
  if (!url) throw new Error("no recording");
  return download(reciter, surah, url, onProgress);
}
