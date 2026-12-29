export const dynamic = 'force-dynamic';

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { requireAdminPermission } from '@/features/admin/services/admin';
import { requireAdminStepUp } from '@/features/admin/services/security';
import {
  getAdminProphets,
  saveAdminProphetVideo,
  setAdminProphetPublished,
} from '@/features/admin/services/prophets';
import { parseYouTubeVideoId } from '@/features/admin/services/youtube';
import { revalidatePath } from 'next/cache';
import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { runPostCommitAudit } from '@/features/admin/services/post-commit-audit';



type AdminAuditEvent = Parameters<typeof recordAdminAuditEvent>[0];
async function recordAdminAuditEventSafely(event: AdminAuditEvent) {
  return runPostCommitAudit(
    () => recordAdminAuditEvent(event),
    (error) => console.error("[admin/prophets] audit event failed after committed mutation:", error),
  );
}

// ── Server Actions ────────────────────────────────────────────────────────────

async function saveProphetVideoAction(formData: FormData) {
  'use server';
  await requireAdminStepUp("prophets.manage", "/admin/prophets");
  const id = String(formData.get('id') ?? '').trim();
  const rawUrl = String(formData.get('youtube_url') ?? '').trim();
  if (!id) throw new Error("معرّف النبي مطلوب.");

  const videoId = parseYouTubeVideoId(rawUrl);
  if (rawUrl && !videoId) throw new Error("رابط YouTube غير صالح. أدخل رابطًا صحيحًا أو اترك الحقل فارغًا لإزالة الربط.");
  const ok = await saveAdminProphetVideo(id, videoId);
  if (!ok) throw new Error("تعذر حفظ فيديو النبي. راجع صلاحيات قاعدة البيانات وسجل الأخطاء.");
  await recordAdminAuditEventSafely({
    action: "prophets.youtube_video.update",
    permission: "prophets.manage",
    resourceType: "prophets",
    resourceId: id,
    metadata: { hasYoutubeVideo: Boolean(videoId) },
  });

  revalidatePath('/admin/prophets');
  revalidatePath('/prophets');
}

