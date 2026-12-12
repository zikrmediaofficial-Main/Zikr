import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [path,tag] of [['/audio','audio'],['/kids','kids']]) {
  const p = await b.newPage({ viewport:{width:1280,height:900} });
  await p.goto('http://localhost:3100'+path, { waitUntil:'domcontentloaded', timeout:60000 });
  await p.waitForTimeout(2000);
  const info = await p.evaluate(() => {
    const h1 = document.querySelector('h1');
    let el = h1, chain=[];
    while (el && chain.length < 12) { const cs = getComputedStyle(el); chain.push(el.tagName+':'+cs.backgroundColor); el = el.parentElement; }
    return { h1: h1 ? h1.textContent.slice(0,20) : null, chain };
  });
  console.log(tag, JSON.stringify(info));
  await p.close();
}
await b.close();
