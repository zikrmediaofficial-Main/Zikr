'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * نافذة واحدة لكل إجراء لا رجعة فيه.
 *
 * الحذف في هذه اللوحة كان على ثلاث حالات: حذف بلا تأكيد أصلًا (المحتوى والمكتبة)، وتأكيد
 * في نافذة المتصفح الأصلية (`window.confirm` في أحد عشر موضعًا)، وتأكيد داخل الصفحة في
 * موضع واحد. الثلاثة ليست درجات أمان، بل ثلاث طرق مختلفة للسؤال عن الشيء نفسه.
 *
 * هذا المكوّن يسأل مرة واحدة، بنفس الطريقة، وبالشروط الخمسة التي تجعل السؤال مفيدًا:
 * 1. يسمّي الشيء وعدده، لا «هل أنت متأكد؟».
 * 2. يقول ما يسقط وما يبقى بعده.
 * 3. يطلب سببًا يُسجَّل في سجل التدقيق.
 * 4. يطلب كتابة الفعل بيد المستخدم حين يكون الشيء حيًّا أو العدد أكثر من واحد.
 * 5. زر الإلغاء هو الافتراضي، وزر التنفيذ لا يكون ذهبيًا ولا هدفًا لمفتاح Enter.
 *
 * ما لا يفعله: لا يمنع الطلب من الخادم. الحارس الحقيقي في الإجراء نفسه، وهذا المكوّن
 * يرسل الكلمة المكتوبة مع النموذج ليتحقق منها هناك.
 */
export function AdminDestructiveAction({
  action,
  fields,
  label,
  title,
  objectLabel,
  consequences,
  verb = 'حذف',
  requireTypedVerb = true,
  buttonClassName = 'rounded-lg border border-red-500/20 px-2 py-1 text-xs text-red-300',
  disabled = false,
  disabledReason,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  /** What the row button says. */
  label: string;
  /** The dialog's heading, e.g. «حذف مادة نهائيًا». */
  title: string;
  /** The object being destroyed, by name, as the user would recognise it. */
  objectLabel: string;
  /** What happens after it, and what survives. One sentence per line. */
  consequences: readonly string[];
  verb?: string;
  requireTypedVerb?: boolean;
  buttonClassName?: string;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  useEffect(() => {
    if (!open) {
      setReason('');
      setTyped('');
    }
  }, [open]);

  const reasonOk = reason.trim().length >= 4;
  const typedOk = !requireTypedVerb || typed.trim() === verb;
  const canSubmit = reasonOk && typedOk;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-destructive-action
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        className={`${buttonClassName} disabled:cursor-not-allowed disabled:opacity-40`}
      >
        {label}
      </button>
      {open ? (
        <dialog
          ref={dialog}
          onClose={() => setOpen(false)}
          className="m-auto w-[min(32rem,94vw)] rounded-2xl border border-red-500/30 bg-[#fffdf8] p-5 text-right text-[#221f1a] shadow-2xl backdrop:bg-black/65"
          dir="rtl"
          aria-labelledby="destructive-title"
        >
          <form action={action} onSubmit={(event) => { if (!canSubmit) event.preventDefault(); }}>
            {Object.entries(fields).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <input type="hidden" name="confirmed" value={typed.trim()} />

            <h2 id="destructive-title" className="text-lg font-bold text-[#7f1d1d]">{title}</h2>
            <p className="mt-2 rounded-xl border border-[#7f1d1d]/15 bg-[#7f1d1d]/5 px-3 py-2 text-sm font-semibold text-[#221f1a]">{objectLabel}</p>

            <ul className="mt-3 space-y-1.5 text-xs leading-6 text-[#4b3f2f]">
              {consequences.map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#7f1d1d]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            <label className="mt-4 block text-xs font-semibold text-[#4b3f2f]">
              السبب (يُسجَّل في سجل التدقيق)
              <input
                name="reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="مثال: مادة اختبار — إزالة بعد الفحص"
                autoComplete="off"
                className="mt-1 w-full rounded-xl border border-[#7f1d1d]/25 bg-white px-3 py-2 text-sm text-[#221f1a] outline-none focus:border-[#7f1d1d]/60"
              />
            </label>

            {requireTypedVerb ? (
              <label className="mt-3 block text-xs font-semibold text-[#4b3f2f]">
                للمتابعة اكتب <b className="text-[#7f1d1d]">{verb}</b>
                <input
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  autoComplete="off"
                  className="mt-1 w-full rounded-xl border border-[#7f1d1d]/25 bg-white px-3 py-2 text-sm text-[#221f1a] outline-none focus:border-[#7f1d1d]/60"
                />
              </label>
            ) : null}

            <div className="mt-5 flex items-center justify-between gap-2">
              <p className="text-[10px] leading-5 text-[#7a6a55]">
                {canSubmit ? "سيُنفَّذ الآن ويُسجَّل بمن ومتى ولماذا." : "الزر معطّل حتى يتحقق الشرط أعلاه."}
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setOpen(false)} autoFocus className="rounded-xl border border-[#7f1d1d]/20 px-3 py-2 text-xs font-semibold text-[#4b3f2f] hover:bg-black/5">
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="rounded-xl bg-[#7f1d1d] px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {title}
                </button>
              </div>
            </div>
          </form>
        </dialog>
      ) : null}
    </>
  );
}
