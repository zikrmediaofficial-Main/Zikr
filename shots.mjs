import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [path,tag] of [['/audio','audio'],['/kids','kids']]) {
  for (const [w,h,wtag] of [[1280,900,'desk'],[390,844,'mob']]) {
    const p = await b.newPage({ viewport:{width:w,height:h} });
    await p.goto('http://localhost:3100'+path, { waitUntil:'domcontentloaded', timeout:60000 });
    await p.waitForTimeout(2500);
    const el = await p.$('main');
    await el.screenshot({ path:`/downloads/zikr-compare/${tag}-hero-${wtag}.png`, clip: undefined }).catch(async()=>{ await p.screenshot({path:`/downloads/zikr-compare/${tag}-hero-${wtag}.png`}); });
    await p.close();
  }
}
await b.close();
