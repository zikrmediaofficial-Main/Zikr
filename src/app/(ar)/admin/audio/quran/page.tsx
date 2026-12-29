import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { supabaseServerAdminCount } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "تلاوات القرآن | الأدمن" };

export default async function AudioQuranPage() {
  await requireAdminPermission("audio.read");

  const [recitersRes, audioRows] = await Promise.all([
    readAdminRows<{ id: string; code: string | null; name_ar: string | null }>(
      "/rest/v1/quran_reciters?select=id,code,name_ar&order=name_en.asc&limit=200",
    ),
    supabaseServerAdminCount("quran_audio").catch(() => null),
  ]);
  const reciters = recitersRes.ok ? recitersRes.rows : [];
  const defaultReciterCode = process.env.QURAN_VIDEO_RECITER_CODE || "alafasy";
  const defaultReciter = reciters.find((row) => row.code === defaultReciterCode) ?? null;

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/audio" className="text-xs text-brand-gold/60 hover:text-brand-gold">← العودة إلى مركز الصوت</Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">QURAN AUDIO CATALOG</p>
        <h1 className="text-3xl font-bold text-brand-gold">صوت القرآن</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          الكتالوج الصوتي القرآني هو مصدر التلاوة البشرية. مصنع الفيديو يستخدم quran_audio للتحقق من وجود تلاوة للّقارئ المختار ثم يستخدم رابط الآية الدقيق؛ لا يتم تمرير القرآن إلى TTS.
        </p>
      </header>

      <AdminCardGrid columns={3}>
        <AdminCard>
          <p className="text-xs text-ink-faint">عدد القراء</p>
          <p className="mt-2 text-3xl font-bold text-brand-gold">{recitersRes.ok ? reciters.length : "غير متاح"}</p>
        </AdminCard>
        <AdminCard>
          <p className="text-xs text-ink-faint">سجلات quran_audio</p>
          <p className="mt-2 text-3xl font-bold text-brand-gold">{audioRows === null ? "غير متاح" : audioRows.toLocaleString("ar-EG-u-nu-latn")}</p>
        </AdminCard>
        <AdminCard className="ring-1 ring-emerald-400/15">
          <p className="text-xs text-ink-faint">القارئ الإنتاجي</p>
          <p className="mt-2 text-xl font-bold text-brand-gold">{defaultReciter?.name_ar || defaultReciterCode}</p>
          <p className="mt-1 text-xs text-ink-faint" dir="ltr">{defaultReciterCode}</p>
        </AdminCard>
      </AdminCardGrid>

      <AdminCard
        title="القراء المتاحون"
        description="المصنع يثبت قارئًا واحدًا تلقائيًا ويمكن تغييره عبر QURAN_VIDEO_RECITER_CODE بعد المراجعة."
        action={
          <Link href="/admin/video/studio?panel=voices" className="rounded-xl border border-brand-gold/15 px-3 py-2 text-xs text-brand-gold hover:bg-brand-gold/10">مصنع الأصوات</Link>
        }
      >
        {!recitersRes.ok && (
          <p role="alert" className="mb-4 text-sm leading-7 text-brand-cream/60">
            تعذر قراءة قائمة القراء من قاعدة البيانات. القائمة أدناه ليست فارغة، بل لم تُقرأ.
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {reciters.slice(0, 60).map((reciter) => (
            <div key={reciter.id} className={`rounded-xl border p-3 ${reciter.code === defaultReciterCode ? "ring-1 ring-brand-gold/30" : "border-brand-gold/8 bg-black/10"}`}>
              <p className="font-semibold text-brand-cream/80">{reciter.name_ar || reciter.code || "قارئ"}</p>
              {/* A reciter with no Arabic name shows its code as the title, so the line underneath says what is
                  missing rather than repeating the code. A card that only carries a code leaves the reader to
                  guess whether the name is absent or failed to load. */}
              {reciter.name_ar ? (
                <p className="mt-1 text-xs text-ink-faint" dir="ltr">{reciter.code || "—"}</p>
              ) : (
                <p className="mt-1 text-xs text-ink-faint">بدون اسم عربي</p>
              )}
            </div>
          ))}
        </div>
        {reciters.length === 0 && (
          <p className="text-sm leading-7 text-brand-cream/60">
            {recitersRes.ok ? "لا يوجد قراء مسجلون في الكتالوج." : "لم تُقرأ القائمة، فلا يمكن القول إنها فارغة."}
          </p>
        )}
      </AdminCard>

      <AdminCard className="ring-1 ring-sky-400/15">
        <p className="text-sm leading-7 text-brand-cream/60">
          لا تعتمد صفحة القرآن على ملفات MP3 داخل Supabase Storage. البيانات المرجعية في quran_audio، وروابط التلاوة الخارجية تُستخدم دون نسخ كتلة صوتية كاملة إلى التخزين.
        </p>
      </AdminCard>
    </Container>
  );
}
