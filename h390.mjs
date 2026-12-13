import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const p = await b.newPage({ viewport:{width:390,height:844} });
await p.goto('http://localhost:3100/', { waitUntil:'domcontentloaded', timeout:60000 });
await p.waitForTimeout(2500);
const m = await p.evaluate(() => {
  const hero = document.querySelector('[data-hero-avatar-slot]')?.closest('section') || document.querySelector('section');
  const r = hero.getBoundingClientRect();
  const q = (s) => { const el = document.querySelector(s); if(!el) return null; const b = el.getBoundingClientRect(); return {top:Math.round(b.top), bottom:Math.round(b.bottom), h:Math.round(b.height)}; };
  return { hero:{top:Math.round(r.top), bottom:Math.round(r.bottom), h:Math.round(r.height)},
           h1:q('h1'), para:q('h1 + p'), search:q('#home-search'), form:q('form[role=search]'),
           essentials:q('section[aria-label="الأساسيات"]'), personal:q('#personal-heading') };
});
console.log(JSON.stringify(m,null,1));
await b.close();
