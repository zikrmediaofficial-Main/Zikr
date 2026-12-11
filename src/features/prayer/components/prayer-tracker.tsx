"use client";

import { useCallback, useRef, useState } from "react";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Check, BellRing, Download, Upload } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/layout/language-provider";
import { usePrayerMarks } from "@/features/prayer/hooks/use-prayer-marks";
import {
  PRAYER_KEYS,
  PRAYER_MARKS_FILE_MAX_BYTES,
  buildMarksExport,
  markedCountForDay,
  marksExportFileName,
  parseMarksExport,
  recentDayKeys,
  type PrayerKey,
} from "@/features/prayer/services/prayer-marks";
import { registerPrayerPushSubscription } from "@/lib/push-subscription";
import { readPrayerSettings } from "@/features/prayer/services/prayer-settings";

const LABELS: Record<PrayerKey, { ar: string; en: string }> = {
  fajr: { ar: "الفجر", en: "Fajr" },
  dhuhr: { ar: "الظهر", en: "Dhuhr" },
  asr: { ar: "العصر", en: "Asr" },
  maghrib: { ar: "المغرب", en: "Maghrib" },
  isha: { ar: "العشاء", en: "Isha" },
};

/** Arabic-Indic digits in Arabic copy, as everywhere else in the app. */
function ar(value: number): string {
  return String(value).replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);
}


type ReminderState =
  | { status: "idle" }
  | { status: "working" }
  | { status: "enabled" }
  | { status: "unsupported" }
  | { status: "error"; message: string };

/**
 * Today's five prayers, a mark for each, and the run of days that builds up behind them.
 *
 * The marks stay on the device. They are the user's own record of a private act, so there is
 * no table, no aggregate and nothing for anyone else to read.
 */
