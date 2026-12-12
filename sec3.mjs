import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [w,h,tag] of [[1280,900,'desk'],[390,844,'mob']]) {
  const p = await b.newPage({ viewport:{width:w,height:h} });
  await p.goto('http://localhost:3100/sections/read', { waitUntil:'domcontentloaded', timeout:60000 });
  await p.waitForTimeout(2500);
  const hdr = await p.$('header:has(h1)');
  if (hdr) await hdr.screenshot({ path:`/downloads/zikr-compare/sec-read-${tag}.png` });
  const info = await p.evaluate(() => { const h=document.querySelector('header:has(h1)'); const img=h&&h.querySelector('img'); const t=h&&h.querySelector('h1'); const tr=t?t.getBoundingClientRect():null; return { headerH: h?Math.round(h.getBoundingClientRect().height):null, img: img?{w:Math.round(img.getBoundingClientRect().width),h:Math.round(img.getBoundingClientRect().height)}:null, h1: tr?{left:Math.round(tr.left),w:Math.round(tr.width),lines:Math.round(tr.height)}:null }; });
  console.log(tag, JSON.stringify(info));
  await p.close();
}
await b.close();
