import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [path,tag] of [['/spiritual-ai','ar'],['/en/spiritual-ai','en']]) {
  for (const [w,h,wtag] of [[1280,900,'1280'],[390,844,'390']]) {
    const p = await b.newPage({ viewport:{width:w,height:h} });
    const errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,80)));
    const r = await p.goto('http://localhost:3100'+path, { waitUntil:'domcontentloaded', timeout:60000 }).catch(()=>null);
    await p.waitForTimeout(2500);
    const m = await p.evaluate(() => { const img=document.querySelector('main img[src*="avatar-512"], header img'); const h1=document.querySelector('h1'); const av=document.querySelector('img[alt*="ليل"], img[alt*="Layl"]'); return {h1:h1?h1.textContent.trim():null, avatar: av?{w:Math.round(av.getBoundingClientRect().width), h:Math.round(av.getBoundingClientRect().height), top:Math.round(av.getBoundingClientRect().top)}:null}; });
    console.log(tag, wtag, r?r.status():'ERR', JSON.stringify(m), errs.length?('ERR '+errs[0]):'');
    if (tag==='ar' && wtag==='1280') { await p.screenshot({path:'/downloads/zikr-compare/spiritual-head-1280.png', clip:{x:0,y:0,width:1280,height:220}}); }
    await p.close();
  }
}
await b.close();
