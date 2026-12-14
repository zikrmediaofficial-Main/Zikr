'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * نشر مادة من المكتبة: زر واحد يفتح تأكيدًا يحمل المصدر.
 *
 * Why a confirm rather than a select in the row. The source is which scholarly text the item is being
 * published as coming from, the most consequential field in the row, and a select sitting in a table cell
 * gets submitted by the same click that publishes. So the row carries one button, and the choice is made
 * at the moment of publishing, with the sentence that says what is about to happen.
 *
 * The last source used in this session is preselected, because publishing a run of items from the same
 * source is normal. The first publish of a session preselects nothing: a default that nobody looked at is
 * how an item gets attributed to the wrong source and nobody notices, because the publish itself succeeds.
 */
export type PublishSource = { id: string; label: string };

const SESSION_KEY = 'admin:library:lastSourceId';

export function LibraryPublishConfirm({
  itemId,
  title,
  sources,
  action,
  disabled = false,
  disabledReason,
}: {
  itemId: string;
  title: string;
  sources: PublishSource[];
  action: (formData: FormData) => void | Promise<void>;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Read at open time, not at mount: a publish earlier in the same page view should be remembered.
    let remembered = '';
    try {
      remembered = sessionStorage.getItem(SESSION_KEY) ?? '';
    } catch {
      remembered = '';
    }
    setSourceId(sources.some((source) => source.id === remembered) ? remembered : '');
  }, [open, sources]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-publish-confirm
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        className="rounded-lg border border-emerald-500/20 px-2 py-1 text-xs text-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
      >
        نشر
      </button>
      {open && (
        <dialog
          ref={dialog}
          onClose={() => setOpen(false)}
          className="m-auto w-[min(28rem,92vw)] rounded-2xl border border-brand-gold/25 bg-[#fffdf8] p-5 text-right text-[#221f1a] shadow-2xl backdrop:bg-black/60"
          dir="rtl"
        >
          <form
            action={action}
            onSubmit={() => {
              if (!sourceId) return;
              try {
                sessionStorage.setItem(SESSION_KEY, sourceId);
              } catch {
                // A browser with storage blocked still publishes; it just forgets the choice.
              }
            }}
          >
            <input type="hidden" name="_action" value="publish" />
            <input type="hidden" name="id" value={itemId} />
            <h2 className="text-lg font-bold text-brand-gold">نشر المادة</h2>
            <p className="mt-2 text-sm leading-6 text-[#4a463f]">
              سيتم نشر «{title}» على الموقع العام، ونسبته إلى المصدر الذي تختاره هنا. لا يمكن النشر بلا مصدر موثّق.
            </p>
            <label className="mt-4 block text-xs text-[#4a463f]">
              المصدر العلمي
              <select
                name="source_id"
                required
                value={sourceId}
                onChange={(event) => setSourceId(event.target.value)}
                className="mt-1 w-full rounded-xl border border-brand-gold/25 bg-white px-3 py-2 text-sm text-[#221f1a]"
              >
                <option value="">اختر المصدر…</option>
                {sources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.label}
                  </option>
                ))}
              </select>
            </label>
            {sources.length === 0 && (
              <p role="alert" className="mt-2 text-xs leading-6 text-amber-800">
                لا يوجد مصدر موثّق في الكتالوج، فلا يمكن النشر الآن.
              </p>
            )}
            <div className="mt-5 flex items-center justify-start gap-2">
              <button
                type="submit"
                disabled={!sourceId}
                className="rounded-xl border border-emerald-700/30 bg-emerald-700/10 px-4 py-2 text-sm font-semibold text-emerald-900 disabled:cursor-not-allowed disabled:border-[#a8a49a] disabled:bg-[#eceae4] disabled:text-[#6f6c64] disabled:opacity-100"
              >
                نشر الآن
              </button>
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-brand-gold/40 px-4 py-2 text-sm text-[#6b4d12]">
                إلغاء
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
