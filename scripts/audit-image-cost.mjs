// Audit the Worker cost of images on a page: every <img> in the served HTML,
// the URL a browser picks for a given viewport/DPR, whether that URL goes
// through /_next/image (one Worker invocation each) and how many bytes it is.
//
// Usage: node scripts/audit-image-cost.mjs <baseUrl> <out.json> <route,route,...>
// Run it against a server started from this repo: `next dev -p 3100` or a build.
// It needs no browser and no network beyond that server.
// Deterministic: no browser needed. Selection follows the HTML spec
// (sizes -> slot width -> smallest candidate >= slot*dpr, else largest).
import fs from 'node:fs';

const [base, out, routeList] = process.argv.slice(2);
const routes = routeList.split(',');

const DEVICES = [
  { label: 'phone-390@2', width: 390, dpr: 2 },
  { label: 'phone-390@3', width: 390, dpr: 3 },
  { label: 'phone-430@3', width: 430, dpr: 3 },
  { label: 'tablet-768@2', width: 768, dpr: 2 },
  { label: 'laptop-1280@1', width: 1280, dpr: 1 },
  { label: 'laptop-1280@2', width: 1280, dpr: 2 },
  { label: 'desktop-1920@1', width: 1920, dpr: 1 },
];

function evalLength(text, vw) {
  const t = text.trim();
  let m = /^([\d.]+)px$/.exec(t);
  if (m) return Number(m[1]);
  m = /^([\d.]+)vw$/.exec(t);
  if (m) return (Number(m[1]) / 100) * vw;
  m = /^([\d.]+)em$/.exec(t);
  if (m) return Number(m[1]) * 16;
  m = /^([\d.]+)rem$/.exec(t);
  if (m) return Number(m[1]) * 16;
  return null;
}

function mediaMatches(clause, vw) {
  // Only width features appear in this codebase; anything else is ignored.
  const parts = clause.replace(/^\(|\)$/g, '').split(/\s+and\s+/);
  let ok = true;
  for (const p of parts) {
    const m = /^\(\s*(max|min)-width\s*:\s*([\d.]+)px\s*\)$/.exec(p.trim());
    if (!m) continue;
    const px = Number(m[2]);
    if (m[1] === 'max' && !(vw <= px)) ok = false;
    if (m[1] === 'min' && !(vw >= px)) ok = false;
  }
  return ok;
}

function slotWidth(sizes, vw) {
  if (!sizes) return vw; // no sizes attribute: the browser uses 100vw
  const entries = sizes.split(/,(?![^(]*\))/);
  for (const raw of entries) {
    const entry = raw.trim();
    if (!entry) continue;
    if (entry.startsWith('(')) {
      const close = entry.lastIndexOf(')');
      const clause = entry.slice(0, close + 1);
      const len = entry.slice(close + 1).trim();
      if (!mediaMatches(clause, vw)) continue;
      const px = evalLength(len, vw);
      if (px != null) return px;
      continue;
    }
    const px = evalLength(entry, vw);
    if (px != null) return px;
  }
  return vw;
}

const decode = (v) => v.replace(/&amp;/g, '&').replace(/&#x2F;/g, '/').replace(/&quot;/g, '"');

function parseAttrs(tag) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:.-]+)(?:\s*=\s*("([^"]*)"|'([^']*)'))?/g;
  let m;
  const body = tag.replace(/^<img/i, '').replace(/\/?>$/, '');
  while ((m = re.exec(body))) {
    const name = m[1].toLowerCase();
    const value = decode(m[3] ?? m[4] ?? '');
    if (!(name in attrs)) attrs[name] = value;
  }
  return attrs;
}

function candidates(attrs) {
  const list = [];
  if (attrs.srcset) {
    for (const part of attrs.srcset.split(',')) {
      const t = part.trim();
      if (!t) continue;
      const bits = t.split(/\s+/);
      const url = bits[0];
      const d = bits[1] || '';
      const w = d.endsWith('w') ? Number(d.slice(0, -1)) : null;
      list.push({ url, w });
    }
  }
  if (!list.length && attrs.src) list.push({ url: attrs.src, w: null });
  return list;
}

function pick(list, slot, dpr) {
  const withW = list.filter((c) => c.w != null).sort((a, b) => a.w - b.w);
  if (!withW.length) return list[0];
  const target = slot * dpr;
  for (const c of withW) if (c.w >= target) return c;
  return withW[withW.length - 1];
}

const isOptimizer = (u) => u.includes('/_next/image');

async function bytesFor(url, cache) {
  if (cache.has(url)) return cache.get(url);
  let result = { bytes: 0, type: '', status: 0 };
  try {
    const res = await fetch(url, {
      headers: {
        accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    const buf = Buffer.from(await res.arrayBuffer());
    result = { bytes: buf.length, type: res.headers.get('content-type') || '', status: res.status };
  } catch (e) {
    result = { bytes: 0, type: 'ERR ' + e.message, status: 0 };
  }
  cache.set(url, result);
  return result;
}

const results = [];
const byteCache = new Map();
for (const route of routes) {
  const res = await fetch(base + route, { headers: { 'user-agent': 'Mozilla/5.0 audit' } });
  const html = await res.text();
  const tags = html.match(/<img\b[^>]*>/gi) || [];
  const images = tags.map((tag) => {
    const attrs = parseAttrs(tag);
    return {
      alt: (attrs.alt || '').slice(0, 50),
      cls: (attrs.class || '').slice(0, 70),
      sizes: attrs.sizes || null,
      loading: attrs.loading || null,
      width: attrs.width || null,
      height: attrs.height || null,
      list: candidates(attrs),
      src: attrs.src || '',
    };
  });

  const perDevice = [];
  for (const d of DEVICES) {
    const urls = new Map();
    for (const img of images) {
      const slot = slotWidth(img.sizes, d.width);
      const chosen = pick(img.list, slot, d.dpr);
      if (!chosen) continue;
      const abs = chosen.url.startsWith('http') ? chosen.url : base + chosen.url;
      const cur = urls.get(abs) || { url: abs, w: chosen.w, optimizer: isOptimizer(abs), count: 0, alt: img.alt };
      cur.count += 1;
      urls.set(abs, cur);
    }
    let optBytes = 0;
    let staticBytes = 0;
    let optCount = 0;
    let staticCount = 0;
    for (const u of urls.values()) {
      const b = await bytesFor(u.url, byteCache);
      u.bytes = b.bytes;
      u.type = b.type;
      u.status = b.status;
      if (u.optimizer) {
        optCount += 1;
        optBytes += b.bytes;
      } else {
        staticCount += 1;
        staticBytes += b.bytes;
      }
    }
    perDevice.push({
      device: d.label,
      imgElements: images.length,
      workerImageRequests: optCount,
      staticImageRequests: staticCount,
      optimizerBytes: optBytes,
      staticBytes,
      urls: Array.from(urls.values()),
    });
  }
  const worst = perDevice.reduce((a, b) => (b.optimizerBytes > a.optimizerBytes ? b : a));
  results.push({ route, status: res.status, htmlBytes: html.length, imgElements: images.length, perDevice, worst: worst.device, images });
  console.error(`done ${route} status=${res.status} imgs=${images.length}`);
}
await fs.promises.writeFile(out, JSON.stringify(results, null, 1));
console.log('wrote', out);
