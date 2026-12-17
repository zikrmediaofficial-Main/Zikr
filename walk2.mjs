import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE='https://zikrmediaofficial.dpdns.org';
const UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const val=fs.readFileSync('/tmp/session-cookie.txt','utf8').trim();
const all=fs.readFileSync('/tmp/admin-routes.txt','utf8').split('\n').map(s=>s.trim()).filter(Boolean);
const START=Number(process.argv[2]||0), END=Number(process.argv[3]||all.length);
const routes=all.slice(START,END);
const out=[];
const b=await chromium.launch({ headless:true, args:['--disable-blink-features=AutomationControlled'] });
const ctx=await b.newContext({ viewport:{width:1280,height:900}, userAgent:UA, locale:'en-US' });
await ctx.addCookies([{name:'sb-zqtssvlvmkzeeyqghqfk-auth-token',value:val,domain:'zikrmediaofficial.dpdns.org',path:'/',httpOnly:false,secure:true,sameSite:'Lax'}]);
const p=await ctx.newPage();
for (let i=START;i<END;i++){
  const route=all[i];
  const slug=route.replace(/^\//,'').replace(/[^a-zA-Z0-9]+/g,'-')||'root';
  const rec={route,slug,status:0,title:'',textLen:0,text:''};
  try{
    const r=await p.goto(BASE+route,{waitUntil:'domcontentloaded',timeout:45000});
    rec.status=r?r.status():0;
    await p.waitForTimeout(2200);
    rec.title=(await p.title()).slice(0,140);
    const body=await p.evaluate(()=>document.body?document.body.innerText:'');
    rec.textLen=body.length;
    rec.text=body.slice(0,300).replace(/\s+/g,' ');
    await p.screenshot({path:`/downloads/walk/${String(i).padStart(2,'0')}-${slug}.png`});
  }catch(e){ rec.error=String(e).slice(0,150); }
  out.push(rec);
  console.log(i, route, rec.status, rec.textLen, rec.error||'');
}
fs.writeFileSync('/tmp/walk-out-'+START+'-'+END+'.json', JSON.stringify({base:BASE,at:new Date().toISOString(),count:out.length,routes:out},null,1));
await b.close();
