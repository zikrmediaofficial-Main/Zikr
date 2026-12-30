import { NextRequest, NextResponse } from "next/server";
import { hasExplicitKidsVideoIntentMarker, normalizeVideoAudience } from "@/features/videos/services/video-audience-visibility";
import { requireAdminApi, profilePermission } from '@/features/admin/services/admin';
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { readBoundedJsonBody } from "@/lib/request/bounded-json-body";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import { createVideoGenerationRequest } from "@/features/videos/services/video-automation";
import { estimatedNarrationSeconds } from "@/features/videos/services/render-duration";
import { HADY_MAX_VIDEO_SECONDS } from "@/features/videos/services/duration-ceilings";
import { declaredLengthClass } from "@/features/videos/services/video-auto-approval";
import { assertAdhkarCardText } from "@/features/videos/services/adhkar-card-text";
import { assertNotEditorialAdhkarSource } from "@/features/videos/services/adhkar-source-eligibility";
import { manualQuranFilmRefusal } from "@/features/videos/services/quran-manual-film-policy";
import { ADHKAR_EDITORIAL_BRIEFS } from "@/features/videos/data/adhkar-editorial-briefs";
import { resolveComparableSourceText } from "@/features/videos/services/video-source-text-gate";
import { resolveVideoSource } from "@/features/videos/services/video-sources";
import { resolveCuratedVideoSource } from "@/features/videos/data/curated-content";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import { isVideoTemplateAssetAllowedForAudience, parseVideoTemplateConfig } from "@/features/videos/services/template-config";
import {
  isWrittenHookAllowed,
  videoHookChoices,
  type VideoHookStyle,
} from "@/features/videos/services/video-creative-variation";
import { versionedTemplateLabel } from "@/features/videos/services/video-template-version";
import { resolveVideoResolution } from "@/features/videos/services/video-render-contract";
import { isReadyAdminNarrationAsset, parseAdminNarrationAssetUrl } from "@/features/media/services/video-audio-source";
import { LAYL_EPISODES, LAYL_PROGRAM_ID, LAYL_MAX_DURATION_SECONDS, LAYL_PROGRAM_TITLE } from "@/features/videos/data/layl-program";
import { buildKidsSeriesEpisode, validateCanonicalKidsEpisodeSnapshot } from "@/features/videos/data/kids-story-factory";
import { buildProphetEpisodeCandidate, validateProphetEpisodeForQueue } from "@/features/videos/data/prophet-story-series";
import { HADY_SHOW } from "@/features/videos/shows/hady-show";
import { SHOW_TOPIC_BACKGROUNDS, SHOW_TOPIC_THEMES, backgroundForTheme } from "@/features/videos/shows/topic-backgrounds";
import { hadyScriptSha256, validateHadyEpisodeForProduction, type HadyEpisode } from "@/features/videos/shows/episode-contract";
import { approveHadyEpisodeForRender, measureHadySeason } from "@/features/videos/services/hady-episode-approval";
import { buildMushafCorpus, type MushafAyahRow } from "@/features/videos/services/verse-gate";
import { readPublicJson } from "@/lib/server/public-asset";
import { getServerEnv } from "@/lib/env";
import { dispatchGitHubWorkflow } from "@/lib/github/dispatch-workflow";

export const dynamic = "force-dynamic";

const VALID_CATEGORIES = [
  "quran",
  "hadith",
  "story",
  "dua",
  "adhkar",
  "other",
] as const;
const SOURCE_LOCKED_CATEGORIES = new Set<string>([
  "quran",
  "hadith",
  "story",
  "dua",
  "adhkar",
]);

/** How a refusal names the kind of video it is refusing, in the admin's own words. */
const SOURCE_LOCKED_CATEGORY_LABELS: Record<string, string> = {
  quran: "قرآن",
  hadith: "حديث",
  dua: "دعاء",
  adhkar: "أذكار",
  story: "قصة",
};

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}


