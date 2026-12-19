import { createAdminClient } from "@/lib/supabase/server";
import { describeApprovalState, type ApprovalState } from "@/features/admin/video-detail/approval-state";

export type { ApprovalState } from "@/features/admin/video-detail/approval-state";
import { describeFailureAr, readFailure, type FailureRead } from "@/features/videos/services/failure-record";
import { resolveCuratedVideoSource } from "@/features/videos/data/curated-content";
import { readHadyApprovalRecord } from "@/features/videos/services/hady-episode-approval";
import type { HadyEpisodeRecord } from "@/features/videos/shows/hady-approval-types";
import { getSurahName } from "@/features/quran/utils/surah-names";

/**
 * Everything one video's page needs, gathered in one place so the page itself holds no rules.
 *
 * The source-review state has three values, not two. The database owns the rule that says whether a row may
 * be published (video_source_review_block_reason), and this reads that function rather than keeping a copy:
 * one rule, one place, so the message a writer sees and the explanation the page shows cannot drift apart.
 * A read that fails is `unknown` with its reason, never `clear` - "not checked" and "nothing wrong" are
 * different answers, and a page that shows the second when it means the first is the blindness family.
 */

export type SourceReviewState =
  | { state: "clear" }
  | { state: "blocked"; reasonAr: string }
  | { state: "unknown"; reasonAr: string };

export type VideoDetail = {
  id: string;
  title: string;
  slug: string | null;
  published: boolean;
  createdAt: string | null;
  youtubeId: string | null;
  /**
   * Three states, kept apart: a structured record, an older free-text reason, or nothing recorded. A row with
   * no record is not a broken page - it predates the format, and the page says so instead of showing an
   * empty reason.
   */
  failure: FailureRead;
  failureTextAr: string;
  sourceReview: SourceReviewState;
  approval: ApprovalState;
  curated: {
    id: string;
    title: string;
    category: string;
    refLabel: string;
  } | null;
  series: { episode: number | null; fromAyah: number | null; toAyah: number | null } | null;
  /**
   * A هادي episode's verification record, when the row carries one - an approval or a refusal. The
   * gate writes it into the row at seed time; this is the row's own record, not a fresh opinion
   * about the film. A refusal is here for the same reason an approval is: a refused Thursday has to
   * leave something a person can read, or the panel cannot tell it from a seed that never ran.
   */
  hadyApproval: HadyEpisodeRecord | null;
  metadata: Record<string, unknown> | null;
};

export type VideoDetailResult =
  | { ok: true; detail: VideoDetail }
  | { ok: false; reasonAr: string };

type VideoRow = {
  id: string;
  title: string | null;
  slug: string | null;
  published: boolean | null;
  created_at: string | null;
  youtube_id: string | null;
  metadata: Record<string, unknown> | null;
};

