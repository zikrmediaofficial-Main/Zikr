"use client";

import { useEffect, useState } from "react";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  usePrayerAlert,
  PRAYERS,
  PRAYER_NAMES_AR,
  type PrayerKey,
} from "@/features/prayer/hooks/use-prayer-alert";
import {
  useSalawatReminder,
  type SalawatInterval,
} from "@/features/reminders/hooks/use-salawat-reminder";
import { isAudioUnlocked } from "@/lib/audio/spiritual-tones";
import { hydrateOfflineContent } from "@/lib/offline-pack";
import { useLanguage } from "@/components/layout/language-provider";

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-brand-cream/80">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex min-h-11 min-w-11 h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold ${
          checked
            ? "border-brand-gold bg-brand-gold/20"
            : "border-brand-cream/20 bg-transparent"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-brand-gold transition-transform ${
            checked ? "translate-x-[1.375rem]" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="settings-section space-y-5 p-6">
      <div className="border-b border-brand-gold/15 pb-4">
        <h2 className="text-xl font-bold text-brand-gold">{title}</h2>
        {description && (
          <p className="mt-1 text-sm text-brand-cream/50">{description}</p>
        )}
      </div>
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

const INTERVAL_OPTIONS: {
  value: SalawatInterval;
  ar: string;
  en: string;
}[] = [
  { value: 15, ar: "كل 15 دقيقة", en: "Every 15 minutes" },
  { value: 30, ar: "كل 30 دقيقة", en: "Every 30 minutes" },
  { value: 60, ar: "كل ساعة", en: "Every hour" },
  { value: 0, ar: "معطل", en: "Off" },
];

export default function SettingsPage() {
  const { isEnglish } = useLanguage();
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const {
    settings: azanSettings,
    notificationPermission,
    togglePrayer,
    unlockAudio,
    requestPermission,
    enableServerPush,
    requestNativeExactAlarmPermission,
    testAzan,
  } = usePrayerAlert({ passive: true });

  const {
    settings: salawatSettings,
    setEnabled: setSalawatEnabled,
    setIntervalMinutes,
    setQuietHours,
    testReminder,
  } = useSalawatReminder({ passive: true });

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [isEnablingPush, setIsEnablingPush] = useState(false);
  const [isTestingAzan, setIsTestingAzan] = useState(false);
  const [isTestingReminder, setIsTestingReminder] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [isRefreshingOfflineData, setIsRefreshingOfflineData] = useState(false);
  const [offlineRefreshMessage, setOfflineRefreshMessage] = useState<
    string | null
  >(null);

  useEffect(() => {
    setAudioUnlocked(isAudioUnlocked());
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleUnlockAudio = () => {
    unlockAudio();
    setAudioUnlocked(isAudioUnlocked());
  };

  const handleEnableServerPush = async () => {
    if (isEnablingPush) return;
    setIsEnablingPush(true);
    setPushMessage(null);
    try {
      const native = (
        window as Window & {
          zikrNative?: { isNative?: boolean };
        }
      ).zikrNative;
      const nativeAlarm = await requestNativeExactAlarmPermission();
      const result = await enableServerPush();
      if (result.status === "registered") {
        setPushMessage(
          nativeAlarm === "opened"
            ? t(
                "تم تسجيل التنبيهات. فعّل السماح بالإنذارات الدقيقة في إعدادات Android ثم ارجع للتطبيق.",
                "The alerts are registered. Allow exact alarms in your Android settings, then come back to the app."
              )
            : t(
                "تم تفعيل تنبيهات الصلاة في الخلفية لهذا الجهاز.",
                "Background prayer alerts are on for this device."
              )
        );
      } else if (native?.isNative && nativeAlarm !== "unsupported") {
        setPushMessage(
          nativeAlarm === "opened"
            ? t(
                "تم تجهيز تنبيهات الجهاز. فعّل الإنذارات الدقيقة من إعدادات Android ثم ارجع للتطبيق.",
                "The device alerts are set up. Allow exact alarms in your Android settings, then come back to the app."
              )
            : t(
                "تم تفعيل تنبيهات الصلاة المحلية. ستعمل عند إغلاق التطبيق بعد حفظ مواقيت موقعك.",
                "Local prayer alerts are on. They keep working after you close the app once your location's prayer times are saved."
              )
        );
      } else if (result.status === "unsupported") {
        setPushMessage(t("هذا المتصفح لا يدعم إشعارات الدفع الآمنة.", "This browser does not support secure push notifications."));
      } else {
        setPushMessage(t("يتم تجهيز خدمة الإشعارات. أعد المحاولة بعد دقيقة.", "The notification service is being set up. Try again in a minute."));
      }
    } catch (error) {
      setPushMessage(
        error instanceof Error ? error.message : t("تعذر تفعيل إشعارات الخلفية.", "Background notifications could not be turned on.")
      );
    } finally {
      setIsEnablingPush(false);
    }
  };

  const handleTestAzan = () => {
    if (isTestingAzan) return;
    setIsTestingAzan(true);
    testAzan();
    window.setTimeout(() => setIsTestingAzan(false), 900);
  };

  const handleTestReminder = () => {
    if (isTestingReminder) return;
    setIsTestingReminder(true);
    testReminder();
    window.setTimeout(() => setIsTestingReminder(false), 900);
  };

  const handleSkipWaiting = async () => {
    if (!navigator.onLine) {
      setOfflineRefreshMessage(t("اتصل بالإنترنت أولًا لتحديث البيانات المخزنة.", "Connect to the internet first, then update the stored data."));
      return;
    }

    setIsRefreshingOfflineData(true);
    setOfflineRefreshMessage(null);
    try {
      const result = await hydrateOfflineContent({ force: true });
      if (!result) {
        setOfflineRefreshMessage(t("تعذر الوصول إلى حزمة البيانات الآن.", "The data pack could not be reached just now."));
      } else if (result.complete) {
        setOfflineRefreshMessage(t("تم تحديث البيانات المخزنة بنجاح.", "The stored data is up to date."));
      } else {
        setOfflineRefreshMessage(
          t(
            `اكتمل التحديث جزئيًا؛ تعذر تحديث: ${result.failedDatasets.join(", ")}.`,
            `The update finished only in part; these could not be updated: ${result.failedDatasets.join(", ")}.`
          )
        );
      }

      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration?.waiting) {
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
        await registration?.update();
      }
    } catch (error) {
      console.warn("[Settings] Offline data refresh failed", error);
      setOfflineRefreshMessage(t("تعذر تحديث البيانات المخزنة. حاول مرة أخرى.", "The stored data could not be updated. Try again."));
    } finally {
      setIsRefreshingOfflineData(false);
    }
  };

  const permLabel =
    notificationPermission === "granted"
      ? t("مفعّلة", "Allowed")
      : notificationPermission === "denied"
        ? t("محظورة (غيّر الإعداد يدويًا من متصفحك)", "Blocked (change the setting by hand in your browser)")
        : notificationPermission === "unsupported"
          ? t("غير مدعومة في هذا المتصفح", "Not supported in this browser")
          : t("غير مفعّلة", "Not turned on");

  return (
    <Container className="py-12 space-y-8 max-w-2xl" dir={isEnglish ? "ltr" : "rtl"}>
      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold text-brand-gold">{t("الإعدادات", "Settings")}</h1>
        <p className="text-brand-cream/60">
          {t("تحكّم في التنبيهات والأصوات وتجربة التطبيق", "Control alerts, sounds and how the app behaves")}
        </p>
      </div>

      {/* Section 1 — Azan */}
      <SectionCard
        title={t("الأذان وتنبيهات الصلاة", "Adhan and prayer alerts")}
        description={t(
          "يمكنك تفعيل الأذان المحلي أثناء فتح التطبيق، وتنبيهات دفع آمنة تعمل حتى بعد إغلاق الصفحة عند تسجيل الدخول.",
          "Turn on the local adhan while the app is open, and secure push alerts that keep working after the page is closed once you are signed in."
        )}
      >
        {/* Audio unlock */}
        <div className="flex items-center justify-between gap-4 rounded-lg border border-brand-gold/20 bg-brand-gold/5 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-brand-cream">
              {audioUnlocked ? t("الصوت مفعّل", "Sound is on") : t("تفعيل الصوت", "Turn the sound on")}
            </p>
            <p className="text-xs text-brand-cream/50">
              {t("المتصفح يحتاج إذنًا صريحًا لتشغيل الصوت", "The browser needs your explicit permission to play audio")}
            </p>
          </div>
          <Button
            variant={audioUnlocked ? "ghost" : "primary"}
            onClick={handleUnlockAudio}
            className="text-sm"
          >
            {audioUnlocked ? t("تم التفعيل", "On") : t("تفعيل الصوت", "Turn the sound on")}
          </Button>
        </div>

        {/* Per-prayer toggles */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-cream/40">
            {t("الصلوات", "Prayers")}
          </p>
          {PRAYERS.map((p: PrayerKey) => (
            <Toggle
              key={p}
              label={isEnglish ? p : PRAYER_NAMES_AR[p]}
              checked={azanSettings.enabledPrayers[p]}
              onChange={() => togglePrayer(p)}
            />
          ))}
        </div>

        {/* Test button */}
        <Button
          type="button"
          variant="secondary"
          onClick={handleTestAzan}
          disabled={isTestingAzan}
          className="w-full touch-manipulation text-sm"
        >
          {isTestingAzan ? t("جارٍ تشغيل الأذان...", "Playing the adhan...") : t("اختبار صوت الأذان", "Test the adhan sound")}
        </Button>

        {/* Notification permission */}
        <div className="flex items-center justify-between gap-4 rounded-lg border border-brand-cream/10 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-brand-cream">
              {t("إشعارات المتصفح", "Browser notifications")}
            </p>
            <p className="text-xs text-brand-cream/50">{permLabel}</p>
          </div>
          {notificationPermission === "default" && (
            <Button
              variant="secondary"
              onClick={requestPermission}
              className="text-sm"
            >
              {t("طلب الإذن", "Ask for permission")}
            </Button>
          )}
        </div>

        {notificationPermission !== "denied" &&
          notificationPermission !== "unsupported" && (
            <div className="rounded-lg border border-brand-gold/20 bg-brand-gold/5 px-4 py-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-brand-cream">
                    {t("تنبيهات الصلاة في الخلفية", "Background prayer alerts")}
                  </p>
                  <p className="text-xs text-brand-cream/50">
                    {t(
                      "تتطلب تسجيل الدخول، وتبقى فعّالة عند إغلاق الصفحة على الأجهزة المدعومة.",
                      "They need you to be signed in, and they keep working after the page is closed on devices that support it."
                    )}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleEnableServerPush()}
                  disabled={isEnablingPush}
                  className="touch-manipulation text-sm"
                >
                  {isEnablingPush ? t("جارٍ التفعيل...", "Turning on...") : t("تفعيل", "Turn on")}
                </Button>
              </div>
              {pushMessage && (
                <p className="mt-2 text-xs text-brand-cream/70">
                  {pushMessage}
                </p>
              )}
            </div>
          )}
      </SectionCard>

      {/* Section 2 — Salawat reminder */}
      <SectionCard
        title={t("تذكير الصلاة على النبي", "Salawat reminder")}
        description={t(
          "تذكير دوري قابل للتخصيص. معطّل افتراضيًا — فعّله بنفسك للتحكم الكامل.",
          "A repeating reminder you can adjust. Off by default — turn it on yourself for full control."
        )}
      >
        <Toggle
          label={t("تفعيل التذكير", "Turn the reminder on")}
          checked={salawatSettings.enabled}
          onChange={setSalawatEnabled}
        />

        {salawatSettings.enabled && (
          <>
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-cream/40">
                {t("الفترة بين التذكيرات", "Time between reminders")}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {INTERVAL_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={salawatSettings.intervalMinutes === opt.value}
                    onClick={() => setIntervalMinutes(opt.value)}
                    className={`touch-manipulation rounded-lg border px-3 py-2 text-sm transition-colors ${
                      salawatSettings.intervalMinutes === opt.value
                        ? "border-brand-gold bg-brand-gold/15 text-brand-gold"
                        : "border-brand-cream/15 text-brand-cream/60 hover:border-brand-gold/40"
                    }`}
                  >
                    {isEnglish ? opt.en : opt.ar}
                  </button>
                ))}
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              onClick={handleTestReminder}
              disabled={isTestingReminder}
              className="w-full touch-manipulation text-sm"
            >
              {isTestingReminder
                ? t("جارٍ تشغيل التذكير...", "Playing the reminder...")
                : t("اختبار التذكير الآن", "Test the reminder now")}
            </Button>
          </>
        )}
      </SectionCard>

      {/* Section 3 — Quiet hours */}
      <SectionCard
        title={t("أوقات الهدوء", "Quiet hours")}
        description={t(
          "خلال هذه الأوقات يتم تعطيل أصوات التذكير والإشعارات.",
          "During these hours the reminder sounds and notifications are turned off."
        )}
      >
        <Toggle
          label={t("تفعيل أوقات الهدوء", "Turn quiet hours on")}
          checked={salawatSettings.quietHours.enabled}
          onChange={v => setQuietHours({ enabled: v })}
        />

        {salawatSettings.quietHours.enabled && (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label
                className="text-xs text-brand-cream/50"
                htmlFor="quiet-from"
              >
                {t("من", "From")}
              </label>
              <input
                id="quiet-from"
                type="time"
                value={salawatSettings.quietHours.from}
                onChange={e => setQuietHours({ from: e.target.value })}
                className="w-full rounded-lg border border-brand-cream/15 bg-black/30 px-3 py-2 text-brand-cream focus:border-brand-gold focus:outline-none"
                dir="ltr"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-brand-cream/50" htmlFor="quiet-to">
                {t("إلى", "To")}
              </label>
              <input
                id="quiet-to"
                type="time"
                value={salawatSettings.quietHours.to}
                onChange={e => setQuietHours({ to: e.target.value })}
                className="w-full rounded-lg border border-brand-cream/15 bg-black/30 px-3 py-2 text-brand-cream focus:border-brand-gold focus:outline-none"
                dir="ltr"
              />
            </div>
          </div>
        )}
      </SectionCard>

      {/* Section 4 — Offline / PWA */}
      <SectionCard
        title={t("وضع الإنترنت والتطبيق", "Connection and the app")}
        description={t(
          "معلومات حول حالة الاتصال والنسخة المخزنة أوفلاين.",
          "How the connection stands, and what is stored for offline use."
        )}
      >
        <div className="flex items-center gap-3">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${isOnline ? "bg-green-500" : "bg-red-500"}`}
          />
          <span className="text-sm text-brand-cream/80">
            {isOnline ? t("متصل بالإنترنت", "Connected") : t("غير متصل — يعمل أوفلاين", "Offline — the app keeps working")}
          </span>
        </div>

        <p className="text-xs text-brand-cream/40">
          {t(
            "الصفحات الرئيسية (القرآن، الأذكار، الصلاة، الأدعية، التسبيح، الورد، الزكاة) تُحفظ تلقائيًا عند زيارتها لتعمل بدون إنترنت. ثبّت التطبيق على شاشتك الرئيسية لتجربة أقرب لتطبيقات الموبايل.",
            "The main pages (Quran, adhkar, prayer, duas, tasbeeh, wird, zakat) are saved automatically as you visit them, so they work without internet. Add the app to your home screen for something closer to a phone app."
          )}
        </p>

        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" href="/wird" className="text-sm">
            {t("الورد وختم القرآن", "Wird and khatmah")}
          </Button>
          <Button variant="ghost" href="/zakat" className="text-sm">
            {t("الزكاة والتذكير", "Zakat and the reminder")}
          </Button>
        </div>

        <Button
          variant="secondary"
          onClick={handleSkipWaiting}
          disabled={isRefreshingOfflineData}
          className="w-full text-sm"
        >
          {isRefreshingOfflineData
            ? t("جارٍ تحديث البيانات...", "Updating the stored data...")
            : t("تحديث البيانات المخزنة", "Update the stored data")}
        </Button>
        {offlineRefreshMessage && (
          <p role="status" className="text-center text-sm text-brand-cream/70">
            {offlineRefreshMessage}
          </p>
        )}
      </SectionCard>
    </Container>
  );
}
