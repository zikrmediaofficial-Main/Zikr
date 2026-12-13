"use client";
export const dynamic = "force-dynamic";

import { t } from "@/lib/i18n/messages";
import Image from "next/image";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { KidsShare } from "@/features/kids/components/kids-share";
import { KidsWorldGameShell } from "@/features/kids/components/games/game-shell";
import { KidsLoadingLine } from "@/features/kids/components/kids-loading-line";
import { GAME_REGISTRY, isRegisteredGameId, parseGameContentMetadata, type GameId } from "@/lib/games/registry";
import { useLanguage } from "@/components/layout/language-provider";
import {
  normalizeKidsContentRow,
} from "@/features/kids/data/content";
import { getKidsQuizQuestions, normalizeKidsVideoEmbedUrl } from "@/features/kids/services/kids-content-validation";
import {
  getOfflineKidsContentBySlug,
  shouldUseOfflineKidsContentForNetworkError,
  shouldUseOfflineKidsContentForStatus,
} from "@/features/kids/services/kids-offline-content";

/** How long the content API gets before the bundled copy answers instead. */
const CONTENT_DEADLINE_MS = 4_000;

/** How long the after-paint visibility check gets before it is abandoned. */
const VISIBILITY_DEADLINE_MS = 8_000;

/**
 * A registered game's page is built from the registry, not from the database.
 *
 * The catalogue at /kids/games already renders from GAME_REGISTRY, so the
 * registry is the authority for what a game is. Going to the content API for it
 * meant a page view could not paint until a Worker request reached Supabase,
 * and when that request was slow the Worker ran out of budget and Cloudflare
 * answered 1102 instead of the game. Nothing here needs a network: the title,
 * the description, the age group and the difficulty are all in the bundle.
 */
function registryGameContent(gameId: GameId, isEnglish: boolean): KidsContent {
  const game = GAME_REGISTRY[gameId];
  return {
    id: gameId,
    title_ar: game.titleAr,
    title_en: game.titleEn,
    content_ar: isEnglish ? game.descriptionEn : game.descriptionAr,
    content_en: game.descriptionEn,
    type: "game",
    age_group: game.supportedAgeGroups[0],
    metadata: { gameId, version: game.version, difficulty: game.defaultDifficulty },
  };
}

interface KidsContent {
  id: string;
  title_ar: string;
  title_en: string;
  content_ar?: string;
  content_en?: string;
  type: string;
  age_group: string;
  featured_image_url?: string;
  video_url?: string;
  quiz_data?: unknown;
  metadata?: {
    reward?: string;
    memorizationTarget?: string;
    durationDays?: number;
    dailyPlan?: string[];
    reviewPlan?: string[];
    activitySteps?: string[];
    familyPrompt?: string;
    value?: string;
    gameType?: string;
    category?: string;
    summary_ar?: string;
    safetyNote?: string;
    objective?: string;
    gameId?: string;
    version?: number;
    difficulty?: "easy" | "normal" | "hard";
  } | null;
}

const typeLabels: Record<string, string> = {
  story: "قصة",
  prayer: "دعاء",
  wudu: "الوضوء",
  quiz: "اختبار",
  game: "لعبة",
  video: "فيديو",
  memorize: "حفظ",
  puzzle: "لغز",
  coloring: "تلوين",
  matching: "توصيل",
};

function toDetailContent(row: unknown): KidsContent | null {
  const item = normalizeKidsContentRow(row as Parameters<typeof normalizeKidsContentRow>[0]);
  return item
    ? {
        id: item.id,
        title_ar: item.title_ar,
        title_en: item.title_en,
        content_ar: item.content_ar,
        content_en: item.content_en,
        type: item.type,
        age_group: item.age_group,
        featured_image_url: item.featured_image_url,
        video_url: item.video_url,
        quiz_data: item.quiz_data,
        metadata: item.metadata,
      }
    : null;
}

