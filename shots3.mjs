import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [path,tag] of [['/audio','audio'],['/kids','kids']]) {
  for (const [w,h,wtag] of [[1280,900,'desk'],[390,844,'mob']]) {
    const p = await b.newPage({ viewport:{width:w,height:h} });
    await p.goto('http://localhost:3100'+path, { waitUntil:'domcontentloaded', timeout:60000 });
    await p.waitForTimeout(2200);
    const m = await p.evaluate(() => {
      const img = [...document.querySelectorAll('main img')].find(i=>/remembering-1024|kids-1024/.test(i.currentSrc));
      if (!img) return {none:true};
      const r = img.getBoundingClientRect(); const pr = img.parentElement.getBoundingClientRect();
      return {imgW:Math.round(r.width), imgTop:Math.round(r.top), imgBottom:Math.round(r.bottom), panel:{w:Math.round(pr.width),h:Math.round(pr.height),top:Math.round(pr.top),bottom:Math.round(pr.bottom)}};
    });
    console.log(tag, wtag, JSON.stringify(m));
    await p.screenshot({ path:`/downloads/zikr-compare/${tag}-v2-${wtag}.png`, clip:{x:0,y:0,width:w,height:Math.min(h,760)} });
    await p.close();
  }
}
await b.close();
