import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { TIKTOK_PUBLISH_SCOPES } from "./tiktok-connection";
import { TIKTOK_LOGIN_SCOPES } from "./tiktok-oauth-credentials";

/**
 * A creator's own TikTok connection.
 *
 * THE RULE OF THIS MODULE: a credential is never read or written without a user
 * id. Not "usually", not "the caller passes one" - every request below carries
 * `user_id=eq.<id>` in its filter, and there is no function here that takes a
 * provider on its own. The table has a unique (user_id, provider) constraint for
 * the same reason: the moment a lookup can answer "which TikTok credential?" with
 * more than one row, the wrong answer posts to the wrong person's account.
 *
 * `scripts/tests/creator-tiktok-credentials.test.ts` fails when a request in this
 * file omits the user id, or selects by provider alone.
 *
 * WHY THIS FILE CARRIES NO `server-only` GUARD. The background publishing worker
 * (`scripts/jobs/social-publishing.ts`) reads this store, because a rotated token
 * has to go back to the row it came from, and that worker is a plain Node process,
 * not a server render. `server-only` throws on import outside a server render, so
 * the guard here would not protect anything - it would take the job that publishes
 * films down with it. The guard that does protect something stays where a client
 * component could reach it: the card that renders the connection
 * (`src/features/profile/components/connected-accounts.tsx`) declares its own.
 * `tiktok-oauth-credentials.ts`, the site store beside this one, sits on the same
 * side of that line for the same reason.
 */
export const CREATOR_PROVIDER = "tiktok";

/** What the creator is asked for: the profile scope, plus publishing. */
export const CREATOR_TIKTOK_SCOPES: readonly string[] = [...TIKTOK_LOGIN_SCOPES, ...TIKTOK_PUBLISH_SCOPES];

export type CreatorTikTokAccount = {
  accountId: string;
  accountName: string | null;
  grantedScopes: string[];
  connectedAt: string | null;
  /** Whether this grant can actually publish, which is a different question from "connected". */
  publishReady: boolean;
  missingScopes: string[];
};

type StoredRow = {
  account_id: string;
  account_name: string | null;
  granted_scopes: string[] | null;
  connected_at: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUserId(userId: string | null | undefined): string {
  const value = (userId ?? "").trim();
  if (!UUID.test(value)) {
    throw new Error("A creator credential requires the authenticated user id; refusing to read or write without one.");
  }
  return value;
}

/** The creator's own connection, or null. Never returns the token. */
export async function getCreatorTikTokAccount(userId: string): Promise<CreatorTikTokAccount | null> {
  const id = requireUserId(userId);
  const rows = await supabaseServerAdminRequest<StoredRow[]>(
    `/rest/v1/creator_publish_accounts?user_id=eq.${id}&provider=eq.${CREATOR_PROVIDER}` +
      "&select=account_id,account_name,granted_scopes,connected_at&limit=1",
    { method: "GET" },
  );
  const row = Array.isArray(rows) ? rows[0] : undefined;
  if (!row) return null;
  const granted = row.granted_scopes ?? [];
  const missing = CREATOR_TIKTOK_SCOPES.filter((scope: string) => !granted.includes(scope));
  return {
    accountId: row.account_id,
    accountName: row.account_name,
    grantedScopes: granted,
    connectedAt: row.connected_at,
    publishReady: missing.length === 0,
    missingScopes: missing,
  };
}

export async function saveCreatorTikTokCredential(
  userId: string,
  credential: { refreshToken: string; accountId: string; accountName: string | null; grantedScopes: string[] },
): Promise<void> {
  const id = requireUserId(userId);
  if (!credential.refreshToken.trim()) throw new Error("TikTok returned no refresh token.");
  if (!credential.accountId.trim()) throw new Error("TikTok returned no open id.");
  const granted = new Set(credential.grantedScopes.map((scope) => scope.trim()));
  const missingLogin = TIKTOK_LOGIN_SCOPES.filter((scope) => !granted.has(scope));
  if (missingLogin.length) {
    throw new Error(
      "TikTok did not grant " + missingLogin.join(", ") + "; without the profile scope the link is not a connection.",
    );
  }
  const now = new Date().toISOString();
  await supabaseServerAdminRequest(
    "/rest/v1/creator_publish_accounts?on_conflict=user_id,provider",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        user_id: id,
        provider: CREATOR_PROVIDER,
        refresh_token: credential.refreshToken,
        granted_scopes: credential.grantedScopes,
        account_id: credential.accountId,
        account_name: credential.accountName,
        connected_at: now,
        updated_at: now,
      }),
    },
  );
}

/** Disconnect: the row goes, and with it the only copy of the token. */
export async function deleteCreatorTikTokAccount(userId: string): Promise<void> {
  const id = requireUserId(userId);
  await supabaseServerAdminRequest(
    `/rest/v1/creator_publish_accounts?user_id=eq.${id}&provider=eq.${CREATOR_PROVIDER}`,
    { method: "DELETE" },
  );
}

/** The refresh token, for the publish path only. Same rule: a user id or nothing. */
export async function readCreatorTikTokRefreshToken(userId: string): Promise<string | null> {
  const id = requireUserId(userId);
  const rows = await supabaseServerAdminRequest<Array<{ refresh_token: string }>>(
    `/rest/v1/creator_publish_accounts?user_id=eq.${id}&provider=eq.${CREATOR_PROVIDER}&select=refresh_token&limit=1`,
    { method: "GET" },
  );
  return Array.isArray(rows) && rows[0] ? rows[0].refresh_token : null;
}
