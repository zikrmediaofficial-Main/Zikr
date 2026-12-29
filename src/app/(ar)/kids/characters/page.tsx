import type { Metadata } from 'next';
import Image from 'next/image';
import { Container } from '@/components/ui/container';
import { LocaleLink as Link } from '@/components/layout/locale-link';
import { getRequestLocale } from '@/lib/i18n/server';
import { pageMetadata } from '@/lib/site';
import {
  CAST_CHARACTERS,
  CAST_SERIES,
  CHARACTER_STATE_LABELS,
  CHARACTER_STATE_ORDER,
  charactersForSeries,
  isCharacterComplete,
  requiredStates,
} from '@/features/videos/data/character-cast';

// resource-gate: cost requests=0 bytes=52000
// resource-gate: cache static the cast is a bundled list and the cards are files in public/, so the page is complete at build
// Nothing here is read from the database and nothing changes between deploys: the list is
// src/features/videos/data/character-cast.ts and the pictures are files the build already carries.
// A time-based revalidate would make the route ISR and turn every view into a Worker invocation,
// which is the CPU this site cannot afford; a new character arrives in a deploy, like a new episode.
export const revalidate = false;

export const metadata: Metadata = pageMetadata({
  title: 'شخصيات المسلسلات',
  description:
    'أوراق شخصيات مسلسلات ذِكر: نور وقطتها فلفل، وسيف والبحر، وحكايات عم سالم، وفريق الصف، وليل. كل شخصية بورقتها ومسلسلها.',
  path: '/kids/characters',
});

