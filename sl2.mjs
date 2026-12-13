import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const g of ['listen','kids','know','mine','read']) {
  for (const [w,h,tag] of [[1280,900,'1280'],[390,844,'390']]) {
    const p = await b.newPage({ viewport:{width:w,height:h} });
    await p.goto(`http://localhost:3100/sections/${g}`, { waitUntil:'domcontentloaded', timeout:60000 }).catch(()=>null);
    await p.waitForTimeout(2200);
    const m = await p.evaluate(() => {
      const hdr = document.querySelector('header:has(h1)');
      if (!hdr) return {found:false};
      const img = hdr.querySelector('img');
      return {h1: hdr.querySelector('h1').textContent.trim(), hdrH: Math.round(hdr.getBoundingClientRect().height),
              img: img?{src:img.currentSrc.split('/').pop().split('?')[0], w:Math.round(img.getBoundingClientRect().width)}:null};
    });
    console.log(g, tag, JSON.stringify(m));
    if (tag==='1280') { const el=await p.$('header:has(h1)'); if(el) await el.screenshot({path:`/downloads/zikr-compare/landing-${g}-1280.png`}); }
    await p.close();
  }
}
await b.close();
