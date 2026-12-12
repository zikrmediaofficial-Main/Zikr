import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
for (const [w,h,tag] of [[1280,900,'desk'],[390,844,'mob']]) {
  const p = await b.newPage({ viewport:{width:w,height:h} });
  await p.goto('http://localhost:3100/', { waitUntil:'domcontentloaded', timeout:60000 });
  await p.waitForTimeout(3000);
  await p.addStyleTag({ content:'html{scroll-behavior:auto!important} *{animation:none!important;transition:none!important}' });
  const info = await p.evaluate(() => {
    const lum=([r,g,bb])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(bb)};
    const parse=s=>{const m=s.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:null};
    const bgOf=el=>{const L=[];let n=el;while(n){const c=parse(getComputedStyle(n).backgroundColor);if(c&&c[3]>0)L.push(c);n=n.parentElement}let bg=[251,247,239];for(let i=L.length-1;i>=0;i--){const c=L[i];bg=[0,1,2].map(k=>c[k]*c[3]+bg[k]*(1-c[3]))}return bg};
    let fails=0,total=0,min=99;
    for (const el of document.querySelectorAll('#main-content h1,#main-content h2,#main-content h3,#main-content p,#main-content span,#main-content a,#main-content cite,#main-content button')) {
      const t=(el.textContent||'').trim(); if(!t||el.children.length) continue;
      const cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) continue;
      const fg=parse(cs.color); if(!fg) continue; total++;
      const bg=bgOf(el); const f=[0,1,2].map(k=>fg[k]*fg[3]+bg[k]*(1-fg[3]));
      const L1=lum(f),L2=lum(bg); const r=(Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
      if(r<min)min=r; if(r<4.5)fails++;
    }
    const bad=[]; for(const el of document.querySelectorAll('#main-content *')){const bb=el.getBoundingClientRect(); if((bb.width||bb.height)&&(bb.right>innerWidth+1||bb.left<-1)) bad.push(el.tagName)}
    return {page: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, total, fails, min: Math.round(min*100)/100, overflow: bad.length};
  });
  console.log(tag, JSON.stringify(info));
  await p.screenshot({ path:`/downloads/zikr-compare/design-${tag}-fold.png` });
  await p.screenshot({ path:`/downloads/zikr-compare/design-${tag}-full.png`, fullPage:true });
  await p.close();
}
await b.close();