export default async function CharactersPage() {
  const isEnglish = (await getRequestLocale()) === 'en';
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const drawn = CAST_CHARACTERS.length;

  return (
    <Container className="space-y-12 py-10 sm:py-14" dir={isEnglish ? 'ltr' : 'rtl'}>
      <header className="space-y-4">
        <p className="text-xs font-semibold tracking-[0.18em] text-brand-gold/90">
          {t('أوراق الشخصيات', 'CHARACTER SHEETS')}
        </p>
        <h1 className="text-4xl font-bold text-brand-gold">{t('شخصيات المسلسلات', 'Series characters')}</h1>
        <p className="max-w-3xl text-lg leading-8 text-ink-soft">
          {t(
            `كل شخصية اترسمت لمسلسلاتنا، بورقتها ومسلسلها: ${drawn} شخصية موزعة على المسلسلات اللي تحت. الصور من أوراق الشخصيات نفسها اللي بيشتغل عليها الرسم، ومجموعة الحالات المكتوبة تحت كل اسم هي اللي موجودة فعلًا على القرص، مش اللي المفروض تبقى.`,
            `Every character drawn for our series, with its sheet and its series: ${drawn} characters across the series below. The pictures come from the same character sheets the artists work on, and the state set written under each name is what is actually on disk, not what it is meant to have.`,
          )}
        </p>
        <p className="max-w-3xl text-sm leading-7 text-ink-faint">
          {t(
            'اللي مش مرسوم مالوش كارت هنا، والمسلسل اللي مفيش له أوراق في الصفحة بيقول إن مفيش له أوراق. صف الحالات تحت كل اسم هو اللي موجود على القرص فعلًا، والمجموع بيتحسب على البلوكات اللي الشخصية المفروض يكون معاها.',
            'A character with no art has no card here, and a series with no sheets on the page says so. The state strip under each name is what is on disk, and the count is against the blocks the character is expected to have.',
          )}
        </p>
      </header>

      {CAST_SERIES.map((series) => {
        const characters = charactersForSeries(series.id);
        return (
          <section key={series.id} className="space-y-5" aria-labelledby={`cast-${series.id}`}>
            <div className="space-y-2 border-t border-brand-gold/15 pt-6">
              <div className="flex flex-wrap items-center gap-3">
                <h2 id={`cast-${series.id}`} className="text-2xl font-bold text-brand-gold">
                  {isEnglish ? series.nameEn : series.nameAr}
                </h2>
                <span className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-1 text-xs font-semibold text-ink-soft">
                  {isEnglish ? series.kindEn : series.kindAr}
                </span>
                {characters.length > 0 ? (
                  <span className="text-xs font-semibold text-ink-faint">
                    {t(
                      `${characters.length} ${characters.length === 1 ? 'شخصية' : 'شخصيات'}`,
                      `${characters.length} ${characters.length === 1 ? 'character' : 'characters'}`,
                    )}
                  </span>
                ) : null}
              </div>
              <p className="max-w-3xl text-sm leading-7 text-ink-soft">
                {isEnglish ? series.descriptionEn : series.descriptionAr}
              </p>
              {series.href ? (
                <Link href={series.href} className="inline-block text-sm font-semibold text-brand-gold hover:underline">
                  {t('افتح صفحة البرنامج', 'Open the programme page')}
                </Link>
              ) : null}
            </div>

            {characters.length > 0 ? (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {characters.map((character) => {
                  const complete = isCharacterComplete(character);
                  const required = requiredStates(character);
                  const absent = character.notApplicable ?? [];
                  return (
                    <li
                      key={character.slug}
                      className="flex flex-col overflow-hidden rounded-2xl border border-ink-faint/20 bg-paper-raised"
                    >
                      <div className="bg-paper-sunk">
                        <Image
                          src={character.card}
                          alt={
                            isEnglish
                              ? `${character.nameEn}, from ${series.nameEn}`
                              : `${character.nameAr}، من ${series.nameAr}`
                          }
                          width={480}
                          height={640}
                          loading="lazy"
                          sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 22vw"
                          className="h-auto w-full"
                        />
                      </div>
                      <div className="flex flex-1 flex-col gap-3 p-4">
                        <div className="space-y-1">
                          <h3 className="text-lg font-bold text-ink">{isEnglish ? character.nameEn : character.nameAr}</h3>
                          {isEnglish ? (
                            <p className="text-xs font-semibold text-ink-faint" dir="rtl">
                              {character.nameAr}
                            </p>
                          ) : null}
                        </div>

                        <p
                          className={[
                            'inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold',
                            complete
                              ? 'border-brand-gold/30 bg-brand-gold/10 text-brand-gold'
                              : 'border-amber-700/40 bg-amber-200/40 text-amber-900',
                          ].join(' ')}
                        >
                          {complete
                            ? t(`المجموعة كاملة ${character.states.length}/${required.length}`, `Full set ${character.states.length}/${required.length}`)
                            : t(`ناقصة ${character.states.length}/${required.length}`, `Partial ${character.states.length}/${required.length}`)}
                        </p>

                        <ul className="flex flex-wrap gap-1.5">
                          {CHARACTER_STATE_ORDER.map((state) => {
                            const present = character.states.includes(state);
                            const deliberate = absent.includes(state);
                            return (
                              <li
                                key={state}
                                className={[
                                  'rounded-md px-1.5 py-1 text-[10px] font-semibold leading-4',
                                  present
                                    ? 'bg-ink/5 text-ink'
                                    : deliberate
                                      ? 'border border-dashed border-ink-faint/50 text-ink-faint'
                                      : 'bg-transparent text-ink-faint line-through',
                                ].join(' ')}
                                title={
                                  deliberate
                                    ? t('مش موجودة بالتصميم', 'Deliberately absent')
                                    : present
                                      ? undefined
                                      : t('ناقصة', 'Missing')
                                }
                              >
                                {isEnglish ? CHARACTER_STATE_LABELS[state].en : CHARACTER_STATE_LABELS[state].ar}
                              </li>
                            );
                          })}
                        </ul>

                        {character.noteAr ? (
                          <p className="text-xs leading-6 text-ink-soft">
                            {isEnglish ? character.noteEn : character.noteAr}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed border-ink-faint/30 bg-paper-raised p-5 text-sm leading-7 text-ink-soft">
                {t(
                  'مفيش أوراق شخصيات لهذا المسلسل في الصفحة دلوقتي، والكروت بتظهر هنا أول ما الأوراق تبقى موجودة.',
                  'This series has no character sheets on the page yet; cards appear here as soon as the sheets exist.',
                )}
              </p>
            )}
          </section>
        );
      })}
    </Container>
  );
}
