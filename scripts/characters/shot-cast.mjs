import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const res = await page.goto('http://127.0.0.1:3000/kids/characters', { waitUntil: 'networkidle', timeout: 90000 });
await page.evaluate(async () => {
  const step = window.innerHeight * 0.8;
  for (let y = 0; y < document.body.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)); }
  window.scrollTo(0, 0);
});
await page.waitForLoadState('networkidle');
await page.waitForTimeout(600);
const broken = await page.evaluate(() => Array.from(document.images).filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src));
const cards = await page.getByRole('heading', { level: 3 }).count();
const names = await page.getByRole('heading', { level: 3 }).allInnerTexts();
await page.screenshot({ path: '/downloads/cast-desktop.png', fullPage: true });
console.log(JSON.stringify({ status: res?.status(), cards, hasMaryam: names.includes('مريم'), broken, errors: errors.slice(0, 3) }));
await browser.close();
