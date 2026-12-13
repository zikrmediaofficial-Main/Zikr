import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:3200";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });

async function shoot(path, out, width, height, scale, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    isMobile: width < 500,
    hasTouch: width < 500,
    locale: opts.locale ?? "ar",
  });
  const page = await ctx.newPage();
  await page.goto(base + path, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1200);
  if (opts.scrollTo) {
    await page.evaluate((id) => {
      const el = document.querySelector(`[data-card-id="${id}"]`);
      if (el) el.scrollIntoView({ block: "start" });
    }, opts.scrollTo);
    await page.waitForTimeout(900);
  }
  if (opts.toIndex !== undefined) {
    await page.evaluate((i) => {
      const stream = document.querySelector(".tiyar__stream");
      if (stream) stream.scrollTop = i * stream.clientHeight;
    }, opts.toIndex);
    await page.waitForTimeout(900);
  }
  if (opts.oneSnap) {
    await page.evaluate(() => {
      const stream = document.querySelector(".tiyar__stream");
      if (stream) stream.scrollBy({ top: stream.clientHeight, behavior: "instant" });
    });
    await page.waitForTimeout(900);
  }
  await page.screenshot({ path: out });
  await ctx.close();
  return out;
}

// measure every card for overflow of the text block inside its body
async function measure(path, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 500 });
  const page = await ctx.newPage();
  await page.goto(base + path, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1000);
  const rows = await page.evaluate(() => {
    const out = [];
    for (const card of document.querySelectorAll(".card")) {
      const body = card.querySelector(".card__body");
      const script = card.querySelector(".card__script");
      if (!body || !script) continue;
      const b = body.getBoundingClientRect();
      const s = script.getBoundingClientRect();
      out.push({
        id: card.dataset.cardId,
        kind: [...card.classList].find((c) => c.startsWith("card--") && c !== "card--scene"),
        cls: [...script.classList].find((c) => c.startsWith("card__script--")) ?? "long",
        px: Math.round(parseFloat(getComputedStyle(script).fontSize)),
        lines: Math.round(s.height / (parseFloat(getComputedStyle(script).lineHeight) || 1)),
        fillPct: Math.round((s.height / b.height) * 100),
        overflows: s.height > b.height + 1 || s.width > b.width + 1 || s.top < b.top - 1 || s.bottom > b.bottom + 1,
        widthOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      });
    }
    return out;
  });
  await ctx.close();
  return rows;
}

// what is the badge at bottom-left?
async function badge(path) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(base + path, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const portals = [...document.querySelectorAll("nextjs-portal")].map((p) => {
      const r = p.getBoundingClientRect();
      return { rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, shadow: !!p.shadowRoot };
    });
    // deepest element under the badge point
    const el = document.elementFromPoint(28, window.innerHeight - 28);
    const chain = [];
    let n = el;
    while (n && chain.length < 6) { chain.push(n.tagName.toLowerCase() + (n.className && typeof n.className === "string" ? "." + n.className.split(" ").slice(0,2).join(".") : "")); n = n.parentElement ?? n.getRootNode()?.host ?? null; }
    return { portals, underBadge: chain };
  });
  await ctx.close();
  return info;
}

const which = process.argv[3] ?? "all";
if (which === "all" || which === "frames") {
  await shoot("/tiyar", "/downloads/feed/tiyar-390.png", 390, 844, 2);
  await shoot("/tiyar", "/downloads/feed/tiyar-1280.png", 1280, 800, 1);
  await shoot("/tiyar", "/downloads/feed/tiyar-second-390.png", 390, 844, 2, { oneSnap: true });
  await shoot("/tiyar", "/downloads/feed/tiyar-seerah-390.png", 390, 844, 2, { toIndex: 22 });
  await shoot("/tiyar", "/downloads/feed/tiyar-prophet-390.png", 390, 844, 2, { toIndex: 30 });
  await shoot("/tiyar", "/downloads/feed/tiyar-hadith-390.png", 390, 844, 2, { toIndex: 6 });
  await shoot("/tiyar", "/downloads/feed/tiyar-battle-390.png", 390, 844, 2, { scrollTo: "battle-badr" });
  await shoot("/tiyar", "/downloads/feed/tiyar-hadith-chain-390.png", 390, 844, 2, { scrollTo: "hadith-chain-muslim-102" });
  await shoot("/en/tiyar", "/downloads/feed/tiyar-en-390.png", 390, 844, 2, { locale: "en" });
}
if (which === "all" || which === "measure") {
  const a = await measure("/tiyar", 390, 844);
  const b = await measure("/tiyar", 1280, 800);
  const c = await measure("/en/tiyar", 390, 844);
  const e = await measure("/en/tiyar", 1280, 800);
  console.log(JSON.stringify({ ar390: a, ar1280: b, en390: c, en1280: e }, null, 1));
}
if (which === "all" || which === "badge") {
  console.log(JSON.stringify(await badge("/en/tiyar"), null, 1));
}
await browser.close();
