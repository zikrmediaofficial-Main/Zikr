import type { AdminAuditRow } from "@/features/admin/services/platform";
import type { AdminNote } from "@/features/admin/services/notes";

/**
 * بيانات وهمية للفريمات فقط. ليست بيانات إنتاج، ولا تُقرأ من قاعدة البيانات:
 * الغرض أن يُرسم المكوّن الحقيقي بمقاسات حقيقية بدل صورة مركّبة.
 */

const AUDIT_ACTIONS = [
  ["notes.create", "dashboard.view", "admin_note:video"],
  ["content.delete", "content.delete", "content:articles"],
  ["video.switch.stop", "video.manage", "app_settings"],
  ["social.queue.manual_episode_place", "social.publish", "social_publish_queue"],
  ["library.content.create", "library.manage", "content_library"],
  ["content.publish", "content.publish", "articles"],
  ["user.role.update", "users.roles", "profiles"],
  ["settings.update", "settings.manage", "admin_settings"],
] as const;

export function auditFixtureRows(count: number, startIndex = 0): AdminAuditRow[] {
  return Array.from({ length: count }, (_, i) => {
    const n = startIndex + i;
    const [action, permission, resource] = AUDIT_ACTIONS[n % AUDIT_ACTIONS.length];
    const day = Math.max(1, 19 - Math.floor(n / 40));
    const hour = String(23 - (n % 20)).padStart(2, "0");
    const minute = String((n * 7) % 60).padStart(2, "0");
    return {
      id: `preview-${n}`,
      action,
      permission: permission as AdminAuditRow["permission"],
      resource_type: resource,
      resource_id: `id-${1000 + n}`,
      outcome: (n % 23 === 0 ? "denied" : n % 31 === 0 ? "failed" : "success") as AdminAuditRow["outcome"],
      request_id: `req_${(n * 37).toString(16).padStart(6, "0")}`,
      metadata: {},
      created_at: `2026-12-${String(day).padStart(2, "0")}T${hour}:${minute}:00+02:00`,
      actor_user_id: "u-1",
    };
  });
}

export const AUDIT_FIXTURE_TOTAL = 484;

export const NOTE_FIXTURE_ROWS: AdminNote[] = [
  {
    id: "n1",
    entity_type: "video",
    entity_id: "job-114",
    entity_label: "المصحف الشريف — حملة",
    body: "الهوك ضعيف في أول ثانيتين. يحتاج إعادة توليد قبل فتحة 18:00 وإلا تسقط الفتحة.",
    author_user_id: null,
    author_label: "admin-sweep",
    created_at: "2026-12-19T02:40:00+02:00",
    resolved_at: null,
    resolved_label: null,
  },
  {
    id: "n2",
    entity_type: "content",
    entity_id: "article-8f21",
    entity_label: "أذكار الصباح — مقال",
    body: "مكرر مع مقال «أذكار الصباح والمساء». يُدمج ثم يُحذف بـ 301 إلى الأذكار.",
    author_user_id: null,
    author_label: "admin-sweep",
    created_at: "2026-12-19T01:15:00+02:00",
    resolved_at: null,
    resolved_label: null,
  },
  {
    id: "n3",
    entity_type: "post",
    entity_id: "social-376",
    entity_label: "منشور فيسبوك — سورة الكهف",
    body: "الصورة مقاسها 4:5 والمطلوب 9:16. أعد التصدير قبل الحملة.",
    author_user_id: null,
    author_label: "محرر المحتوى",
    created_at: "2026-12-18T21:05:00+02:00",
    resolved_at: null,
    resolved_label: null,
  },
  {
    id: "n4",
    entity_type: "video",
    entity_id: "job-109",
    entity_label: "حلقة ١١ — السيرة",
    body: "الصوت أهدأ من الحلقات السابقة. راجع مستوى التلاوة قبل النشر.",
    author_user_id: null,
    author_label: "admin-sweep",
    created_at: "2026-12-18T18:30:00+02:00",
    resolved_at: null,
    resolved_label: null,
  },
];