export function PrayerTracker({ timeZone }: { timeZone?: string }) {
  const { isEnglish } = useLanguage();
  const t = (arabic: string, english: string) => (isEnglish ? english : arabic);
  const { ready, state, today, todayMarks, streak, marked, toggle, importMarks, daysMarked } = usePrayerMarks(timeZone);
  const [reminder, setReminder] = useState<ReminderState>({ status: "idle" });

  // The marks never touch a server, so the only copy that survives an uninstall is a file the
  // user keeps. Export writes that file; import merges it back, so restoring an old copy after
  // marking today cannot lose today.
  const [backup, setBackup] = useState<
    { status: "idle" } | { status: "exported" } | { status: "imported"; days: number } | { status: "error"; message: string }
  >({ status: "idle" });
  const fileInput = useRef<HTMLInputElement | null>(null);

  const exportMarks = useCallback(() => {
    const payload = JSON.stringify(buildMarksExport(state), null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = marksExportFileName(today);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackup({ status: "exported" });
  }, [state, today]);

  const importFromFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      if (file.size > PRAYER_MARKS_FILE_MAX_BYTES) {
        setBackup({
          status: "error",
          message: isEnglish ? "That file is not a prayer marks backup." : "هذا الملف ليس نسخة من سجل الصلوات.",
        });
        return;
      }
      const parsed = parseMarksExport(await file.text());
      if (!parsed.ok) {
        setBackup({
          status: "error",
          message: isEnglish ? "That file is not a prayer marks backup." : "هذا الملف ليس نسخة من سجل الصلوات.",
        });
        return;
      }
      importMarks(parsed.state);
      setBackup({ status: "imported", days: parsed.days });
    },
    [importMarks, isEnglish],
  );

  const enableReminder = useCallback(async () => {
    setReminder({ status: "working" });
    try {
      // Register with the lead time the reader actually chose in the settings
      // hub, so the background reminder and the on-device alarm agree.
      const savedLead = readPrayerSettings().leadMinutes;
      const result = await registerPrayerPushSubscription({
        enabledPrayers: Object.fromEntries(PRAYER_KEYS.map((prayer) => [prayer, true])),
        reminderOffsets: Object.fromEntries(
          PRAYER_KEYS.map((prayer) => [prayer, savedLead[prayer] ?? 0]),
        ),
      });
      if (result.status === "unsupported") {
        setReminder({ status: "unsupported" });
        return;
      }
      if (result.status === "unavailable") {
        setReminder({
          status: "error",
          message: isEnglish
            ? "Notifications are not available on this device right now."
            : "الإشعارات غير مفعّلة على هذا الجهاز الآن.",
        });
        return;
      }
      setReminder({ status: "enabled" });
    } catch (error) {
      setReminder({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : isEnglish
              ? "Could not turn the reminder on."
              : "تعذر تفعيل التذكير الآن.",
      });
    }
  }, [isEnglish]);

  const week = recentDayKeys(today, 7).reverse();

  return (
    <Card className="border-brand-gold/25">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-brand-emeraldDeep">
            {t("وردك اليوم", "Your prayers today")}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t(
              "سجّل ما صلّيت اليوم، وتتابع سلسلتك يومًا بيوم.",
              "Mark what you prayed today, and watch the run build up day by day.",
            )}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {t(
              `اليوم: ${ar(todayMarks.length)} من ${ar(PRAYER_KEYS.length)}`,
              `Today: ${todayMarks.length} of ${PRAYER_KEYS.length}`,
            )}
          </p>
        </div>
        <div className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-3 py-2 text-center">
          <div className="text-xl font-bold text-brand-emeraldDeep">
            {isEnglish ? String(streak) : ar(streak)}
          </div>
          <div className="text-[11px] text-ink-muted">
            {t(streak === 1 ? "يوم متتابع" : "أيام متتابعة", streak === 1 ? "day in a row" : "days in a row")}
          </div>
        </div>
      </div>

      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {PRAYER_KEYS.map((prayer) => {
          const active = marked(prayer);
          return (
            <li key={prayer}>
              <button
                type="button"
                onClick={() => toggle(prayer)}
                aria-pressed={active}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition ${
                  active
                    ? "border-brand-emerald/60 bg-brand-emerald/15 font-semibold text-brand-emeraldDeep"
                    : "border-line-strong bg-paper text-ink-soft hover:border-brand-gold/40"
                }`}
              >
                <span className="font-medium">{isEnglish ? LABELS[prayer].en : LABELS[prayer].ar}</span>
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                    active ? "border-brand-emerald bg-brand-emerald text-brand-cream" : "border-line-strong"
                  }`}
                >
                  {active ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <span>{t("آخر ٧ أيام", "Last 7 days")}</span>
        <div className="flex items-end gap-1">
          {week.map((day) => {
            const count = ready ? markedCountForDay(state, day) : 0;
            return (
              <span
                key={day}
                title={day}
                className={`h-2 w-5 rounded-full ${count ? "bg-brand-emerald" : "bg-line-strong"}`}
                data-day={day}
                data-count={count}
              />
            );
          })}
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-line-strong bg-paper p-4">
        <p className="text-sm font-semibold text-brand-emeraldDeep">
          {t("نسخة من سجل الصلوات", "A copy of your prayer record")}
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          {t(
            "سجلّك محفوظ على جهازك وحده. احفظ نسخة في ملف قبل إزالة التطبيق أو تغيير الهاتف، ويمكنك استعادتها بعد التثبيت.",
            "Your record is kept on this device only. Save a copy to a file before uninstalling or changing phones, and you can restore it after installing again.",
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={exportMarks}
            disabled={!ready || daysMarked === 0}
          >
            <Download className="me-1 h-4 w-4" aria-hidden="true" />
            {t("احفظ نسخة", "Save a copy")}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload className="me-1 h-4 w-4" aria-hidden="true" />
            {t("استعد من ملف", "Restore from a file")}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={importFromFile}
            aria-label={t("ملف نسخة سجل الصلوات", "Prayer record backup file")}
          />
        </div>
        {backup.status === "exported" ? (
          <p className="mt-2 text-xs text-brand-emerald">
            {t("تم حفظ الملف على جهازك.", "The file was saved to your device.")}
          </p>
        ) : null}
        {backup.status === "imported" ? (
          <p className="mt-2 text-xs text-brand-emerald">
            {t(
              `تم استيراد ${ar(backup.days)} يومًا من سجلّك.`,
              `Restored ${backup.days} days from your record.`,
            )}
          </p>
        ) : null}
        {backup.status === "error" ? <p className="mt-2 text-xs text-ink-muted">{backup.message}</p> : null}
      </div>

      <div className="mt-5 rounded-xl border border-brand-gold/25 bg-brand-gold/5 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-brand-emeraldDeep">
          <BellRing className="h-4 w-4 text-brand-gold" aria-hidden="true" />
          {t("تذكير قبل كل صلاة", "A reminder before each prayer")}
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          {t(
            "نذكّرك عند كل صلاة، بهدوء وبدون تكرار. وقت التنبيه لكل صلاة — في وقتها أو قبلها — بتظبطه من الإعدادات.",
            "One quiet reminder at each prayer, no repeats. Whether it fires on time or earlier is set per prayer in the settings.",
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {reminder.status === "enabled" ? (
            <span className="text-sm font-medium text-brand-emeraldDeep">
              {t(
                "التذكير مفعّل — التوقيت زي ما ظبطته لكل صلاة",
                "Reminder on, at the time you set for each prayer",
              )}
            </span>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={enableReminder}
              disabled={reminder.status === "working"}
            >
              {reminder.status === "working"
                ? t("جاري التفعيل…", "Turning it on…")
                : t("فعّل التذكير", "Turn the reminder on")}
            </Button>
          )}
          <Link href="/settings" className="text-xs text-brand-emerald underline-offset-2 hover:underline">
            {t("إعدادات التنبيه", "Alert settings")}
          </Link>
        </div>
        {reminder.status === "unsupported" ? (
          <p className="mt-2 text-xs text-ink-muted">
            {t(
              "هذا المتصفح لا يدعم الإشعارات. تقدر تتابع مواقيتك من هنا في أي وقت.",
              "This browser does not support notifications. The times are still here whenever you need them.",
            )}
          </p>
        ) : null}
        {reminder.status === "error" ? (
          <p className="mt-2 text-xs text-ink-muted">{reminder.message}</p>
        ) : null}
      </div>
    </Card>
  );
}
