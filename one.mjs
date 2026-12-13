import { chromium } from 'playwright';
const [url, w, h, tag] = process.argv.slice(2);
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const p = await b.newPage({ viewport:{width:+w,height:+h}, deviceScaleFactor:1 });
await p.goto(url, { waitUntil:'domcontentloaded', timeout:60000 });
await p.waitForTimeout(4000);
await p.addStyleTag({ content:'html{scroll-behavior:auto!important} *{animation:none!important;transition:none!important}' });
const H = await p.evaluate(() => document.documentElement.scrollHeight);
const SW = await p.evaluate(() => document.documentElement.scrollWidth);
await p.screenshot({ path:`/downloads/zikr-compare/${tag}-full.png`, fullPage:true });
await p.screenshot({ path:`/downloads/zikr-compare/${tag}-fold.png` });
console.log(tag, 'height', H, 'scrollWidth', SW);
await b.close();
