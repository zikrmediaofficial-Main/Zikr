import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE='https://zikrmediaofficial.dpdns.org';
const UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SR=fs.readFileSync('/home/sandbox/.vault/zikr-project-service-role-key-fa7648/password','utf8').trim();
const START=Number(process.argv[2]||0), END=Number(process.argv[3]||62);
const all=fs.readFileSync('/tmp/admin-routes.txt','utf8').split('\n').map(s=>s.trim()).filter(Boolean);
let val='';
if (fs.existsSync('/tmp/session-cookie-sweep.txt')) val=fs.readFileSync('/tmp/session-cookie-sweep.txt','utf8').trim();
const b=await chromium.launch({headless:true,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},userAgent:UA,locale:'ar'});
const p=await ctx.newPage();
if(!val){
  const r=await fetch('https://zqtssvlvmkzeeyqghqfk.supabase.co/auth/v1/admin/generate_link',{method:'POST',headers:{apikey:SR,Authorization:'Bearer '+SR,'Content-Type':'application/json'},body:JSON.stringify({type:'magiclink',email:'admin-sweep@zikrmediaofficial.dpdns.org'})});
  const j=await r.json();
  await p.goto(j.action_link,{waitUntil:'domcontentloaded',timeout:60000});
  await p.waitForTimeout(2500);
  const hash=p.url().includes('#')?p.url().split('#')[1]:'';
  const q=new URLSearchParams(hash);
  const at=q.get('access_token'), rt=q.get('refresh_token'), ei=q.get('expires_in');
  if(!at){console.log('MINT_FAILED',hash.slice(0,80));process.exit(1);}
  const payload=JSON.parse(Buffer.from(at.split('.')[1],'base64url').toString());
  const session={access_token:at,token_type:'bearer',expires_in:Number(ei||3600),expires_at:Math.floor(Date.now()/1000)+Number(ei||3600),refresh_token:rt,user:payload};
  val='base64-'+Buffer.from(JSON.stringify(session)).toString('base64url');
  fs.writeFileSync('/tmp/session-cookie-sweep.txt',val);
  console.log('minted cookie for', payload.email||payload.sub);
}
await ctx.addCookies([{name:'sb-zqtssvlvmkzeeyqghqfk-auth-token',value:val,domain:'zikrmediaofficial.dpdns.org',path:'/',httpOnly:false,secure:true,sameSite:'Lax'}]);
const out=[];
for(let i=START;i<END;i++){
  const route=all[i];
  const slug=route.replace(/^\//,'').replace(/[^a-zA-Z0-9]+/g,'-')||'root';
  const rec={route,slug,status:0,title:'',textLen:0,text:''};
  try{
    const r=await p.goto(BASE+route,{waitUntil:'domcontentloaded',timeout:40000});
    rec.status=r?r.status():0;
    await p.waitForTimeout(2000);
    rec.title=(await p.title()).slice(0,140);
    const body=await p.evaluate(()=>document.body?document.body.innerText:'');
    rec.textLen=body.length; rec.text=body.slice(0,300).replace(/\s+/g,' ');
    await p.screenshot({path:`/downloads/walk/${String(i).padStart(2,'0')}-${slug}.png`});
  }catch(e){rec.error=String(e).slice(0,120);}
  out.push(rec); console.log(i, route, rec.status, rec.textLen, rec.error||'');
}
fs.writeFileSync(`/tmp/walk-sweep-${START}-${END}.json`,JSON.stringify({at:new Date().toISOString(),routes:out},null,1));
await b.close();
