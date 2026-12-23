"use client";

import { t } from "@/lib/i18n/messages";
import Image from "next/image";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import type { KidsItem } from "@/features/kids/data/content";
import {
  getOfflineKidsContent,
  shouldUseOfflineKidsContentForNetworkError,
  shouldUseOfflineKidsContentForStatus,
} from "@/features/kids/services/kids-offline-content";
import { GAME_REGISTRY } from "@/lib/games/registry";
import { KidsGameArt } from "@/features/kids/components/games/kids-game-art";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { isKidsContentType } from "@/features/kids/services/kids-content-validation";
import { fetchWithDeadline, KIDS_CONTENT_DEADLINE_MS } from "@/lib/kids/fetch-with-deadline";
import { KidsLoadingLine } from "@/features/kids/components/kids-loading-line";

// The hub paints three feeds. None of them had a deadline, so a request that
// neither resolved nor rejected left "Loading activities..." on screen with
// nothing coming to end it. The bundled content exists for this case, but a
// request that never fails never reaches it. They share the one kids content
// deadline with the detail page, because they are the same kind of request.

type KidsWrittenPost = {
  id: string;
  title: string;
  body: string;
  sourceSlug?: string | null;
  sourceTitleEn?: string | null;
  sourceBodyEn?: string | null;
  publishedAt: string;
  ageGroup: string | null;
  publicPath: string;
  sourceTitle: string | null;
  platforms: string[];
};

type KidsGeneratedItem = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  sourceLabel: string | null;
  sourceType: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
  storyText: string | null;
  socialCaption: string | null;
  seriesTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  learningObjective: string | null;
  socialPublication: { status: "published" | "partial" | null; platforms: string[]; publishedAt: string | null } | null;
};

function socialPlatformLabel(platform: string, isEnglish: boolean) {
  if (platform === "youtube") return "YouTube";
  if (platform === "facebook_reels") return t(isEnglish ? "en" : "ar", "kids.page.facebook-reels");
  if (platform === "facebook") return "Facebook";
  return platform;
}

const journeys = [
  { icon: "📖", titleAr: "حكاية اليوم", titleEn: "Story of the day", descriptionAr: "اقرأ قصة قصيرة، ثم اكتشف قيمة عملية يمكنك تجربتها اليوم.", descriptionEn: "Read a short story, then discover one practical value to try today.", href: "/kids/story-ibrahim", color: "from-amber-400/25 to-orange-500/5" },
  { icon: "💧", titleAr: "خطوة نتعلمها", titleEn: "A step to learn", descriptionAr: "تعلم الوضوء والصلاة والأدعية بلغة سهلة وخطوات واضحة.", descriptionEn: "Learn wudu, prayer, and supplications with simple steps.", href: "/kids/wudu-steps", color: "from-sky-400/25 to-cyan-500/5" },
  { icon: "🎮", titleAr: "جولة ممتعة", titleEn: "A fun round", descriptionAr: "اختر لعبة قصيرة تنمي التركيز والذاكرة والإبداع بلا ضغط.", descriptionEn: "Choose a short game that builds focus, memory, and creativity without pressure.", href: "/kids/games", color: "from-fuchsia-400/25 to-violet-500/5" },
  { icon: "🎧", titleAr: "استمع وردد", titleEn: "Listen and repeat", descriptionAr: "قصص وأناشيد وأذكار قصيرة مع تسجيل محلي على جهازك فقط.", descriptionEn: "Short stories, nasheeds, and dhikr with private local recording.", href: "/kids/audio", color: "from-sky-400/25 to-emerald-500/5" },
];

const contentTypeLabels = {
  ar: {
    story: "قصة", prayer: "دعاء", wudu: "تعلم", quiz: "اختبار", game: "لعبة",
    video: "فيديو", memorize: "حفظ", puzzle: "لغز", coloring: "تلوين", matching: "توصيل",
  },
  en: {
    story: "Story", prayer: "Dua", wudu: "Learning", quiz: "Quiz", game: "Game",
    video: "Video", memorize: "Memorization", puzzle: "Puzzle", coloring: "Coloring", matching: "Matching",
  },
} as const;

const contentTypeIcons: Record<string, string> = {
  story: "📖",
  prayer: "🤲",
  wudu: "💧",
  quiz: "🧠",
  game: "🎮",
  video: "🎬",
  memorize: "🌟",
  puzzle: "🧩",
  coloring: "🎨",
  matching: "🔗",
};

