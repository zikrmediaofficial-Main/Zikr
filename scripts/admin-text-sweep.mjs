/**
 * Admin text sweep: find the three ways a value can be unreadable on a screen.
 *
 *   1. a value that breaks inside a word  (overflow-wrap: break-word / anywhere,
 *      or word-break: break-all, on text that has spaces to break at)
 *   2. text clipped with no ellipsis      (scrollWidth > clientWidth, text-overflow
 *      not ellipsis)
 *   3. a list or a field squeezed into a cell (the same overflow, but visible:
 *      a child wider than its box with nothing between them hiding it)
 *
 * Run it against a LOCAL build, not the live origin. It signs in as an admin,
 * walks every admin route at two widths, and prints one JSON record per route
 * with an explicit outcome, so a route that did not load can never be counted
 * as clean.
 *
 * Two rules, learned the hard way on 13 December 2026 and not optional:
 *
 *   - ONE PAGE PER ROUTE. A broken page object poisons the rest of the batch:
 *     the first route's failure becomes the second route's verdict. Measured
 *     that day: six routes reported unreachable when only the first had failed.
 *   - THE GENERATED INVENTORY MUST EXIST FIRST. /admin/omnis/* import
 *     src/features/admin/omnis/db-inventory.generated.json, written by
 *     `node scripts/generate-db-inventory.mjs`. Without it those routes answer
 *     500 and the sweep blames the site for a missing file on the checkout.
 *
 * Usage:
 *   node scripts/generate-db-inventory.mjs
 *   pnpm dev &
 *   ADMIN_SWEEP_EMAIL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/admin-text-sweep.mjs [--widths 1280,390] [--base http://localhost:3000]
 *
 * Every finding still needs a second look. scrollWidth against clientWidth
 * over-reports: a label narrower than the input it labels (because the input
 * spans two grid columns) reports 205px of overflow on a field that renders
 * correctly. On the first full run, 27 raw findings reduced to one real defect.
 */
import { chromium } from 'playwright-core';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const EMAIL = process.env.ADMIN_SWEEP_EMAIL?.trim();
const BASE = process.env.ADMIN_SWEEP_BASE?.trim() || 'http://localhost:3000';
if (!KEY || !EMAIL) { console.error('SUPABASE_SERVICE_ROLE_KEY and ADMIN_SWEEP_EMAIL are required'); process.exit(2); }
const SUPA='https://zqtssvlvmkzeeyqghqfk.supabase.co';
const routes = JSON.parse(process.env.ADMIN_SWEEP_ROUTES || '[]');
const widths = JSON.parse(process.env.ADMIN_SWEEP_WIDTHS || '[[1280,900],[390,844]]');
if (!routes.length) { console.error('ADMIN_SWEEP_ROUTES must be a JSON array of paths'); process.exit(2); }

const gl = await (await fetch(SUPA+'/auth/v1/admin/generate_link',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:JSON.stringify({type:'magiclink',email:EMAIL})})).json();
const vr = await fetch(SUPA+'/auth/v1/verify?token='+encodeURIComponent(gl.hashed_token)+'&type=magiclink',{redirect:'manual'});
const frag = new URLSearchParams((vr.headers.get('location')||'').split('#')[1]||'');
const user = await (await fetch(SUPA+'/auth/v1/user',{headers:{apikey:KEY,Authorization:'Bearer '+frag.get('access_token')}})).json();
const session={access_token:frag.get('access_token'),token_type:'bearer',expires_in:Number(frag.get('expires_in')),expires_at:Math.floor(Date.now()/1000)+Number(frag.get('expires_in')),refresh_token:frag.get('refresh_token'),user};
const raw='base64-'+Buffer.from(JSON.stringify(session)).toString('base64url');
const chunks=[]; for(let i=0;i<raw.length;i+=3180) chunks.push(raw.slice(i,i+3180));
const cookies=chunks.map((v,i)=>({name:'sb-zqtssvlvmkzeeyqghqfk-auth-token'+(chunks.length>1?'.'+i:''),value:v,domain:new URL(BASE).hostname,path:'/',httpOnly:false,secure:false,sameSite:'Lax'}));

