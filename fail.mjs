import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const p = await b.newPage({ viewport:{width:1280,height:900} });
await p.goto('http://localhost:3100/', { waitUntil:'domcontentloaded', timeout:60000 });
await p.waitForTimeout(2500);
const r = await p.evaluate(() => {
  const lum=([r,g,bb])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(bb)};
  const parse=s=>{const m=s.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:null};
  const bgOf=el=>{const L=[];let n=el;while(n){const c=parse(getComputedStyle(n).backgroundColor);if(c&&c[3]>0)L.push(c);n=n.parentElement}let bg=[251,247,239];for(let i=L.length-1;i>=0;i--){const c=L[i];bg=[0,1,2].map(k=>c[k]*c[3]+bg[k]*(1-c[3]))}return bg};
  const out=[];
  for (const el of document.querySelectorAll('#main-content *')) {
    const t=(el.textContent||'').trim(); if(!t||el.children.length) continue;
    const cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) continue;
    const fg=parse(cs.color); if(!fg) continue;
    const bg=bgOf(el); const f=[0,1,2].map(k=>fg[k]*fg[3]+bg[k]*(1-fg[3]));
    const L1=lum(f),L2=lum(bg); const rt=(Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
    if(rt<4.5) out.push({t:t.slice(0,40), cls:String(el.className).slice(0,70), color:cs.color, bg:`rgb(${bg.map(Math.round).join(',')})`, r:Math.round(rt*100)/100});
  }
  return out;
});
console.log(JSON.stringify(r,null,1).slice(0,900));
await b.close();
