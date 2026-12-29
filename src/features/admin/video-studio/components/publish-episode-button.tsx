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
 */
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
