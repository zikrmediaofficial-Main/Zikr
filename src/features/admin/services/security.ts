import "server-only";

import { redirect } from "next/navigation";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import { requireAdminPermission, requireAdminPermissionApi } from "@/features/admin/services/admin";
import type { AdminPermission } from "@/features/admin/services/permissions";
import { abacAllows, currentEnvironment, parseAbacPolicy } from "@/features/admin/services/abac-policy";
import { resolveDestructiveMfaRequirement } from "@/features/admin/services/security-policy";

/** Whether a step-up is required at all right now. The policy is the only switch. */
export async function destructiveMfaRequired() {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
      "/rest/v1/admin_settings?select=value&key=eq.require_mfa_for_destructive&limit=1",
      { method: "GET" },
    );
    return resolveDestructiveMfaRequirement(rows[0]?.value);
  } catch (error) {
    // Fail closed: if the policy cannot be read, destructive actions must still pass step-up MFA.
    console.error("[admin] could not read require_mfa_for_destructive; requiring step-up:", error);
    return true;
  }
}

function abacAllowed(permission: AdminPermission, role: string): boolean {
  return abacAllows({ permission, role, environment: currentEnvironment() }, parseAbacPolicy(process.env.ADMIN_ABAC_POLICY));
}

/**
 * The permission check for an admin action. The second factor is gone by the owner's instruction
 * (19 December 2026): the panel opens on the password alone and an action is not stopped for a code.
 *
 * What is still here is what makes an action attributable and refused when it should be:
 *   - requireAdminPermission: the role must hold the permission this action needs.
 *   - the ABAC policy: the permission must be allowed in this environment for this role.
 *   - the audit record each action writes, naming who did what and when.
 *   - the confirmation a destructive action asks for, naming the object and its consequences.
 *
 * The name is kept so the call sites read the same and so this stays one function to change, but it
 * no longer asks for a step-up. Anything that used to lean on the step-up for authorisation was
 * leaning on the wrong thing; the permission check below is the authorisation.
 */
export async function requireAdminStepUp(permission: AdminPermission, _nextPath = "/admin") {
  const profile = await requireAdminPermission(permission);
  if (!abacAllowed(permission, profile.role)) redirect("/profile?error=admin_permission_required");
  return profile;
}


export async function requireAdminStepUpApi(permission: AdminPermission, _nextPath = "/admin") {
  const auth = await requireAdminPermissionApi(permission);
  if (!auth.ok) return auth;
  return auth;
}
