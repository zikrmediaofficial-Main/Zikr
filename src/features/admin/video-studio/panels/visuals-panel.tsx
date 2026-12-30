import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { getAdminSettings } from "@/features/admin/services/platform";
import { saveCustomVideoSpacesAction } from "@/app/(ar)/admin/system-actions";
import { AI_VISUAL_POLICY_TEXT, AI_VISUAL_POLICY_VERSION } from "@/features/videos/providers/ai-visual-policy";
import { getVideoEngineConfig, type VideoProviderName } from "@/features/videos/providers/types";
import { explainProviderRouting } from "@/features/videos/providers/provider-dry-run";
import { readWorkerReportedFlags } from "@/features/videos/providers/worker-reported-flags";
import { ProviderHealthSection } from "@/features/videos/components/provider-health-section";

const PROVIDER_LABELS: Partial<Record<VideoProviderName, string>> = {
  template: "محرّك العامل · FFmpeg (دائم التشغيل، غير قابل للاختيار)",
  clip_library: "مكتبة المقاطع المعتمدة",
  hf_custom_1: "Hugging Face · Custom Space 1",
  hf_custom_2: "Hugging Face · Custom Space 2",
  hf_custom_3: "Hugging Face · Custom Space 3",
  hf_custom_4: "Hugging Face · Custom Space 4",
  hf_custom_5: "Hugging Face · Custom Space 5",
};

