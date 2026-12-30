import type { Metadata } from "next";
import { localizeNumber } from "@/lib/i18n/numerals";
import { notFound } from "next/navigation";

import { Container } from "@/components/ui/container";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { getQisasStory, listQisasSlugs } from "@/features/qisas/services/qisas-narratives";
import SECTION_TYPE_LABELS_FILE from "@/features/prophets/section-type-labels.json";

// The bundle is read at build time, so every entry is rendered to a file before the first
// visitor arrives and a view costs no Worker invocation.
// resource-gate: cache force-static each entry is rendered at build from the bundle
// resource-gate: cost requests=1 bytes=40000
export const dynamic = "force-static";

// The section-type labels are the same file the corpus check reads, so a chip can never fall
// back to the raw key ("outcome") in either language. Typed as a string map because the JSON
// import gives literal keys and the page indexes it with a runtime value.
const SECTION_TYPE_LABELS: Record<string, string> = SECTION_TYPE_LABELS_FILE.ar;
const SECTION_TYPE_LABELS_EN: Record<string, string> = SECTION_TYPE_LABELS_FILE.en;

export function generateStaticParams() {
  return listQisasSlugs().then((slugs) => slugs.map((slug) => ({ slug })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const story = await getQisasStory(slug);
  return pageMetadata({
    title: story
      ? isEnglish
        ? `${story.slug} · Quranic Stories`
        : `${story.title} | ذِكرٌ`
      : isEnglish
        ? "Quranic Stories"
        : "القصص القرآنية | ذِكرٌ",
    description:
      story?.summary?.slice(0, 160) ??
      (isEnglish
        ? "An entry from the Quranic stories, in ordered stations, each cited to its tafsir page."
        : "مدخل من القصص القرآنية بمحطاته المرتّبة، كل محطة مسندة إلى صفحة تفسيرها."),
    path: `/qisas/${slug}`,
    noindex: !story,
  });
}

export default async function QisasStoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const story = await getQisasStory(slug);
  if (!story) notFound();
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const siblings = (await listQisasSlugs()).filter((item) => item !== story.slug);

  return (
    <main dir={isEnglish ? "ltr" : "rtl"} className="min-h-screen">
      <section className="on-dark bg-gradient-to-b from-[#0A2A1E] to-[#071A13] py-14">
        <Container className="space-y-3">
          <p className="text-sm text-brand-gold/60">
            <Link href="/qisas" className="hover:text-brand-gold">
              {isEnglish ? "Quranic Stories" : "القصص القرآنية"}
            </Link>{" "}
            ·{" "}
            {isEnglish
              ? `${localizeNumber(story.stations.length, locale)} stations`
              : `${localizeNumber(story.stations.length, locale)} محطة`}
          </p>
          <h1 className="text-4xl font-bold text-brand-gold">{story.title}</h1>
          {story.summary ? (
            <p className="max-w-3xl leading-8 text-brand-cream/60">{story.summary}</p>
          ) : null}
        </Container>
      </section>

      <Container className="space-y-8 py-10">
        {isEnglish ? (
          // The entries are Arabic. An English page that printed them under an English title
          // without saying so would pass Arabic off as English, which is the one thing this
          // tree does not do: it says what the reader is looking at instead.
          <p className="rounded-2xl border border-brand-gold/25 bg-brand-gold/5 p-5 text-sm leading-7 text-brand-cream/70">
            The entry is written in Arabic and has not been translated. The text below is the
            Arabic as written, with its page citations; the headings, the section labels and the
            notes around it are in English.
          </p>
        ) : null}

        {story.covers ? (
          <p className="rounded-2xl border border-brand-gold/25 bg-white p-5 text-[15px] leading-8 text-brand-cream/70">
            {story.covers}
          </p>
        ) : null}

        {story.quranRefs.length ? (
          <ul className="flex flex-wrap gap-2">
            {story.quranRefs.map((ref) => (
              <li
                key={`${ref.surah}-${ref.ayah}`}
                className="rounded-full border border-brand-gold/30 px-3 py-1 text-sm text-brand-gold"
              >
                سورة {ref.surah} · الآية {ref.ayah}
              </li>
            ))}
          </ul>
        ) : null}

        {story.stations.map((station) => {
          const label = isEnglish
            ? SECTION_TYPE_LABELS_EN[station.section_type] ?? null
            : SECTION_TYPE_LABELS[station.section_type] ?? null;
          return (
            <section key={station.order} className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-bold text-brand-gold">
                  <span className="text-brand-cream/40">{station.order}. </span>
                  {station.title}
                </h2>
                {label ? (
                  <span className="rounded-full border border-brand-cream/15 px-2 py-0.5 text-xs text-brand-cream/50">
                    {label}
                  </span>
                ) : null}
              </div>
              {/* The station body carries its own citation at the end, and it is shown as
                  written: the text is Arabic on both trees, so the direction is fixed here. */}
              <div
                className="rounded-2xl border border-brand-cream/10 bg-white p-6 text-[15px] leading-8 text-brand-cream/80"
                dir="rtl"
              >
                <span className="whitespace-pre-line">{station.body}</span>
              </div>
            </section>
          );
        })}

        {story.contested.length ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-brand-gold">
              {isEnglish ? "Where the sources disagree" : "مواضع الخلاف بين المصادر"}
            </h2>
            <ul className="space-y-3">
              {story.contested.map((item) => (
                <li key={item.claim} className="rounded-2xl border border-brand-gold/25 bg-white p-5">
                  <p className="font-bold text-brand-gold">{item.claim}</p>
                  <p className="mt-2 text-sm leading-7 text-brand-cream/70">{item.positions}</p>
                  {item.resolution ? (
                    <p className="mt-2 text-sm leading-7 text-brand-cream/50">{item.resolution}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {story.weakReports.length ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-brand-gold">
              {isEnglish ? "Reports quoted as they stand" : "أخبار منقولة بصيغتها"}
            </h2>
            <ul className="space-y-3">
              {story.weakReports.map((item) => (
                <li key={item.report} className="rounded-2xl border border-brand-cream/10 bg-white p-5">
                  <p className="font-bold text-brand-cream/80">{item.report}</p>
                  {item.grading ? (
                    <p className="mt-2 text-sm leading-7 text-brand-cream/60">{item.grading}</p>
                  ) : null}
                  {item.source ? (
                    <p className="mt-1 text-xs text-brand-cream/40">{item.source}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {story.notRecorded.length ? (
          <details className="rounded-2xl border border-brand-cream/10 bg-white p-5">
            <summary className="cursor-pointer text-sm font-bold text-brand-gold">
              {isEnglish ? "What is not written here, and why" : "ما لم يُكتب هنا، ولماذا"}
            </summary>
            <ul className="mt-3 space-y-2 text-sm leading-7 text-brand-cream/60">
              {story.notRecorded.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="text-brand-gold">·</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {story.sources.length ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-brand-gold">
              {isEnglish ? "Sources" : "المصادر"}
            </h2>
            <ul className="space-y-3">
              {story.sources.map((source) => (
                <li
                  key={`${source.work}-${source.locator ?? ""}`}
                  className="rounded-2xl border border-brand-cream/10 bg-white p-5 text-sm leading-7 text-brand-cream/70"
                >
                  <p className="font-bold text-brand-gold">{source.work}</p>
                  {source.author ? <p>{source.author}</p> : null}
                  {source.edition ? <p className="text-brand-cream/50">{source.edition}</p> : null}
                  {source.locator ? <p className="text-brand-cream/50">{source.locator}</p> : null}
                  {source.url ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-gold underline underline-offset-4"
                    >
                      {source.url}
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {story.editorialNotes ? (
          <section className="rounded-2xl border border-brand-cream/10 bg-white p-5 text-sm leading-7 text-brand-cream/60">
            <p className="font-bold text-brand-gold">
              {isEnglish ? "Editorial note" : "ملاحظة تحريرية"}
            </p>
            <p className="mt-1">{story.editorialNotes}</p>
          </section>
        ) : null}

        {siblings.length ? (
          <nav className="border-t border-brand-cream/10 pt-5">
            <p className="mb-2 text-sm text-brand-cream/50">
              {isEnglish ? "Other entries" : "مداخل أخرى"}
            </p>
            <ul className="flex flex-wrap gap-2">
              {siblings.map((item) => (
                <li key={item}>
                  <Link
                    href={`/qisas/${item}`}
                    className="text-sm text-brand-gold hover:underline"
                  >
                    {item}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </Container>
    </main>
  );
}
