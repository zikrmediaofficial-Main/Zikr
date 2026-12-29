// resource-gate: cost requests=4 bytes=30000
//
// Four reads at most per view: the video row by id, the same row by generation-request id when the first
// misses (the requests list only knows the second), the database's own source-review rule for the row, and
// the generation request that owns the file, which is where the review lives. The metadata block is printed
// as it is, which is where the bytes go; the declaration is the estimate for a row with a full record, not a
// promise about the largest one.
import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { loadVideoDetail, type ApprovalState, type SourceReviewState } from "@/features/admin/video-detail/video-detail";
import { VideoApprovalPanel } from "@/features/admin/video-requests/components/video-approval-panel";
import { HadyApprovalRecordCard } from "@/features/admin/video-detail/hady-approval-record";

export const dynamic = "force-dynamic";

/**
 * One video, everything known about it.
 *
 * The page holds no rules of its own: the failure sentence comes from the failure record's own reader, and
 * the source-review sentence comes from the database function the promotion trigger uses. What it adds is
 * the arrangement - the reason first, then what the row points at, then the raw metadata for whoever has to
 * go deeper.
 */

const REVIEW_STYLE: Record<SourceReviewState["state"], { label: string; className: string }> = {
  clear: { label: "المصدر مُراجع", className: "border-emerald-400/25 bg-emerald-400/5 text-emerald-200" },
  blocked: { label: "النشر محجوب: مراجعة المصدر ناقصة", className: "border-red-400/25 bg-red-400/5 text-red-200" },
  unknown: { label: "حالة المراجعة غير معروفة", className: "border-amber-400/25 bg-amber-400/5 text-amber-200" },
};

const APPROVAL_STYLE: Record<ApprovalState["state"], { label: string; className: string }> = {
  reviewed: { label: "مُراجع وسليم", className: "border-emerald-400/25 bg-emerald-400/5 text-emerald-200" },
  waiting: { label: "بانتظار مراجعة", className: "border-amber-400/25 bg-amber-400/5 text-amber-200" },
  refused: { label: "مرفوض", className: "border-red-400/25 bg-red-400/5 text-red-200" },
  not_recorded: { label: "لا سجل مراجعة", className: "border-amber-400/25 bg-amber-400/5 text-amber-200" },
  unknown: { label: "تعذر قراءة المراجعة", className: "border-amber-400/25 bg-amber-400/5 text-amber-200" },
};

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-4">
      <p className="text-[11px] text-ink-faint">{label}</p>
      <p className="mt-1 break-words text-sm text-brand-cream/80" dir="auto">
        {value}
      </p>
    </div>
  );
}

export const metadata: Metadata = { title: "طلب فيديو | الأدمن" };

