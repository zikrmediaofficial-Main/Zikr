import { requireAdminPermission } from "@/features/admin/services/admin";
import { getAdminSnapshot } from "@/features/admin/services/platform";

export default async function ScriptsPanel() {
  await requireAdminPermission("video.manage");
  const snapshot = await getAdminSnapshot();
  // The snapshot sets this metric to null when the content library could not be read. A null here is
  // a read that failed, not a queue that is empty, so it is not turned into a zero.
  const drafts = snapshot.metrics.find((metric) => metric.key === "drafts")?.value ?? null;

  return (
    <div className="space-y-7 text-right" dir="rtl">
      <header className="space-y-2">
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">SCRIPT FACTORY</p>
        <h2 className="text-2xl font-bold text-brand-gold">النصوص والسرد</h2>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          هذه الطبقة تفصل بين الكتابة التحريرية والتوثيق الديني. النصوص المنسوبة للقرآن والحديث والأذكار لا يعاد توليدها من AI، بل تطابق المصدر المنشور حرفيًا بعد التطبيع الآمن.
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5"><p className="text-xs text-ink-faint">محتوى يحتاج مراجعة</p><p className="mt-2 text-3xl font-bold text-brand-gold">{drafts === null ? "لم تُقرأ" : drafts}</p>{drafts === null ? <p className="mt-1 text-[11px] leading-5 text-brand-cream/45">تعذّر قراءة مكتبة المحتوى في هذه الصفحة، فلا يمكن القول إنه لا شيء بانتظار المراجعة.</p> : null}</div>
        <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5"><p className="text-xs text-ink-faint">القاعدة الدينية</p><p className="mt-2 text-sm font-semibold text-emerald-200">Source-locked</p></div>
        <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5"><p className="text-xs text-ink-faint">كتابة AI</p><p className="mt-2 text-sm font-semibold text-brand-cream/75">للعنوان والكابشن والمشهد فقط</p></div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-brand-gold/10 bg-black/15 p-6">
          <h2 className="font-bold text-brand-gold">حديث أو أثر</h2>
          <p className="mt-2 text-sm leading-7 text-brand-cream/55">النص الأصلي + الدرجة + المرجع يبقون كما هم. أي اختلاف عن المصدر يؤدي إلى رفض طلب الفيديو.</p>
        </article>
        <article className="rounded-2xl border border-brand-gold/10 bg-black/15 p-6">
          <h2 className="font-bold text-brand-gold">المحتوى التحريري</h2>
          <p className="mt-2 text-sm leading-7 text-brand-cream/55">الرسائل الأصلية يمكن تحسين عنوانها وكابشنها، لكن لا يُسمح بادعاءات دينية أو إحالات غير موجودة في المصدر.</p>
        </article>
      </section>

    </div>
  );
}
