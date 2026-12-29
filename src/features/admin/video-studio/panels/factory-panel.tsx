import { LocaleLink as Link } from "@/components/layout/locale-link";
import { saveVideoAutomationSettingAction } from "@/app/(ar)/admin/system-actions";
import { getAdminSettings } from "@/features/admin/services/platform";
import {
  ADMIN_SETTING_REGISTRY,
  type BooleanAdminSettingDefinition,
  type IntegerAdminSettingDefinition,
} from "@/features/admin/config/settings-registry";

/**
 * «المصنع» — everything that governs production, on the surface that produces.
 *
 * The ten video_automation_* settings lived on /admin/settings while the studio printed two of
 * their effects as fixed text (the daily quota as «50 / 50», the four publish times as a row of
 * numbers). So the page that makes a film could not change how many films get made, and a reader
 * had no way to tell that the numbers beside them were settings at all. This panel is that
 * registry, filtered to the video category, mounted where the films are made - one store, one
 * save action, two views.
 *
 * The save action is saveVideoAutomationSettingAction and not saveAdminSettingAction: the general
 * action refuses the video category by name («إعداد الإدارة غير معروف أو غير مسموح به في هذا النموذج»),
 * so a panel posting to it renders every control and throws on every press. That was this panel's
 * first version, and the proof press is what found it.
 *
 * The publish times are deliberately not editable here yet: the slots tables are not applied in
 * production (the slots route says so itself), so a form would save a value that no scheduler
 * reads. The panel says that instead of offering a control that does nothing.
 */

const VIDEO_SETTINGS = ADMIN_SETTING_REGISTRY.filter(
  (setting) => setting.category === "video" && setting.editable,
);

const fieldClass =
  "mt-1 w-full rounded-lg border border-brand-gold/20 bg-brand-emeraldDeep/40 px-3 py-2 text-sm text-brand-cream";

export default async function FactoryPanel() {
  const settings = await getAdminSettings();
  const valueOf = (key: string) => settings[key];

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-brand-gold/20 bg-brand-emeraldDeep/30 p-4">
        <h2 className="text-lg font-bold text-brand-cream/90">المصنع</h2>
        <p className="mt-1 text-xs leading-6 text-brand-cream/50">
          كل ما يحكم الإنتاج: هل يعمل التوليد، وكم فيلمًا في الدورة، وكم يوميًا، وطول الفيلم، وكم
          ينتظر قبل الإصلاح. تُحفظ هذه القيم في نفس المخزن الذي تقرأه صفحة الأتمتة، فتظهر هناك
          بالحالة نفسها.
        </p>
        <p className="mt-2 rounded-lg border border-brand-gold/25 bg-brand-gold/5 px-3 py-2 text-xs leading-6 text-brand-gold/90">
          تغيير إعدادات المصنع يحتاج تحققًا بخطوتين: عند الحفظ يُطلب منك تأكيد ثانٍ، ثم تعود إلى
          صفحة الأتمتة حيث الإعدادات نفسها. هذا مقصود - هذه إعدادات تنشر إلى قناة عامة - وليس عطلًا
          في اللوحة.
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        {VIDEO_SETTINGS.map((setting) => {
          const current = valueOf(setting.key);
          if (setting.valueType === "boolean") {
            const enabled = current === true || current === "true";
            const typed = setting as BooleanAdminSettingDefinition;
            return (
              <form
                key={setting.key}
                action={saveVideoAutomationSettingAction}
                className="rounded-xl border border-brand-gold/15 bg-brand-emeraldDeep/20 p-3"
              >
                <input type="hidden" name="key" value={setting.key} />
                <input type="hidden" name="value" value="false" />
                <label className="flex items-start gap-2 text-sm text-brand-cream/85">
                  <input
                    type="checkbox"
                    name="value"
                    value="true"
                    defaultChecked={enabled}
                    className="mt-0.5 h-4 w-4 accent-brand-gold"
                  />
                  <span>
                    {typed.label}
                    <span className="mt-1 block text-[11px] leading-5 text-brand-cream/40">
                      {typed.description}
                    </span>
                  </span>
                </label>
                <button
                  type="submit"
                  className="mt-3 rounded-lg border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold hover:bg-brand-gold/10"
                >
                  حفظ
                </button>
              </form>
            );
          }
          const typed = setting as IntegerAdminSettingDefinition;
          // A stored integer can arrive as a string; a key that is not stored at all arrives as
          // undefined. Those are different facts and the panel now says so: an unset knob shows the
          // fallback as a PLACEHOLDER and names it, rather than printing a plausible number that
          // looks like a setting somebody chose. Same rule as the quota box on the studio summary.
          const stored =
            typeof current === "number" && Number.isSafeInteger(current)
              ? current
              : typeof current === "string" && /^-?\d+$/.test(current.trim())
                ? Number(current.trim())
                : null;
          const unset = stored === null;
          return (
            <form
              key={setting.key}
              action={saveVideoAutomationSettingAction}
              className="rounded-xl border border-brand-gold/15 bg-brand-emeraldDeep/20 p-3"
            >
              <input type="hidden" name="key" value={setting.key} />
              <label className="block text-sm text-brand-cream/85">
                {typed.label}
                <input
                  name="value"
                  inputMode="numeric"
                  defaultValue={stored ?? ""}
                  placeholder={unset ? String(typed.formFallback) : undefined}
                  min={typed.minimum}
                  max={typed.maximum}
                  className={fieldClass}
                />
                <span className="mt-1 block text-[11px] leading-5 text-brand-cream/40">
                  {typed.description}
                </span>
                {unset ? (
                  <span className="mt-1 block text-[11px] leading-5 text-amber-300/80">
                    غير مضبوط — يستخدم العامل {typed.formFallback} حتى تُحفظ قيمة
                  </span>
                ) : null}
              </label>
              <button
                type="submit"
                className="mt-3 rounded-lg border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold hover:bg-brand-gold/10"
              >
                حفظ
              </button>
            </form>
          );
        })}
      </div>

      <section className="rounded-2xl border border-brand-gold/20 bg-brand-emeraldDeep/30 p-4">
        <h3 className="text-sm font-bold text-brand-cream/85">مواعيد النشر</h3>
        <p className="mt-1 text-xs leading-6 text-brand-cream/50">
          المواعيد الأربعة ليست إعدادًا في هذه اللوحة بعد: جداول المواعيد لم تُطبَّق على الإنتاج،
          فحفظ قيمة هنا لن يقرأها المُجدوِل. حين تُطبَّق تصبح قابلة للتعديل في هذا المكان نفسه.
          حتى ذلك الحين تُضبط من{" "}
          <Link href="/admin/video/control-centre" className="text-brand-gold underline">
            مركز التحكم بالنشر
          </Link>
          .
        </p>
      </section>

      <section className="rounded-2xl border border-brand-gold/20 bg-brand-emeraldDeep/30 p-4">
        <h3 className="text-sm font-bold text-brand-cream/85">ضبط الجودة</h3>
        <p className="mt-1 text-xs leading-6 text-brand-cream/50">
          صفحة ضبط الجودة تعرض نوعين من الأرقام ولا تفرّق بينهما: حدودٌ يوقف تجاوزها الفيلم،
          وقياساتٌ تُسجَّل للمتابعة فقط.{" "}
          <Link href="/admin/video/quality?tab=checks" className="text-brand-gold underline">
            افتح ضبط الجودة
          </Link>
        </p>
      </section>
    </div>
  );
}