export default async function VisualsPanel({ spaceError }: { spaceError?: string }) {
  const admin = await requireAdminPermission("video.manage");
  const canManageCustomSpaces = hasAdminPermission(admin.role, "system.manage");
  const adminSettings = await getAdminSettings();
  const storedSpaces = Array.isArray(adminSettings.video_custom_spaces)
    ? adminSettings.video_custom_spaces
    : null;
  const config = getVideoEngineConfig(
    storedSpaces
      ? { ...process.env, HF_VIDEO_CUSTOM_SPACES: JSON.stringify(storedSpaces) }
      : process.env,
  );

  // Generation runs in the GitHub Actions worker, not on this server. The worker now reports its
  // effective flags with every run it records, and this panel reads that report instead of a
  // hard-coded mirror of the workflow: the mirror is how the panel once claimed hf_wan was enabled
  // while the router had no entry for it, which is the worst of the three states a provider can be
  // in. A provider is listed only when the worker's own router has a factory for it, and each row
  // carries its own dry-run verdict rather than one global switch that cannot say which provider
  // would have run.
  const flags = await readWorkerReportedFlags();
  const customNames = config.customSpaces.map((entry) => entry.name);
  const buildable = new Set<string>([...flags.routedSceneProviders, ...customNames]);
  const ordered = flags.order.filter((name) => buildable.has(name));
  const visualProviders: string[] = [
    ...ordered.filter((name) => name !== "template"),
    "template",
  ];
  const dryRuns = await Promise.all(visualProviders.map((provider) => explainProviderRouting(provider, flags)));
  const dryRunByProvider = new Map(dryRuns.map((run) => [run.provider, run]));
  const hfWanBudget = dryRuns.find((run) => run.provider === "hf_wan")?.budget ?? null;
  // A report that arrived without a timestamp is not a report from this second. The null stays null,
  // and the line says which of the two happened.
  const reportedLine = flags.source === "worker"
    ? flags.ageMinutes === null
      ? "وصل تقرير المشغّل بلا وقت مسجّل، فلا يمكن القول إنه حديث؛ تُعرض القيم كما أبلغها"
      : `آخر تقرير من المشغّل قبل ${flags.ageMinutes} دقيقة`
    : "لم يبلّغ المشغّل عن إعداداته بعد؛ تُعرض نسخة المستودع المكتوبة بخط اليد";

  return (
    <div className="space-y-7 text-right" dir="rtl">
      {spaceError ? (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-brand-cream/60">
          {spaceError === "duplicate" ? "لا يمكن إضافة Space نفسها أكثر من مرة." : spaceError === "variant" ? "نوع محول الفيديو غير مدعوم." : "معرّف Space يجب أن يكون بالشكل owner/space. لم يُحفظ أي تغيير."}
        </p>
      ) : null}
      <header className="space-y-2">
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">VIDEO FACTORY / VISUAL PROVIDERS</p>
        <h2 className="text-2xl font-bold text-brand-gold">المرئيات ومزوّدات التوليد</h2>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          لوحة قراءة لإعدادات المشغّل الذي يولّد الفيديوهات فعلًا (عامل GitHub Actions). لا تعرض مفاتيح API ولا تسمح بتغييرها من المتصفح؛ تُدار الأسرار من إعدادات بيئة النشر.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><p className="text-xs text-brand-cream/40">توليد AI العام (في المشغّل)</p><p className={`mt-2 text-xl font-bold ${flags.aiEnabled ? "text-emerald-300" : "text-amber-200"}`}>{flags.aiEnabled ? "مفعّل" : "متوقف"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">وضع المجاني فقط</p><p className="mt-2 text-xl font-bold text-brand-cream">{flags.freeOnly ? "مفروض" : "غير مفروض"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">وضع التجربة Dry Run</p><p className={`mt-2 text-xl font-bold ${flags.dryRun ? "text-amber-200" : "text-emerald-300"}`}>{flags.dryRun ? "مفعّل" : "متوقف"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">الحد اليومي (في المشغّل)</p><p className="mt-2 text-xl font-bold text-brand-gold">{flags.dailyLimit.toLocaleString("ar-EG-u-nu-latn")}</p></Card>
      </section>

      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
        <h2 className="font-bold text-brand-gold">إعدادات المشغّل الفعلي (قراءة فقط)</h2>
        <p className="mt-1 text-xs leading-6 text-brand-cream/50">المشغّل الذي يولّد الفيديوهات يعمل على GitHub Actions وله إعداداته الخاصة، وقد تختلف عن بيئة الموقع أعلاه.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <p>توليد AI: <b className={flags.aiEnabled ? "text-emerald-300" : "text-amber-200"}>{flags.aiEnabled ? "مفعّل" : "متوقف"}</b></p>
          <p>المجاني فقط: <b className="text-brand-cream">{flags.freeOnly ? "مفروض" : "غير مفروض"}</b></p>
          <p>ميزانية GPU المجانية اليوم: <b className="text-brand-cream" dir="ltr">{hfWanBudget ? `${hfWanBudget.secondsReserved}/${hfWanBudget.budgetSeconds}s` : "غير مقروءة"}</b></p>
          <p>hf_wan في المشغّل: <b className={flags.hfWanEnabled ? "text-emerald-300" : "text-amber-200"}>{flags.hfWanEnabled ? "مفعّل" : "متوقف"}</b></p>
        </div>
        <p className="mt-2 text-xs text-brand-cream/45">
          الترتيب: {flags.order.join(" ← ")} · الحد اليومي {flags.dailyLimit} · {reportedLine}
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        {visualProviders.map((provider) => {
          const dryRun = dryRunByProvider.get(provider);
          const wouldRun = Boolean(dryRun?.wouldRun);
          const isInOrder = ordered.includes(provider);
          return (
            <article key={provider} className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold text-brand-gold">{PROVIDER_LABELS[provider as VideoProviderName] ?? provider}</h2>
                <span className={`rounded-full border px-3 py-1 text-xs ${wouldRun ? "border-emerald-400/20 text-emerald-300" : "border-amber-400/20 text-amber-200"}`}>
                  {wouldRun ? "سيُجرَّب الآن" : "لن يُجرَّب"}
                </span>
              </div>
              <ul className="mt-3 space-y-1 text-xs text-brand-cream/55" dir="ltr">
                {(dryRun?.checks ?? []).map((check) => (
                  <li key={check.check} className={check.passed ? "text-brand-cream/55" : "text-amber-200/80"}>
                    {check.passed ? "✓" : "✕"} {check.check}: {check.detail}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm leading-6 text-brand-cream/50">
                {provider === "template"
                  ? "محرّك الرندر داخل العامل نفسه: ينتج كل فيلم في المشروع، ويعمل دائمًا. لا يمكن اختياره ولا تعطيله، ولا يستهلك أي حصة."
                  : provider === "clip_library"
                    ? "لقطات معتمدة ومنزوعة الصوت من Cloudinary؛ لا تستهلك أي حصة AI."
                    : "مزوّد مرئي خارجي. ظهور المزوّد في قائمة الأولوية لا يعني أن بيانات اعتماده أو حصته متاحة لحظة التشغيل."}
              </p>
              <p className="mt-3 text-xs text-ink-faint" dir="ltr">
                {provider} · {provider === "template" ? "always on · not selectable" : isInOrder ? `Priority #${ordered.indexOf(provider) + 1}` : "Not in priority order"}
              </p>
            </article>
          );
        })}
      </section>

      <section className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-brand-gold">ترتيب المحاولة الحالي</h2>
          <span className="text-xs text-ink-faint">من إعدادات المشغّل</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2" dir="ltr">
          {ordered.map((provider, index) => (
            <span key={provider} className="rounded-xl border border-brand-gold/15 bg-black/20 px-3 py-2 text-xs text-brand-cream/75">
              {index + 1}. {PROVIDER_LABELS[provider as VideoProviderName] ?? provider}
            </span>
          ))}
          <span className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-xs text-brand-cream/60">
            Final step: the worker's own renderer (always on)
          </span>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-black/20 p-3"><p className="text-xs text-ink-faint">إعادة المحاولة القصوى</p><p className="mt-1 text-lg font-semibold text-brand-cream">{config.maxRetries}</p></div>
          <div className="rounded-xl bg-black/20 p-3"><p className="text-xs text-ink-faint">اعتبار الطلب عالقًا بعد</p><p className="mt-1 text-lg font-semibold text-brand-cream">{config.staleAfterMinutes} دقيقة</p></div>
          <div className="rounded-xl bg-black/20 p-3"><p className="text-xs text-ink-faint">مدة الفيديو الافتراضية</p><p className="mt-1 text-lg font-semibold text-brand-cream">{config.defaultDuration} ثانية</p></div>
        </div>
      </section>

      <section className="rounded-2xl border border-brand-gold/15 bg-black/15 p-5">
        <div className="mb-4 space-y-2">
          <h2 className="font-semibold text-brand-gold">إدارة مولدات Hugging Face الإضافية</h2>
          <p className="text-sm leading-6 text-brand-cream/55">
            أضف حتى خمسة Spaces عامة متوافقة مع محول Wan 2.2 القياسي أو Wan 2.2 Extended أو LTX Fast. يجب أن يطابق Space عقد Gradio المحدد؛
            إدخال المعرّف لا يضمن الحصة المجانية أو توفر GPU. لا تدخل أي مفتاح API أو كلمة مرور هنا.
          </p>
        </div>
        {canManageCustomSpaces ? (
          <form action={saveCustomVideoSpacesAction} className="space-y-3">
            {Array.from({ length: 5 }, (_, index) => {
              const entry = config.customSpaces[index];
              const number = index + 1;
              return (
                <div key={number} className="grid gap-3 rounded-xl border border-brand-gold/10 p-3 md:grid-cols-[1fr_180px_110px] md:items-end">
                  <label className="space-y-1 text-sm text-brand-cream/70">
                    <span>Space {number} — owner/name</span>
                    <input
                      name={"space_" + number}
                      defaultValue={entry?.space ?? ""}
                      placeholder="owner/space-name"
                      dir="ltr"
                      className="w-full rounded-lg border border-brand-gold/15 bg-black/30 px-3 py-2 text-left text-sm text-brand-cream outline-none focus:border-brand-gold/40"
                    />
                  </label>
                  <label className="space-y-1 text-sm text-brand-cream/70">
                    <span>محول التوليد</span>
                    <select
                      name={"variant_" + number}
                      defaultValue={entry?.variant ?? "wan2_2_fast"}
                      className="w-full rounded-lg border border-brand-gold/15 bg-black/30 px-3 py-2 text-sm text-brand-cream"
                    >
                      <option value="wan2_2_fast">Wan 2.2 Fast (9 inputs)</option>
                      <option value="wan2_2_fast_extended">Wan 2.2 Fast · Extended (19 inputs)</option>
                      <option value="ltx_fast">LTX Fast</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 pb-2 text-sm text-brand-cream/70">
                    <input type="checkbox" name={"enabled_" + number} value="true" defaultChecked={Boolean(entry)} className="h-4 w-4 accent-brand-gold" />
                    مفعّل
                  </label>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-brand-cream/40">يتم حفظ القائمة في إعدادات الإدارة، ويقرأها عامل GitHub عند التشغيل التالي.</p>
              <button type="submit" className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/15">
                حفظ قائمة المولدات
              </button>
            </div>
          </form>
        ) : (
          <p className="text-sm leading-6 text-brand-cream/55">
            إدارة المولدات الخارجية تتطلب صلاحية مدير النظام والتحقق الإضافي.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5">
        <p className="text-xs tracking-wide text-amber-200/70">VISUAL SAFETY POLICY · {AI_VISUAL_POLICY_VERSION}</p>
        <h2 className="mt-2 font-semibold text-brand-gold">ضوابط توليد المشاهد</h2>
        <p className="mt-3 text-sm leading-7 text-brand-cream/65">{AI_VISUAL_POLICY_TEXT}</p>
      </section>

      <div className="flex flex-wrap gap-3">
        <Link href="/admin/video/templates" className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold">مكتبة القوالب</Link>
        <Link href="/admin/video/quality?tab=checks" className="rounded-xl border border-brand-gold/15 px-4 py-2 text-sm text-brand-cream/70">بوابة الجودة</Link>
        <Link href="/admin/automation" className="rounded-xl border border-brand-gold/15 px-4 py-2 text-sm text-brand-cream/70">التحكم في التشغيل</Link>
      </div>
      <ProviderHealthSection />
    </div>
  );
}
