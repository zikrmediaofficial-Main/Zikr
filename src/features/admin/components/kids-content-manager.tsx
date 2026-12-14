import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";
import { reviewKidsStoryAgeSuitabilityAction, saveKidsContentAction } from "@/app/(ar)/admin/kids/actions";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { CloudinaryImageUploadField } from "@/features/admin/components/cloudinary-image-upload-field";
import { GAME_REGISTRY } from "@/lib/games/registry";
import { isKidsContentType, type KidsContentType } from "@/features/kids/services/kids-content-validation";

const typeLabels: Record<KidsContentType, string> = {
  story: "قصة",
  prayer: "دعاء",
  wudu: "الوضوء والصلاة",
  quiz: "اختبار",
  game: "لعبة",
  puzzle: "لغز",
  coloring: "تلوين",
  matching: "توصيل",
  video: "فيديو",
  memorize: "حفظ",
};

const ageGroupLabels: Record<string, string> = {
  "3-5": "3-5 سنوات",
  "6-8": "6-8 سنوات",
  "9-12": "9-12 سنة",
  "13-15": "13-15 سنة",
};

type Props = { canPublish: boolean; canManageMedia: boolean };

type KidsRow = {
  id: string;
  title_ar: string;
  title_en: string | null;
  slug: string;
  type: string;
  age_group: string | null;
  published: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  metadata: Record<string, unknown> | null;
};

type KidsReviewRow = {
  id: string;
  title_ar: string;
  title_en: string | null;
  slug: string;
  age_group: string | null;
  published: boolean;
  is_active: boolean;
  content_ar: string;
  content_en: string | null;
  updated_at: string;
  metadata: Record<string, unknown> | null;
};

function Field({
  name,
  label,
  type = "text",
  placeholder,
  textarea,
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  textarea?: boolean;
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <label className="block space-y-1 text-sm text-brand-cream/80">
      <span>{label}{required && <span className="text-red-400 mr-1">*</span>}</span>
      {textarea ? (
        <textarea name={name} required={required} defaultValue={defaultValue} placeholder={placeholder} rows={4}
          className="w-full rounded-lg bg-black/20 border border-brand-gold/20 p-2 text-brand-cream focus:border-brand-gold focus:outline-none" />
      ) : (
        <input name={name} type={type} required={required} defaultValue={defaultValue} placeholder={placeholder}
          className="w-full rounded-lg bg-black/20 border border-brand-gold/20 p-2 text-brand-cream focus:border-brand-gold focus:outline-none" />
      )}
    </label>
  );
}

async function getKidsContent(): Promise<{
  rows: KidsRow[];
  reviewRows: KidsReviewRow[];
  reviewOk: boolean;
  ok: boolean;
  totalCount: number | null;
}> {
  const [rowsResult, countResult, reviewRowsResult] = await Promise.allSettled([
    supabaseServerAdminRequest<KidsRow[]>(
      "/rest/v1/kids_content?select=id,title_ar,title_en,slug,type,age_group,published,is_active,created_at,updated_at,metadata&order=updated_at.desc&limit=300",
      { method: "GET" },
    ),
    supabaseServerAdminCount("kids_content"),
    supabaseServerAdminRequest<KidsReviewRow[]>(
      "/rest/v1/kids_content?select=id,title_ar,title_en,slug,age_group,published,is_active,content_ar,content_en,updated_at,metadata&type=eq.story&order=updated_at.desc&limit=300",
      { method: "GET" },
    ),
  ]);
  if (rowsResult.status === "rejected") {
    console.error("[admin/kids] failed to load database content:", rowsResult.reason);
    return { rows: [], reviewRows: [], reviewOk: false, ok: false, totalCount: null };
  }
  if (!Array.isArray(rowsResult.value)) {
    console.error("[admin/kids] database content query returned an invalid row set.");
    return { rows: [], reviewRows: [], reviewOk: false, ok: false, totalCount: null };
  }
  const reviewRows =
    reviewRowsResult.status === "fulfilled" && Array.isArray(reviewRowsResult.value)
      ? reviewRowsResult.value
      : [];
  const reviewOk = reviewRowsResult.status === "fulfilled" && Array.isArray(reviewRowsResult.value);
  if (!reviewOk) {
    console.error(
      "[admin/kids] failed to load story text for age review:",
      reviewRowsResult.status === "rejected" ? reviewRowsResult.reason : "invalid review row set",
    );
  }
  const totalCount = countResult.status === "fulfilled" ? countResult.value : null;
  if (countResult.status === "rejected") {
    console.error("[admin/kids] failed to count database content:", countResult.reason);
  }
  return { rows: rowsResult.value, reviewRows, reviewOk, ok: true, totalCount };
}