export default function KidsDetailPage() {
  const { isEnglish } = useLanguage();
  const params = useParams();
  const rawSlug = params.slug;
  const slug = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug;
  const contentSlug = slug ?? "";
  const [content, setContent] = useState<KidsContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const quizQuestions = useMemo(
    () => getKidsQuizQuestions(content?.quiz_data, isEnglish),
    [content?.quiz_data, isEnglish]
  );
  const gameConfig = content?.type === "game" ? parseGameContentMetadata(content.metadata) : null;
  const isLegacyGameActivity = content?.type === "game" && !gameConfig;
  const registeredGameCount = Object.keys(GAME_REGISTRY).length;
  const safeVideoUrl = normalizeKidsVideoEmbedUrl(content?.video_url);

  useEffect(() => {
    if (!contentSlug) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    // The detail request has a deadline. Without one, a slow or unavailable
    // content API left the page on "loading the activity" for as long as the
    // browser was willing to wait, and the bundled copy that exists for exactly
    // this case was never reached because nothing had failed yet.
    const deadline = window.setTimeout(() => controller.abort(), CONTENT_DEADLINE_MS);

    const renderFromBundledContent = async () => {
      const offlineItem = await getOfflineKidsContentBySlug(contentSlug, isEnglish ? "en" : "ar");
      if (active) setContent(offlineItem ? toDetailContent(offlineItem) : null);
    };

    // A game paints from the bundle immediately, then asks the database whether it
    // is still published. The two orders are not equivalent: waiting for the answer
    // before painting is what let a slow database become a 1102 with a page that
    // never rendered. A game that turns out to be unpublished is withdrawn after
    // the fact, which is a rare, cheap flash. An admin control that silently did
    // nothing would be the worse failure.
    if (isRegisteredGameId(contentSlug)) {
      setContent(registryGameContent(contentSlug, isEnglish));
      setLoading(false);
      const visibility = new AbortController();
      const visibilityDeadline = window.setTimeout(() => visibility.abort(), VISIBILITY_DEADLINE_MS);
      void (async () => {
        try {
          const response = await fetch(
            `/api/kids/content/${encodeURIComponent(contentSlug)}`,
            { signal: visibility.signal, headers: { Accept: "application/json" }, cache: "no-store" },
          );
          // Only a definite "not found" withdraws the page. A timeout, a 5xx or a
          // network failure leaves the registry render standing.
          if (active && response.status === 404) setContent(null);
        } catch {
          // Keep what is on screen.
        } finally {
          window.clearTimeout(visibilityDeadline);
        }
      })();
      return () => {
        active = false;
        visibility.abort();
        window.clearTimeout(visibilityDeadline);
      };
    }

    const fetchContent = async () => {
      try {
        setLoading(true);
        setContent(null);
        setQuizAnswers({});
        setQuizSubmitted(false);

        let response: Response;
        try {
          response = await fetch(
            `/api/kids/content/${encodeURIComponent(contentSlug)}`,
            {
              signal: controller.signal,
              headers: { Accept: "application/json" },
              cache: "no-store",
            },
          );
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            await renderFromBundledContent();
            return;
          }
          if (shouldUseOfflineKidsContentForNetworkError(error)) {
            const offlineItem = await getOfflineKidsContentBySlug(contentSlug, isEnglish ? "en" : "ar");
            if (active) setContent(offlineItem ? toDetailContent(offlineItem) : null);
            return;
          }
          throw error;
        }

        if (response.ok) {
          let payload: unknown;
          try {
            payload = await response.json();
          } catch (error) {
            if (shouldUseOfflineKidsContentForNetworkError(error)) {
              const offlineItem = await getOfflineKidsContentBySlug(contentSlug, isEnglish ? "en" : "ar");
              if (active) setContent(offlineItem ? toDetailContent(offlineItem) : null);
              return;
            }
            throw error;
          }

          const normalized = toDetailContent(payload);
          if (normalized && active) {
            setContent(normalized);
            return;
          }
          if (active) setContent(null);
          return;
        }

        if (shouldUseOfflineKidsContentForStatus(response.status)) {
          const offlineItem = await getOfflineKidsContentBySlug(contentSlug, isEnglish ? "en" : "ar");
          if (active) setContent(offlineItem ? toDetailContent(offlineItem) : null);
          return;
        }

        // A 404/authorization response is authoritative: do not resurrect
        // unpublished or removed content from an older offline snapshot.
        if (active) setContent(null);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          await renderFromBundledContent();
          return;
        }
        console.error("[kids] Failed to load content detail:", error);
        if (active) setContent(null);
      } finally {
        window.clearTimeout(deadline);
        if (active) setLoading(false);
      }
    };

    void fetchContent();

    return () => {
      active = false;
      controller.abort();
    };
  }, [contentSlug, isEnglish]);

  const handleQuizAnswer = (questionIndex: number, answerIndex: number) => {
    if (!quizSubmitted) {
      setQuizAnswers(cur => ({ ...cur, [questionIndex]: answerIndex }));
    }
  };

  const calculateQuizScore = () => {
    if (quizQuestions.length === 0) return 0;
    const correct = quizQuestions.filter(
      (q, i) => quizAnswers[i] === q.correctAnswer
    ).length;
    return Math.round((correct / quizQuestions.length) * 100);
  };

  if (loading) {
    return (
      <Container className="py-12">
        <KidsLoadingLine>{t(isEnglish ? "en" : "ar", "kids.page.loading-activity")}</KidsLoadingLine>
      </Container>
    );
  }
  if (!slug || !content) {
    return (
      <Container className="space-y-5 py-12" dir={isEnglish ? "ltr" : "rtl"}>
        <div role="status" className="space-y-4 text-center">
          <p className="text-brand-cream/75">
            {t(isEnglish ? "en" : "ar", "kids.page.this-activity-is-unavailable-right-now-che")}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/kids/adventures" className="inline-flex min-h-11 items-center rounded-xl border border-brand-emerald/40 px-4 py-2 text-sm font-bold text-brand-emerald">
              {t(isEnglish ? "en" : "ar", "kids.page.browse-activities")}
            </Link>
            <Link href="/kids/games" className="inline-flex min-h-11 items-center rounded-xl border border-brand-gold/40 px-4 py-2 text-sm font-bold text-brand-gold">
              {t(isEnglish ? "en" : "ar", "kids.page.browse-games")}
            </Link>
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container className={"py-6 space-y-5 sm:py-12 sm:space-y-8 " + (content.type === "game" ? "max-w-4xl" : "max-w-3xl")} dir={isEnglish ? "ltr" : "rtl"}>
      <div className="space-y-3 text-center">
        <h1 className="break-words text-2xl font-black leading-tight text-brand-gold sm:text-4xl">
          {isEnglish ? content.title_en : content.title_ar}
        </h1>
        <div className="flex justify-center gap-3">
          <span className="px-3 py-1 bg-brand-gold/20 text-brand-gold rounded-full">
            {isEnglish ? ({
              story: "Story", prayer: "Dua", wudu: "Wudu", quiz: "Quiz", game: "Game", video: "Video",
              memorize: "Memorization", puzzle: "Puzzle", coloring: "Coloring", matching: "Matching",
            }[content.type] ?? "Content") : (typeLabels[content.type] ?? "محتوى")}
          </span>
        </div>
      </div>

      {content.type === "game" && (
        gameConfig ? (
          <KidsWorldGameShell gameId={gameConfig.gameId} initialDifficulty={gameConfig.difficulty} />
        ) : (
          <Card className="space-y-4 border-brand-gold/25 bg-brand-gold/5 p-6">
            <h2 className="text-xl font-bold text-brand-gold">
              {t(isEnglish ? "en" : "ar", "kids.page.learning-activity")}
            </h2>
            <p className="text-sm leading-7 text-brand-cream/75">
              {t(isEnglish ? "en" : "ar", "kids.page.this-activity-uses-the-original-learning-i")}
            </p>
            {!isEnglish && content.metadata?.objective && (
              <p className="leading-7 text-brand-cream/85">
                <strong className="text-brand-gold">الهدف: </strong>
                {content.metadata.objective}
              </p>
            )}
            {!isEnglish && (content.metadata?.category || content.metadata?.value || content.metadata?.reward) && (
              <div className="flex flex-wrap gap-2 text-xs text-brand-cream/75">
                {content.metadata.category && <span className="rounded-full border border-brand-gold/20 px-3 py-1">{content.metadata.category}</span>}
                {content.metadata.value && <span className="rounded-full border border-brand-emerald/20 px-3 py-1">{content.metadata.value}</span>}
                {content.metadata.reward && <span className="rounded-full border border-brand-gold/20 px-3 py-1">المكافأة: {content.metadata.reward}</span>}
              </div>
            )}
            {!isEnglish && content.metadata?.safetyNote && (
              <p className="text-sm leading-7 text-amber-200/80">تنبيه السلامة: {content.metadata.safetyNote}</p>
            )}
            {!isEnglish && content.metadata?.memorizationTarget && (
              <p className="text-sm leading-7 text-brand-cream/85">
                <strong className="text-brand-gold">هدف الحفظ: </strong>
                {content.metadata.memorizationTarget}
              </p>
            )}
            {!isEnglish && content.metadata?.durationDays && (
              <p className="text-sm text-brand-cream/70">المدة المقترحة: {content.metadata.durationDays} يومًا</p>
            )}
            {!isEnglish && Array.isArray(content.metadata?.dailyPlan) && content.metadata.dailyPlan.length > 0 && (
              <div>
                <h3 className="mb-2 font-bold text-brand-gold">خطة النشاط اليومية</h3>
                <ol className="list-decimal list-inside space-y-2 text-sm leading-7 text-brand-cream/85">
                  {content.metadata.dailyPlan.map((step, index) => (
                    <li key={String(index)}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
            {!isEnglish && Array.isArray(content.metadata?.reviewPlan) && content.metadata.reviewPlan.length > 0 && (
              <div>
                <h3 className="mb-2 font-bold text-brand-gold">خطة المراجعة</h3>
                <ol className="list-decimal list-inside space-y-2 text-sm leading-7 text-brand-cream/85">
                  {content.metadata.reviewPlan.map((step, index) => (
                    <li key={String(index)}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
            {!isEnglish && Array.isArray(content.metadata?.activitySteps) && content.metadata.activitySteps.length > 0 && (
              <ol className="list-decimal list-inside space-y-2 text-sm leading-7 text-brand-cream/85">
                {content.metadata.activitySteps.map((step, index) => (
                  <li key={String(index)}>{step}</li>
                ))}
              </ol>
            )}
            {!isEnglish && content.metadata?.familyPrompt && (
              <p className="rounded-xl border border-brand-emerald/25 bg-brand-emerald/5 p-3 text-sm leading-7 text-brand-cream/80">
                <strong className="text-brand-emerald">{t(isEnglish ? "en" : "ar", "kids.page.family-prompt")}</strong>
                {content.metadata.familyPrompt}
              </p>
            )}
          </Card>
        )
      )}

      {(content.type !== "game" || isLegacyGameActivity) && content.featured_image_url && (
        <div className="w-full h-96 rounded-lg overflow-hidden">
          <Image
            src={content.featured_image_url}
            alt={isEnglish ? content.title_en : content.title_ar}
            width={800}
            height={600}
            sizes="(max-width: 768px) 100vw, 768px"
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {content.type === "video" && safeVideoUrl && (
        <div className="w-full aspect-video rounded-lg overflow-hidden">
          <iframe
            width="100%"
            height="100%"
            src={safeVideoUrl}
            title={isEnglish ? content.title_en : content.title_ar}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            frameBorder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      {(content.type !== "game" || isLegacyGameActivity) && (isEnglish ? content.content_en : content.content_ar) && (
        <Card className="p-8 bg-black/30 border-brand-gold/30">
          <p
            dir={isEnglish ? "ltr" : "rtl"}
            className="whitespace-pre-wrap text-lg text-brand-cream leading-relaxed"
          >
            {isEnglish ? content.content_en : content.content_ar}
          </p>
        </Card>
      )}

      {!isEnglish && content.type !== "game" && content.metadata && (
          <Card className="p-6 space-y-5 bg-brand-gold/10 border-brand-gold/30">
            <h2 className="text-2xl font-bold text-brand-gold text-center">
              بطاقة التعلم والتشجيع
            </h2>
            <div className="grid gap-4 md:grid-cols-2" dir="rtl">
              {content.metadata.category && (
                <div className="rounded-lg border border-brand-gold/20 p-4">
                  <p className="text-sm text-brand-cream/60">المجال</p>
                  <strong className="text-brand-gold">{content.metadata.category}</strong>
                </div>
              )}
              {content.metadata.value && (
                <div className="rounded-lg border border-brand-gold/20 p-4">
                  <p className="text-sm text-brand-cream/60">القيمة التي نتدرب عليها</p>
                  <strong className="text-brand-gold">{content.metadata.value}</strong>
                </div>
              )}
              {content.metadata.memorizationTarget && (
                <div className="rounded-lg border border-brand-gold/20 p-4">
                  <p className="text-sm text-brand-cream/60">هدف الحفظ</p>
                  <strong className="text-brand-gold">
                    {content.metadata.memorizationTarget}
                  </strong>
                </div>
              )}
              {content.metadata.reward && (
                <div className="rounded-lg border border-brand-gold/20 p-4">
                  <p className="text-sm text-brand-cream/60">المكافأة</p>
                  <strong className="text-brand-gold">{content.metadata.reward}</strong>
                </div>
              )}
              {content.metadata.objective && (
                <div className="rounded-lg border border-brand-gold/20 p-4">
                  <p className="text-sm text-brand-cream/60">هدف النشاط</p>
                  <strong className="text-brand-gold">{content.metadata.objective}</strong>
                </div>
              )}
            </div>
            {Array.isArray(content.metadata.activitySteps) && content.metadata.activitySteps.length > 0 && (
              <div dir="rtl">
                <h3 className="font-bold text-brand-gold mb-2">خطوات النشاط</h3>
                <ol className="list-decimal list-inside text-brand-cream/80 space-y-1">
                  {content.metadata.activitySteps.map(step => <li key={step}>{step}</li>)}
                </ol>
              </div>
            )}
            {content.metadata.familyPrompt && (
              <div dir="rtl" className="rounded-lg border border-brand-emerald/30 bg-brand-emerald/10 p-4 text-brand-cream/80">
                <h3 className="font-bold text-brand-emerald mb-1">سؤال للعائلة</h3>
                <p>{content.metadata.familyPrompt}</p>
              </div>
            )}
            {content.metadata.safetyNote && (
              <p dir="rtl" className="text-sm leading-relaxed text-amber-200/80">تنبيه السلامة: {content.metadata.safetyNote}</p>
            )}
            {Array.isArray(content.metadata.dailyPlan) &&
              content.metadata.dailyPlan.length > 0 && (
                <div dir="rtl">
                  <h3 className="font-bold text-brand-gold mb-2">
                    خطوات اليوم
                  </h3>
                  <ul className="list-disc list-inside text-brand-cream/80 space-y-1">
                    {content.metadata.dailyPlan.map(step => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              )}
            {Array.isArray(content.metadata.reviewPlan) &&
              content.metadata.reviewPlan.length > 0 && (
                <div dir="rtl">
                  <h3 className="font-bold text-brand-gold mb-2">
                    خطة المراجعة
                  </h3>
                  <ul className="list-disc list-inside text-brand-cream/80 space-y-1">
                    {content.metadata.reviewPlan.map(step => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              )}
          </Card>
        )}

      {(content.type === "quiz" || (isLegacyGameActivity && quizQuestions.length > 0)) && (
        <Card className="p-8 space-y-6 bg-black/30 border-brand-gold/30">
          <h2 className="text-2xl font-bold text-brand-gold text-center">{t(isEnglish ? "en" : "ar", "kids.page.test-your-knowledge")}</h2>
          {quizQuestions.length === 0 ? (
            <p className="text-center text-brand-cream/60">
              {t(isEnglish ? "en" : "ar", "kids.page.no-english-questions-are-available-for-thi")}
            </p>
          ) : (
            <>
              <div className="space-y-6">
                {quizQuestions.map((question, qIdx) => (
                  <div
                    key={qIdx}
                    className="space-y-3 p-4 border border-brand-gold/20 rounded-lg"
                  >
                    <p className="font-bold text-brand-gold text-lg">
                      {qIdx + 1}. {question.text}
                    </p>
                    <div className="space-y-2">
                      {question.options.map((option, oIdx) => (
                        <button
                          key={oIdx}
                          onClick={() => handleQuizAnswer(qIdx, oIdx)}
                          disabled={quizSubmitted}
                          className={`w-full p-3 text-right rounded-lg border transition-colors ${
                            quizSubmitted && oIdx === question.correctAnswer
                              ? "bg-green-500/30 border-green-500"
                              : quizSubmitted && quizAnswers[qIdx] === oIdx
                                ? "bg-red-500/30 border-red-500"
                                : quizAnswers[qIdx] === oIdx
                                  ? "bg-brand-gold/30 border-brand-gold"
                                  : "bg-black/30 border-brand-gold/20 hover:border-brand-gold/50"
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {!quizSubmitted ? (
                <Button
                  onClick={() => setQuizSubmitted(true)}
                  className="w-full"
                  variant="primary"
                >
                  {t(isEnglish ? "en" : "ar", "kids.page.submit-answers")}
                </Button>
              ) : (
                <div className="text-center space-y-3 p-4 bg-brand-gold/10 rounded-lg">
                  <p className="text-2xl font-bold text-brand-gold">
                    {t(isEnglish ? "en" : "ar", "kids.page.score")}{calculateQuizScore()}%
                  </p>
                  <Button
                    onClick={() => {
                      setQuizAnswers({});
                      setQuizSubmitted(false);
                    }}
                    variant="outline"
                  >
                    {t(isEnglish ? "en" : "ar", "kids.page.try-again")}
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      <KidsShare
        title={content.title_ar}
        description={content.content_ar?.substring(0, 100)}
        slug={contentSlug}
        type={content.type}
        imageUrl={content.featured_image_url}
      />

      {content.type === "game" ? (
        <Card className="space-y-3 border-brand-emerald/20 bg-brand-emerald/5 p-4 text-center sm:p-6">
          <h3 className="text-lg font-black text-brand-gold sm:text-xl">{t(isEnglish ? "en" : "ar", "kids.page.keep-exploring")}</h3>
          <p className="mx-auto max-w-xl break-words text-sm leading-7 text-brand-cream/75">{t(isEnglish ? "en" : "ar", "kids.page.choose-another-short-age-appropriate-game")}</p>
          <Link href="/kids/games" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-gold/40 px-5 py-3 text-sm font-bold text-brand-gold transition hover:bg-brand-gold hover:text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold">{isEnglish ? `Browse all ${registeredGameCount} games` : `تصفح الألعاب الـ${registeredGameCount}`}</Link>
        </Card>
      ) : (
        <Card className="space-y-3 bg-brand-gold/10 p-4 text-center sm:p-6">
          <h3 className="text-lg font-bold text-brand-gold sm:text-xl">{t(isEnglish ? "en" : "ar", "kids.page.learn-at-your-own-pace")}</h3>
          <p className="break-words text-sm leading-7 text-brand-cream/90">{t(isEnglish ? "en" : "ar", "kids.page.this-activity-is-designed-to-help-you-lear")}</p>
        </Card>
      )}
    </Container>
  );
}