const AUDIT = () => {
  const out = [];
  const els = [...document.querySelectorAll('main *, header *, aside *, nav *')];
  let checked = 0;
  for (const el of els) {
    if (checked > 900) break;
    const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ').trim();
    if (!own || own.length < 2) continue;
    const cs = getComputedStyle(el);
    if (typeof el.className === 'string' && el.className.includes('sr-only')) continue;
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    checked++;
    const clipped = el.scrollWidth > el.clientWidth + 1;
    // Is the overflow a reader can see, or is it clipped by an ancestor? Walk the
    // descendants: a child wider than this box is only visible if nothing between
    // them hides the overflow.
    let visibleOverflow = false;
    if (clipped) {
      const er = el.getBoundingClientRect();
      for (const kid of el.querySelectorAll('*')) {
        const kr = kid.getBoundingClientRect();
        if (kr.width === 0) continue;
        if (kr.left < er.left - 1 || kr.right > er.right + 1) {
          let hidden = false; let p = kid.parentElement;
          while (p && p !== el) { const pcs = getComputedStyle(p); if (/hidden|clip|auto|scroll/.test(pcs.overflowX)) { hidden = true; break; } p = p.parentElement; }
          if (!hidden) { visibleOverflow = true; break; }
        }
      }
    }
    const breakWord = cs.overflowWrap === 'break-word' || cs.overflowWrap === 'anywhere';
    const breakAll = cs.wordBreak === 'break-all';
    const ellipsis = cs.textOverflow === 'ellipsis';
    const lineH = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
    const multi = el.clientHeight > lineH * 1.6;
    let midWord = false;
    if ((breakWord || breakAll) && multi && own.length < 220) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n; let prev = null;
      while ((n = walker.nextNode()) && !midWord) {
        const t = n.textContent;
        for (let i = 0; i < t.length - 1; i++) {
          const a = t[i], b = t[i+1];
          if (/\s/.test(a) || /\s/.test(b)) { prev = null; continue; }
          const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i+1);
          const rc = rg.getBoundingClientRect();
          if (prev && Math.abs(rc.top - prev.top) > 2) { midWord = true; break; }
          prev = rc;
        }
      }
    }
    if (clipped || midWord || (breakAll && multi)) {
      const kind = midWord ? 'midword'
        : (clipped && !ellipsis && visibleOverflow ? 'clip-visible'
        : (clipped && !ellipsis ? 'clip-hidden'
        : (clipped && ellipsis ? 'ellipsis-ok' : 'break-all')));
      const path = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0,3).join('.') : '');
      out.push({ kind, visibleOverflow, path: path.slice(0,110), text: own.slice(0,60), clipped, midWord, breakWord, breakAll, ellipsis, ws: cs.whiteSpace, w: Math.round(r.width), scrollW: el.scrollWidth, clientW: el.clientWidth, top: Math.round(r.top + window.scrollY) });
    }
  }
  return { findings: out, pageH: document.documentElement.scrollHeight, bodyText: document.body.innerText.slice(0,120) };
};

const browser = await chromium.launch({channel: process.env.ADMIN_SWEEP_CHANNEL || undefined, args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--js-flags=--max-old-space-size=3072']});
const report = {};
for (const [w,h] of widths) {
  const ctx = await browser.newContext({viewport:{width:w,height:h}, locale:'ar-EG'});
  await ctx.addCookies(cookies);
  report[w] = {};
  for (const route of routes) {
    const page = await ctx.newPage();
    const rec = { outcome: null };
    try {
      const resp = await page.goto(BASE+route, {waitUntil:'domcontentloaded', timeout:60000});
      rec.status = resp ? resp.status() : null;
      rec.finalUrl = page.url().replace(BASE,'');
      await page.waitForTimeout(1600);
      const bad = await page.evaluate(() => /Build Error|Application error|Unhandled Runtime|404|This page could not be found/.test(document.body.innerText.slice(0,400)));
      if (rec.status !== 200) rec.outcome = 'unreachable: HTTP ' + rec.status;
      else if (bad) rec.outcome = 'unreachable: error page';
      else {
        const a = await page.evaluate(AUDIT);
        rec.outcome = 'measured';
        rec.pageH = a.pageH;
        rec.findings = a.findings;
      }
    } catch (e) {
      rec.outcome = 'unreachable: ' + String(e.message).slice(0,70);
    }
    await page.close().catch(()=>{});
    report[w][route] = rec;
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(report));
