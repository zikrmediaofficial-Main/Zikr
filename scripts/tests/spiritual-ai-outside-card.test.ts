import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OutsideReferenceCard } from '../../src/features/spiritual-ai/outside-reference-card';
import { verifiedOutsideLink } from '../../src/features/spiritual-ai/services/phase-one';

async function main() {
  for (const [locale, badge, provider, action] of [
    ['ar', 'من خارج ZIKR', 'المصدر الخارجي', 'اقرأ على Sunnah.com'],
    ['en', 'Outside ZIKR', 'External source', 'Read on Sunnah.com'],
  ] as const) {
    const lookedUp = await verifiedOutsideLink({ kind: 'hadith', key: 'muslim:2589' }, locale);
    assert.equal(lookedUp.status, 'outside');
    if (lookedUp.status !== 'outside') throw Error('Expected verified outside reference');
    const html = renderToStaticMarkup(createElement(OutsideReferenceCard, { locale, record: lookedUp.record }));
    assert.match(html, new RegExp(`<strong[^>]*>${badge}</strong>`));
    const first = html.indexOf('</strong>');
    const line = html.indexOf(`${provider}: <bdi>Sunnah.com</bdi>`);
    const ref = html.indexOf(lookedUp.record.reference);
    const detail = html.indexOf('</header><p');
    assert.ok(first >= 0 && line > first && ref > line && detail > ref);
    assert.ok(html.includes(`href="${lookedUp.record.url}"`));
    assert.ok(html.includes(`${action}</a>`));
    assert.match(html, /<small[^>]*><bdi>sunnah\.com<\/bdi><\/small>/);
    assert.equal((html.match(/<a /g) ?? []).length, 1);
  }
  const actions = readFileSync('src/app/(ar)/spiritual-ai/actions.ts', 'utf8');
  assert.match(actions, /external: verifiedOutsideLink/);
  assert.match(actions, /outsideReference: result\.record/);
  const page = readFileSync('src/app/(ar)/spiritual-ai/page.tsx', 'utf8');
  assert.match(page, /msg\.result\?\.outsideReference\s*\?\s*\([\s\S]*?<OutsideReferenceCard/);
  assert.equal((await verifiedOutsideLink({ kind: 'ayah', key: '2:255' }, 'en')).status, 'missing');
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
