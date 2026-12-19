import "server-only";

import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import { readAdminRows } from "@/features/admin/services/safe-read";

/**
 * الملاحظات: عمل معلّق على عنصر، لا حدث وقع.
 *
 * الفرق بينها وبين سجل التدقيق هو الحالة: حدث التدقيق وقع وانتهى، والملاحظة
 * تبقى مفتوحة حتى يغلقها أحد. ولهذا لا تُكتب في سجل التدقيق كبديل، بل يُسجَّل
 * إنشاء الملاحظة وإغلاقها كحدثين فيه، وتبقى هي نفسها في جدولها.
 */
export const NOTE_ENTITY_TYPES = ["content", "video", "post", "other"] as const;
export type NoteEntityType = (typeof NOTE_ENTITY_TYPES)[number];

export const NOTE_ENTITY_LABELS: Record<NoteEntityType, string> = {
  content: "محتوى",
  video: "فيديو",
  post: "منشور",
  other: "أخرى",
};

export type AdminNote = {
  id: string;
  entity_type: NoteEntityType;
  entity_id: string;
  entity_label: string | null;
  body: string;
  author_user_id: string | null;
  author_label: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_label: string | null;
};

export function isNoteEntityType(value: string): value is NoteEntityType {
  return (NOTE_ENTITY_TYPES as readonly string[]).includes(value);
}

const SELECT =
  "select=id,entity_type,entity_id,entity_label,body,author_user_id,author_label,created_at,resolved_at,resolved_label";

/** كل الملاحظات المفتوحة، الأحدث أولًا، مع سقف صريح. */
export async function readOpenNotes(limit = 200) {
  return readAdminRows<AdminNote>(
    `/rest/v1/admin_notes?${SELECT}&resolved_at=is.null&order=created_at.desc&limit=${limit}`,
  );
}

/** الملاحظات المفتوحة لعنصر واحد. */
export async function readNotesFor(entityType: NoteEntityType, entityId: string, limit = 50) {
  const params = new URLSearchParams({
    select: "id,entity_type,entity_id,entity_label,body,author_user_id,author_label,created_at,resolved_at,resolved_label",
    entity_type: `eq.${entityType}`,
    entity_id: `eq.${entityId}`,
    resolved_at: "is.null",
    order: "created_at.desc",
    limit: String(limit),
  });
  return readAdminRows<AdminNote>(`/rest/v1/admin_notes?${params.toString()}`);
}

/** عدد الملاحظات المفتوحة، أو null حين يتعذّر العدّ (لا صفر مكانه). */
export async function countOpenNotes(): Promise<number | null> {
  try {
    const rows = await supabaseServerAdminRequest<{ id: string }[]>(
      "/rest/v1/admin_notes?select=id&resolved_at=is.null&limit=1000",
      { method: "GET" },
    );
    return rows.length;
  } catch (error) {
    console.error("[admin/notes] count failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function insertNote(input: {
  entityType: NoteEntityType;
  entityId: string;
  entityLabel: string | null;
  body: string;
  authorUserId: string;
  authorLabel: string;
}): Promise<AdminNote> {
  const rows = await supabaseServerAdminRequest<AdminNote[]>("/rest/v1/admin_notes", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      entity_type: input.entityType,
      entity_id: input.entityId,
      entity_label: input.entityLabel,
      body: input.body,
      author_user_id: input.authorUserId,
      author_label: input.authorLabel,
    }),
  });
  const created = rows[0];
  if (!created) throw new Error("لم تُحفظ الملاحظة.");
  return created;
}

export async function closeNote(input: {
  id: string;
  resolvedByUserId: string;
  resolvedLabel: string;
}): Promise<AdminNote> {
  const rows = await supabaseServerAdminRequest<AdminNote[]>(
    `/rest/v1/admin_notes?id=eq.${encodeURIComponent(input.id)}&resolved_at=is.null`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        resolved_at: new Date().toISOString(),
        resolved_by_user_id: input.resolvedByUserId,
        resolved_label: input.resolvedLabel,
      }),
    },
  );
  const closed = rows[0];
  if (!closed) throw new Error("الملاحظة غير موجودة أو أُغلقت بالفعل.");
  return closed;
}