export async function POST(request: NextRequest) {
  const auth = await requireAdminStepUpApi("video.manage", "/admin/video/studio");
  if (!auth.ok)
    return NextResponse.json(
      { error: auth.error, nextPath: "nextPath" in auth ? auth.nextPath : undefined },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );

  try {
    const bodyResult = await readBoundedJsonBody(request, 64 * 1024);
    if (!bodyResult.ok) {
      return NextResponse.json(
        { error: bodyResult.error },
        { status: bodyResult.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    const body: unknown = bodyResult.value;
    if (!isObject(body))
      return NextResponse.json(
        { error: "بيانات طلب الفيديو غير صالحة." },
        { status: 400 }
      );

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const category = typeof body.category === "string" ? body.category : "";
    if (
      title.length < 3 ||
      title.length > 180 ||
      description.length < 5 ||
      description.length > 1000
    ) {
      return NextResponse.json(
        { error: "أدخل عنوانًا (3–180 حرفًا) ووصفًا (5–1000 حرف)." },
        { status: 400 }
      );
    }
    if (
      !VALID_CATEGORIES.includes(category as (typeof VALID_CATEGORIES)[number])
    ) {
      return NextResponse.json(
        { error: "تصنيف الفيديو غير صالح." },
        { status: 400 }
      );
    }

    const submittedContent = isObject(body.content) ? body.content : {};
    const submittedKidsIntent = hasExplicitKidsVideoIntentMarker(submittedContent);
    const requestedHookStyle = submittedContent.hookStyle ?? "balanced";
    if (!["balanced", "question", "reflection", "action"].includes(String(requestedHookStyle))) {
      return NextResponse.json({ error: "أسلوب افتتاحية الفيديو غير مدعوم." }, { status: 400 });
    }
    let content: Record<string, unknown> = { ...submittedContent, hookStyle: requestedHookStyle };
    // The opening line: source-locked categories may only choose one of their own
    // verified lines, because a written line beside scripture is a place an
    // unattributed religious sentence can enter the video. Free-message content
    // may write its own.
    const requestedHookLine =
      typeof submittedContent.hookLine === "string" ? submittedContent.hookLine.trim() : "";
    if (requestedHookLine) {
      const allowed = videoHookChoices({
        category,
        audience: submittedContent.audience,
        style: requestedHookStyle as VideoHookStyle,
      });
      if (!allowed.includes(requestedHookLine) && !isWrittenHookAllowed(category, requestedHookLine)) {
        return NextResponse.json(
          { error: "الافتتاحية المختارة غير متاحة لهذا التصنيف؛ اختر من القائمة المتاحة." },
          { status: 400 },
        );
      }
      content.hookLine = requestedHookLine;
    } else {
      delete content.hookLine;
    }
    // Audio provenance is server-owned. Never trust URLs or ownership fields
    // supplied inside the generic content object.
    delete content.audioUrl;
    delete content.audioSource;
    delete content.audioMediaAssetId;
    delete content.audioMediaAssetOwnerId;
    delete content.audio;
    // A chosen saved scene must be a clip ID; rights are re-checked by the worker.
    if (typeof content.preferredClipId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(content.preferredClipId)) delete content.preferredClipId;
    const qualityProfile = {
      version: "2026.1",
      audience: category === "other" ? "general" : "family",
      hookSeconds: 3,
      structure: ["hook", "context", "source", "reflection", "action", "cta"],
      visualBeats: 6,
      pacing: category === "quran" || category === "adhkar" ? "calm" : "dynamic",
      captions: true,
      sourceCard: category !== "other",
      endCard: true,
      safeArea: true,
      audioMix: "voice-first",
      reviewRequired: false,
    } as const;
    content = {
      ...content, qualityProfile, approvalStatus: "awaiting_automated_review",
      approvalReviewedAt: null, qualityReview: null,
      aiDisclosure: {
        version: "2026-01",
        statementAr: "قد تُستخدم أدوات الذكاء الاصطناعي في العناصر المرئية والتعليقات المصاحبة؛ النص المرجعي الديني يظل مقفلاً من المصدر الموثوق.",
        sourceTextLocked: SOURCE_LOCKED_CATEGORIES.has(category),
      },
    };
    let narration = "";
    let source: Awaited<ReturnType<typeof resolveVideoSource>> = null;

    if (SOURCE_LOCKED_CATEGORIES.has(category)) {
      const sourceId =
        typeof body.sourceId === "string" ? body.sourceId.trim() : "";
      if (!sourceId) {
        // Refuse at submission, and say which request and what is missing. The worker
        // rejects the same request three times and lands it as «فاشل» hours later with
        // "a selected, published source is required", which reads as a system fault and
        // buries the real information: this story has no published source yet.
        return NextResponse.json(
          {
            error: `لم يُرسل طلب «${title}» إلى الطابور: فيديو ${SOURCE_LOCKED_CATEGORY_LABELS[category] ?? category} يحتاج مصدرًا منشورًا محددًا. اختر النص من مكتبة المصادر ثم أعد الإرسال.`,
            code: "source_required",
          },
          { status: 400 }
        );
      }
      source = await resolveVideoSource(category, sourceId);
      if (!source)
        source = resolveCuratedVideoSource(sourceId) as typeof source;
      if (!source || source.category !== category) {
        return NextResponse.json(
          {
            error: `لم يُرسل طلب «${title}» إلى الطابور: المصدر المحدد غير موجود أو غير منشور أو لا يحمل مرجعًا موثوقًا. حدّث قائمة المصادر واختر مصدرًا آخر.`,
            code: "source_unpublished",
          },
          { status: 422 }
        );
      }
      // Ayah 1 of a bundled surah is the id the resolver reports for every ayah of that surah, and the film it
      // builds is the whole surah from the licensed recording the worker already films. On 2026-12-17
      // thirty-six quran films were completed, thirty of them on ayah 1, and the only ayah carrying two films
      // was al-Fatiha 1:1; each was valid on its own, so no gate caught them. The rule and its reasoning live
      // in quran-manual-film-policy.ts, and every surah outside the twelve stays open.
      if (category === "quran") {
        const reference = /^quran:(\d+):(\d+)$/.exec(source.id);
        const refusal = reference
          ? manualQuranFilmRefusal({ surahId: Number(reference[1]), ayahNumber: Number(reference[2]) })
          : null;
        if (refusal) {
          return NextResponse.json(
            { error: refusal },
            { status: 422, headers: { "Cache-Control": "no-store" } },
          );
        }
      }
      // The seed resolves a corpus-backed adhkar entry to the dhikr itself and refuses an editorial
      // brief before a row exists (dropEditorialAdhkarSources, assertAdhkarCardText). This route is
      // the other door to the same table and did neither: on 2026-12-16 it wrote an adhkar request
      // whose card text was the source's brief or empty, and the worker refused it at render time
      // after the operator had been told the request was created. Both doors now call the same
      // functions, so they cannot disagree about what the card will draw.
      let sourceText: string = source.text ?? "";
      if (category === "adhkar") {
        try {
          assertNotEditorialAdhkarSource(
            { id: source.id, text: source.text },
            ADHKAR_EDITORIAL_BRIEFS,
            "هذا المصدر",
          );
          sourceText = resolveComparableSourceText(source);
          assertAdhkarCardText(sourceText, String(source.id ?? "adhkar request"));
        } catch (error) {
          return NextResponse.json(
            {
              error:
                "لا يمكن إنشاء فيديو أذكار من هذا المصدر: " +
                (error instanceof Error ? error.message : String(error)),
            },
            { status: 422 }
          );
        }
      }
      narration = sourceText;
      content = {
        ...content,
        type: category,
        sourceType: category,
        sourceId: source.id,
        sourceUrl: source.sourceUrl,
        sourceLabel: source.sourceLabel,
        textAr: sourceText,
        text: sourceText,
        prompt: sourceText,
        aiMode: "source_locked",
        sourceVerifiedAtRequest: true,
        audience: source.audience ?? "general",
        ...(source.seriesId ? { seriesId: source.seriesId } : {}),
        ...(source.seriesTitle ? { seriesTitle: source.seriesTitle } : {}),
        ...(Number.isInteger(source.seasonNumber) ? { seasonNumber: source.seasonNumber } : {}),
        ...(Number.isInteger(source.episodeNumber) ? { episodeNumber: source.episodeNumber } : {}),
        ...(source.episodeTitle ? { episodeTitle: source.episodeTitle } : {}),
        ...(source.ageGroup ? { ageGroup: source.ageGroup } : {}),
        ...(source.learningObjective ? { learningObjective: source.learningObjective } : {}),
        ...(source.visualTheme ? { visualTheme: source.visualTheme } : {}),
        ...(source.generationMode ? { generationMode: source.generationMode } : {}),
        ...(Number.isInteger(source.factorySequence) ? { factorySequence: source.factorySequence } : {}),
        ...(source.audience === "kids" ? { voiceProfile: "kids_friendly", contentFormat: "series_episode" } : {}),
        ...(source.audioUrl ? { audioUrl: source.audioUrl } : {}),
        ...(source.grade ? { gradeAr: source.grade } : {}),
        ...(source.additionalSources?.length
          ? { additionalSources: source.additionalSources }
          : {}),
        ...(category === "quran"
          ? {
              surahId: Number(source.id.split(":")[1]),
              ayahNumber: Number(source.id.split(":")[2]),
            }
          : {}),
        // A quran source that knows its measured boundaries is a verse, not the chapter. The render cuts
        // the bundled recording to these two numbers, which is the same pair of content fields the worker
        // writes for its own window films - one film spec, two callers, so a manual verse and an automatic
        // window cannot diverge in what they draw or how they cut.
        ...(category === "quran" && source.window
          ? {
              quranWindow: { fromAyah: source.window.fromAyah, toAyah: source.window.toAyah },
              fromAyah: source.window.fromAyah,
              toAyah: source.window.toAyah,
              audioStartMs: source.audioStartMs ?? null,
              audioEndMs: source.audioEndMs ?? null,
              cardText: source.cardText ?? null,
              quranAyahs: [{ ayahNumber: source.window.fromAyah, text: sourceText }],
            }
          : {}),
      };
    } else {
      const candidate =
        typeof body.narration === "string" ? body.narration : "";
      narration = candidate.replace(/\s+/g, " ").trim();
      const maxNarrationLength = content.workflow === "hady-program" ? 7000 : 2500;
      if (narration.length < 30 || narration.length > maxNarrationLength) {
        return NextResponse.json(
          { error: "النص العام يجب أن يكون بين 30 و2500 حرف." },
          { status: 400 }
        );
      }
      content = {
        ...content,
        type: category,
        text: narration,
        script: narration,
        prompt: narration,
        aiMode: "general_reminder",
      };
    }


    if (content.workflow === "kids-series") {
      const sequence = Number(submittedContent.factorySequence);
      const episode = buildKidsSeriesEpisode(sequence);
      const snapshot = validateCanonicalKidsEpisodeSnapshot({
        factorySequence: sequence,
        sourceId: submittedContent.sourceId,
        text: typeof body.narration === "string" ? body.narration : submittedContent.textAr,
        seriesId: submittedContent.seriesId,
        seasonNumber: submittedContent.seasonNumber,
        episodeNumber: submittedContent.episodeNumber,
        learningObjective: submittedContent.learningObjective,
      });
      if (!snapshot.ok) {
        return NextResponse.json({ error: "قصة الأطفال لا تطابق الحلقة الأصلية المعتمدة: " + snapshot.errors.join(" | ") }, { status: 422 });
      }
      content = {
        ...content,
        type: "kids_story_episode",
        sourceType: "original_kids_fiction",
        sourceId: episode.sourceId,
        sourceUrl: `${getServerEnv().NEXT_PUBLIC_SITE_URL}/kids`,
        sourceLabel: "قصة تربوية خيالية أصلية من ذِكر — ليست آية أو حديثًا أو واقعة تاريخية.",
        textAr: episode.text,
        text: episode.text,
        script: episode.text,
        prompt: episode.text,
        audience: "kids",
        contentFormat: "series_episode",
        seriesId: episode.seriesId,
        seriesTitle: episode.seriesTitle,
        seasonNumber: episode.seasonNumber,
        episodeNumber: episode.episodeNumber,
        episodeTitle: episode.episodeTitle,
        ageGroup: episode.ageGroup,
        learningObjective: episode.learningObjective,
        visualTheme: episode.visualTheme,
        style: episode.visualTheme,
        generationMode: episode.generationMode,
        factorySequence: sequence,
        voiceProfile: "kids_friendly",
        publicPath: "/kids",
        aiMode: "original_kids_story",
      };
      narration = episode.text;
    }

    if (content.workflow === "prophet-story") {
      if (category !== "other") {
        return NextResponse.json({ error: "قصص الأنبياء تُنشأ عبر مسار قصص الأنبياء المراجع فقط." }, { status: 422 });
      }
      const prophetId = typeof submittedContent.prophetId === "string" ? submittedContent.prophetId : "";
      const beatSequence = Number(submittedContent.beatSequence);
      const candidate = buildProphetEpisodeCandidate(prophetId, beatSequence);
      const verifiedReferences = Array.isArray(submittedContent.verifiedReferences)
        ? submittedContent.verifiedReferences.filter((value): value is string => typeof value === "string")
        : [];
      const review = {
        status: "approved" as const,
        reviewerId: auth.profile.id,
        reviewedAt: new Date().toISOString(),
        sourceReferencesVerified: verifiedReferences,
        unsupportedDetailsRemoved: submittedContent.unsupportedDetailsRemoved === true,
        scriptReviewed: submittedContent.scriptReviewed === true,
        childSafetyReviewed: submittedContent.childSafetyReviewed === true,
        symbolicClayVisualsReviewed: submittedContent.symbolicClayVisualsReviewed === true,
      };
      if (!candidate) {
        return NextResponse.json({ error: "مشهد قصة الأنبياء غير موجود في سجل البحث." }, { status: 404 });
      }
      const reviewResult = validateProphetEpisodeForQueue(candidate, review);
      if (!reviewResult.ok) {
        return NextResponse.json({ error: "مراجعة قصة الأنبياء غير مكتملة: " + reviewResult.errors.join(" | ") }, { status: 422 });
      }
      const firstSourceUrl = candidate.sourceUrls[0];
      if (!firstSourceUrl || !candidate.sourceUrls.every((url) => /^https:\/\//i.test(url))) {
        return NextResponse.json({ error: "مراجع القصة غير صالحة؛ تم إيقاف الإنتاج." }, { status: 422 });
      }
      const storyText = candidate.researchSummaryAr;
      content = {
        ...content,
        type: "prophet_story_episode",
        workflow: "prophet-story",
        sourceType: "prophet_story",
        sourceId: candidate.id,
        sourceUrl: firstSourceUrl,
        sourceLabel: "مراجع قرآنية مرشحة راجعها محرر ذِكر: " + candidate.sourceReferences.join("، "),
        additionalSources: candidate.sourceUrls.slice(1).map((url, index) => ({
          label: "مرجع قرآني " + (index + 2),
          url,
        })),
        textAr: storyText,
        text: storyText,
        script: storyText,
        prompt: storyText,
        audience: "kids",
        contentFormat: "series_episode",
        prophetId: candidate.prophetId,
        prophetBeatSequence: candidate.episodeNumber,
        seriesId: candidate.seriesId,
        seriesTitle: candidate.seriesTitleAr,
        seasonNumber: 1,
        episodeNumber: candidate.episodeNumber,
        episodeTitle: candidate.episodeTitleAr,
        ageGroup: "مناسب للأسرة والأطفال",
        learningObjective: "عرض المعنى القرآني دون إضافة تفاصيل غير مثبتة",
        visualTheme: "kids-nature",
        visualBackground: "kids-nature",
        clayVisualGuidance: candidate.clayVisualGuidance,
        prophetVisualRules: candidate.visualRules,
        excludedDetails: candidate.excludedDetails,
        prophetSourceReview: {
          status: "approved",
          reviewerId: review.reviewerId,
          reviewedAt: review.reviewedAt,
          sourceReferencesVerified: review.sourceReferencesVerified,
          unsupportedDetailsRemoved: review.unsupportedDetailsRemoved,
          scriptReviewed: review.scriptReviewed,
          childSafetyReviewed: review.childSafetyReviewed,
          symbolicClayVisualsReviewed: review.symbolicClayVisualsReviewed,
        },
        generationMode: "source_locked_prophet_research",
        voiceProfile: "kids_friendly",
        publicPath: "/kids",
        aiMode: "source_locked",
        sourceVerifiedAtRequest: true,
      };
      narration = storyText;
    }

    if (content.workflow === "promo-campaign") {
      // The concept set that made this request shape is gone (19 Dec 2026). A promo is rendered by
      // tools/promo-renderer from the promo library, and «أعد رندر الفيلم» on a library card is the
      // only way to start one. This refuses rather than letting the body fall through to the generic
      // path: a row shaped like the old campaign would be accepted here and then held by the
      // worker's source-lock gate hours later, which reads as a system fault instead of a removed path.
      return NextResponse.json(
        {
          error: "الحملات الترويجية تُنتَج من مكتبة الفيديوهات: افتح بطاقة الفيلم واضغط «أعد رندر الفيلم».",
          code: "promo_rendered_from_library",
        },
        { status: 410 },
      );
    }

    if (content.workflow === "hady-program") {
      const theme = typeof submittedContent.theme === "string" ? submittedContent.theme : "";
      const sourceCategory = submittedContent.sourceCategory === "quran" ? "quran"
        : submittedContent.sourceCategory === "hadith" ? "hadith"
        : submittedContent.sourceCategory === "story" ? "story" : "";
      const sourceId = typeof submittedContent.sourceId === "string" ? submittedContent.sourceId.trim() : "";
      const rawSegments = Array.isArray(submittedContent.segments) ? submittedContent.segments : [];
      const requiredSegmentIds = HADY_SHOW.segments.map((segment) => segment.id);
      const validSegments = rawSegments.length === requiredSegmentIds.length &&
        rawSegments.every((segment, index) => segment && typeof segment === "object" &&
          (segment as Record<string, unknown>).id === requiredSegmentIds[index] &&
          typeof (segment as Record<string, unknown>).text === "string");
      if (!SHOW_TOPIC_THEMES.includes(theme as never) || !sourceCategory || !sourceId ||
          submittedContent.humanReviewed !== true || !validSegments) {
        return NextResponse.json({ error: "أكمل موضوع الحلقة والمصدر والمراجعة البشرية والأجزاء الخمسة قبل الإنتاج." }, { status: 422 });
      }
      const verifiedSource = await resolveVideoSource(sourceCategory, sourceId);
      if (!verifiedSource) {
        return NextResponse.json({ error: "مصدر حلقة هادي غير موجود أو غير منشور؛ حدّث المصادر واختر مصدرًا موثقًا." }, { status: 422 });
      }
      const sourceKind = sourceCategory === "quran" ? "quran" as const
        : sourceCategory === "hadith" ? "hadith" as const : "seerah" as const;
      const segments = rawSegments.map((segment, index) => ({
        id: requiredSegmentIds[index],
        text: String((segment as Record<string, unknown>).text),
        ...(index === 2 ? {
          sourceRefs: [{ kind: sourceKind, reference: verifiedSource.id, verified: true }],
        } : {}),
      }));
      const week = Number.isInteger(Number(submittedContent.week)) ? Number(submittedContent.week) : 1;
      // The gate measures the submitted segments before the admin's approval is recorded, so a
      // submission with a segment resting on nothing - a quotation the verse does not carry, a
      // retelling no verse can be found for - is refused here instead of at the render. The admin's
      // approval is the approving authority; the measurements travel with it, week by week.
      const humanReview = {
        week,
        reviewer: auth.profile.id,
        reviewedAt: new Date().toISOString(),
        shown: {
          scriptSha256: hadyScriptSha256(segments),
          artifact: "admin create route: the submitted segments, reviewed before submission",
          sourceId: verifiedSource.id,
        },
      };
      const corpus = buildMushafCorpus(await readPublicJson<MushafAyahRow[]>("quran/mushaf-hafs.json"));
      const approval = approveHadyEpisodeForRender({
        week,
        sourceId: verifiedSource.id,
        segments,
        corpus,
        humanReviews: [humanReview],
        season: measureHadySeason(corpus),
        now: new Date(),
      });
      if (!approval.approved) {
        return NextResponse.json(
          { error: "حلقة هادي لم تجتز فحص النص: " + approval.reason },
          { status: 422 },
        );
      }
      const episode = {
        week,
        titleAr: title,
        theme,
        background: backgroundForTheme(theme as keyof typeof SHOW_TOPIC_BACKGROUNDS),
        segments,
        // The approval names what it covers: the digest of these segments as they will be read, the
        // source they recite, and what the gate measured. Editing the script afterwards changes the
        // digest and the approval stops covering it.
        review: approval.record,
      } as HadyEpisode;
      const knownBackgrounds = new Set(Object.values(SHOW_TOPIC_BACKGROUNDS).flatMap((entry) => [entry.primary, ...entry.alternates]));
      const episodeCheck = validateHadyEpisodeForProduction(episode, knownBackgrounds);
      if (!episodeCheck.ok) {
        return NextResponse.json({ error: "حلقة هادي لم تجتز فحص النص والمصدر والمدة: " + episodeCheck.errors.join(" | ") }, { status: 422 });
      }
      const scriptText = episode.segments.map((segment) => segment.text).join("\n\n");
      content = {
        ...content,
        type: "hady_episode",
        workflow: "hady-program",
        hadyShowId: HADY_SHOW.id,
        hadyEpisode: episode,
        hadySourceReference: {
          category: sourceCategory,
          id: verifiedSource.id,
          label: verifiedSource.sourceLabel,
          url: verifiedSource.sourceUrl,
        },
        hadyReview: episode.review,
        sourceType: "editorial",
        sourceLabel: "برنامج دقيقتين مع هادي — نص محرر راجع مصدره",
        sourceUrl: verifiedSource.sourceUrl,
        sourceId: verifiedSource.id,
        textAr: scriptText,
        text: scriptText,
        script: scriptText,
        prompt: scriptText,
        aiMode: "hady_program",
        voiceProfile: HADY_SHOW.host.hostVoiceProfile,
        audience: "general",
        visualTheme: "calm",
        visualBackground: backgroundForTheme(theme as keyof typeof SHOW_TOPIC_BACKGROUNDS),
        maxDurationSeconds: HADY_MAX_VIDEO_SECONDS,
        videoFormat: "vertical",
        resolution: "1080x1920",
        publicPath: "/videos",
      };
      narration = scriptText;
      source = verifiedSource;
    }

    if (content.workflow === "layl-program") {
      const episodeNumber = Number(submittedContent.episodeNumber);
      const episode = LAYL_EPISODES.find((item) => item.number === episodeNumber);
      // A label is the key a queued film is matched by, and a label can be corrected. When it is, the
      // films already seeded from the old one must still match, or they are orphaned and lose the
      // program's ceiling. referenceHistory is where a corrected label is kept for exactly this, so the
      // request is checked against every label the episode has ever carried - the same list the
      // automation job reads. A label that was never this episode's still fails.
      const acceptedLabels = episode ? [episode, ...(episode.referenceHistory ?? [])] : [];
      const validEpisodeRequest =
        category === "other" &&
        submittedContent.seriesId === LAYL_PROGRAM_ID &&
        Boolean(episode) &&
        acceptedLabels.some(
          (entry) => submittedContent.sourceLabel === entry.referenceLabel && submittedContent.sourceUrl === entry.referenceUrl,
        ) &&
        submittedContent.visualBackground === episode?.visualBackground;
      if (!validEpisodeRequest || !episode) {
        return NextResponse.json(
          { error: "بيانات حلقة برنامج ليل أو مرجعها غير معتمد." },
          { status: 422, headers: { "Cache-Control": "no-store" } },
        );
      }
      content = {
        ...content,
        programId: LAYL_PROGRAM_ID,
        maxDurationSeconds: LAYL_MAX_DURATION_SECONDS,
        voiceProfile: "egyptian_male_story",
        visualTheme: "layl",
        visualBackground: episode.visualBackground,
        platformAudience: "general",
        publicDistributionAudience: "general",
        sourceType: "editorial",
        sourceLabel: episode.referenceLabel,
        sourceUrl: episode.referenceUrl,
        editorialNote: episode.editorialNote,
        seriesId: LAYL_PROGRAM_ID,
        seriesTitle: LAYL_PROGRAM_TITLE,
        seasonNumber: 1,
        episodeNumber: episode.number,
        episodeTitle: episode.title,
        audience: "general",
        videoFormat: "vertical",
        resolution: "1080x1920",
      };
    } else {
      // Program-only render privileges are server-owned and cannot be requested by generic clients.
      delete content.programId;
      delete content.maxDurationSeconds;
    }

    // The two-minute Hady format is a server-validated editorial exception to the 60s Shorts cap.
    if (content.workflow === "hady-program") content.maxDurationSeconds = HADY_MAX_VIDEO_SECONDS;

    const requestedAudience = normalizeVideoAudience(content.audience);
    if (!requestedAudience) {
      return NextResponse.json({ error: "فئة الجمهور غير معروفة؛ تم إيقاف إنشاء الفيديو." }, { status: 422 });
    }
    if ((submittedKidsIntent || hasExplicitKidsVideoIntentMarker(content)) && requestedAudience !== "kids") {
      return NextResponse.json(
        { error: "توجد علامات محتوى أطفال مع فئة جمهور عامة؛ حدّد فئة الأطفال وامتلك صلاحية إدارة قسم الأطفال." },
        { status: 422 },
      );
    }
    content = { ...content, audience: requestedAudience };

    if (requestedAudience === "kids") {
      const kidsAuth = profilePermission(auth.profile, 'kids.manage');
      if (!kidsAuth.ok) {
        return NextResponse.json(
          { error: kidsAuth.error },
          { status: kidsAuth.status, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (kidsAuth.profile.id !== auth.profile.id) {
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        );
      }
    }

    if (typeof content.templateVersionId === "string" && content.templateVersionId.trim()) {
      const versionId = content.templateVersionId.trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(versionId)) {
        return NextResponse.json({ error: "إصدار القالب المحدد غير صالح." }, { status: 400 });
      }
      const versions = await supabaseServerAdminRequest<Array<{
        id: string; template_id: string; version: number; config: unknown; status: string;
      }>>(
        `/rest/v1/video_template_versions?id=eq.${encodeURIComponent(versionId)}&select=id,template_id,version,config,status&limit=1`,
      );
      const templateVersion = versions?.[0];
      if (!templateVersion || templateVersion.status !== "active") {
        return NextResponse.json({ error: "اختر إصدار قالب نشطًا؛ المسودات والإصدارات القديمة لا تقبل طلبات إنتاج جديدة." }, { status: 409 });
      }
      const templates = await supabaseServerAdminRequest<Array<{
        id: string; slug: string; audience: "general" | "kids";
      }>>(
        `/rest/v1/video_templates?id=eq.${encodeURIComponent(templateVersion.template_id)}&select=id,slug,audience&limit=1`,
      );
      const template = templates?.[0];
      const config = parseVideoTemplateConfig(templateVersion.config);
      if (!template || !config || !isVideoTemplateAssetAllowedForAudience(config.assetKey, template.audience)) {
        return NextResponse.json({ error: "إعدادات القالب لا تجتاز تحقق محرك الرندر." }, { status: 422 });
      }
      if (requestedAudience !== template.audience) {
        return NextResponse.json({ error: "القالب المختار لا يتوافق مع فئة الجمهور لهذا الفيديو." }, { status: 422 });
      }
      content = {
        ...content,
        templateVersion: versionedTemplateLabel(template.slug, templateVersion.version),
        templateAssetKey: config.assetKey,
        templateAudience: template.audience,
        templateMotion: config.motion,
        templateConfigSnapshot: config,
        videoFormat: config.defaultFormat,
        resolution: config.defaultFormat === "vertical" ? "1080x1920" : "1920x1080",
      };
    }

    try {
      const resolution = resolveVideoResolution(content.resolution, content.videoFormat);
      content = {
        ...content,
        resolution,
        videoFormat: resolution === "1920x1080" ? "horizontal" : "vertical",
      };
    } catch {
      return NextResponse.json(
        { error: "مقاس الفيديو غير مدعوم. اختر 9:16 أو 16:9." },
        { status: 422, headers: { "Cache-Control": "no-store" } },
      );
    }

    let humanAudioUrl: string | null = null;
    let humanAudioAssetId: string | null = null;
    if (typeof body.humanAudioUrl === "string" && body.humanAudioUrl.trim()) {
      if (category === "quran") {
        return NextResponse.json(
          {
            error:
              "تلاوة القرآن تستخدم تسجيل التلاوة المرتبط بالآية؛ لا يمكن استبداله بتسجيل غير مرتبط بالمصدر.",
          },
          { status: 400 }
        );
      }
      const parsedAudio = parseAdminNarrationAssetUrl(
        body.humanAudioUrl,
        process.env.CLOUDINARY_CLOUD_NAME?.trim(),
      );
      const requestedAssetId = typeof body.humanAudioAssetId === "string" ? body.humanAudioAssetId.trim() : "";
      if (!parsedAudio || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedAssetId)) {
        return NextResponse.json(
          { error: "ارفع التسجيل من الاستوديو واختر أصل الوسائط المسجل المرتبط به." },
          { status: 400, headers: { "Cache-Control": "no-store" } },
        );
      }
      const trackedAssets = await supabaseServerAdminRequest<Array<{
        id: string; url: string; storage_path: string; mime_type: string | null;
        media_type: string | null; asset_type: string | null; size_bytes: number | string | null;
        created_by: string | null; published: boolean; metadata: unknown;
      }>>(
        `/rest/v1/media_assets?select=id,url,storage_path,mime_type,media_type,asset_type,size_bytes,created_by,published,metadata&id=eq.${encodeURIComponent(requestedAssetId)}&url=eq.${encodeURIComponent(parsedAudio.url)}&storage_path=eq.${encodeURIComponent(parsedAudio.publicId)}&created_by=eq.${encodeURIComponent(auth.profile.id)}&limit=2`,
      );
      const trackedAsset = Array.isArray(trackedAssets) && trackedAssets.length === 1 ? trackedAssets[0] : null;
      if (!trackedAsset || !isReadyAdminNarrationAsset(trackedAsset, {
        assetId: requestedAssetId,
        url: parsedAudio.url,
        publicId: parsedAudio.publicId,
        uploaderId: auth.profile.id,
      })) {
        return NextResponse.json(
          { error: "التسجيل غير موجود في مكتبة الوسائط أو لم تكتمل مراجعته وسجل تدقيقه؛ لم يتم إرفاقه بطلب الفيديو." },
          { status: 409, headers: { "Cache-Control": "no-store" } },
        );
      }
      humanAudioUrl = parsedAudio.url;
      humanAudioAssetId = trackedAsset.id;
      content = {
        ...content,
        audioUrl: humanAudioUrl,
        audioSource: "human_recording",
        audioMediaAssetId: humanAudioAssetId,
        audioMediaAssetOwnerId: auth.profile.id,
      };
    }

    // A row is written with a length class or not at all. The media gate measures a film against the class
    // its row declares, and a row that declares nothing is measured against the shorts envelope and refused
    // for being the film it is - which is what happened to two finished 35-second films on 2026-12-21. This
    // route has no duration field, so the film's own script is its intended length: a create with no script
    // states no length, and it is refused here, in the form, with a message the person can act on.
    const declaredScript =
      typeof content.textAr === "string" ? content.textAr
        : typeof content.text === "string" ? content.text
          : typeof body.narration === "string" ? body.narration
            : "";
    const declaredLength = declaredLengthClass(estimatedNarrationSeconds(declaredScript) + 0.8, category);
    if (!declaredLength) {
      return NextResponse.json(
        {
          error:
            "لم يُحفظ الطلب: لا نص للفيلم ولا مدة مقصودة، فلا يمكن تحديد فئته الزمنية، والفحص الآلي سيقيسه على مظروف لا يخصه. أضف نص الفيلم (أو مدة مقصودة) ثم أعد الإرسال.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    content = { ...content, longForm: declaredLength === "long" };

    const result = await createVideoGenerationRequest({
      title,
      description,
      category,
      content,
    });
    if (!result)
      return NextResponse.json(
        { error: "تعذر حفظ طلب توليد الفيديو." },
        { status: 500 }
      );
    const auditRecorded = await runPostCommitAudit(
      () => recordAdminAuditEvent({
      action: "video_generation.create",
      permission: "video.manage",
      resourceType: "video_generation_requests",
      resourceId: result.id,
      metadata: { category, sourceVerified: Boolean(source) || Boolean(content.prophetSourceReview), hasHumanAudio: Boolean(humanAudioUrl), humanAudioAssetId, templateVersionId: typeof content.templateVersionId === "string" ? content.templateVersionId : null, templateVersion: typeof content.templateVersion === "string" ? content.templateVersion : null },
      }),
      (auditError) => console.error("[api/admin/videos/create] audit event failed after committed mutation:", auditError),
    );

    // Start the worker right away so a requested video is generated (and then
    // published by the QA-gated publisher) without waiting for the next
    // scheduled run. Best effort: the request is already saved and the
    // scheduled worker remains the fallback.
    const workerDispatched = await dispatchGitHubWorkflow("generate-ai-video.yml", {
      batch_size: "1",
      urgent: "true",
      // Who started it, written to the run summary: the runs list labels this and the cron Worker's
      // dispatch identically, so the origin has to travel with the request.
      dispatch_origin: "admin-run-now",
    }).then(() => true, (dispatchError) => {
      console.error("[api/admin/videos/create] request saved but immediate worker dispatch failed:", dispatchError);
      return false;
    });

    return NextResponse.json(
      {
        ...result,
        workerDispatched,
        auditRecorded,
        audioChoice: humanAudioUrl
          ? "human_recording"
          : category === "quran"
            ? "source_quran_recitation"
            : "arabic_neural_tts",
        sourceVerified: Boolean(source) || Boolean(content.prophetSourceReview),
        humanAudioAssetId,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[api/admin/videos/create] POST:", error);
    return NextResponse.json(
      { error: "تعذر إنشاء طلب الفيديو." },
      { status: 500 }
    );
  }
}
