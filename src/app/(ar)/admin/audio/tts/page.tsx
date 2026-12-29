import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { VIDEO_VOICE_PROFILES } from "@/features/videos/services/voice-profiles";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "تحويل النص إلى صوت | الأدمن" };

export default async function AudioTtsAdminPage() {
  await requireAdminPermission("audio.read");

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/audio" className="text-xs text-brand-gold/60 hover:text-brand-gold">← العودة إلى مركز الصوت</Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">ARABIC TTS</p>
        <h1 className="text-3xl font-bold text-brand-gold">تحويل النص العربي إلى صوت</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          هذا المسار للإنتاج المراقب وليس لاستبدال النصوص الدينية. النصوص الحديثية تبقى مقفلة بالمصدر، ويدخل الصوت مرحلة فحص للمدة والسرعة والصمت قبل الرندر النهائي.
        </p>
      </header>

      <AdminCardGrid columns={4}>
        {VIDEO_VOICE_PROFILES.filter((profile) => profile.mode === "tts").map((profile) => (
          <AdminCard key={profile.id}>
            <h2 className="font-bold text-brand-gold">{profile.labelAr}</h2>
            <p className="mt-2 text-xs leading-6 text-brand-cream/45">{profile.descriptionAr}</p>
            <div className="mt-4 space-y-1 text-xs text-brand-cream/60">
              <p dir="ltr">{profile.voice}</p>
              <p dir="ltr">rate {profile.rate} · pitch {profile.pitch}</p>
            </div>
          </AdminCard>
        ))}
      </AdminCardGrid>

      {/* The emerald cue is a ring, not a replaced border: the shared card's border and background stay
          the ones every other card uses, and the tone is added on a property they do not touch, so it
          cannot lose a stylesheet-order race with the base classes. */}
      <AdminCard title="بوابة منع الأخطاء" className="ring-1 ring-emerald-400/20">
        <ul className="mt-3 space-y-2 text-sm leading-7 text-brand-cream/65">
          <li>• المصدر الديني لا يعاد صياغته داخل الاقتباس.</li>
          <li>• النص يخضع لفحص عربي أساسي قبل التوليد.</li>
          <li>• الصوت يخضع لفحص المدة والـword rate والصمت غير الطبيعي ومستوى الصوت.</li>
          <li>• الفيديو القرآني يرفض TTS تمامًا ويحتاج تلاوة بشرية موثقة.</li>
        </ul>
      </AdminCard>

      <div className="flex flex-wrap gap-3">
        <Link href="/admin/video/studio?panel=voices" className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/15">ملفات الأصوات</Link>
        <Link href="/admin/video/studio?panel=scripts" className="rounded-xl border border-brand-gold/15 px-4 py-2 text-sm text-brand-cream/65 hover:border-brand-gold/30 hover:text-brand-gold">مراجعة النصوص</Link>
      </div>
    </Container>
  );
}
