import type { Metadata } from "next";
import Image from "next/image";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { getKidsGeneratedVideos } from "@/features/videos/services/videos";
import { resolveKidsVideoPublicDisclosure } from "@/features/videos/services/video-source-contract";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";

// ISR, not a render per request. force-dynamic here meant the build never prerendered this page
// and every visitor paid for a render: measured 2026-12-29, /en/ramadan and /ramadan answered
// with no cache header at all and 13 to 38 percent of them died as error 1102 under a burst.
// The kids video hub. The Worker cache holds it an hour, so the page matches.
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: "فيديوهات ذِكر للأطفال",
    description: "قصص فيديو تعليمية آمنة ومخصصة للأطفال في عالم ذِكر.",
    path: "/kids/videos",
    noindex: true,
  });
}

export default async function KidsVideosPage() {
  const [videoResult, locale] = await Promise.all([
    getKidsGeneratedVideos(60, { cacheable: true })
      .then((videos) => ({ videos, unavailable: false as const }))
      .catch((error) => {
        console.warn("[kids/videos] list lookup failed:", error instanceof Error ? error.message : String(error));
        return { videos: [], unavailable: true as const };
      }),
    getRequestLocale(),
  ]);
  const { videos, unavailable: videosUnavailable } = videoResult;
  const isEnglish = locale === "en";

  return (
    <main dir={isEnglish ? "ltr" : "rtl"}>
      <Container className="space-y-8 py-10">
        <Link href="/kids" className="text-sm font-bold text-brand-gold">
          {isEnglish ? "← Back to ZIKR Kids" : "العودة إلى عالم الأطفال"}
        </Link>
        <header className="space-y-3">
          <p className="text-sm font-bold text-brand-emerald">{isEnglish ? "ZIKR Kids Library" : "مكتبة الأطفال"}</p>
          <h1 className="text-3xl font-black text-brand-gold sm:text-4xl">
            {isEnglish ? "Stories made for young viewers" : "قصص فيديو مخصصة للأطفال"}
          </h1>
          <p className="max-w-2xl leading-8 text-brand-cream/70">
            {isEnglish
              ? "A separate child-friendly library. These videos are kept out of the general video feed."
              : "مكتبة مستقلة لمحتوى الأطفال، منفصلة عن مكتبة الفيديوهات العامة."}
          </p>
        </header>

        {videos.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((video) => {
              const disclosure = resolveKidsVideoPublicDisclosure(video.metadata, video.description, null);
              return (
                <Link key={video.id} href={"/kids/videos/" + encodeURIComponent(video.slug)} className="block h-full">
                  <Card className="h-full overflow-hidden transition hover:border-brand-gold/50">
                    <div className="relative aspect-video bg-black/40">
                      <Image
                        src={video.thumbnailUrl || "/branding/og-image.jpg"}
                        alt={video.title}
                        fill
                        unoptimized
                        sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw"
                        className="object-cover"
                      />
                      <span className="on-dark media-badge-scrim absolute bottom-3 start-3 rounded-full px-3 py-1 text-xs font-bold text-brand-gold">
                        {isEnglish ? "Kids" : "للأطفال"}
                      </span>
                    </div>
                    <div className="space-y-2 p-4">
                      <h2 className="line-clamp-2 font-bold text-brand-cream">{video.title}</h2>
                      {disclosure.sourceLabel ? <p className="text-xs leading-5 text-brand-gold/80">{isEnglish && disclosure.sourceType === "original_kids_fiction" ? "Original educational fiction by ZIKR — not a verse, hadith, or historical event." : disclosure.sourceLabel}</p> : null}
                      {disclosure.description ? <p className="line-clamp-2 text-sm leading-6 text-brand-cream/60">{disclosure.description}</p> : null}
                      <span className="inline-block pt-2 text-sm font-bold text-brand-gold">
                        {isEnglish ? "Watch story" : "شاهد القصة"}
                      </span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        ) : videosUnavailable ? (
          <Card className="p-8 text-center" role="status">
            <h2 className="text-xl font-bold text-brand-gold">{isEnglish ? "The video library is temporarily unavailable" : "مكتبة الفيديوهات غير متاحة مؤقتًا"}</h2>
            <p className="mt-3 leading-7 text-brand-cream/65">{isEnglish ? "Please try again in a little while." : "تعذر تحميل الفيديوهات الآن. حاول مرة أخرى بعد قليل."}</p>
          </Card>
        ) : (
          <Card className="p-8 text-center">
            <h2 className="text-xl font-bold text-brand-gold">{isEnglish ? "No videos are available yet" : "لا توجد فيديوهات متاحة حاليًا"}</h2>
            <p className="mt-3 leading-7 text-brand-cream/65">{isEnglish ? "New stories will appear here after they pass the quality checks." : "ستظهر القصص الجديدة هنا بعد اجتياز فحوص الجودة."}</p>
          </Card>
        )}
      </Container>
    </main>
  );
}
