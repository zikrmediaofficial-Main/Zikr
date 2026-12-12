import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const targets = [['live','https://zikrmediaofficial.dpdns.org/'],['new','http://localhost:3100/']];
for (const [tag,url] of targets) {
  for (const [w,h,vp] of [[1280,900,'desk'],[390,844,'mob']]) {
    const p = await b.newPage({ viewport:{width:w,height:h}, deviceScaleFactor:1 });
    try {
      await p.goto(url, { waitUntil:'networkidle', timeout:90000 });
      await p.addStyleTag({ content:'html{scroll-behavior:auto!important} *{animation:none!important;transition:none!important}' });
      await p.waitForTimeout(1500);
      const H = await p.evaluate(() => document.documentElement.scrollHeight);
      const SW = await p.evaluate(() => document.documentElement.scrollWidth);
      await p.screenshot({ path:`/downloads/zikr-compare/${tag}-full-${vp}.png`, fullPage:true });
      await p.screenshot({ path:`/downloads/zikr-compare/${tag}-fold-${vp}.png` });
      console.log(tag, vp, 'height', H, 'scrollWidth', SW);
    } catch (e) { console.log(tag, vp, 'FAILED', e.message.slice(0,90)); }
    await p.close();
  }
}
await b.close();
