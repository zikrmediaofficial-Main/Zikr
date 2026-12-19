import { hasAdminPermission, resolveAdminRoleState } from "@/lib/access/admin-permissions";
import { syncSecretsFromEnvironment } from "@/lib/secrets/secret-sync";
import type { createClient } from "@/lib/supabase/server";
import { withTimeout } from "@/lib/with-timeout";

type SessionClient = Awaited<ReturnType<typeof createClient>>;

const SECRET_SYNC_BUDGET_MS = 8_000;

/**
 * Everything that must happen after any successful authentication, in one place.
 *
 * A session can be finalised in more than one way: the OAuth callback exchanges a
 * code for a session, and the password form calls signInWithPassword from a
 * server action. The login secret sync used to live inside the callback alone, so
 * every password sign-in skipped it silently - and because the OAuth half kept
 * working, nothing on the admin screen ever looked wrong. Both routes call this
 * one function now, so a sign-in method added later cannot skip it, and a test
 * that guards the trigger guards the hook rather than a route.
 *
 * It must never keep the owner out of his own admin: every failure is logged and
 * swallowed, and the run is bounded so a slow database delays a sign-in by
 * seconds at most.
 */
export async function runPostAuthenticationTasks(
  client: SessionClient,
  userId: string
): Promise<void> {
  try {
    await withTimeout(
      runLoginSecretSync(client, userId),
      undefined,
      SECRET_SYNC_BUDGET_MS
    );
  } catch (error) {
    console.error("[auth] post-authentication tasks failed:", error);
  }
}

async function runLoginSecretSync(
  client: SessionClient,
  userId: string
): Promise<void> {
  // The role is resolved from the session client rather than through the admin
  // service, because the public Worker build deletes src/features/admin and this
  // module has to keep building there.
  const { data: profileRole } = await client
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  const { data: assignment } = await client
    .from("admin_role_assignments")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  const resolution = resolveAdminRoleState(
    profileRole?.role ?? null,
    assignment?.role ?? null,
    false
  );
  if (resolution.status !== "resolved") return;
  if (!hasAdminPermission(resolution.role, "settings.manage")) return;

  const sync = await syncSecretsFromEnvironment(userId, "login");
  if (sync.stored.length > 0 || sync.reason) {
    console.info(
      "[auth] secret sync:",
      sync.stored.length,
      "stored,",
      sync.skipped.length,
      "already present,",
      sync.reason ?? "ok"
    );
  }
}
