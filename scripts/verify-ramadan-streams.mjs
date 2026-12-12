/**
 * Probes every stream the Ramadan section can play, and every official player page
 * it links to, so a dead host is found here rather than by a reader during Ramadan.
 *
 *   node scripts/verify-ramadan-streams.mjs            reachability from the server
 *   node scripts/verify-ramadan-streams.mjs --browser  does an audio element load it
 *
 * The two checks disagree, and the browser one is the one that matters: a stream
 * that answers 200 from curl can still refuse to play in a page (a redirect to a
 * plain-http host is blocked as mixed content on an https page). Run both before
 * changing ramadan-streams.ts.
 *
 * A stream passes the server check when the request answers 200/206 with an audio
 * content type and hands back bytes, and the browser check when an audio element
 * reaches loadedmetadata. A link passes when the page answers 200. Anything else
 * exits non-zero and names the entry, because a station that cannot play must be
 * removed from the list rather than left in it.
 */
import { readFileSync } from "node:fs";

const SOURCES = [
  new URL("../src/features/ramadan/data/ramadan-streams.ts", import.meta.url),
  // The shipped audio feature's own list. It is checked here because a station that
  // answers nothing is a defect wherever it is offered.
  new URL("../src/features/audio/services/radio.ts", import.meta.url),
];
const TIMEOUT_MS = 15_000;
const BROWSER_MODE = process.argv.includes("--browser");

function readStreams() {
  const entries = [];
  for (const file of SOURCES) {
    const source = readFileSync(file, "utf8");
    const blocks = source.split(/\{\s*\n\s*id: "/).slice(1);
    for (const block of blocks) {
      const id = block.slice(0, block.indexOf('"'));
      const url = /(?:streamUrl|url): "([^"]+)"/.exec(block)?.[1];
      const fallbackUrl = /fallbackUrl: "([^"]+)"/.exec(block)?.[1];
      const delivery = /delivery: "([^"]+)"/.exec(block)?.[1] ?? "audio";
      if (url) entries.push({ id, url, fallbackUrl, delivery });
    }
  }
  return entries;
}

async function probeAudio(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "ZikrRamadanStreamCheck/1.0", Range: "bytes=0-8000" },
      redirect: "follow",
      signal: controller.signal,
    });
    const contentType = response.headers.get("content-type") ?? "";
    let bytes = 0;
    if (response.body) {
      const reader = response.body.getReader();
      const { value } = await reader.read();
      bytes = value ? value.length : 0;
      await reader.cancel().catch(() => undefined);
    }
    const ok =
      (response.status === 200 || response.status === 206) &&
      /audio|mpeg|aac|ogg|mpegurl/i.test(contentType) &&
      bytes > 0;
    return { ok, detail: `${response.status} ${contentType || "no content-type"} ${bytes}B` };
  } catch (error) {
    return { ok: false, detail: `${error.name}: ${String(error.message).slice(0, 80)}` };
  } finally {
    clearTimeout(timer);
  }
}

async function probePage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, redirect: "follow", signal: controller.signal });
    return { ok: response.status === 200, detail: String(response.status) };
  } catch (error) {
    return { ok: false, detail: `${error.name}: ${String(error.message).slice(0, 80)}` };
  } finally {
    clearTimeout(timer);
  }
}

async function probeInBrowser(url) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const verdict = await page.evaluate(
      (src) =>
        new Promise((resolve) => {
          // An HLS playlist needs an element that speaks HLS: a video element on
          // iOS and Android. Testing it as audio would report a false failure.
          const element = /\.m3u8(\?|$)/i.test(src) ? document.createElement("video") : new Audio();
          element.preload = "auto";
          const done = (label) => resolve(`${label} readyState=${element.readyState} error=${element.error?.code ?? "none"}`);
          element.addEventListener("error", () => done("FAIL"));
          element.addEventListener("loadedmetadata", () => done("ok"));
          setTimeout(() => done("FAIL timeout"), 10_000);
          element.src = src;
          element.load();
        }),
      url,
    );
    return { ok: verdict.startsWith("ok"), detail: verdict };
  } catch (error) {
    return { ok: false, detail: `${error.name}: ${String(error.message).slice(0, 80)}` };
  } finally {
    await browser.close();
  }
}

const streams = readStreams();
if (streams.length === 0) {
  console.error("No streams found in ramadan-streams.ts — the parser or the file changed shape.");
  process.exit(1);
}

let failures = 0;
for (const stream of streams) {
  const check = stream.delivery === "link" ? probePage : BROWSER_MODE ? probeInBrowser : probeAudio;
  const primary = await check(stream.url);
  let line = `${primary.ok ? "ok  " : "FAIL"} ${stream.id.padEnd(18)} ${primary.detail.padEnd(34)} ${stream.url}`;
  if (!primary.ok && stream.fallbackUrl) {
    const fallback = await check(stream.fallbackUrl);
    line += `\n     fallback ${fallback.ok ? "ok" : "FAIL"} ${fallback.detail} ${stream.fallbackUrl}`;
    if (fallback.ok) continue;
  }
  if (!primary.ok) failures += 1;
  console.log(line);
}

if (failures > 0) {
  console.error(`\n${failures} stream(s) did not play. Remove or replace them before shipping.`);
  process.exit(1);
}
console.log(`\nAll ${streams.length} entries answered.`);
