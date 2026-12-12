import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/**
 * TikTok's credential lives beside the YouTube one, in the same table the
 * publisher already reads, keyed by provider. No new table, no new secret store:
 * one place holds "who this project can publish as" for every platform.
 */
export const TIKTOK_PROVIDER = "tiktok";
export const TIKTOK_REQUIRED_SCOPES = ["user.info.basic", "video.publish"] as const;

export type TikTokCredential = {
  refreshToken: string;
  openId: string;
  displayName: string | null;
  grantedScopes: string[];
  connectedAt: string | null;
};

type StoredRow = {
  refresh_token?: string | null;
  channel_id?: string | null;
  channel_name?: string | null;
  granted_scopes?: string[] | null;
  connected_at?: string | null;
};

export function hasTikTokPublishScopes(scopes: readonly string[]): boolean {
  const granted = new Set(scopes.map((scope) => scope.trim()));
  return TIKTOK_REQUIRED_SCOPES.every((scope) => granted.has(scope));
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
    `/rest/v1/youtube_oauth_credentials?provider=eq.${TIKTOK_PROVIDER}&select=refresh_token,channel_id,channel_name,granted_scopes,connected_at&limit=1`,
  );
  const row = rows?.[0];
  if (!row || typeof row.refresh_token !== "string" || !row.refresh_token.trim()) return null;
  return {
    refreshToken: row.refresh_token,
    openId: typeof row.channel_id === "string" ? row.channel_id : "",
    displayName: typeof row.channel_name === "string" ? row.channel_name : null,
    grantedScopes: Array.isArray(row.granted_scopes) ? row.granted_scopes : [],
    connectedAt: typeof row.connected_at === "string" ? row.connected_at : null,
  };
}

export async function saveTikTokCredential(
  credential: { refreshToken: string; openId: string; displayName: string | null; grantedScopes: string[] },
  connectedBy: string,
): Promise<void> {
  if (!connectedBy.trim()) throw new Error("TikTok credentials require the authenticated admin ID.");
  if (!credential.refreshToken.trim()) throw new Error("TikTok returned no refresh token.");
  if (!credential.openId.trim()) throw new Error("TikTok returned no open id.");
  if (!hasTikTokPublishScopes(credential.grantedScopes)) {
    throw new Error("TikTok did not grant user.info.basic and video.publish; the connection is not usable for publishing.");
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
