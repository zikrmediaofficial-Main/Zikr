"use client";

import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { GOVERNORATES, findGovernorate } from "@/features/prayer/data/governorates";
import { PRAYER_IDS, PRAYER_LABELS_AR, type SettingsDocument } from "@/features/settings/services/settings-document";
import { mirrorSettingsToDevice } from "@/features/settings/services/device-mirror";
import { requestNotificationPermission } from "@/features/notifications/services/notifications";

/**
 * The first five minutes after sign-up.
 *
 * A short sequence, not a form: each step says why it asks and what changes
 * after it, every step can be skipped, and leaving halfway keeps what was
 * already set. The notification permission is requested inside the reminder
 * step, at the moment he turns a reminder on, never on arrival.
 */

type Props = {
  initial: SettingsDocument;
  userId: string;
};

const STEPS = [
  { id: "name", title: "اسمك", why: "بيظهر في ملفك، وبيه personalize ترحيب الموقع." },
  { id: "place", title: "مكانك", why: "عليه بتتحسب مواقيت الصلاة والقبلة والأذان." },
  { id: "reminders", title: "الأذان والتذكيرات", why: "تختار إيه اللي يوصلك، وإمتى." },
  { id: "first", title: "خطوتك الأولى", why: "حاجة واحدة صغيرة تكملها النهاردة." },
] as const;

type StepId = (typeof STEPS)[number]["id"];

