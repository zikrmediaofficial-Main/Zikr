"use client";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bell, BellOff } from "lucide-react";
import type { RamadanNotificationEntry } from "@/features/ramadan/services/ramadan-notification-plan";
import type { RamadanNotificationOutcome } from "@/features/ramadan/services/ramadan-notifications";
import { toArabicDigits } from "@/features/ramadan/services/day-timings";

interface RamadanNotificationsCardProps {
  isEnglish: boolean;
  enabled: boolean;
  supported: boolean;
  plan: RamadanNotificationEntry[];
  outcome: RamadanNotificationOutcome;
  onToggle: () => void;
  timeZone: string;
}

function formatWhen(entry: RamadanNotificationEntry, isEnglish: boolean, timeZone: string): string {
  return new Intl.DateTimeFormat(isEnglish ? "en-GB" : "ar-EG", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(entry.at);
}

export function RamadanNotificationsCard({
  isEnglish,
  enabled,
  supported,
  plan,
  outcome,
  onToggle,
  timeZone,
}: RamadanNotificationsCardProps) {
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">{isEnglish ? "Reminders" : "التنبيهات"}</h2>
          <p className="text-sm text-ink-soft">
            {isEnglish
              ? "Last suhoor, iftar, the du'a after it, and the last ten nights."
              : "آخر وقت للسحور، والفطار، والدعاء بعده، والعشر الأواخر."}
          </p>
        </div>
        <Button
          size="sm"
          variant={enabled ? "secondary" : "primary"}
          onClick={onToggle}
          disabled={!supported || outcome.status === "scheduling"}
        >
          {enabled ? <BellOff className="me-1 h-4 w-4" aria-hidden="true" /> : <Bell className="me-1 h-4 w-4" aria-hidden="true" />}
          {enabled ? (isEnglish ? "Turn off" : "اقفل التنبيهات") : isEnglish ? "Turn on" : "شغّل التنبيهات"}
        </Button>
      </div>

      {!supported ? (
        <p className="rounded-xl bg-paper-sunk px-3 py-2 text-sm text-ink-soft">
          {isEnglish
            ? "Reminders are scheduled on the phone, so they work in the ZIKR app. This browser cannot schedule them, and nothing here pretends otherwise."
            : "التنبيهات بتتظبط على الموبايل، فهي شغالة جوه تطبيق ذِكر. المتصفح مش بيقدر يجدولها، ومفيش حاجة هنا بتدّعي غير كده."}
        </p>
      ) : outcome.status === "scheduling" ? (
        <p className="rounded-xl bg-paper-sunk px-3 py-2 text-sm text-ink-soft">
          {isEnglish ? "Scheduling the reminders on this device…" : "بنجهّز التنبيهات على الجهاز…"}
        </p>
      ) : outcome.status === "failed" ? (
        <p role="alert" className="rounded-xl border border-line-strong bg-paper-sunk px-3 py-2 text-sm font-semibold text-ink">
          {isEnglish
            ? "No reminder could be set on this device, so nothing will go off. Try again, and keep the app open while it schedules."
            : "مقدرناش نظبّط ولا تنبيه على الجهاز، فمفيش حاجة هتفتّح. جرّب تاني وسيب التطبيق مفتوح وهو بيظبّط."}
        </p>
      ) : outcome.status === "partial" ? (
        <p role="alert" className="rounded-xl border border-line-strong bg-paper-sunk px-3 py-2 text-sm font-semibold text-ink">
          {isEnglish
            ? `${outcome.scheduled} of ${outcome.planned} reminders are set. The rest will not go off.`
            : `اتظبط ${toArabicDigits(outcome.scheduled)} من ${toArabicDigits(outcome.planned)} تنبيه. الباقي مش هيتنبّه.`}
        </p>
      ) : outcome.status === "on" ? (
        <p className="rounded-xl bg-paper-sunk px-3 py-2 text-sm text-ink-soft">
          {isEnglish
            ? `All ${outcome.planned} reminders are set on this device.`
            : `كل التنبيهات اتظبطت (${toArabicDigits(outcome.planned)}).`}
        </p>
      ) : plan.length === 0 ? (
        <p className="rounded-xl bg-paper-sunk px-3 py-2 text-sm text-ink-soft">
          {isEnglish
            ? "Nothing to schedule yet: the section needs today's timings for your governorate first."
            : "مفيش حاجة تتجدول دلوقتي: القسم محتاج مواقيت محافظتك النهارده الأول."}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {plan.map((entry) => (
            <li key={entry.id} className="flex items-baseline justify-between gap-3 rounded-lg border border-line bg-paper-raised px-3 py-2">
              <span className="text-sm font-semibold text-ink">{entry.titleAr}</span>
              <span className="shrink-0 text-xs text-ink-faint">{formatWhen(entry, isEnglish, timeZone)}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs leading-6 text-ink-faint">
        {isEnglish
          ? "The reminders are built from your governorate's own times and rebuilt whenever the section opens, so a moved iftar moves the reminder with it. Tomorrow's imsak and iftar are scheduled today, so an offline phone still gets them."
          : "التنبيهات بتتبني من مواقيت محافظتك وبتتجدول من جديد كل مرة تفتح القسم، فلو الفطار اتحرك بيتحرك معاه. وإمساك وفطار بكرة بيتظبطوا النهارده، فالتليفون لو مقطوع عن النت بكرة لسه هيوصله."}
      </p>
    </Card>
  );
}
