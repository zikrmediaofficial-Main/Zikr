import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { BookOpen, GraduationCap, ScrollText } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { pageMetadata } from "@/lib/site";
import { readLessonTracks, visibleLessons } from "@/lib/content/lessons";
import { t } from "@/lib/i18n/messages";
import { getRequestLocale } from "@/lib/i18n/server";

// Fully static: prerendered at build time and served straight from the deployed
// assets. An ISR page (revalidate > 0) needs a writable cache at runtime, and on
// the free plan the KV write quota is 1,000 a day, so an ISR page silently falls
// back to rendering on the Worker for every request.
export const dynamic = "force-static";
export const revalidate = false;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: locale === "en" ? "Lessons" : "الدروس",
    description:
      locale === "en"
        ? "Tajweed and fiqh lessons ordered from the beginning: a rule, an example from the Quran, and a short exercise after each one."
        : "دروس التجويد والفقه مرتبة من الصفر: قاعدة، مثال من القرآن، وتمرين قصير بعد كل درس.",
    path: "/lessons",
  });
}

export default async function LessonsPage() {
  const locale = await getRequestLocale();
  const tracks = (await readLessonTracks()).sort((a, b) => {
    // Tracks with published lessons come first: an empty shelf should not lead.
    const ready = visibleLessons(b).length - visibleLessons(a).length;
    return ready !== 0 ? ready : a.title.localeCompare(b.title, "ar");
  });

  return (
    <Container className="py-12 space-y-10">
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold">{t(locale, "lessons.page.title")}</h1>
        <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted">
          {t(locale, "lessons.page.intro")}
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {tracks.map((track) => {
          const ready = visibleLessons(track).length;
          const total = track.lessons.length;
          const Icon = track.track === "tajweed" ? BookOpen : track.track === "fiqh" ? ScrollText : GraduationCap;
          return (
            <Card key={track.track} className="p-6 space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/20 flex items-center justify-center shrink-0">
                  <Icon className="w-6 h-6 text-brand-gold/70" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-xl font-bold text-brand-gold">{locale === "en" ? (track.titleEn ?? track.title) : track.title}</h2>
                  <p className="text-sm leading-7 arabic-muted">{locale === "en" ? (track.subtitleEn ?? track.subtitle) : track.subtitle}</p>
                </div>
              </div>
              <p className="text-sm arabic-muted">
                {ready > 0 ? t(locale, "lessons.page.ready").replace("{count}", String(ready)) : t(locale, "lessons.page.being-written")}
                {total > ready ? t(locale, "lessons.page.in-the-curriculum").replace("{count}", String(total)) : ""}
              </p>
              {ready > 0 ? (
                <Link
                  href={`/lessons/${track.track}`}
                  className="inline-flex text-sm font-semibold text-brand-gold hover:underline"
                >
                  {t(locale, "lessons.page.start")}
                </Link>
              ) : (
                <span className="text-sm text-brand-cream/40">{t(locale, "lessons.page.soon")}</span>
              )}
            </Card>
          );
        })}
      </section>
    </Container>
  );
}
