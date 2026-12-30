"use client";

import { useState } from "react";

/**
 * The publish-now button on one episode.
 *
 * Two presses, not a maze: the first arms it and the second, which says exactly what will happen,
 * sends the form. The press places the episode on the publish queue - it does not publish - so the
 * confirmation names the slot the schedule will give it rather than asking about an upload that is
 * not going to happen here.
 *
 * A disabled button with no reason beside it is worse than no button, so when the press is not
 * available the panel prints the reason instead of rendering this component.
 *
 * The armed form carries one optional field: the publish time. Empty keeps what the button always
 * did - the schedule's first free slot - and a typed time is placed exactly, or refused by the action
 * when another film already holds it. The field is a `datetime-local`, the smallest input that carries
 * a date and a time, and it is read as Cairo wall clock, which is what every publish time here means.
 */
/**
 * The chosen minute, written out the way the person who typed it reads it.
 *
 * A `datetime-local` shows the browser's own format - 01/02/2027 is 1 February to an Egyptian reader and
 * 2 January to the browser - and the whole point of this form is publishing at one specific minute. The
 * value is a wall clock with no zone, so it is read field by field and rendered in UTC: formatting it in
 * Africa/Cairo would shift it by the server's or browser's offset and name a different minute than the one
 * typed. Arabic-Indic digits and an Arabic day and month, because this is the Arabic admin.
 */
const CAIRO_WALL_CLOCK = new Intl.DateTimeFormat("ar-EG", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "UTC",
});

function describeCairoWallClock(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const asUtc = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)));
  if (Number.isNaN(asUtc.getTime())) return null;
  return CAIRO_WALL_CLOCK.format(asUtc);
}

export default function PublishEpisodeButton({
  action,
  episodeId,
  label,
  slotHint,
}: {
  action: (formData: FormData) => void | Promise<void>;
  episodeId: string;
  label: string;
  slotHint: string;
}) {
  const [armed, setArmed] = useState(false);
  const [chosenTime, setChosenTime] = useState("");
  const chosenLabel = chosenTime ? describeCairoWallClock(chosenTime) : null;

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        className="mt-2 w-full rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-3 py-1.5 text-xs font-semibold text-brand-gold transition hover:bg-brand-gold/20"
      >
        انشر الآن — {label}
      </button>
    );
  }

  return (
    <form action={action} className="mt-2 space-y-1.5">
      <input type="hidden" name="episodeId" value={episodeId} />
      <label className="block space-y-1">
        <span className="block text-[11px] leading-5 text-brand-cream/55">
          ميعاد النشر (اختياري، بتوقيت القاهرة)
        </span>
        <input
          type="datetime-local"
          name="scheduledAt"
          dir="ltr"
          value={chosenTime}
          onChange={(event) => setChosenTime(event.target.value)}
          className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-2 py-1 text-[11px] text-brand-cream [color-scheme:dark]"
        />
      </label>
      {chosenLabel ? (
        <p className="text-[11px] leading-5 font-semibold text-brand-cream/80">سيُنشر: {chosenLabel} بتوقيت القاهرة</p>
      ) : null}
      <p className="text-[11px] leading-5 text-amber-200/90">{slotHint}</p>
      <div className="flex gap-1.5">
        <button
          type="submit"
          className="flex-1 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-400/20"
        >
          أيوه، حطها في طابور النشر
        </button>
        <button
          type="button"
          onClick={() => setArmed(false)}
          className="rounded-xl border border-brand-gold/20 px-3 py-1.5 text-xs text-brand-cream/60 transition hover:bg-brand-gold/10"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}
