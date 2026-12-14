import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const api = []; const errs = []; const statics = [];
page.on("response", async r => {
  const u = r.url();
  if (u.includes("/api/search")) { let b = ""; try { b = (await r.text()).slice(0, 80); } catch {} api.push(r.status() + " " + b); }
  if (u.includes("_next/static")) statics.push(r.status());
});
page.on("pageerror", e => errs.push(String(e).slice(0, 200)));
page.on("console", m => { if (m.type() === "error") errs.push("c:" + m.text().slice(0, 120)); });
const resp = await page.goto("https://zikrmediaofficial.dpdns.org/search?q=%D8%A7%D9%84%D8%B5%D9%84%D8%A7%D8%A9", { waitUntil: "load", timeout: 60000 }).catch(e => ({ status: () => "ERR" }));
await page.waitForTimeout(6000);
const info = await page.evaluate(() => ({
  len: document.body.innerText.trim().length,
  text: document.body.innerText.replace(/\n+/g, " | ").slice(0, 400),
  inputVal: document.querySelector('input[type="text"]')?.value,
  scripts: document.querySelectorAll("script[src]").length,
}));
console.log("status", resp.status());
console.log(JSON.stringify(info, null, 1));
console.log("api:", JSON.stringify(api));
console.log("statics:", statics.length, "non200:", statics.filter(s => s !== 200).length);
console.log("errs:", JSON.stringify(errs.slice(0, 5)));
await browser.close();
