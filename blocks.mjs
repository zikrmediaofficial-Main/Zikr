import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const ids = ['today-heading','quick-start-heading','guided-heading','editorial-heading','seasons-heading','destinations-heading','tools-heading','social-heading'];
for (const [w,h,tag] of [[1280,900,'1280'],[390,844,'390']]) {
  const p = await b.newPage({ viewport:{width:w,height:h} });
  await p.goto('http://localhost:3100/', { waitUntil:'domcontentloaded', timeout:60000 });
  await p.waitForTimeout(3000);
  await p.addStyleTag({content:'html{scroll-behavior:auto!important}'});
  // 1. hero = first section inside main content
  const hero = await p.evaluateHandle(() => {
    const first = document.querySelector('[data-hero-avatar-slot]');
    return first ? first.closest('section') : document.querySelector('section');
  });
  const heroEl = hero.asElement();
  if (heroEl) await heroEl.screenshot({ path:`/downloads/zikr-compare/blk1-hero-${tag}.png` });
  let i = 2;
  for (const id of ids) {
    const handle = await p.evaluateHandle((hid) => { const el = document.getElementById(hid); return el ? el.closest('section') : null; }, id);
    const el = handle.asElement();
    if (!el) { console.log('missing', id); continue; }
    await el.screenshot({ path:`/downloads/zikr-compare/blk${i}-${id.replace('-heading','')}-${tag}.png` });
    i++;
  }
  // extras: essentials + personal
  for (const [sel,name] of [['section[aria-label="الأساسيات"]','essentials'], ['#personal-heading','personal']]) {
    const handle = await p.evaluateHandle((s) => { const el = document.querySelector(s); return el ? (el.closest('section') || el) : null; }, sel);
    const el = handle.asElement();
    if (el) await el.screenshot({ path:`/downloads/zikr-compare/extra-${name}-${tag}.png` });
  }
  await p.close();
}
await b.close();
console.log('done');
