import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });

async function cost(path, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const meta = new Map();
  let bytes = 0;
  let count = 0;
  const byType = {};
  const list = [];
  cdp.on("Network.responseReceived", (e) => {
    meta.set(e.requestId, { url: e.response.url, type: e.type, status: e.response.status, mime: e.response.mimeType });
  });
  cdp.on("Network.loadingFinished", (e) => {
    const m = meta.get(e.requestId);
    if (!m) return;
    if (m.url.startsWith("data:")) return;
    count += 1;
    bytes += e.encodedDataLength;
    const t = m.type;
    byType[t] = byType[t] ?? { n: 0, bytes: 0 };
    byType[t].n += 1;
    byType[t].bytes += e.encodedDataLength;
    list.push({ url: m.url.replace("http://localhost:3300", ""), type: t, bytes: e.encodedDataLength });
  });
  await page.goto("http://localhost:3300" + path, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(4000);
  // a card that is on screen must not pull the next card's media
  const out = { path, width, requests: count, bytes, byType, list };
  await ctx.close();
  return out;
}

const results = [];
results.push(await cost("/tiyar", 390, 844));
results.push(await cost("/tiyar", 1280, 800));
results.push(await cost("/en/tiyar", 390, 844));
results.push(await cost("/en/tiyar", 1280, 800));
console.log(JSON.stringify(results, null, 1));
await browser.close();