/** Read the source-review state for a row's metadata through the function the trigger uses. */
export async function readSourceReviewState(
  metadata: Record<string, unknown> | null,
  call: (rowMetadata: Record<string, unknown> | null) => Promise<{ data: unknown; error: { message: string } | null }>,
): Promise<SourceReviewState> {
  try {
    const { data, error } = await call(metadata);
    if (error) return { state: "unknown", reasonAr: `تعذر قراءة حالة مراجعة المصدر: ${error.message}` };
    if (typeof data === "string" && data.trim().length > 0) return { state: "blocked", reasonAr: data };
    // The function answers null when the row may be published, and that is the only null that means clear.
    if (data === null || data === undefined) return { state: "clear" };
    return { state: "unknown", reasonAr: `أعادت دالة مراجعة المصدر قيمة غير متوقعة (${typeof data}).` };
  } catch (error) {
    return {
      state: "unknown",
      reasonAr: `تعذر قراءة حالة مراجعة المصدر: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * One read of the request that owns the file. A failure comes back as a failure, so the caller can say
 * "could not read the review" instead of showing a row as unreviewed when nobody managed to look.
 */
async function readGenerationRequestApproval(
  supabase: ReturnType<typeof createAdminClient>,
  requestId: string,
): Promise<
  | { ok: true; request: { status: string | null; video_url: string | null; content: unknown } | null }
  | { ok: false; error: string }
> {
  try {
    const { data, error } = await supabase
      .from("video_generation_requests")
      .select("id,status,video_url,content")
      .eq("id", requestId)
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!data) return { ok: true, request: null };
    const row = data as { status: string | null; video_url: string | null; content: unknown };
    return { ok: true, request: { status: row.status, video_url: row.video_url, content: row.content } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** "سورة يوسف (12)" reads as a surah; "12" reads as a code. The name comes from the site's own surah map. */
function surahLabel(surah: number): string {
  const name = getSurahName(surah);
  return name ? `سورة ${name} (${surah})` : `سورة ${surah}`;
}

function describeRef(sourceRef: NonNullable<ReturnType<typeof resolveCuratedVideoSource>>["sourceRef"]): string {
  if (!sourceRef) return "لا مرجع";
  if (sourceRef.kind === "hadith") return `حديث المكتبة ${sourceRef.id}`;
  if (sourceRef.kind === "quran") return `${surahLabel(sourceRef.surah)} — الآية ${sourceRef.ayah}`;
  if (sourceRef.kind === "quran-range") return `${surahLabel(sourceRef.surah)} — الآيات ${sourceRef.fromAyah}-${sourceRef.toAyah}`;
  return `دعاء ${sourceRef.id}`;
}

export async function loadVideoDetail(id: string): Promise<VideoDetailResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return { ok: false, reasonAr: "معرّف الفيديو غير صالح." };
  }
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("videos")
    .select("id,title,slug,published,created_at,youtube_id,metadata")
    .eq("id", id)
    .maybeSingle();
  if (error) return { ok: false, reasonAr: `تعذر قراءة الفيديو: ${error.message}` };
  let resolved = data as VideoRow | null;
  if (!resolved) {
    // The generation request's id is not the video's, and the requests list only has the first. Rather than
    // a dead link, an id that is not a video is looked up as the request that made one - and a failure of
    // that lookup is reported, not treated as "no video".
    const byRequest = await supabase
      .from("videos")
      .select("id,title,slug,published,created_at,youtube_id,metadata")
      .eq("metadata->>videoGenerationRequestId", id)
      .maybeSingle();
    if (byRequest.error) return { ok: false, reasonAr: `تعذر قراءة الفيديو: ${byRequest.error.message}` };
    resolved = (byRequest.data as VideoRow | null) ?? null;
  }
  if (!resolved) return { ok: false, reasonAr: "لا يوجد فيديو بهذا المعرّف، ولا طلب توليد يقابله." };
  const row = resolved;
  const metadata = row.metadata ?? null;

  const legacyMessage = typeof metadata?.errorMessage === "string" ? metadata.errorMessage : null;
  const failure = readFailure(metadata?.failureRecord ?? null, legacyMessage);
  const sourceReview = await readSourceReviewState(metadata, async (rowMetadata) => {
    const result = await supabase.rpc("video_source_review_block_reason", { row_metadata: rowMetadata ?? {} });
    return { data: result.data, error: result.error ? { message: result.error.message } : null };
  });

  // The review lives on the generation request, not on the catalog row: that is the row an admin retry
  // resets, and the row the publish gate reads. One read, and a failed read is its own state.
  const generationRequestId = typeof metadata?.videoGenerationRequestId === "string"
    ? metadata.videoGenerationRequestId.trim()
    : "";
  const approvalRead = generationRequestId
    ? await readGenerationRequestApproval(supabase, generationRequestId)
    : { ok: true as const, request: null };
  const approval: ApprovalState = describeApprovalState({
    readError: approvalRead.ok ? null : approvalRead.error,
    request: approvalRead.ok ? approvalRead.request : null,
  });

  const curatedId = typeof metadata?.curatedSourceId === "string" ? metadata.curatedSourceId : null;
  const entry = curatedId ? resolveCuratedVideoSource(curatedId) : null;

  return {
    ok: true,
    detail: {
      id: row.id,
      title: row.title ?? "(بدون عنوان)",
      slug: row.slug,
      published: row.published === true,
      createdAt: row.created_at,
      youtubeId: row.youtube_id,
      failure,
      failureTextAr: describeFailureAr(failure),
      sourceReview,
      approval,
      curated: entry
        ? { id: entry.id, title: entry.title, category: String(entry.category), refLabel: describeRef(entry.sourceRef) }
        : null,
      hadyApproval: readHadyApprovalRecord(approvalRead.ok ? approvalRead.request?.content : null),
      series:
        Number.isInteger(Number(metadata?.seriesEpisode)) ||
        Number.isInteger(Number(metadata?.seriesSpanFrom))
          ? {
              episode: Number.isInteger(Number(metadata?.seriesEpisode)) ? Number(metadata?.seriesEpisode) : null,
              fromAyah: Number.isInteger(Number(metadata?.seriesSpanFrom)) ? Number(metadata?.seriesSpanFrom) : null,
              toAyah: Number.isInteger(Number(metadata?.seriesSpanTo)) ? Number(metadata?.seriesSpanTo) : null,
            }
          : null,
      metadata,
    },
  };
}
