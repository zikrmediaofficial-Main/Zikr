"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * The one confirmation every delete goes through.
 *
 * Three things were wrong with the old path: it was a `window.confirm` that
 * could not name the platform, the title and the date together; its button said
 * "OK"; and the three different deletes (a platform post, the Cloudinary asset,
 * the local queue record) all read as "delete" while removing different things
 * in different places.
 *
 * The panel is painted on the admin's light paper, not on a dark card: the
 * admin remap turns the cream text tokens into ink, so a dark panel renders the
 * whole dialog invisible. Everything inside uses the same tokens as the rest of
 * the surface and therefore reads.
 *
 * So: the dialog names the post, the platform and the date, offers only the
 * deletes that this row can actually perform, and states for each one exactly
 * what disappears and what stays. An option that cannot run says why instead of
 * offering a button that would fail. There is no "delete all" and no bulk
 * selection here: one post, one decision, and no promise of undo, because a
 * deleted post does not come back with its views.
 */

export type DeleteOptionId = "platform" | "asset" | "local";

export type DeleteOption = {
  id: DeleteOptionId;
  /** The button's words, e.g. "احذف منشور Facebook". */
  actionLabel: string;
  heading: string;
  /** What disappears, in plain words, including where. */
  effect: string;
  /** What stays behind, so nobody discovers it afterwards. */
  remains: string;
  disabled?: boolean;
  /** Shown in place of the option when it cannot run here. */
  disabledReason?: string;
};

export function DeletePostDialog({
  title,
  dateText,
  platformText,
  options,
  busy = false,
  error = "",
  onCancel,
  onConfirm,
}: {
  title: string;
  dateText: string;
  platformText: string;
  options: DeleteOption[];
  busy?: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: (option: DeleteOption) => void;
}) {
  const enabled = options.filter((option) => !option.disabled);
  const [selectedId, setSelectedId] = useState<DeleteOptionId | null>(enabled[0]?.id ?? null);
  const selected = options.find((option) => option.id === selectedId && !option.disabled) ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center sm:p-6"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-post-title"
        aria-describedby="delete-post-body"
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-brand-gold/40 bg-[#f6efe0] p-4 text-right shadow-2xl sm:p-6"
        dir="rtl"
      >
        <h2 id="delete-post-title" className="text-lg font-bold text-brand-gold">
          حذف منشور
        </h2>
        <div id="delete-post-body" className="mt-2 space-y-1 text-sm leading-6 text-brand-cream/70">
          <p className="break-words font-semibold text-brand-cream">{title}</p>
          <p className="text-xs text-brand-cream/55">
            المنصة: <span className="text-brand-cream/80">{platformText}</span> · التاريخ:{" "}
            <span dir="ltr">{dateText}</span>
          </p>
        </div>

        <div className="mt-4 space-y-2" role="radiogroup" aria-label="ما الذي سيُحذف">
          {options.map((option) => {
            const isSelected = option.id === selectedId && !option.disabled;
            return (
              <label
                key={option.id}
                className={`block cursor-pointer rounded-2xl border p-3 transition ${
                  option.disabled
                    ? "cursor-not-allowed border-brand-cream/10 bg-white/50 opacity-70"
                    : isSelected
                      ? "border-red-400/40 bg-red-400/10"
                      : "border-brand-gold/25 bg-white/70 hover:border-brand-gold/40"
                }`}
              >
                <span className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="delete-option"
                    className="mt-1"
                    checked={isSelected}
                    disabled={option.disabled || busy}
                    onChange={() => setSelectedId(option.id)}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-brand-cream">{option.heading}</span>
                    <span className="mt-1 block text-xs leading-5 text-brand-cream/60">{option.effect}</span>
                    <span className="mt-1 block text-[11px] leading-5 text-brand-cream/40">{option.remains}</span>
                    {option.disabled && option.disabledReason ? (
                      <span className="mt-1 block text-[11px] leading-5 text-amber-200/80">{option.disabledReason}</span>
                    ) : null}
                  </span>
                </span>
              </label>
            );
          })}
        </div>

        <p className="mt-3 rounded-xl border border-red-400/20 bg-red-400/5 p-2.5 text-[11px] leading-5 text-red-100/70">
          لا يوجد تراجع: ما يُحذف من منصة لا يعود بإحصاءاته، وما يُحذف من Cloudinary لا يمكن استرجاعه. هذه النافذة تحذف منشورًا واحدًا فقط.
        </p>

        {error ? (
          <p role="alert" className="mt-2 rounded-xl border border-red-400/30 bg-red-400/10 p-2.5 text-xs leading-5 text-red-100/80">
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>
            إلغاء
          </Button>
          <Button
            size="sm"
            disabled={busy || !selected}
            onClick={() => {
              if (selected) onConfirm(selected);
            }}
            className="border border-red-400/40 bg-red-500/20 text-red-100 hover:bg-red-500/30"
          >
            {busy ? "جارٍ التنفيذ..." : selected ? selected.actionLabel : "لا يوجد إجراء متاح"}
          </Button>
        </div>
      </div>
    </div>
  );
}
