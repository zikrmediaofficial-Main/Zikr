import { chromium } from 'playwright';
import fs from 'node:fs';
const UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const val=fs.readFileSync('/tmp/session-cookie-sweep.txt','utf8').trim();
const b=await chromium.launch({headless:true,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},userAgent:UA,locale:'ar'});
await ctx.addCookies([{name:'sb-zqtssvlvmkzeeyqghqfk-auth-token',value:val,domain:'zikrmediaofficial.dpdns.org',path:'/',httpOnly:false,secure:true,sameSite:'Lax'}]);
const p=await ctx.newPage();
const r=await p.goto('https://zikrmediaofficial.dpdns.org/admin/kids',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForTimeout(5000);
console.log('status', r&&r.status(), 'url', p.url().slice(0,80));
const bad = await p.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r:p[0], g:p[1], b:p[2], a: p.length>3?p[3]:1 }; };
  const lum = ({r,g,b}) => { const f=(v)=>{v/=255; return v<=0.03928? v/12.92 : Math.pow((v+0.055)/1.055,2.4);}; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b); };
  const ratio = (a,b) => { const l1=lum(a), l2=lum(b); const hi=Math.max(l1,l2), lo=Math.min(l1,l2); return (hi+0.05)/(lo+0.05); };
  const bgOf = (el) => { let n=el; while(n){ const c=parse(getComputedStyle(n).backgroundColor); if(c && c.a>0.9) return c; n=n.parentElement; } return {r:255,g:255,b:255,a:1}; };
  const out=[];
  for (const el of document.querySelectorAll('h1,h2,h3,h4,p,span,a,button,label,li,td,th,strong,em,div')) {
    const text=(el.innerText||'').trim(); if(!text || text.length>160) continue;
    if (el.querySelector('h1,h2,h3,h4,p,span,a,button,label,li,td,th,strong,em,div')) continue;
    const rect=el.getBoundingClientRect(); if(rect.width<12||rect.height<8) continue;
    const st=getComputedStyle(el); if(st.visibility==='hidden'||st.display==='none'||Number(st.opacity)===0) continue;
    const fg=parse(st.color); if(!fg) continue;
    const bg=bgOf(el);
    const size=parseFloat(st.fontSize), weight=Number(st.fontWeight)||400;
    const large = size>=24 || (size>=18.66 && weight>=700);
    const cr=ratio(fg,bg);
    if (cr < (large?3:4.5)) out.push({ text:text.slice(0,70), tag:el.tagName, cls:(el.className||'').toString().slice(0,60), fg:`rgb(${fg.r},${fg.g},${fg.b})`, bg:`rgb(${bg.r},${bg.g},${bg.b})`, size, weight, ratio: Math.round(cr*100)/100, large });
  }
  return out;
});
console.log('below floor:', bad.length);
for (const x of bad.slice(0,12)) console.log(JSON.stringify(x));
fs.writeFileSync('/tmp/kids-bad.json', JSON.stringify(bad,null,1));
await p.screenshot({path:'/downloads/kids-contrast-now.png'});
await b.close();