async function toggleProphetPublishAction(formData: FormData) {
  'use server';
  await requireAdminStepUp("prophets.manage", "/admin/prophets");
  const id = String(formData.get('id') ?? '').trim();
  const next = formData.get('next') === 'true';
  if (!id) throw new Error("معرّف النبي مطلوب.");

  const ok = await setAdminProphetPublished(id, next);
  if (!ok) throw new Error("تعذر تحديث حالة نشر النبي.");
  await recordAdminAuditEvent({
    action: next ? "prophets.publish" : "prophets.unpublish",
    permission: "prophets.manage",
    resourceType: "prophets",
    resourceId: id,
    metadata: { published: next },
  });

  revalidatePath('/admin/prophets');
  revalidatePath('/prophets');
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function Field({ name, label, placeholder, defaultValue }: { name: string; label: string; placeholder?: string; defaultValue?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-brand-cream/50">{label}</span>
      <input
        name={name}
        type="text"
        defaultValue={defaultValue ?? ''}
        placeholder={placeholder}
        dir="ltr"
        className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream placeholder:text-brand-cream/25 focus:border-brand-gold/50 focus:outline-none transition-colors"
      />
    </label>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export const metadata: Metadata = { title: "الأنبياء | الأدمن" };

export default async function AdminProphetsPage() {
  await requireAdminPermission("prophets.read");

  const { rows: prophets, ok: loaded } = await getAdminProphets();
  const hasProphets = loaded && prophets.length > 0;

  return (
    <Container className="max-w-5xl space-y-8 py-8 text-right">
      {/* Header */}
      <section className="space-y-1">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-1 h-6 rounded-full bg-brand-gold" />
          <h1 className="text-2xl font-bold text-brand-gold">إدارة قصص الأنبياء</h1>
        </div>
        <p className="text-sm text-brand-cream/45 mr-4">
          تحكم في ربط فيديوهات يوتيوب بكل نبي وضبط حالة النشر.
        </p>
      </section>

      {/* Instructions card */}
      <Card className="p-5 space-y-3 border-brand-gold/25 bg-brand-gold/5">
        <h2 className="font-bold text-brand-gold text-sm">كيف تربط فيديو يوتيوب؟</h2>
        <ol className="space-y-1.5 text-sm text-brand-cream/60 list-decimal list-inside">
          <li>افتح الفيديو على يوتيوب وانسخ رابطه الكامل.</li>
          <li>الصقه في حقل &quot;رابط يوتيوب / معرّف الفيديو&quot; بجانب اسم النبي.</li>
          <li>اضغط &quot;حفظ الفيديو&quot; — النظام يستخرج معرّف الفيديو تلقائياً.</li>
          <li>الفيديو سيظهر مباشرة في صفحة النبي على الموقع.</li>
        </ol>
        <p className="text-xs text-brand-cream/40">
          استخدم رابط فيديو يوتيوب كامل أو معرّف الفيديو مباشرة.
        </p>
      </Card>

      {/* Prophets list */}
      {!loaded && (
        <section
          role="alert"
          aria-live="polite"
          className="rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center space-y-2"
        >
          <h2 className="font-semibold text-red-300">تعذر تحميل بيانات الأنبياء</h2>
          <p className="text-sm text-brand-cream/60">
            تعذر قراءة بيانات الأنبياء من قاعدة البيانات. لم يتم التعامل مع فشل القراءة على أنه جدول فارغ.
            أعد تحميل الصفحة، وإذا استمرت المشكلة فراجع سجل الأخطاء.
          </p>
        </section>
      )}
      {hasProphets ? (
        <section className="space-y-4">
          <p className="text-xs text-ink-faint mr-1">{prophets.length} نبي في قاعدة البيانات</p>
          {prophets.map((prophet) => {
            const currentVideoId = typeof prophet.metadata?.youtube_video_id === 'string' ? prophet.metadata.youtube_video_id : '';
            return (
              <Card key={prophet.id} className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="space-y-0.5">
                    <h3 className="font-bold text-brand-gold text-lg">{prophet.name_ar}</h3>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-brand-cream/40">/{prophet.slug}</span>
                      {prophet.order_num && <span className="text-ink-faint">ترتيب: {prophet.order_num}</span>}
                      <Link href={`/prophets/${prophet.slug}`} target="_blank" className="text-brand-gold/50 hover:text-brand-gold transition-colors">
                        عرض الصفحة ↗
                      </Link>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {currentVideoId && (
                      <a
                        href={`https://www.youtube.com/watch?v=${currentVideoId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs rounded-full border border-red-500/30 bg-red-950/20 px-3 py-1 text-red-400 hover:bg-red-950/40 transition-colors"
                      >
                        يوتيوب مربوط
                      </a>
                    )}
                    <form action={toggleProphetPublishAction}>
                      <input type="hidden" name="id" value={prophet.id} />
                      <input type="hidden" name="next" value={prophet.published ? 'false' : 'true'} />
                      <button
                        type="submit"
                        className={`text-xs rounded-full border px-3 py-1 transition-colors ${
                          prophet.published
                            ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-400 hover:bg-emerald-950/40'
                            : 'border-brand-gold/20 bg-black/20 text-brand-cream/40 hover:border-brand-gold/40'
                        }`}
                      >
                        {prophet.published ? 'منشور' : 'مخفي'}
                      </button>
                    </form>
                  </div>
                </div>

                {/* YouTube URL form */}
                <form action={saveProphetVideoAction} className="flex items-end gap-3">
                  <input type="hidden" name="id" value={prophet.id} />
                  <div className="flex-1">
                    <Field
                      name="youtube_url"
                      label="رابط يوتيوب أو معرّف الفيديو"
                      placeholder="https://youtube.com/watch?v=... أو dQw4w9WgXcQ"
                      defaultValue={currentVideoId ? `https://www.youtube.com/watch?v=${currentVideoId}` : ''}
                    />
                  </div>
                  <Button type="submit" className="shrink-0">حفظ الفيديو</Button>
                </form>
              </Card>
            );
          })}
        </section>
      ) : loaded ? (
        <section className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-6 text-center space-y-2">
          <h2 className="font-semibold text-amber-300">لا توجد سجلات أنبياء في قاعدة البيانات</h2>
          <p className="text-sm text-brand-cream/50">لن يعرض مركز الإدارة بيانات ثابتة أو وهمية. أضف السجلات إلى قاعدة البيانات أولًا ثم ستظهر هنا تلقائيًا.</p>
        </section>
      ) : null}
    </Container>
  );
}
