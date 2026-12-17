import { chromium } from 'playwright';
import fs from 'node:fs';
const UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const val=fs.readFileSync('/tmp/session-cookie-sweep.txt','utf8').trim();
const b=await chromium.launch({headless:true,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},userAgent:UA,locale:'ar'});
await ctx.addCookies([{name:'sb-zqtssvlvmkzeeyqghqfk-auth-token',value:val,domain:'zikrmediaofficial.dpdns.org',path:'/',httpOnly:false,secure:true,sameSite:'Lax'}]);
const p=await ctx.newPage();
for (const r of ['/admin','/admin/video']) {
  const resp=await p.goto('https://zikrmediaofficial.dpdns.org'+r,{waitUntil:'domcontentloaded',timeout:45000});
  await p.waitForTimeout(2500);
  console.log(r,'->',resp&&resp.status(),p.url().slice(0,150));
  console.log('   body:', (await p.evaluate(()=>document.body.innerText)).slice(0,160).replace(/\s+/g,' '));
}
await b.close();
