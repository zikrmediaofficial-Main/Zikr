import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/**
 * TikTok's credential lives beside the YouTube one, in the same table the
 * publisher already reads, keyed by provider. No new table, no new secret store:
 * one place holds "who this project can publish as" for every platform.
 */
export const TIKTOK_PROVIDER = "tiktok";
/**
 * What the connect flow asks TikTok for: the identity behind the link.
 *
 * It used to ask for video.publish in the same breath, before any TikTok
 * publisher existed to use it. A review looks at what the app asks for against
 * what the demo shows, so the request is now exactly what the product does:
 * Login Kit and the profile. video.publish comes back with the publisher, and a
 * reconnect then asks for it.
 */
export const TIKTOK_LOGIN_SCOPES = ["user.info.basic"] as const;
/** What a publish needs on top of the login scope. Not requested until one exists. */
export const TIKTOK_PUBLISH_SCOPES = ["video.publish"] as const;
export const TIKTOK_REQUIRED_SCOPES = TIKTOK_LOGIN_SCOPES;

/**
 * The scopes the connect route asks TikTok for. Login only by default. video.publish is added
 * only when TIKTOK_REQUEST_PUBLISH_SCOPE is the literal string "true" on the Worker, which is set
 * once TikTok has approved the scope for the app: asking for a scope the app does not hold makes
 * TikTok refuse the whole consent, which would also break the login-only connection that works.
 */
export function tiktokConnectScopes(env: Readonly<Record<string, string | undefined>>): readonly string[] {
  return env.TIKTOK_REQUEST_PUBLISH_SCOPE === "true"
    ? [...TIKTOK_LOGIN_SCOPES, ...TIKTOK_PUBLISH_SCOPES]
    : TIKTOK_LOGIN_SCOPES;
}
export const TIKTOK_PUBLISH_REQUIRED_SCOPES = ["user.info.basic", "video.publish"] as const;

export type TikTokCredential = {
  refreshToken: string;
  openId: string;
  displayName: string | null;
  grantedScopes: string[];
  connectedAt: string | null;
  /** The admin who authorised the connection; a rotated token is saved under them. */
  connectedBy: string;
};

type StoredRow = {
  refresh_token?: string | null;
  channel_id?: string | null;
  channel_name?: string | null;
  granted_scopes?: string[] | null;
  connected_at?: string | null;
  connected_by?: string | null;
};

export function hasTikTokPublishScopes(scopes: readonly string[]): boolean {
  const granted = new Set(scopes.map((scope) => scope.trim()));
  return TIKTOK_PUBLISH_REQUIRED_SCOPES.every((scope) => granted.has(scope));
}

export function parseTikTokScopeList(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(/[,\s]+/)
    .map((scope) => scope.trim())
    .filter((scope) => scope.length > 0);
}

export async function readTikTokCredential(): Promise<TikTokCredential | null> {
  const rows = await supabaseServerAdminRequest<StoredRow[]>(
    `/rest/v1/youtube_oauth_credentials?provider=eq.${TIKTOK_PROVIDER}&select=refresh_token,channel_id,channel_name,granted_scopes,connected_at,connected_by&limit=1`,
  );
  const row = rows?.[0];
  if (!row || typeof row.refresh_token !== "string" || !row.refresh_token.trim()) return null;
  return {
    refreshToken: row.refresh_token,
    openId: typeof row.channel_id === "string" ? row.channel_id : "",
    displayName: typeof row.channel_name === "string" ? row.channel_name : null,
    grantedScopes: Array.isArray(row.granted_scopes) ? row.granted_scopes : [],
    connectedAt: typeof row.connected_at === "string" ? row.connected_at : null,
    connectedBy: typeof row.connected_by === "string" ? row.connected_by : "",
  };
}

export async function saveTikTokCredential(
  credential: { refreshToken: string; openId: string; displayName: string | null; grantedScopes: string[] },
  connectedBy: string,
): Promise<void> {
  if (!connectedBy.trim()) throw new Error("TikTok credentials require the authenticated admin ID.");
  if (!credential.refreshToken.trim()) throw new Error("TikTok returned no refresh token.");
  if (!credential.openId.trim()) throw new Error("TikTok returned no open id.");
  const granted = new Set(credential.grantedScopes.map((scope) => scope.trim()));
  const missingLogin = TIKTOK_LOGIN_SCOPES.filter((scope) => !granted.has(scope));
  if (missingLogin.length) {
    throw new Error(
      "TikTok did not grant " + missingLogin.join(", ") + "; without the profile scope the link is not a connection.",
    );
  }
  const now = new Date().toISOString();
  await supabaseServerAdminRequest("/rest/v1/youtube_oauth_credentials?on_conflict=provider", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      provider: TIKTOK_PROVIDER,
      refresh_token: credential.refreshToken,
      granted_scopes: credential.grantedScopes,
      channel_id: credential.openId,
      channel_name: credential.displayName,
      connected_by: connectedBy,
      connected_at: now,
      updated_at: now,
    }),
  });
}
