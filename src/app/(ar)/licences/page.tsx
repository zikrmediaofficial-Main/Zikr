import type { Metadata } from 'next';
import { Container } from '@/components/ui/container';
import { pageMetadata } from '@/lib/site';
import { getRequestLocale } from '@/lib/i18n/server';
import register from '../../../../content/rights-register.json';

// Static by design: the register is a committed file, so this page has nothing to read at request
// time. Declared for the resource gate, which refuses a new route with no cache policy or no
// stated per-view cost.
export const dynamic = 'force-static';
export const revalidate = false;
// resource-gate: cost requests=0 bytes=0

export const metadata: Metadata = pageMetadata({
  title: 'المصادر والتراخيص',
  description:
    'كل مصدر يستخدمه موقع ذِكرٌ: ما هو، ومن أين جاء، والموقف المسجَّل من حقوقه، وما تغطيه رخصته وما لا تغطيه، وأين يظهر على الموقع.',
  path: '/licences',
});

type Bilingual = { ar: string; en: string };
type Row = {
  id: string;
  kind: string;
  state: string;
  name: Bilingual;
  what: Bilingual;
  source: Bilingual;
  licence: { id: string; label: Bilingual; url: string } | null;
  stateSentence: Bilingual;
  covers: Bilingual;
  limits: Bilingual | null;
  credit: { required: boolean; line: Bilingual };
  appearsOn: { href: string; label: Bilingual }[];
  record: { path: string; date: string | null };
};

const KIND_ORDER = ['font', 'map', 'text', 'audio', 'video'] as const;

const KIND_LABEL: Record<string, Bilingual> = {
  font: { ar: 'الخطوط', en: 'Typefaces' },
  map: { ar: 'بيانات الخرائط', en: 'Map data' },
  text: { ar: 'النصوص', en: 'Text' },
  audio: { ar: 'الصوت', en: 'Audio' },
  video: { ar: 'الفيديو', en: 'Film' },
};

