import { hasAdminPermission } from "@/features/admin/services/permissions";
import type { AdminRole } from "@/lib/access/admin-permissions";

/**
 * What a person may do in the video area, resolved once on the server.
 *
 * The pages render on `video.read`, and the API routes still ask for `video.manage` or
 * `video.delete` with a step-up factor. That means a reader can open every page and every write
 * button on those pages would refuse. A control that renders and then refuses is worse than no
 * control: it teaches the person that the panel is unreliable rather than that they lack the
 * permission.
 *
 * So the server answers the question once, here, from the same permission check the server actions
 * use, and passes the answer down. The clients do not decide anything about permissions - they only
 * hide or explain what the server has already refused.
 */
export type VideoAreaAccess = {
  /** Can open the area's pages. */
  canView: boolean;
  /** Can change anything in the area: create, approve, edit, publish. */
  canManage: boolean;
  /** Can delete generated media. A narrower power than managing, and separate on purpose. */
  canDelete: boolean;
};

export function videoAreaAccess(role: AdminRole): VideoAreaAccess {
  return {
    canView: hasAdminPermission(role, "video.read"),
    canManage: hasAdminPermission(role, "video.manage"),
    canDelete: hasAdminPermission(role, "video.delete"),
  };
}

/** The one sentence a reader sees where a write control would have been. */
export const READ_ONLY_AR = "للعرض فقط — التعديل يحتاج صلاحية إدارة الفيديو.";