export async function AdminKidsContentManager({ canPublish, canManageMedia }: Props) {
  const { rows, reviewRows, reviewOk, ok, totalCount } = await getKidsContent();
  const columns: readonly AdminColumn<KidsRow>[] = [
    {
      key: "title",
      header: "العنوان",
      className: "min-w-[12rem]",
      render: (item) => (
        <>
          <p className="font-semibold text-brand-cream/90">{item.title_ar}</p>
          <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
            /{item.slug}
          </p>
        </>
      ),
    },
    {
      key: "type",
      header: "النوع",
      className: "min-w-[6rem]",
      render: (item) => (
        <span className="rounded-full bg-brand-gold/10 px-2 py-0.5 text-xs text-brand-gold">
          {isKidsContentType(item.type) ? typeLabels[item.type] : item.type}
        </span>
      ),
    },
    { key: "age", header: "العمر", className: "min-w-[5rem] text-brand-cream/65", render: (item) => ageGroupLabels[item.age_group ?? ""] ?? item.age_group ?? "—" },
    {
      key: "generation",
      header: "اعتماد التوليد الآلي",
      className: "min-w-[8rem]",
      render: (item) =>
        item.type !== "story" ? (
          <span className="text-brand-cream/45">—</span>
        ) : item.metadata?.age_appropriate === true ? (
          <span className="text-emerald-300">معتمد للتوليد</span>
        ) : (
          <span className="text-amber-300">غير معتمد للتوليد</span>
        ),
    },
    {
      key: "state",
      header: "الحالة",
      className: "min-w-[6rem]",
      render: (item) => (item.published && item.is_active ? <span className="text-emerald-300">منشور</span> : <span className="text-amber-300">مخفي/مسودة</span>),
    },
    {
      key: "updated_at",
      header: "آخر تحديث",
      break: "keep",
      className: "text-ink-faint",
      render: (item) => (item.updated_at ? formatAdminDateTime(item.updated_at, { locale: "ar-EG-u-nu-latn" }) : "—"),
    },
  ];

  const publishedCount = rows.filter((item) => item.published && item.is_active).length;
  const draftCount = rows.length - publishedCount;
  const storiesNeedingReview = reviewRows.filter((item) => item.metadata?.age_appropriate !== true);
  const automationApprovalRequiredCount = storiesNeedingReview.length;
  const typeCounts = rows.reduce<Record<string, number>>((acc, item) => {
    acc[item.type] = (acc[item.type] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <Container className="space-y-8 py-10 text-right">
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/admin" className="text-brand-gold/60 hover:text-brand-gold text-sm">لوحة التحكم</Link>
        <span className="text-brand-gold/30">/</span>
        <h1 className="text-2xl font-bold text-brand-gold">إدارة محتوى الأطفال</h1>
      </div>

      {!ok && (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-brand-cream/85">
          تعذر تحميل محتوى الأطفال من Supabase. الأرقام أدناه غير متاحة وليست أصفارًا.
        </div>
      )}

      <section className="grid gap-4 md:grid-cols-5">
        <Card><p className="text-sm arabic-muted">إجمالي السجلات الفعلية</p><strong className="text-3xl text-brand-gold">{ok && totalCount !== null ? totalCount : "غير متاح"}</strong></Card>
        <Card><p className="text-sm arabic-muted">منشور ومفعّل ضمن آخر 300</p><strong className="text-3xl text-emerald-300">{ok ? publishedCount : "غير متاح"}</strong></Card>
        <Card><p className="text-sm arabic-muted">مسودة / مخفي ضمن آخر 300</p><strong className="text-3xl text-amber-300">{ok ? draftCount : "غير متاح"}</strong></Card>
        <Card><p className="text-sm arabic-muted">أنواع المحتوى ضمن آخر 300</p><strong className="text-3xl text-brand-gold">{ok ? Object.keys(typeCounts).length : "غير متاح"}</strong></Card>
        <Card><p className="text-sm arabic-muted">قصص غير معتمدة للتوليد ضمن آخر 300</p><strong className="text-3xl text-amber-300">{ok && reviewOk ? automationApprovalRequiredCount : "غير متاح"}</strong></Card>
      </section>

      <section className="flex flex-wrap gap-2">
        {Object.entries(typeCounts).map(([type, count]) => (
          <span key={type} className="rounded-full border border-brand-gold/15 bg-black/15 px-3 py-1.5 text-xs text-brand-cream/65">
            {isKidsContentType(type) ? typeLabels[type] : type}: {count}
          </span>
        ))}
      </section>

      <Card className="space-y-4">
        <h2 className="text-xl text-brand-gold">إضافة محتوى جديد لقسم الأطفال</h2>
        <form action={saveKidsContentAction} className="grid gap-4 md:grid-cols-2">
          <Field name="title_ar" label="العنوان بالعربية" required placeholder="قصة سيدنا يوسف" />
          <Field name="title_en" label="العنوان بالإنجليزية" placeholder="Prophet Yusuf Story" />
          <Field name="slug" label="الرابط المختصر" required placeholder="story-yusuf" />
          <label className="space-y-1 text-sm text-brand-cream/80">
            <span>النوع</span>
            <select name="type" className="w-full rounded-lg bg-black/20 border border-brand-gold/20 p-2 text-brand-cream">
              {Object.entries(typeLabels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm text-brand-cream/80">
            <span>الفئة العمرية</span>
            <select name="age_group" className="w-full rounded-lg bg-black/20 border border-brand-gold/20 p-2 text-brand-cream">
              {Object.entries(ageGroupLabels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          {canManageMedia ? <CloudinaryImageUploadField name="featured_image_url" fileName="featured_image_file" label="الصورة المميزة" folder="kids" hint="حتى 3MB — JPG/PNG/WEBP/GIF" /> : <p role="note" className="text-xs text-brand-cream/45 md:col-span-2">لا تتوفر صلاحية إدارة الوسائط لهذا الحساب؛ يمكن حفظ المحتوى النصي دون رفع صورة.</p>}
          <Field name="video_url" label="رابط فيديو تعليمي (مطلوب عند اختيار نوع فيديو)" placeholder="https://www.youtube.com/embed/..." />
          <label className="space-y-1 text-sm text-brand-cream/80">
            <span>معرف اللعبة</span>
            <select name="game_id" defaultValue="zikr-runner" className="w-full rounded-lg bg-black/20 border border-brand-gold/20 p-2 text-brand-cream">
              {Object.values(GAME_REGISTRY).map(game => <option key={game.id} value={game.id}>{game.titleEn} — {game.titleAr}</option>)}
            </select>
          </label>
          <Field name="memorization_target" label="هدف الحفظ" placeholder="الفاتحة / الإخلاص / آية الكرسي" />
          <Field name="reward" label="رسالة تشجيع الطفل" placeholder="أحسنت! اقتربت من الوسام الذهبي" />
          <div className="md:col-span-2"><Field name="content_ar" label="المحتوى بالعربية" textarea required placeholder="اكتب محتوى القصة أو الدعاء هنا..." /></div>
          <div className="md:col-span-2"><Field name="content_en" label="المحتوى بالإنجليزية (اختياري)" textarea placeholder="اكتب الترجمة الإنجليزية للقصة أو الدعاء هنا..." /></div>
          <div className="md:col-span-2"><Field name="quiz_data" label="بيانات الاختبار (مطلوبة عند اختيار نوع اختبار)" textarea placeholder='{"questions":[{"text":"من ربك؟","options":["الله","غير ذلك"],"correctAnswer":0}]}' /></div>
          {canPublish ? <label className="flex items-center gap-2 text-sm text-brand-cream/70 md:col-span-2">
            <input name="age_appropriate" type="checkbox" defaultChecked={false} className="accent-brand-gold" />
            اعتماد ملاءمة القصة للعمر قبل النشر والتوليد الآلي (مطلوب لنشر القصة)
          </label> : <p role="note" className="text-xs text-brand-cream/45 md:col-span-2">لا تتوفر صلاحية اعتماد ملاءمة العمر لهذا الحساب؛ سيتم حفظ القصة دون اعتماد للتوليد الآلي.</p>}
          {canPublish ? <label className="flex items-center gap-2 text-sm text-brand-cream/70 md:col-span-2">
            <input name="published" type="checkbox" defaultChecked={false} className="accent-brand-gold" />
            نشر المحتوى بعد المراجعة
          </label> : <p role="note" className="text-xs text-brand-cream/45 md:col-span-2">لا تتوفر صلاحية نشر المحتوى لهذا الحساب؛ سيتم حفظه كمسودة.</p>}
          <div className="md:col-span-2"><Button type="submit">حفظ المحتوى في قاعدة البيانات</Button></div>
        </form>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl text-brand-gold">المحتوى الحالي</h2>
            <p className="text-sm arabic-muted mt-1">هذه القائمة تعرض آخر 300 سجل من جدول kids_content، بينما إجمالي العدد يُقرأ بصورة منفصلة من قاعدة البيانات.</p>
          </div>
          <span className="text-xs text-brand-cream/40">{ok ? totalCount === null ? `عرض ${rows.length} سجل؛ الإجمالي غير متاح` : `عرض ${rows.length} من ${totalCount} سجل` : "غير متاح"}</span>
        </div>
        <AdminTable
          rows={rows}
          unavailable={!ok}
          getRowKey={(item) => item.id}
          emptyTitle="لا توجد سجلات في قاعدة البيانات حتى الآن."
          emptyDescription="يظهر المحتوى هنا بعد حفظه في kids_content."
          columns={columns}
        />
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="text-xl text-brand-gold">مراجعة ملاءمة القصص للتوليد الآلي</h2>
          <p className="text-sm arabic-muted mt-1">اقرأ النص العربي كاملًا، وراجع النص الإنجليزي إن وُجد، ثم حدد القرار. الموافقة تحفظ حالة النشر الحالية ولا تنشر المسودات تلقائيًا؛ أما الرفض فيسحب اعتماد العمر ويحوّل القصة إلى غير منشورة.</p>
        </div>
        {!reviewOk ? (
          <div role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-brand-cream/85">
            تعذر تحميل نصوص القصص للمراجعة؛ لا تعتبر القائمة فارغة ولا تعتمد أي قصة قبل إعادة التحميل.
          </div>
        ) : !canPublish ? (
          <p role="note" className="text-sm text-amber-200/80">تحتاج صلاحية content.publish مع تحقق إضافي لاعتماد ملاءمة العمر أو رفضها.</p>
        ) : storiesNeedingReview.length === 0 ? (
          <p className="text-sm text-emerald-200">لا توجد قصص تنتظر اعتماد ملاءمة العمر ضمن آخر 300 قصة.</p>
        ) : (
          <div className="space-y-3">
            {storiesNeedingReview.map((item) => (
              <details key={item.id} className="rounded-xl border border-brand-gold/20 bg-black/15">
                <summary className="cursor-pointer list-inside p-3 text-sm text-brand-cream">
                  <span className="font-semibold">{item.title_ar}</span>
                  <span className="mx-2 text-ink-faint">·</span>
                  <span className="text-brand-cream/60">{ageGroupLabels[item.age_group ?? ""] ?? item.age_group ?? "فئة غير محددة"}</span>
                  <span className="block pt-1 text-xs text-ink-faint" dir="ltr">/{item.slug}</span>
                </summary>
                <div className="space-y-4 border-t border-brand-gold/10 p-4">
                  <div dir="rtl" className="rounded-lg bg-black/20 p-3">
                    <h3 className="mb-2 text-sm font-semibold text-brand-gold">النص العربي</h3>
                    <p className="whitespace-pre-wrap text-sm leading-7 text-brand-cream/85">{item.content_ar}</p>
                  </div>
                  {item.content_en ? (
                    <div dir="ltr" className="rounded-lg bg-black/20 p-3 text-left">
                      <h3 className="mb-2 text-sm font-semibold text-brand-gold">English text</h3>
                      <p className="whitespace-pre-wrap text-sm leading-6 text-brand-cream/75">{item.content_en}</p>
                    </div>
                  ) : null}
                  <div className="text-xs text-brand-cream/45">
                    الحالة الحالية: {item.published && item.is_active ? "منشور ومفعّل" : "مسودة أو مخفي"} · غير معتمد للتوليد الآلي
                  </div>
                  <form action={reviewKidsStoryAgeSuitabilityAction} className="space-y-3">
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="expected_updated_at" value={item.updated_at} />
                    <fieldset className="flex flex-wrap gap-4 text-sm text-brand-cream/80">
                      <legend className="mb-2 text-brand-gold">قرار المراجعة</legend>
                      <label className="flex items-center gap-2">
                        <input type="radio" name="decision" value="approved" required className="accent-brand-gold" />
                        مناسبة للفئة العمرية
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="radio" name="decision" value="rejected" required className="accent-brand-gold" />
                        غير مناسبة حاليًا
                      </label>
                    </fieldset>
                    <label className="block space-y-1 text-sm text-brand-cream/75">
                      <span>سبب القرار (مطلوب عند الرفض)</span>
                      <textarea name="review_note" maxLength={500} rows={3} placeholder="اكتب سبب الرفض أو ملاحظة المراجعة..." className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-2 text-brand-cream" />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-brand-cream/65">
                      <input type="checkbox" name="confirm_review" required className="accent-brand-gold" />
                      أؤكد أنني قرأت القصة كاملة وراجعت ملاءمتها للفئة العمرية المحددة.
                    </label>
                    <Button type="submit">حفظ قرار المراجعة</Button>
                  </form>
                </div>
              </details>
            ))}
          </div>
        )}
      </Card>

      <Card className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-brand-gold">استعراض قسم الأطفال</h3>
          <p className="text-sm arabic-muted mt-1">افتح الواجهة العامة للتأكد من نتيجة النشر.</p>
        </div>
        <Link href="/kids"><Button variant="outline">قسم الأطفال</Button></Link>
      </Card>
    </Container>
  );
}
