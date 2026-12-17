import { chromium } from 'playwright';
const b = await chromium.launch({ headless: true, args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await b.newContext({
  viewport: { width: 1280, height: 900 },
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  locale: 'en-US',
});
const p = await ctx.newPage();
const r = await p.goto('https://zikrmediaofficial.dpdns.org/admin', { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForTimeout(3000);
console.log('status', r && r.status(), 'url', p.url().slice(0,80));
console.log('title', (await p.title()).slice(0,80));
console.log('body', (await p.evaluate(()=>document.body.innerText)).slice(0,150).replace(/\s+/g,' '));
await p.screenshot({ path: '/tmp/cftest.png' });
await b.close();
