// Usage: node scripts/audit-request-inventory.mjs <baseUrl> <out.json>
// Every request a page view makes, grouped by whether it invokes the Worker.
// Needs a server started from this repo and playwright's chromium.
import { chromium } from 'playwright';
const [base, _out] = process.argv.slice(2);
const routes = ['/', '/library', '/kids', '/quran', '/videos'];
let browser;
try { browser = await chromium.launch({ args: ['--no-sandbox','--disable-dev-shm-usage'] }); }
catch { browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox','--disable-dev-shm-usage'] }); }
const out_rows = [];
for (const route of routes) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const reqs = [];
  page.on('request', (r) => reqs.push({ url: r.url(), type: r.resourceType(), method: r.method() }));
  await page.goto(base + route, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(4000);
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < Math.min(h, 3000); y += 500) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(200); }
  await page.waitForTimeout(2500);
  const cat = (u) => {
    const p = new URL(u).pathname;
    if (p.startsWith('/_next/image')) return 'image-optimizer(WORKER)';
    if (p.startsWith('/api/')) return 'api(WORKER)';
    if (p.startsWith('/_next/static')) return 'js-css-chunks(static)';
    if (p.startsWith('/_next/')) return 'next-other';
    if (/\.(png|jpg|jpeg|webp|avif|svg|ico)$/i.test(p)) return 'public-image(static)';
    if (/\.(woff2?|ttf)$/i.test(p)) return 'font(static)';
    if (p === '/sw.js' || p === '/manifest.webmanifest') return 'sw-manifest(static)';
    if (p === route) return 'page-html';
    return 'other:' + p;
  };
  const counts = {};
  const uniq = new Set();
  for (const r of reqs) { const k = cat(r.url); counts[k] = (counts[k] || 0) + 1; uniq.add(r.url); }
  out_rows.push({ route, total: reqs.length, distinct: uniq.size, counts });
  await ctx.close();
  console.error('done', route);
}
await browser.close();
console.log(JSON.stringify(out_rows, null, 1));
