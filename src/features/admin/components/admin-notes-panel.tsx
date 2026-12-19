import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { readNotesFor, type NoteEntityType } from "@/features/admin/services/notes";
import { createNoteAction, resolveNoteAction } from "@/app/(admin)/admin/notes-actions";

/**
 * لوحة الملاحظات على عنصر واحد: فيلم أو منشور أو عنصر محتوى.
 *
 * تُقرأ من الخادم، وتُكتب بنموذج يمرّ بـ createNoteAction، فلا حاجة إلى حالة عميل
 * هنا. تعذّر القراءة ليس فراغًا: تقول اللوحة إنها لم تستطع القراءة، ولا تعرض صفرًا.
 */
export async function AdminNotesPanel({
  entityType,
  entityId,
  entityLabel,
  back,
}: {
  entityType: NoteEntityType;
  entityId: string;
  entityLabel?: string | null;
  back?: string;
}) {
  const read = await readNotesFor(entityType, entityId);
  const notes = read.ok ? read.rows : [];
  const fieldId = `note-${entityType}-${entityId}`.replace(/[^a-zA-Z0-9_-]/g, "-");

  return (
    <section className="rounded-3xl border border-brand-gold/20 bg-paper-raised p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-brand-gold">الملاحظات</h2>
        <p className="text-[11px] text-ink-soft">
          {read.ok ? `${notes.length} مفتوحة على هذا العنصر` : "تعذّرت قراءة الملاحظات، وهذا لا يعني أنها فارغة."}
        </p>
      </div>

      <ul className="mt-4 space-y-3">
        {notes.map((note) => (
          <li key={note.id} className="rounded-2xl border border-brand-gold/15 bg-white/60 p-3">
            <p className="text-sm text-ink">{note.body}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-soft">
              <span>
                {note.author_label ?? "مشرف"} · {formatAdminDateTime(note.created_at)}
              </span>
              <form action={resolveNoteAction}>
                <input type="hidden" name="id" value={note.id} />
                {back ? <input type="hidden" name="back" value={back} /> : null}
                <button type="submit" className="rounded-full border border-brand-gold/30 px-3 py-1 text-xs text-brand-gold hover:bg-brand-gold/10">
                  إغلاق الملاحظة
                </button>
              </form>
            </div>
          </li>
        ))}
        {read.ok && notes.length === 0 ? (
          <li className="text-sm text-ink-soft">لا ملاحظات مفتوحة على هذا العنصر.</li>
        ) : null}
      </ul>

      <form action={createNoteAction} className="mt-4 space-y-2">
        <input type="hidden" name="entityType" value={entityType} />
        <input type="hidden" name="entityId" value={entityId} />
        {entityLabel ? <input type="hidden" name="entityLabel" value={entityLabel} /> : null}
        {back ? <input type="hidden" name="back" value={back} /> : null}
        <label htmlFor={fieldId} className="block text-xs text-ink-soft">
          ملاحظة جديدة — أربعة أحرف على الأقل، وتظهر في صفحة الملاحظات حتى تُغلق.
        </label>
        <textarea
          id={fieldId}
          name="body"
          rows={2}
          minLength={4}
          maxLength={2000}
          required
          className="w-full rounded-2xl border border-brand-gold/20 bg-white/70 px-3 py-2 text-sm text-ink"
          placeholder="مثال: يحتاج هوكًا جديدًا قبل فتحة 18:00"
        />
        <button type="submit" className="rounded-full bg-brand-gold px-4 py-1.5 text-xs font-bold text-ink">
          أضف الملاحظة
        </button>
      </form>
    </section>
  );
}
