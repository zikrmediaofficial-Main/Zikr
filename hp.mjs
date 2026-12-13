import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const states = [
  ['first-time', {}],
  ['returning', {
    'zikr:mushaf:position': JSON.stringify({ page: 234, surah: 'البقرة', at: Date.now() }),
    'zikr_quran_wird:anonymous': JSON.stringify({ dailyTarget: 20, position: 120, khatmaCount: 0, todayCount: 6, todayDate: new Date().toISOString().slice(0,10), streak: 3, lastStreakDate: '' }),
  }],
];
for (const [name, seed] of states) {
  for (const [w,h,tag] of [[1280,900,'1280'],[390,844,'390']]) {
    const c = await b.newContext({ viewport:{width:w,height:h} });
    const p = await c.newPage();
    if (Object.keys(seed).length) {
      await p.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, seed);
    }
    const errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,90)));
    await p.goto('http://localhost:3100/', { waitUntil:'domcontentloaded', timeout:60000 });
    await p.waitForTimeout(3000);
    const m = await p.evaluate(() => {
      const h = document.getElementById('personal-heading');
      const sec = h ? h.closest('section') : null;
      if (!sec) return {found:false};
      const cards = [...sec.querySelectorAll('a')].map(a=>({t:a.textContent.replace(/\s+/g,' ').trim().slice(0,70), href:a.getAttribute('href')}));
      const r = sec.getBoundingClientRect();
      return {found:true, greeting:h.textContent.trim(), h:Math.round(r.height), top:Math.round(r.top), cards};
    });
    console.log(name, tag, JSON.stringify(m), errs.length?('ERR '+errs[0]):'');
    if (tag==='1280' || tag==='390') {
      const sec = await p.$('#personal-heading');
      const el = sec ? await p.evaluateHandle(() => document.getElementById('personal-heading').closest('section')) : null;
      if (el) await el.asElement().screenshot({ path:`/downloads/zikr-compare/personal-${name}-${tag}.png` });
    }
    await c.close();
  }
}
await b.close();