export default async function AdminVideoDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("video.read");
  const { id } = await params;
  const result = await loadVideoDetail(id);

  if (!result.ok) {
    return (
      <Container className="py-10 text-right" dir="rtl">
        <Link href="/admin/video/requests" className="text-xs text-brand-gold/60 hover:text-brand-gold">
          ← العودة إلى طلبات الفيديو
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-brand-gold">تعذر عرض الفيديو</h1>
        <p className="mt-2 max-w-2xl text-sm leading-7 text-brand-cream/60">{result.reasonAr}</p>
      </Container>
    );
  }

  const { detail } = result;
  const review = REVIEW_STYLE[detail.sourceReview.state];
  const approval = APPROVAL_STYLE[detail.approval.state];

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-3">
        <Link href="/admin/video/requests" className="text-xs text-brand-gold/60 hover:text-brand-gold">
          ← العودة إلى طلبات الفيديو
        </Link>
        <p className="text-xs tracking-[0.2em] text-ink-faint">VIDEO RECORD</p>
        <h1 className="text-3xl font-bold text-brand-gold">{detail.title}</h1>
        <p className="text-xs text-ink-faint" dir="ltr">
          {detail.id}
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">حالة مراجعة الملف</h2>
        <div className={`rounded-2xl border p-5 ${approval.className}`}>
          <p className="text-sm font-bold">{approval.label}</p>
          {detail.approval.state === "reviewed" ? (
            <p className="mt-2 text-sm leading-7">
              الملف الحالي مُراجع بكل الفحوص الخمسة
              {detail.approval.reviewedAt ? (
                <>
                  {" — بتاريخ "}
                  <bdi dir="ltr">{detail.approval.reviewedAt}</bdi>
                </>
              ) : null}
              {detail.approval.reviewerKind === "human" ? " — بمراجعة بشرية" : " — بمراجعة آلية"}.
            </p>
          ) : detail.approval.state === "refused" ? (
            <>
              <p className="mt-2 text-sm leading-7">{detail.approval.reasonAr}</p>
              {detail.approval.missingChecksAr.length > 0 ? (
                <p className="mt-2 text-sm leading-7">الفحوص الناقصة: {detail.approval.missingChecksAr.join("، ")}.</p>
              ) : null}
            </>
          ) : (
            <p className="mt-2 text-sm leading-7">{detail.approval.reasonAr}</p>
          )}
        </div>
      </section>

      {detail.hadyApproval ? <HadyApprovalRecordCard record={detail.hadyApproval} /> : null}

      {/* The approve action belongs on the page that shows one video. It was only in the
          queue's review dialog, so a person who came here to approve the video they were
          reading found a badge and nothing to press. */}
      {detail.approval.state !== "reviewed" && <VideoApprovalPanel requestId={id} />}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">لماذا لم يُنشر، أو لماذا يُنشر</h2>
        <div className={`rounded-2xl border p-5 ${review.className}`}>
          <p className="text-sm font-bold">{review.label}</p>
          {detail.sourceReview.state === "blocked" ? (
            <>
              <p className="mt-2 text-sm leading-7">
                بيانات هذا الصف تقول إن مصدره لم يُراجع بعد، فقاعدة النشر في قاعدة البيانات ترفض ترقيته.
                تُرفع المراجعة بتعيين source_verification_status إلى verified مع اسم من راجع وتاريخه.
              </p>
              <details className="mt-3">
                <summary className="cursor-pointer text-[11px] text-brand-gold/60 hover:text-brand-gold">
                  قاعدة الفحص كما هي في قاعدة البيانات
                </summary>
                <p className="mt-2 break-words rounded-xl bg-black/25 p-3 text-[11px] leading-6 text-brand-cream/60" dir="ltr">
                  {detail.sourceReview.reasonAr}
                </p>
              </details>
            </>
          ) : detail.sourceReview.state === "unknown" ? (
            <>
              <p className="mt-2 text-sm leading-7">
                تعذر سؤال قاعدة البيانات عن حالة المراجعة، فهذه الحالة غير معروفة وليست نظيفة. أعد المحاولة،
                ولا تعتبر الصف جاهزًا للنشر حتى تُقرأ حالته.
              </p>
              <details className="mt-3">
                <summary className="cursor-pointer text-[11px] text-brand-gold/60 hover:text-brand-gold">
                  الخطأ كما ورد من قاعدة البيانات
                </summary>
                <p className="mt-2 break-words rounded-xl bg-black/25 p-3 text-[11px] leading-6 text-brand-cream/60" dir="ltr">
                  {detail.sourceReview.reasonAr}
                </p>
              </details>
            </>
          ) : (
            <p className="mt-2 text-sm leading-7">
              قاعدة مراجعة المصدر في قاعدة البيانات لا تحجب هذا الصف. هذه بطاقة واحدة فقط؛ مراجعة الملف
              نفسه في بطاقة «حالة مراجعة الملف» أعلاه، وقد تكون بانتظار مراجعة أو مرفوضة.
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
          <p className="text-[11px] text-ink-faint">
            {detail.failure.state === "record"
              ? `سجل الفشل — الخطوة: ${detail.failure.record.step || "غير مسماة"}`
              : detail.failure.state === "legacy"
                ? "سبب قديم بصيغة أقل تفصيلًا"
                : "سجل الفشل"}
          </p>
          <p className="mt-2 text-sm leading-7 text-brand-cream/80">
            {detail.failure.state === "none"
              ? "لا يوجد سبب مسجّل لهذا الصف. إن كان قد فشل قبل إضافة السجل المنظّم فسببه في الطلب نفسه."
              : detail.failureTextAr}
          </p>
          {detail.failure.state === "record" && detail.failure.record.workerRunId ? (
            <p className="mt-2 text-[11px] text-ink-faint" dir="ltr">
              run {detail.failure.record.workerRunId}
            </p>
          ) : null}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Field label="المنشور" value={detail.published ? "نعم" : "لا"} />
        <Field label="معرّف يوتيوب" value={detail.youtubeId ?? "لا يوجد"} />
        <Field label="تاريخ الإنشاء" value={detail.createdAt ?? "غير مسجّل"} />
        <Field label="الرابط" value={detail.slug ? `/videos/${detail.slug}` : "لا يوجد"} />
      </section>

      {detail.curated ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-brand-cream/85">المصدر الذي يقرأ منه هذا الفيديو</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="المدخل" value={detail.curated.id} />
            <Field label="النوع" value={detail.curated.category} />
            <Field label="المرجع" value={detail.curated.refLabel} />
          </div>
          {detail.series ? (
            <p className="text-sm leading-7 text-brand-cream/70">
              حلقة {detail.series.episode ?? "غير مرقّمة"}
              {detail.series.fromAyah != null && detail.series.toAyah != null
                ? ` — الآيات ${detail.series.fromAyah}-${detail.series.toAyah}`
                : ""}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">للمراجعة الفنية</h2>
        {/* The label used to read "بيانات الصف كما هي في قاعدة البيانات" over this block, and the block is
            not the row: it is the metadata column's own contents. A key that also exists as a real column -
            automation_key is one - appears here as the copy the creator wrote into metadata, so a reader
            comparing it to social_publish_queue.automation_key would be comparing a copy to a column and
            calling it the database. The label says metadata, and says where the column lives. */}
        <details className="rounded-2xl border border-brand-gold/10 bg-black/15 p-4">
          <summary className="cursor-pointer text-xs text-brand-gold/60 hover:text-brand-gold">
            بيانات metadata كما هي في قاعدة البيانات (نسخة داخل عمود، لا أعمدة الصف)
          </summary>
          <p className="mt-3 text-[11px] leading-6 text-brand-cream/50">
            ما يلي هو محتوى العمود <bdi dir="ltr">metadata</bdi> في جدول <bdi dir="ltr">videos</bdi> كما هو. أي
            مفتاح هنا، مثل <bdi dir="ltr">automationKey</bdi>، نسخة كتبها منشئ الفيديو داخل metadata وليس عمودًا
            في هذا الصف. عمود <bdi dir="ltr">automation_key</bdi> نفسه موجود في{" "}
            <bdi dir="ltr">video_generation_requests</bdi> و<bdi dir="ltr">social_publish_queue</bdi>، ويُقرأ من هناك.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-black/25 p-5 text-[11px] leading-6 text-brand-cream/70" dir="ltr">
            {JSON.stringify(detail.metadata ?? {}, null, 2)}
          </pre>
        </details>
      </section>
    </Container>
  );
}
