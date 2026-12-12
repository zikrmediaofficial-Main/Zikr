import { chromium } from 'playwright';
const b = await chromium.launch();
for (const [name, vp] of [['desk',{width:1280,height:900}],['mob',{width:390,height:844}]]) {
  const c = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const p = await c.newPage();
  await p.goto('http://localhost:3100/sections/read', {waitUntil:'networkidle'});
  await p.addStyleTag({content:'html{scroll-behavior:auto!important}'});
  const el = await p.$('section');
  const box = await el.boundingBox();
  const m = await p.evaluate(() => {
    const s = document.querySelector('section');
    const img = s.querySelector('img');
    const r = s.getBoundingClientRect();
    const ir = img ? img.getBoundingClientRect() : null;
    return {secH: Math.round(r.height), secTop: Math.round(r.top), img: ir ? {w:Math.round(ir.width),h:Math.round(ir.height),bottom:Math.round(ir.bottom),left:Math.round(ir.left)} : null};
  });
  await p.evaluate(() => window.scrollTo(0,0));
  await el.screenshot({ path: `/downloads/zikr-compare/sec-read-band-${name}.png` });
  console.log(name, JSON.stringify(m));
  await c.close();
}
await b.close();
