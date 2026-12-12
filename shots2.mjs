import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [path,tag] of [['/audio','audio'],['/kids','kids']]) {
  for (const [w,h,wtag] of [[1280,900,'desk'],[390,844,'mob']]) {
    const p = await b.newPage({ viewport:{width:w,height:h} });
    await p.goto('http://localhost:3100'+path, { waitUntil:'domcontentloaded', timeout:60000 });
    await p.waitForTimeout(2500);
    const m = await p.evaluate(() => {
      const img = document.querySelector('h1') ? document.querySelectorAll('main img') : null;
      const h1 = document.querySelector('h1');
      const r = h1 ? h1.getBoundingClientRect() : null;
      const imgs = [...document.querySelectorAll('main img')].slice(0,4).map(i=>({src:i.currentSrc.split('/').pop(), w:Math.round(i.getBoundingClientRect().width), top:Math.round(i.getBoundingClientRect().top)}));
      return { h1: r?{top:Math.round(r.top),w:Math.round(r.width)}:null, imgs };
    });
    console.log(tag, wtag, JSON.stringify(m));
    await p.screenshot({ path:`/downloads/zikr-compare/${tag}-new-${wtag}.png`, clip:{x:0,y:0,width:w,height:Math.min(h,700)} });
    await p.close();
  }
}
await b.close();
