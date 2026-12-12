import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const p = await b.newPage({ viewport:{width:1280,height:900} });
await p.goto('http://localhost:3100/kids', { waitUntil:'domcontentloaded', timeout:60000 });
await p.waitForTimeout(2000);
const out = await p.evaluate(() => {
  const img = [...document.querySelectorAll('main img')].find(i=>i.currentSrc.includes('kids-1024'));
  const plate = img.parentElement;
  const cs = getComputedStyle(plate);
  return { cls: plate.className, bg: cs.backgroundColor, w: Math.round(plate.getBoundingClientRect().width), h: Math.round(plate.getBoundingClientRect().height), imgW: Math.round(img.getBoundingClientRect().width) };
});
console.log(JSON.stringify(out));
await b.close();