export default async function LicencesPage() {
  const isEnglish = (await getRequestLocale()) === 'en';
  const t = (value: Bilingual) => (isEnglish ? value.en : value.ar);
  const rows = (register.rows as Row[]).slice().sort((a, b) => {
    const rank = (kind: string) => {
      const index = KIND_ORDER.indexOf(kind as (typeof KIND_ORDER)[number]);
      return index === -1 ? KIND_ORDER.length : index;
    };
    return rank(a.kind) - rank(b.kind) || t(a.name).localeCompare(t(b.name));
  });
  const states = register.states as Record<string, Bilingual>;
  const qualityRules = register.qualityRules as { id: string; title: Bilingual; body: Bilingual }[];
  const notYet = register.notYetCovered as { heading: Bilingual; body: Bilingual; items: Bilingual[] };
  const stateTone: Record<string, string> = {
    cleared: 'border-emerald-400/40 text-emerald-300',
    blocked: 'border-red-400/40 text-red-300',
    held: 'border-amber-400/40 text-amber-300',
    'under-review': 'border-amber-400/40 text-amber-300',
    'provenance-only': 'border-brand-cream/25 text-brand-cream/70',
    unrecorded: 'border-brand-cream/25 text-brand-cream/70',
  };

  return (
    <Container className="py-10 sm:py-14">
      <header className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold text-brand-gold">{t({ ar: 'المصادر والتراخيص', en: 'Sources and licences' })}</h1>
        <p className="mt-4 text-base leading-8 text-brand-cream/70">
          {t({
            ar: 'هذه الصفحة تسجّل كل مصدر نستخدمه: ما هو، ومن أين جاء، والموقف المسجَّل من حقوقه، وما تغطيه رخصته وما لا تغطيه، وأين يظهر على الموقع. وهي مولَّدة من سجل الحقوق في المستودع، فلا يظهر مصدر جديد على الموقع دون أن يظهر هنا.',
            en: 'This page records every source we use: what it is, where it came from, the rights position on record, what its licence covers and does not, and where it appears on the site. It is generated from the rights register in the repository, so a new source cannot appear on the site without appearing here.',
          })}
        </p>
        <p className="mt-3 rounded-xl border border-brand-gold/20 bg-brand-gold/5 p-4 text-sm leading-7 text-brand-cream/70">
          {t(register.notLegalAdvice as Bilingual)}
        </p>
      </header>

      <section className="mx-auto mt-8 max-w-3xl">
        <h2 className="text-lg font-bold text-brand-cream">{t({ ar: 'معنى الحالة', en: 'What a state means' })}</h2>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries(states).map(([key, label]) => (
            <div key={key} className="rounded-xl border border-brand-cream/15 bg-black/10 p-3">
              <dt className={`text-sm font-bold ${stateTone[key] ?? 'text-brand-cream'}`}>{t(label)}</dt>
              <dd className="mt-1 text-xs leading-6 text-brand-cream/55">
                {key === 'cleared' && t({ ar: 'الرخصة تسمح باستخدامنا له.', en: 'The licence permits the use we make of it.' })}
                {key === 'blocked' && t({ ar: 'لا نستخدمه، والسبب مسجَّل.', en: 'We do not use it, and the reason is recorded.' })}
                {key === 'held' && t({ ar: 'موجود عندنا وموقوف حتى يُحسم.', en: 'We hold it, and it is not used until the position is settled.' })}
                {key === 'under-review' && t({ ar: 'السجل يقول شيئًا والقياس يقول غيره.', en: 'The record says one thing and measurement says another.' })}
                {key === 'provenance-only' && t({ ar: 'نعرف من أين جاء، ولا نعرف بعد شروط استخدامه.', en: 'We know where it came from; its terms are not recorded yet.' })}
                {key === 'unrecorded' && t({ ar: 'لا يوجد سجل بعد.', en: 'There is no record yet.' })}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mx-auto mt-10 max-w-3xl space-y-4">
        {rows.map((row) => (
          <article key={row.id} id={row.id} className="rounded-2xl border border-brand-gold/15 bg-brand-gold/5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-brand-cream/45">{KIND_LABEL[row.kind] ? t(KIND_LABEL[row.kind]) : row.kind}</p>
                <h2 className="mt-1 text-lg font-bold text-brand-cream">{t(row.name)}</h2>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs font-bold ${stateTone[row.state] ?? 'border-brand-cream/25 text-brand-cream/70'}`}>
                {states[row.state] ? t(states[row.state]) : row.state}
              </span>
            </div>
            <p className="mt-3 text-sm leading-7 text-brand-cream/70">{t(row.what)}</p>
            <dl className="mt-3 space-y-2 text-sm leading-7">
              <div>
                <dt className="text-xs font-semibold text-brand-gold/80">{t({ ar: 'المصدر', en: 'Source' })}</dt>
                <dd className="text-brand-cream/65">{t(row.source)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-gold/80">{t({ ar: 'الموقف المسجَّل', en: 'The recorded position' })}</dt>
                <dd className="text-brand-cream/65">{t(row.stateSentence)}</dd>
              </div>
              {row.licence ? (
                <div>
                  <dt className="text-xs font-semibold text-brand-gold/80">{t({ ar: 'الرخصة كما هي مسجَّلة', en: 'The licence, as recorded' })}</dt>
                  <dd className="text-brand-cream/65">
                    <a href={row.licence.url} target="_blank" rel="noopener noreferrer" className="underline decoration-brand-gold/40 underline-offset-4 hover:text-brand-gold">
                      {t(row.licence.label)} ({row.licence.id})
                    </a>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs font-semibold text-brand-gold/80">{t({ ar: 'ما تغطيه', en: 'What it covers' })}</dt>
                <dd className="text-brand-cream/65">{t(row.covers)}</dd>
              </div>
              {row.limits ? (
                <div>
                  <dt className="text-xs font-semibold text-brand-gold/80">{t({ ar: 'حدود الاستخدام', en: 'Limits of the use' })}</dt>
                  <dd className="text-brand-cream/65">{t(row.limits)}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs font-semibold text-brand-gold/80">{t({ ar: 'الإسناد', en: 'Credit' })}</dt>
                <dd className="text-brand-cream/65">{t(row.credit.line)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-gold/80">{t({ ar: 'أين يظهر', en: 'Where it appears' })}</dt>
                <dd className="flex flex-wrap gap-3 text-brand-cream/65">
                  {row.appearsOn.map((place) => (
                    <a key={place.href} href={place.href} className="underline decoration-brand-gold/40 underline-offset-4 hover:text-brand-gold">
                      {t(place.label)}
                    </a>
                  ))}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-brand-cream/40">
              {t({ ar: 'السجل', en: 'Record' })}: <code className="text-brand-cream/55">{row.record.path}</code>
              {row.record.date ? ` · ${row.record.date}` : ''}
            </p>
          </article>
        ))}
      </section>

      <section className="mx-auto mt-12 max-w-3xl rounded-2xl border border-brand-cream/15 bg-black/15 p-5">
        <h2 className="text-lg font-bold text-brand-cream">{t({ ar: 'قواعد الجودة، وليست شروطًا في الرخصة', en: 'Quality rules, not licence conditions' })}</h2>
        <p className="mt-2 text-sm leading-7 text-brand-cream/60">
          {t({
            ar: 'ما يلي قرارات في المحتوى، لا قيود في الحقوق. فصلناها هنا لأن قراءة قاعدة جودة كأنها حد قانوني تُضلّل القارئ كما تُضلّله رخصة مخترعة.',
            en: 'These are decisions about the content, not restrictions on the rights. They are separated here because reading a quality rule as a legal limit misleads a reader just as an invented licence does.',
          })}
        </p>
        <ul className="mt-4 space-y-3">
          {qualityRules.map((rule) => (
            <li key={rule.id}>
              <p className="text-sm font-bold text-brand-gold/85">{t(rule.title)}</p>
              <p className="mt-1 text-sm leading-7 text-brand-cream/65">{t(rule.body)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto mt-10 max-w-3xl rounded-2xl border border-amber-400/30 bg-amber-400/5 p-5">
        <h2 className="text-lg font-bold text-amber-200">{t(notYet.heading)}</h2>
        <p className="mt-2 text-sm leading-7 text-brand-cream/70">{t(notYet.body)}</p>
        <ul className="mt-3 list-disc space-y-1 ps-5 text-sm leading-7 text-brand-cream/60">
          {notYet.items.map((item) => (
            <li key={item.en}>{t(item)}</li>
          ))}
        </ul>
      </section>

      <p className="mx-auto mt-8 max-w-3xl text-xs text-brand-cream/40">
        {t({ ar: 'آخر تحديث للسجل', en: 'Register last updated' })}: {register.updated} ·{' '}
        {t({ ar: 'عدد المصادر المسجَّلة', en: 'Sources recorded' })}: {rows.length}
      </p>
    </Container>
  );
}
