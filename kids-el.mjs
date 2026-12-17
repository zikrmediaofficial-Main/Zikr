import { chromium } from 'playwright';
import fs from 'node:fs';
const UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const val=fs.readFileSync('/tmp/session-cookie-sweep.txt','utf8').trim();
const b=await chromium.launch({headless:true,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},userAgent:UA,locale:'ar'});
await ctx.addCookies([{name:'sb-zqtssvlvmkzeeyqghqfk-auth-token',value:val,domain:'zikrmediaofficial.dpdns.org',path:'/',httpOnly:false,secure:true,sameSite:'Lax'}]);
const p=await ctx.newPage();
await p.goto('https://zikrmediaofficial.dpdns.org/admin/kids',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForTimeout(4500);
const handles = await p.evaluateHandle(() => {
  const out=[];
  for (const el of document.querySelectorAll('span,a')) {
    const t=(el.innerText||'').trim();
    if (t==='English' || t==='الملف الشخصي' || t==='الأدمن') out.push(el);
  }
  return out;
});
const n = await handles.evaluate(a => a.length);
console.log('found', n);
for (let i=0;i<n;i++){
  const el = await handles.evaluateHandle((a,i)=>a[i], i);
  const box = await el.asElement().boundingBox();
  const txt = await el.asElement().evaluate(e => e.innerText.trim());
  console.log(i, JSON.stringify(txt), JSON.stringify(box));
  if (box) {
    const clip = { x: Math.max(0,box.x-30), y: Math.max(0,box.y-16), width: Math.min(400, box.width+60), height: Math.min(120, box.height+32) };
    await p.screenshot({ path: `/downloads/kids-el-${i}.png`, clip });
  }
}
await b.close();
