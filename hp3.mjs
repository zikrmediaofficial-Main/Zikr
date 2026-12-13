import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const today=new Date(); const iso=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
const seed = {'zikr:mushaf:position': JSON.stringify({page:234,surah:'البقرة',at:Date.now()}),'zikr_quran_wird:anonymous': JSON.stringify({dailyTarget:20,position:120,khatmaCount:0,todayCount:6,todayDate:iso,streak:3,lastStreakDate:iso})};
for (const [path,tag] of [['/','ar'],['/en','en']]) {
  for (const [w,h,wtag] of [[1280,900,'1280'],[390,844,'390']]) {
    const c = await b.newContext({ viewport:{width:w,height:h} });
    const p = await c.newPage();
    await p.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, seed);
    const errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,90)));
    await p.goto('http://localhost:3100'+path, { waitUntil:'domcontentloaded', timeout:60000 });
    await p.waitForTimeout(2800);
    const m = await p.evaluate(() => { const h=document.getElementById('personal-heading'); const sec=h&&h.closest('section'); return sec?{g:h.textContent.trim(), cards:[...sec.querySelectorAll('a')].map(a=>a.textContent.replace(/\s+/g,' ').trim())}:{found:false}; });
    console.log(tag, wtag, JSON.stringify(m), errs.length?('ERR '+errs[0]):'');
    const handle = await p.evaluateHandle(() => document.getElementById('personal-heading')?.closest('section') ?? null);
    const el = handle.asElement(); if (el) await el.screenshot({ path:`/downloads/zikr-compare/personal2-${tag}-${wtag}.png` });
    await c.close();
  }
}
await b.close();
