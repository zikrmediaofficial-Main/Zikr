import type { Locale } from '@/lib/i18n';

import type { OutsideReference } from './services/phase-one';

const copy = {
  ar: {
    badge: 'من خارج ZIKR',
    provider: 'المصدر الخارجي',
    detail: 'لم أجد مصدرًا مطابقًا في الجزء الذي بحثت فيه من مكتبة ZIKR. هذا مرجع مطابق يمكنك قراءته في موقعه.',
    action: 'اقرأ على Sunnah.com',
  },
  en: {
    badge: 'Outside ZIKR',
    provider: 'External source',
    detail: 'I couldn’t find a matching source in the part of ZIKR I searched. You can read this verified reference on its original site.',
    action: 'Read on Sunnah.com',
  },
} as const;

export function OutsideReferenceCard({ locale, record }: { locale: Locale; record: OutsideReference }) {
  const t = copy[locale];
  return (
    <article dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale} aria-label={t.badge} style={{ background: 'var(--paper-raised)', color: 'var(--ink)', border: '2px solid var(--line-strong)', borderRadius: 16, padding: 20, maxWidth: 680 }}>
      <header>
        <strong style={{ display: 'inline-block', border: '1px solid currentColor', color: 'var(--gold-strong)', borderRadius: 6, padding: '2px 8px', fontSize: 13 }}>{t.badge}</strong>
        <p style={{ margin: '12px 0 3px', fontSize: 14, fontWeight: 600 }}>{t.provider}: <bdi>{record.provider}</bdi></p>
        <h2 style={{ fontSize: 21, fontWeight: 700, margin: 0 }}>{record.reference}</h2>
      </header>
      <p style={{ margin: '12px 0 16px', lineHeight: 1.65 }}>{t.detail}</p>
      <a href={record.url} style={{ display: 'inline-block', border: '1px solid currentColor', borderRadius: 8, padding: '8px 12px', fontWeight: 700, textDecoration: 'underline', color: 'var(--green-deep)' }}>{t.action}</a>
      <small style={{ display: 'block', marginTop: 7, color: 'var(--ink-soft)' }}><bdi>sunnah.com</bdi></small>
    </article>
  );
}
