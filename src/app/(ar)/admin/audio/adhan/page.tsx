import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { readAdminRows } from "@/features/admin/services/safe-read";

export const dynamic = "force-dynamic";

type AdhanRow = {
  id: string;
  title: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  is_primary: boolean;
  updated_at: string | null;
};

export const metadata: Metadata = { title: "الأذان | الأدمن" };

export default async function AudioAdhanPage() {
  await requireAdminPermission("audio.read");
  const adhanRead = await readAdminRows<AdhanRow>(
    "/rest/v1/site_audio_assets?kind=eq.adhan&select=id,title,storage_path,mime_type,size_bytes,is_primary,updated_at&order=is_primary.desc,created_at.desc&limit=100",
  );
  const rows = adhanRead.ok ? adhanRead.rows : [];
  const loaded = adhanRead.ok;
  const primaryCount = rows.filter((row) => row.is_primary).length;

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/audio" className="text-xs text-brand-gold/60 hover:text-brand-gold">← العودة إلى مركز الصوت</Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">AUDIO / ADHAN</p>
        <h1 className="text-3xl font-bold text-brand-gold">مكتبة الأذان</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          الأذان هنا من مكتبة الصوت البشرية العامة. الصفحة تعرض الحالة والملفات الأولية من site_audio_assets بدل الاعتماد على مسار صوت منفصل.
        </p>
      </header>

      <AdminCardGrid columns={3}>
        <AdminCard>
          <p className="text-xs text-ink-faint">ملفات الأذان</p>
          <p className="mt-2 text-3xl font-bold text-brand-gold">{loaded ? rows.length : "غير متاح"}</p>
        </AdminCard>
        <AdminCard>
          <p className="text-xs text-ink-faint">الأساسي</p>
          <p className="mt-2 text-3xl font-bold text-emerald-300">{loaded ? primaryCount : "غير متاح"}</p>
        </AdminCard>
        <AdminCard className="ring-1 ring-sky-400/15">
          <p className="text-xs text-ink-faint">المصدر</p>
          <p className="mt-2 text-sm font-semibold text-sky-200" dir="ltr">site_audio_assets</p>
        </AdminCard>
      </AdminCardGrid>

      {!loaded && (
        <AdminCard className="ring-1 ring-red-500/25">
          <p role="alert" className="text-sm leading-7 text-brand-cream/60">
            تعذر قراءة مكتبة الأذان من قاعدة البيانات. الأرقام أعلاه ليست أصفارًا حقيقية.
          </p>
        </AdminCard>
      )}

      <div className="space-y-3">
        {rows.map((row) => (
          <AdminCard
            key={row.id}
            title={row.title}
            action={
              row.is_primary ? (
                <span className="rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1 text-[11px] text-brand-cream/60">أساسي</span>
              ) : (
                <span className="rounded-full border border-brand-gold/10 px-3 py-1 text-[11px] text-brand-cream/40">بديل</span>
              )
            }
          >
            <p className="text-xs text-ink-faint" dir="ltr">{row.mime_type} · {Math.round(row.size_bytes / 1024)} KB</p>
            <p className="mt-3 break-all font-mono text-xs text-ink-faint" dir="ltr">{row.storage_path}</p>
            <p className="mt-2 text-[11px] text-brand-cream/25">آخر تحديث: {formatAdminDateTime(row.updated_at)}</p>
          </AdminCard>
        ))}
        {rows.length === 0 && (
          <AdminCard className="ring-1 ring-amber-400/15">
            <p className="text-center text-sm text-brand-cream/60">
              {loaded ? "لا توجد ملفات أذان مسجلة في الكتالوج الحالي." : "لم تُقرأ القائمة، فلا يمكن القول إنها فارغة."}
            </p>
          </AdminCard>
        )}
      </div>

      <Link href="/admin/site-audio" className="inline-flex rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold">إدارة كل الصوت</Link>
    </Container>
  );
}
