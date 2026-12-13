import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [w,h,tag] of [[1280,900,'1280'],[390,844,'390']]) {
  const p = await b.newPage({ viewport:{width:w,height:h} });
  await p.goto('http://localhost:3100/audio', { waitUntil:'domcontentloaded', timeout:60000 });
  await p.waitForTimeout(2500);
  const m = await p.evaluate(() => { const img=[...document.querySelectorAll('main img')].find(i=>/layl/.test(i.currentSrc)); if(!img) return {found:false}; const r=img.getBoundingClientRect(); const pr=img.parentElement.getBoundingClientRect(); return {src:img.currentSrc.split('/').pop().split('?')[0], w:Math.round(r.width), panel:{w:Math.round(pr.width),h:Math.round(pr.height)}, bottom:Math.round(r.bottom), panelBottom:Math.round(pr.bottom)}; });
  console.log(tag, JSON.stringify(m));
  await p.screenshot({ path:`/downloads/zikr-compare/audio-listening-${tag}.png`, clip:{x:0,y:60,width:w,height:Math.min(h-60,420)} });
  await p.close();
}
await b.close();