export function SettingsOnboarding({ initial, userId }: Props) {
  const [doc, setDoc] = useState(initial);
  const [step, setStep] = useState<StepId>("name");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const index = STEPS.findIndex((entry) => entry.id === step);
  const current = STEPS[Math.max(0, index)];
  const governorateId = doc.location?.governorate ?? "";

  const save = useCallback(
    async (section: string, value: unknown, nextStep: StepId | "done") => {
      setSaving(true);
      setNotice(null);
      try {
        const response = await fetch("/api/user/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ section, value }),
        });
        const payload = (await response.json().catch(() => null)) as
          | { settings?: SettingsDocument; error?: string }
          | null;
        if (!response.ok || !payload?.settings) {
          throw new Error(payload?.error || "تعذر الحفظ.");
        }
        setDoc(payload.settings);
        mirrorSettingsToDevice(payload.settings, userId);
        if (nextStep === "done") setFinished(true);
        else setStep(nextStep);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "تعذر الحفظ. حاول تاني.");
      } finally {
        setSaving(false);
      }
    },
    [userId],
  );

  const progress = useMemo(() => {
    if (finished) return 100;
    return Math.round(((index + 1) / STEPS.length) * 100);
  }, [finished, index]);

  if (finished) {
    return (
      <Card className="space-y-4" dir="rtl">
        <h1 className="text-2xl font-bold text-brand-gold">خلاص، حسابك جاهز</h1>
        <p className="leading-8 text-brand-cream/70">
          اللي اخترته محفوظ في حسابك، وهتلاقيه على أي جهاز تدخل منه. وتقدر تغيّر أي حاجة في
          أي وقت من صفحة الملف الشخصي.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button href="/profile">افتح ملفي</Button>
          <Button href="/quran" variant="secondary">
            ابدأ من القرآن
          </Button>
          <Button href="/plans" variant="ghost">
            اعمل خطة ورد
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="space-y-5" dir="rtl">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-brand-cream/55">
          <span>
            خطوة {index + 1} من {STEPS.length}
          </span>
          <span>{progress}٪</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-brand-gold/15">
          <div className="h-full rounded-full bg-brand-gold transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-brand-gold">{current.title}</h1>
        <p className="text-sm leading-7 text-brand-cream/60">{current.why}</p>
      </div>

      {step === "name" && (
        <label className="block space-y-2">
          <span className="text-sm text-brand-cream/70">الاسم اللي تحب نناديك بيه</span>
          <input
            className="w-full min-h-11 rounded-xl border border-brand-gold/20 bg-white/70 p-3 text-brand-cream focus:border-brand-gold focus:outline-none"
            value={doc.account.displayName}
            maxLength={80}
            onChange={(event) =>
              setDoc((value) => ({ ...value, account: { ...value.account, displayName: event.target.value } }))
            }
          />
        </label>
      )}

      {step === "place" && (
        <div className="space-y-3">
          <label className="block space-y-2">
            <span className="text-sm text-brand-cream/70">محافظتك</span>
            <select
              className="w-full min-h-11 rounded-xl border border-brand-gold/20 bg-white/70 p-3 text-brand-cream focus:border-brand-gold focus:outline-none"
              value={governorateId}
              onChange={(event) => {
                const governorate = findGovernorate(event.target.value);
                if (!governorate) return;
                setDoc((value) => ({
                  ...value,
                  location: {
                    governorate: governorate.id,
                    city: governorate.nameAr,
                    country: "مصر",
                    latitude: governorate.latitude,
                    longitude: governorate.longitude,
                    timezone: "Africa/Cairo",
                  },
                }));
              }}
            >
              <option value="">اختر محافظة</option>
              {GOVERNORATES.map((governorate) => (
                <option key={governorate.id} value={governorate.id}>
                  {governorate.nameAr}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs leading-6 text-brand-cream/55">
            لو مش في مصر أو عايز مكان أدق، تقدر تستخدم موقعك الحالي من صفحة المواقيت بعدين.
          </p>
        </div>
      )}

      {step === "reminders" && (
        <div className="space-y-3">
          <p className="text-sm leading-7 text-brand-cream/70">
            أول ما تفعّل تذكير، هنطلب إذن الإشعارات في اللحظة دي — مش قبلها. لو رفضت، الاختيار
            بيتحفظ ويمكن تفعّله بعدين.
          </p>
          {PRAYER_IDS.slice(0, 3).map((id) => (
            <div key={id} className="flex items-center justify-between rounded-xl border border-brand-gold/15 bg-white/50 p-3">
              <span className="text-sm text-brand-cream/80">تنبيه {PRAYER_LABELS_AR[id]}</span>
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--brand-gold)]"
                checked={doc.prayer.prayers[id].enabled}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  setDoc((value) => ({
                    ...value,
                    prayer: {
                      ...value.prayer,
                      prayers: { ...value.prayer.prayers, [id]: { ...value.prayer.prayers[id], enabled } },
                    },
                  }));
                  if (enabled) void requestNotificationPermission();
                }}
              />
            </div>
          ))}
          <label className="flex items-center justify-between rounded-xl border border-brand-gold/15 bg-white/50 p-3">
            <span className="text-sm text-brand-cream/80">تذكير الورد اليومي</span>
            <input
              type="checkbox"
              className="h-5 w-5 accent-[var(--brand-gold)]"
              checked={doc.reminders.quran.enabled}
              onChange={(event) => {
                const enabled = event.target.checked;
                setDoc((value) => ({
                  ...value,
                  reminders: { ...value.reminders, quran: { ...value.reminders.quran, enabled } },
                }));
                if (enabled) void requestNotificationPermission();
              }}
            />
          </label>
        </div>
      )}

      {step === "first" && (
        <div className="space-y-3">
          <p className="text-sm leading-7 text-brand-cream/70">
            اختار حاجة واحدة تبدأ بيها. مش شرط تكملها دلوقتي، بس خطوة صغيرة النهاردة أحسن من
            خطة كبيرة بكرة.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { href: "/quran", label: "افتح المصحف واقرا صفحة" },
              { href: "/wird", label: "حدّد وردك اليومي" },
              { href: "/adhkar", label: "أذكار الصباح" },
              { href: "/plans", label: "اعمل خطة ختمة" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-xl border border-brand-gold/20 bg-white/60 p-3 text-center text-sm text-brand-cream/80 hover:border-brand-gold/50 hover:text-brand-gold"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-brand-gold/10 pt-4">
        <Button
          type="button"
          disabled={saving}
          onClick={() => {
            if (step === "name") return void save("account", doc.account, "place");
            if (step === "place") {
              if (!doc.location) {
                setNotice("اختار محافظة، أو تخطَّ الخطوة دلوقتي.");
                return;
              }
              return void save(
                "location",
                {
                  governorate: doc.location.governorate,
                  city: doc.location.city,
                  country: doc.location.country,
                  latitude: doc.location.latitude,
                  longitude: doc.location.longitude,
                  timezone: doc.location.timezone,
                },
                "reminders",
              );
            }
            if (step === "reminders") return void save("prayer", doc.prayer, "first");
            return void save("account", doc.account, "done");
          }}
        >
          {saving ? "جاري الحفظ..." : index === STEPS.length - 1 ? "خلّصت" : "التالي"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={saving}
          onClick={() => {
            const next = STEPS[index + 1];
            if (next) setStep(next.id);
            else setFinished(true);
          }}
        >
          تخطَّ
        </Button>
        <Link href="/profile" className="text-sm text-brand-cream/55 underline underline-offset-4">
          كمّل بعدين من ملفي
        </Link>
        {notice && <p role="status" className="text-sm text-brand-cream/60">{notice}</p>}
      </div>
    </Card>
  );
}