export default function KidsPage() {
  const { isEnglish } = useLanguage();
  const [contentItems, setContentItems] = useState<KidsItem[]>([]);
  const [contentStatus, setContentStatus] = useState<"loading" | "ready" | "error">("loading");
  const [generatedKidsItems, setGeneratedKidsItems] = useState<KidsGeneratedItem[]>([]);
  const [kidsWrittenPosts, setKidsWrittenPosts] = useState<KidsWrittenPost[]>([]);
  const [generatedKidsStatus, setGeneratedKidsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [kidsWrittenPostsStatus, setKidsWrittenPostsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [visibleContentCount, setVisibleContentCount] = useState(12);
  useEffect(() => {
    let active = true;
    setGeneratedKidsStatus("loading");
    setKidsWrittenPostsStatus("loading");
    setContentStatus("loading");
    const loadOfflineContent = async () => {
      const offlineItems = await getOfflineKidsContent(isEnglish ? "en" : "ar");
      if (!active) return;
      if (offlineItems.length > 0) {
        setContentItems(offlineItems);
        setVisibleContentCount(12);
        setContentStatus("ready");
      } else {
        setContentItems([]);
        setContentStatus("error");
      }
    };
    void (async () => {
      let response: Response;
      try {
        response = await fetchWithDeadline("/api/kids/content", { cache: "no-store" }, { timeoutMs: KIDS_CONTENT_DEADLINE_MS });
      } catch (error) {
        if (shouldUseOfflineKidsContentForNetworkError(error)) {
          await loadOfflineContent();
        } else if (active) {
          console.error("[kids] Failed to load the public content list:", error);
          setContentItems([]);
          setContentStatus("error");
        }
        return;
      }

      if (!response.ok) {
        if (shouldUseOfflineKidsContentForStatus(response.status)) {
          await loadOfflineContent();
          return;
        }
        if (active) {
          setContentItems([]);
          setContentStatus("error");
        }
        return;
      }

      let data: unknown;
      try {
        data = await response.json();
      } catch (error) {
        if (shouldUseOfflineKidsContentForNetworkError(error)) {
          await loadOfflineContent();
          return;
        }
        console.error("[kids] Public content response could not be parsed:", error);
        if (active) {
          setContentItems([]);
          setContentStatus("error");
        }
        return;
      }

      if (!Array.isArray(data)) {
        console.error("[kids] Public content response was not a list.");
        if (active) {
          setContentItems([]);
          setContentStatus("error");
        }
        return;
      }

      if (active) {
        setContentItems(data as KidsItem[]);
        setVisibleContentCount(12);
        setContentStatus("ready");
      }
    })();
    void (async () => {
      try {
        const response = await fetchWithDeadline("/api/kids/videos", { credentials: "include", cache: "no-store" }, { timeoutMs: KIDS_CONTENT_DEADLINE_MS });
        if (!response.ok) throw new Error("Kids video feed request failed.");
        const data: unknown = await response.json();
        if (!Array.isArray(data)) throw new Error("Kids video feed returned an invalid payload.");
        if (active) {
          setGeneratedKidsItems(data as KidsGeneratedItem[]);
          setGeneratedKidsStatus("ready");
        }
      } catch {
        if (active) {
          setGeneratedKidsItems([]);
          setGeneratedKidsStatus("error");
        }
      }
    })();
    void (async () => {
      try {
        const response = await fetchWithDeadline("/api/kids/social-posts", { credentials: "include", cache: "no-store" }, { timeoutMs: KIDS_CONTENT_DEADLINE_MS });
        if (!response.ok) throw new Error("Kids written-post feed request failed.");
        const data: unknown = await response.json();
        if (!Array.isArray(data)) throw new Error("Kids written-post feed returned an invalid payload.");
        if (active) {
          setKidsWrittenPosts(data as KidsWrittenPost[]);
          setKidsWrittenPostsStatus("ready");
        }
      } catch {
        if (active) {
          setKidsWrittenPosts([]);
          setKidsWrittenPostsStatus("error");
        }
      }
    })();
    return () => { active = false; };
  }, [isEnglish]);
  const featuredContent = contentItems.filter((item) => isKidsContentType(item.type));
  const visibleContent = featuredContent.slice(0, visibleContentCount);
  const typeLabels = isEnglish ? contentTypeLabels.en : contentTypeLabels.ar;
  const featuredGames = [GAME_REGISTRY["zikr-runner"], GAME_REGISTRY["zikr-memory"], GAME_REGISTRY["wudu-challenge"], GAME_REGISTRY["mosque-adventure"], GAME_REGISTRY["good-deeds"], GAME_REGISTRY["zikr-coloring"]];

  return (
    <main dir={isEnglish ? "ltr" : "rtl"} className="min-h-screen overflow-hidden bg-[#061b24] text-brand-cream">
      {/* This page is paper, like the rest of the kids room: globals.css rethemes the
          dark page shell and the hero gradient to warm paper inside .kids-room. It used
          to carry `on-dark`, which set --surface-ink back to cream, so every heading on
          the page measured cream on cream (1.06:1) at 390px. The dark-theme class and
          the surface it was written for cannot both be true, and the surface won. */}
      <section className="relative isolate overflow-hidden border-b border-brand-gold/15 bg-[radial-gradient(circle_at_15%_10%,rgba(199,168,107,.26),transparent_30%),radial-gradient(circle_at_85%_0%,rgba(73,185,170,.22),transparent_32%),linear-gradient(135deg,#092631,#07151d)]">
        <div className="pointer-events-none absolute -left-24 top-10 h-64 w-64 rounded-full bg-fuchsia-400/15 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 bottom-0 h-72 w-72 rounded-full bg-sky-400/10 blur-3xl" aria-hidden="true" />
        <Container className="relative grid min-w-0 gap-6 py-8 sm:gap-8 sm:py-12 lg:grid-cols-[1.1fr_.9fr] lg:items-center lg:py-20">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-sm font-bold text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.zikr-kids")}</span>
            <div className="space-y-4">
              <h1 className="max-w-3xl break-words text-3xl font-black leading-[1.2] text-brand-cream sm:text-4xl md:text-6xl">{t(isEnglish ? "en" : "ar", "kids.page.learn-play")}<br /><span className="text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.and-grow-one-good-step-at-a-time")}</span></h1>
              <p className="max-w-2xl break-words text-sm leading-7 text-brand-cream sm:text-base sm:leading-8 md:text-xl">{t(isEnglish ? "en" : "ar", "kids.page.a-calm-safe-space-for-children-short-stori")}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/kids/games" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-gold px-4 py-3 text-sm font-bold text-black shadow-lg shadow-brand-gold/15 transition hover:-translate-y-0.5 hover:bg-[#e1c27d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold sm:rounded-2xl sm:px-6 sm:text-base">{t(isEnglish ? "en" : "ar", "kids.page.start-playing")}</Link>
              <Link href="/kids/videos" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-3 text-sm font-bold text-brand-gold transition hover:border-brand-gold sm:rounded-2xl sm:px-6 sm:text-base">{t(isEnglish ? "en" : "ar", "kids.page.watch-story-videos")}</Link>
              <Link href="#learning" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-gold/40 bg-brand-goldSoft px-4 py-3 text-sm font-bold text-brand-emeraldDeep transition hover:border-brand-gold hover:bg-brand-gold sm:rounded-2xl sm:px-6 sm:text-base">{t(isEnglish ? "en" : "ar", "kids.page.explore-the-learning-path")}</Link>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-md">
            {/* The kids room is themed to paper in globals.css: every dark fill,
                including bg-[#061b24], is forced to a raised paper card there. So the sand
                thobe is mounted on that card, which is the ground this page actually
                paints. Width only, never cropped. */}
            <div className="mx-auto mb-4 w-fit rounded-[1.5rem] border border-brand-cream/15 bg-white/[.06] p-3 sm:mb-5 sm:p-4">
              <Image
                src="/video/shows/layl/layl-kids-bust-1024.png"
                alt="ليل مع الأطفال"
                width={1024}
                height={1024}
                sizes="240px"
                className="h-auto w-[170px] sm:w-[240px]"
                priority={false}
              />
            </div>
            <div className="rounded-[1.5rem] border border-brand-cream/15 bg-white/[.06] p-3 shadow-2xl backdrop-blur-sm sm:rounded-[2rem] sm:p-5">
              <div className="flex min-w-0 items-center justify-between gap-3 rounded-2xl bg-gradient-to-l from-fuchsia-500/25 via-violet-500/20 to-sky-400/20 p-3 sm:p-5">
                <div><p className="text-sm text-brand-cream/70">{t(isEnglish ? "en" : "ar", "kids.page.your-journey-today")}</p><h2 className="mt-1 break-words text-xl font-black text-brand-gold sm:text-2xl">{t(isEnglish ? "en" : "ar", "kids.page.3-gentle-steps")}</h2></div><span className="shrink-0 text-4xl sm:text-5xl" aria-hidden="true">🪁</span>
              </div>
              <div className="mt-4 grid gap-3">
                {[t(isEnglish ? "en" : "ar", "kids.page.read-a-short-story"), t(isEnglish ? "en" : "ar", "kids.page.learn-one-value"), t(isEnglish ? "en" : "ar", "kids.page.play-a-3-minute-round")].map((step, index) => <div key={step} className="surface-light flex min-w-0 items-center gap-3 rounded-2xl border border-brand-cream/10 bg-black/15 p-3"><span className="grid h-8 w-8 place-items-center rounded-full bg-brand-gold text-sm font-black text-black">{index + 1}</span><span className="text-sm font-semibold text-brand-cream/85">{step}</span><span className="ms-auto shrink-0 text-brand-emerald" aria-hidden="true">✓</span></div>)}
              </div>
              <p className="mt-4 text-center text-xs leading-6 text-brand-cream/55">{t(isEnglish ? "en" : "ar", "kids.page.you-can-stop-whenever-you-like-enjoyable-l")}</p>
            </div>
          </div>
        </Container>
      </section>

      <Container className="space-y-10 py-8 sm:space-y-12 sm:py-12 md:space-y-14 md:py-16">
        <section aria-labelledby="journeys-heading" className="space-y-5">
          <div><p className="text-sm font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.a-simple-choice")}</p><h2 id="journeys-heading" className="mt-2 break-words text-2xl font-black text-brand-cream sm:text-3xl">{t(isEnglish ? "en" : "ar", "kids.page.what-would-you-like-to-do-today")}</h2></div>
          <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-4">{journeys.map((journey) => <Link key={journey.titleAr} href={journey.href} className="group"><Card className={`surface-light h-full border-brand-emerald/20 bg-paper-raised p-4 transition duration-200 hover:-translate-y-1 hover:border-brand-gold/50 sm:p-6`}><span className="text-4xl" aria-hidden="true">{journey.icon}</span><h3 className="mt-5 text-xl font-bold text-brand-gold">{isEnglish ? journey.titleEn : journey.titleAr}</h3><p className="mt-2 leading-8 text-brand-cream/70">{isEnglish ? journey.descriptionEn : journey.descriptionAr}</p><span className="mt-5 inline-block text-sm font-bold text-brand-cream underline decoration-brand-gold/50 underline-offset-4 group-hover:text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.open-path")}</span></Card></Link>)}</div>
        </section>

        {generatedKidsStatus === "error" && (
          <p role="alert" className="text-sm text-amber-700">
            {t(isEnglish ? "en" : "ar", "kids.page.kids-videos-are-temporarily-unavailable-pl")}
          </p>
        )}
        {kidsWrittenPostsStatus === "error" && (
          <p role="alert" className="text-sm text-amber-700">
            {t(isEnglish ? "en" : "ar", "kids.page.kids-written-posts-are-temporarily-unavail")}
          </p>
        )}
        {generatedKidsItems.length > 0 && (
          <>
            <section aria-labelledby="kids-generated-stories-heading" className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.new-stories-and-videos")}</p>
                  <h2 id="kids-generated-stories-heading" className="mt-2 text-2xl font-black text-brand-cream sm:text-3xl">
                    {t(isEnglish ? "en" : "ar", "kids.page.fresh-stories-made-for-kids")}
                  </h2>
                  <p className="mt-2 max-w-2xl leading-7 text-brand-cream/60">
                    {t(isEnglish ? "en" : "ar", "kids.page.approved-stories-and-videos-appear-here-au")}
                  </p>
                </div>
                <Link href="/kids/videos" className="text-sm font-bold text-brand-gold underline underline-offset-4">
                  {t(isEnglish ? "en" : "ar", "kids.page.all-kids-videos")}
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {generatedKidsItems.map((item) => (
                  <Link key={item.id} href={"/kids/videos/" + encodeURIComponent(item.slug)} className="group block h-full">
                    <Card className="surface-light h-full overflow-hidden border-brand-emerald/20 bg-paper-raised transition hover:-translate-y-1 hover:border-brand-gold/50">
                      <div className="relative aspect-video bg-black/40">
                        {item.thumbnailUrl ? (
                          <Image src={item.thumbnailUrl} alt={item.title} fill unoptimized sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw" className="object-cover" />
                        ) : <div className="grid h-full place-items-center text-4xl" aria-hidden="true">📖</div>}
                        <span className="on-dark media-badge-scrim kids-media-badge absolute bottom-3 start-3 rounded-full px-3 py-1 text-xs font-bold text-brand-gold">
                          {t(isEnglish ? "en" : "ar", "kids.page.kids-story")}
                        </span>
                      </div>
                      <div className="space-y-2 p-4">
                        <h3 className="font-bold text-brand-cream group-hover:text-brand-gold">{item.title}</h3>
                        {item.seriesTitle && <p className="text-xs text-brand-emerald">{item.seriesTitle}{item.seasonNumber ? " — " + (t(isEnglish ? "en" : "ar", "kids.page.season")) + item.seasonNumber : ""}{item.episodeNumber ? " · " + (t(isEnglish ? "en" : "ar", "kids.page.episode")) + item.episodeNumber : ""}</p>}
                        {item.sourceLabel ? <p className="text-xs leading-5 text-brand-gold/80">{isEnglish && item.sourceType === "original_kids_fiction" ? "Original educational fiction by ZIKR — not a verse, hadith, or historical event." : item.sourceLabel}</p> : null}
                        <p className="line-clamp-3 text-sm leading-7 text-brand-cream/65">{item.storyText || item.description || (t(isEnglish ? "en" : "ar", "kids.page.an-approved-new-kids-story"))}</p>
                        {item.learningObjective && <p className="text-xs text-brand-cream/55">{t(isEnglish ? "en" : "ar", "kids.page.we-learn")}{item.learningObjective}</p>}
                        <span className="inline-block pt-2 text-sm font-bold text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.watch-and-read-the-story")} ←</span>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>

            {generatedKidsItems.some((item) => item.socialCaption?.trim()) && (
              <section aria-labelledby="kids-social-posts-heading" className="space-y-5">
                <div>
                  <p className="text-sm font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.social-media-posts")}</p>
                  <h2 id="kids-social-posts-heading" className="mt-2 text-2xl font-black text-brand-cream sm:text-3xl">
                    {t(isEnglish ? "en" : "ar", "kids.page.posts-made-for-kids")}
                  </h2>
                  <p className="mt-2 max-w-2xl leading-7 text-brand-cream/60">
                    {t(isEnglish ? "en" : "ar", "kids.page.the-generated-copy-is-linked-to-its-approv")}
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {generatedKidsItems.filter((item) => item.socialCaption?.trim()).map((item) => (
                    <Link key={item.id} href={"/kids/videos/" + encodeURIComponent(item.slug)} className="block">
                      <Card className="surface-light h-full space-y-3 border-brand-emerald/20 bg-paper-raised p-5 transition hover:border-brand-gold/40">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-bold text-brand-gold">{item.title}</h3>
                          {item.socialPublication?.platforms.length ? (
                            <span className="rounded-full border border-brand-emerald/30 bg-brand-emerald/10 px-3 py-1 text-xs font-bold text-brand-emerald">
                              {item.socialPublication.status === "published" ? (t(isEnglish ? "en" : "ar", "kids.page.published-on")) : (t(isEnglish ? "en" : "ar", "kids.page.partly-published-on"))}{" "}
                              {item.socialPublication.platforms.map((platform) => socialPlatformLabel(platform, isEnglish)).join("، ")}
                            </span>
                          ) : (
                            <span className="rounded-full border border-brand-gold/20 bg-brand-gold/10 px-3 py-1 text-xs text-brand-gold">
                              {t(isEnglish ? "en" : "ar", "kids.page.generated-post-copy")}
                            </span>
                          )}
                        </div>
                        <p className="line-clamp-5 whitespace-pre-wrap text-sm leading-7 text-brand-cream/75">{item.socialCaption}</p>
                        <span className="text-xs font-bold text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.open-related-story")}</span>
                      </Card>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {kidsWrittenPosts.length > 0 && (
          <section aria-labelledby="kids-written-posts-heading" className="space-y-5">
            <div>
              <p className="text-sm font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.new-written-posts")}</p>
              <h2 id="kids-written-posts-heading" className="mt-2 text-2xl font-black text-brand-cream sm:text-3xl">
                {t(isEnglish ? "en" : "ar", "kids.page.little-lessons-from-our-stories")}
              </h2>
              <p className="mt-2 max-w-2xl leading-7 text-brand-cream/60">
                {t(isEnglish ? "en" : "ar", "kids.page.only-posts-generated-from-age-appropriate")}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {kidsWrittenPosts.map((item) => (
                <Link key={item.id} href={item.publicPath} className="block h-full">
                  <Card className="surface-light h-full space-y-3 border-brand-emerald/20 bg-paper-raised p-5 transition hover:border-brand-gold/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-brand-gold">
                        {isEnglish ? (item.sourceTitleEn ?? item.title) : item.title}
                      </h3>
                      {item.ageGroup && (
                        <span className="rounded-full border border-brand-gold/20 px-3 py-1 text-xs text-brand-gold">
                          {t(isEnglish ? "en" : "ar", "kids.page.age")} {item.ageGroup}
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-7 text-brand-cream/75">
                      {isEnglish ? (item.sourceBodyEn ?? item.body) : item.body}
                    </p>
                    {item.sourceTitle && (
                      <p className="text-xs text-brand-cream/50">
                        {t(isEnglish ? "en" : "ar", "kids.page.from")}
                        {isEnglish ? (item.sourceTitleEn ?? item.sourceTitle) : item.sourceTitle}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-cream/10 pt-3">
                      <span className="text-xs font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.published-on-2")} {item.platforms.map((platform) => socialPlatformLabel(platform, isEnglish)).join(isEnglish ? ", " : "، ")}</span>
                      <span className="text-xs font-bold text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.open-story")}</span>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section id="learning" aria-labelledby="learning-heading" className="space-y-5 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.age-appropriate-content")}</p><h2 id="learning-heading" className="mt-2 break-words text-2xl font-black text-brand-cream sm:text-3xl">{t(isEnglish ? "en" : "ar", "kids.page.learn-together")}</h2></div><Link href="/kids/adventures" className="text-sm font-bold text-brand-gold underline underline-offset-4">{t(isEnglish ? "en" : "ar", "kids.page.interactive-adventures")}</Link></div>
          {contentStatus === "loading" && <KidsLoadingLine>{t(isEnglish ? "en" : "ar", "kids.page.loading-activities")}</KidsLoadingLine>}
          {contentStatus === "error" && <p role="alert" className="text-sm text-amber-800">{t(isEnglish ? "en" : "ar", "kids.page.activities-are-temporarily-unavailable")}</p>}
          {contentStatus === "ready" && featuredContent.length === 0 && <p role="status" className="text-sm text-brand-cream/60">{t(isEnglish ? "en" : "ar", "kids.page.no-published-activities-are-available-righ")}</p>}
          {contentStatus === "ready" && featuredContent.length > 0 && (
          <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleContent.map((item) => <Link key={item.slug} href={`/kids/${item.slug}`} className="group"><Card className="surface-light h-full min-w-0 border-brand-emerald/20 bg-paper-raised p-4 transition hover:-translate-y-1 hover:border-brand-emerald/50 sm:p-5"><div className="flex items-start justify-between gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-emerald/10 text-2xl" aria-hidden="true">{contentTypeIcons[item.type] ?? "✨"}</span><span className="rounded-full border border-brand-gold/20 bg-brand-gold/10 px-3 py-1 text-xs font-bold text-brand-gold">{typeLabels[item.type as keyof typeof typeLabels] ?? (t(isEnglish ? "en" : "ar", "kids.page.activity"))}</span></div><h3 className="mt-4 break-words text-lg font-bold text-brand-cream group-hover:text-brand-gold sm:mt-5 sm:text-xl">{isEnglish ? item.title_en : item.title_ar}</h3><p className="mt-2 line-clamp-3 text-sm leading-7 text-brand-cream/65">{isEnglish ? (item.content_en?.split("\n")[0] ?? "English content is not available for this activity yet.") : (item.content_ar?.split("\n")[0] ?? "نشاط تعليمي قصير وممتع.")}</p><p className="mt-4 text-sm font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.age-2")} {item.age_group} {t(isEnglish ? "en" : "ar", "kids.page.years")} ←</p></Card></Link>)}</div>
          {visibleContent.length < featuredContent.length && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleContentCount((count) => Math.min(count + 12, featuredContent.length))}
                className="min-h-11 rounded-xl border border-brand-gold/40 px-5 py-3 text-sm font-bold text-brand-gold transition hover:bg-brand-gold hover:text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold"
              >
                {t(isEnglish ? "en" : "ar", "kids.page.show-more-activities")}
              </button>
            </div>
          )}
          </>
          )}
        </section>

        <section aria-labelledby="games-heading" className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-bold text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.purposeful-play")}</p><h2 id="games-heading" className="mt-2 break-words text-2xl font-black text-brand-cream sm:text-3xl">{t(isEnglish ? "en" : "ar", "kids.page.games-that-build-your-skills")}</h2><p className="mt-2 max-w-2xl leading-7 text-brand-cream/60">{t(isEnglish ? "en" : "ar", "kids.page.explore-movement-memory-learning-adventure")}</p></div><Link href="/kids/games" className="text-sm font-bold text-brand-gold underline underline-offset-4">{isEnglish ? `Explore all ${Object.keys(GAME_REGISTRY).length} games →` : `اكتشف كل الألعاب (${Object.keys(GAME_REGISTRY).length}) ←`}</Link></div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{featuredGames.map((game) => <Link key={game.id} href={"/kids/" + game.id} className="group block h-full"><Card className="surface-light h-full overflow-hidden border-brand-emerald/20 bg-paper-raised transition duration-200 hover:-translate-y-1 hover:border-brand-gold/50"><div className="relative aspect-[16/10] overflow-hidden border-b border-brand-cream/10 sm:aspect-[2/1]"><KidsGameArt gameId={game.id} /><span className="kids-game-category-chip absolute bottom-3 start-3 max-w-[calc(100%-1.5rem)] rounded-full border border-brand-emerald/25 bg-white/90 px-3 py-1 text-xs font-bold text-[#053b30] backdrop-blur">{isEnglish ? game.categoryEn : game.category}</span></div><div className="min-w-0 p-4 sm:p-5"><h3 className="break-words text-lg font-black text-brand-cream transition group-hover:text-brand-gold">{isEnglish ? game.titleEn : game.titleAr}</h3><p className="mt-2 line-clamp-2 min-h-12 text-sm leading-6 text-brand-cream/65">{isEnglish ? game.descriptionEn : game.descriptionAr}</p><div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-brand-cream/10 pt-3"><span className="text-xs text-brand-emerald">{isEnglish ? game.skillEn : game.skillAr}</span><span className="text-xs text-brand-cream/50">{game.durationMinutes} {t(isEnglish ? "en" : "ar", "kids.page.min")}</span></div><span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.play-this-game")} <span aria-hidden="true">{isEnglish ? "→" : "←"}</span></span></div></Card></Link>)}</div>
        </section>

        <section className="rounded-[1.5rem] border border-brand-gold/20 bg-gradient-to-l from-brand-gold/10 via-brand-emerald/5 to-transparent p-4 text-center sm:rounded-[2rem] sm:p-6 md:p-10"><p className="text-4xl" aria-hidden="true">🌟</p><h2 className="mt-3 break-words text-xl font-black text-brand-gold sm:text-2xl">{t(isEnglish ? "en" : "ar", "kids.page.every-attempt-is-progress")}</h2><p className="mx-auto mt-3 max-w-2xl leading-8 text-brand-cream/70">{t(isEnglish ? "en" : "ar", "kids.page.play-here-for-learning-and-joy-encourage-y")}</p><div className="mt-6 grid grid-cols-1 justify-center gap-2 min-[390px]:flex min-[390px]:flex-wrap min-[390px]:gap-3"><Link href="/kids/progress" className="rounded-xl border border-brand-emerald/40 px-5 py-3 text-sm font-bold text-brand-emerald transition hover:border-brand-gold hover:text-brand-gold">{t(isEnglish ? "en" : "ar", "kids.page.view-progress")}</Link><Link href="/kids/achievements" className="rounded-xl border border-brand-gold/40 px-5 py-3 text-sm font-bold text-brand-gold transition hover:bg-brand-gold hover:text-black">{t(isEnglish ? "en" : "ar", "kids.page.badges-achievements")}</Link></div></section>
      </Container>
    </main>
  );
}
