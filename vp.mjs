import { chromium } from 'playwright';
let b; try { b = await chromium.launch(); } catch { b = await chromium.launch({ channel:'chrome' }); }
const pages = [['/','ar'],['/en','en']];
const out = [];
for (const [path,lang] of pages) {
  for (const [w,h,tag] of [[1280,900,'1280'],[390,844,'390']]) {
    const p = await b.newPage({ viewport:{width:w,height:h} });
    const errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,80)));
    await p.goto('http://localhost:3100'+path, { waitUntil:'domcontentloaded', timeout:60000 });
    await p.waitForTimeout(2500);
    await p.addStyleTag({content:'html{scroll-behavior:auto!important}'});
    const m = await p.evaluate(() => {
      const de=document.documentElement;
      const heroImg=document.querySelector('[data-hero-avatar-slot] img');
      const hero=heroImg?heroImg.closest('section'):null;
      const bandImg=[...document.querySelectorAll('img')].find(i=>/layl-companion-full-512/.test(i.currentSrc));
      const ess=document.querySelector('[data-home-essentials], section[aria-label*="بوصلة"], #essentials');
      const secs=[...document.querySelectorAll('main section, main [aria-labelledby]')].map(s=>s.getAttribute('aria-labelledby')||s.id||s.className.slice(0,20));
      const small=[...document.querySelectorAll('a,button')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0 && (r.width<40||r.height<40);}).length;
      return {
        dir: de.getAttribute('dir'), overX: de.scrollWidth-de.clientWidth, docH: de.scrollHeight,
        hero: hero?{h:Math.round(hero.getBoundingClientRect().height)}:null,
        heroImg: heroImg?{w:Math.round(heroImg.getBoundingClientRect().width), b:Math.round(heroImg.getBoundingClientRect().bottom)}:null,
        bandImg: bandImg?{w:Math.round(bandImg.getBoundingClientRect().width)}:null,
        essentials: !!ess, sectionCount: secs.length, smallTargets: small,
      };
    });
    out.push({path,lang,w,m,errs:errs.slice(0,2)});
    await p.screenshot({ path:`/downloads/zikr-compare/verify-${lang}-${tag}.png`, fullPage:false });
    await p.close();
  }
}
console.log(JSON.stringify(out,null,1));
await b.close();
