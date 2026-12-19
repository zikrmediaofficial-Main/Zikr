import "server-only";

import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/features/admin/services/admin";
import type { AdminPermission } from "@/features/admin/services/permissions";
import { sanitizeAdminAuditMetadata } from "@/features/admin/services/audit-metadata";

export type AdminAuditOutcome = "success" | "denied" | "failed";

export type AdminAuditEvent = {
  action: string;
  permission?: AdminPermission;
  resourceType?: string;
  resourceId?: string | null;
  outcome?: AdminAuditOutcome;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
};

/** Append one administrative event to the immutable audit stream. */
export async function recordAdminAuditEvent(event: AdminAuditEvent): Promise<void> {
  const profile = await getCurrentProfile();
  if (!profile) throw new Error("Administrative audit requires an authenticated user.");

  const requestId = event.requestId ?? crypto.randomUUID();
  await supabaseServerAdminRequest("/rest/v1/admin_audit_events", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      actor_user_id: profile.id,
      action: event.action,
      permission: event.permission ?? null,
      resource_type: event.resourceType ?? null,
      resource_id: event.resourceId ?? null,
      outcome: event.outcome ?? "success",
      request_id: requestId,
      metadata: sanitizeAdminAuditMetadata(event.metadata),
    }),
  });
}

/**
 * Record a refused administrative action, at the point where the refusal fires.
 *
 * The audit stream used to hold only what succeeded: a guard that returns before its handler
 * leaves no trace, so a probe against a destructive route looked exactly like nothing happening.
 * A record of successes is a history, not an audit - the event you most want is the one where
 * somebody tried.
 *
 * `denied` is the vocabulary the table already carries (`success`, `denied`, `failed`), and it is
 * the panel's own word for it («مرفوض»). The reason string is the sentence the caller would have
 * received, stored as metadata so the record explains itself.
 *
 * This never throws: an audit write that fails must not turn a refusal into a 500, and it must not
 * let the request through.
 */
export async function recordRefusedAdminAction(event: {
  action: string;
  permission?: AdminPermission;
  resourceType?: string;
  resourceId?: string | null;
  reason: string;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await recordAdminAuditEvent({
      action: event.action,
      permission: event.permission,
      resourceType: event.resourceType,
      resourceId: event.resourceId ?? null,
      outcome: "denied",
      requestId: event.requestId ?? null,
      metadata: { ...(event.metadata ?? {}), reason: event.reason },
    });
  } catch (error) {
    console.error("[admin-audit] a refused action could not be recorded:", error);
  }
}
