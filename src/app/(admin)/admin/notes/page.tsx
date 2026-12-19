import { requireAdminPermission } from "@/features/admin/services/admin";
import { AdminNotesView } from "@/features/admin/components/admin-notes-view";
import {
  countOpenNotes,
  isNoteEntityType,
  readOpenNotes,
  type NoteEntityType,
} from "@/features/admin/services/notes";

export const dynamic = "force-dynamic";

/**
 * الملاحظات: كل ما هو مفتوح على عنصر، في صفحة واحدة.
 *
 * هذه ليست صفحة سجل التدقيق ولا صفحة التذكيرات. التذكيرات تخص المستخدم وتحمل
 * جدوله، وسجل التدقيق يسجّل فعلًا وقع؛ والملاحظة عمل لم يُنجز بعد، لها كاتب
 * ووقت وحالة. صفحة واحدة لأن الملاحظة التي تحتاج ثلاث صفحات لتُقرأ لا تُقرأ.
 */
export default async function AdminNotesPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; error?: string }>;
}) {
  await requireAdminPermission("dashboard.view");
  const { type: typeParam, error } = await searchParams;
  const filter: NoteEntityType | null = typeParam && isNoteEntityType(typeParam) ? typeParam : null;

  const [read, totalOpen] = await Promise.all([readOpenNotes(), countOpenNotes()]);
  const all = read.ok ? read.rows : [];
  const rows = filter ? all.filter((note) => note.entity_type === filter) : all;

  return (
    <AdminNotesView
      rows={rows}
      allRows={all}
      totalOpen={totalOpen}
      readable={read.ok}
      filter={filter}
      error={error}
    />
  );
}
