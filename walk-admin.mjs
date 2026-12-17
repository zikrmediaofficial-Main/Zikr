import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = 'https://zikrmediaofficial.dpdns.org';
const actionLink = fs.readFileSync('/tmp/action-link.txt', 'utf8').trim();
const routes = fs.readFileSync('/tmp/admin-routes.txt', 'utf8').split('\n').map(s => s.trim()).filter(Boolean);
const out = [];
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();

let signedIn = false;
try {
  await page.goto(actionLink, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4000);
  const cookies = await ctx.cookies();
  signedIn = cookies.some(c => /auth-token/.test(c.name) && c.value.length > 20);
} catch (e) {
  out.push({ step: 'signin', error: String(e).slice(0, 200) });
}
console.log('signedIn=' + signedIn + ' cookies=' + (await ctx.cookies()).length);

for (const route of routes) {
  const slug = route.replace(/^\//, '').replace(/[^a-zA-Z0-9]+/g, '-') || 'root';
  const rec = { route, slug, status: 0, title: '', textLen: 0, text: '', shots: [] };
  try {
    const resp = await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
    rec.status = resp ? resp.status() : 0;
    await page.waitForTimeout(3500);
    rec.title = (await page.title()).slice(0, 120);
    const body = await page.evaluate(() => document.body ? document.body.innerText : '');
    rec.textLen = body.length;
    rec.text = body.slice(0, 400).replace(/\s+/g, ' ');
    const file = `/downloads/walk/${String(routes.indexOf(route)).padStart(2, '0')}-${slug}.png`;
    await page.screenshot({ path: file, fullPage: false });
    rec.shots.push(file);
  } catch (e) {
    rec.error = String(e).slice(0, 200);
  }
  out.push(rec);
  console.log(route + ' ' + rec.status + ' ' + rec.textLen);
}
fs.writeFileSync('/tmp/walk-out.json', JSON.stringify({ base: BASE, signedIn, at: new Date().toISOString(), routes: out }, null, 1));
await browser.close();
