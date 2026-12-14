import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/**
 * TikTok is the third publishing account, and it keeps its credential in the
 * same table as YouTube, keyed by provider. One store means the admin surfaces
 * can read "not connected" honestly before the OAuth exchange has ever run, and
 * show the real account the moment it does, instead of a placeholder someone
 * has to remember to replace.
 *
 * Only a state, a display name and the granted scopes ever leave this module.
 * The refresh token stays on the server.
 */
export const TIKTOK_PROVIDER = "tiktok";
/**
 * What a connection needs: the profile scope behind the link. Publishing asks
 * for video.publish on top of it, but only once a TikTok publisher exists, so a
 * login-only connection is a complete connection, not a degraded one.
 */
export const TIKTOK_REQUIRED_SCOPES = ["user.info.basic"] as const;
export const TIKTOK_PUBLISH_SCOPES = ["video.publish"] as const;

export type TikTokConnectionState = "connected" | "degraded" | "not_configured" | "unknown";

export type TikTokConnection = {
  state: TikTokConnectionState;
  displayName: string | null;
  openId: string | null;
  connectedAt: string | null;
  /**
   * When the stored credential was last checked against TikTok. Null means it
   * has never been checked since the link: the row is the record of a consent,
   * not a live connection, and the card has to say so rather than let a badge
   * speak for a token nobody has asked TikTok about.
   */
  lastVerifiedAt: string | null;
  grantedScopes: string[];
  missingScopes: string[];
  /**
   * Whether this grant can actually publish, which is a different question from
   * whether the account is linked. A linked account without video.publish can
   * read its own name and nothing else, and the admin screen has to say that
   * rather than show a badge that reads "connected" and stops there.
   */
  publishReady: boolean;
  missingPublishScopes: string[];
  publishMessage: string | null;
  message: string | null;
};

type StoredTikTokRow = {
  refresh_token?: string | null;
  channel_id?: string | null;
  channel_name?: string | null;
  granted_scopes?: string[] | null;
  connected_at?: string | null;
  /**
   * Not in the table yet: no column records a credential check, so the read
   * asks for it only once a migration adds it. Until then the field is absent
   * and the card says the credential has never been checked, which is true.
   */
  last_validated_at?: string | null;
};

function emptyConnection(state: TikTokConnectionState, message: string): TikTokConnection {
  return {
    state,
    displayName: null,
    openId: null,
    connectedAt: null,
    lastVerifiedAt: null,
    grantedScopes: [],
    missingScopes: [...TIKTOK_REQUIRED_SCOPES],
    publishReady: false,
    missingPublishScopes: [...TIKTOK_PUBLISH_SCOPES],
    publishMessage: null,
    message,
  };
}

/**
 * Pure so the same rules are testable without a database: no token means not
 * connected, a token without the profile scope means connected-but-degraded.
 * A missing video.publish no longer degrades the link: publishing is not wired
 * to TikTok yet, so asking for that scope before there is a publisher to use it
 * would put a permission on the app review that nothing demonstrates.
 */
export function evaluateTikTokRow(row: StoredTikTokRow | null | undefined): TikTokConnection {
  const refreshToken = typeof row?.refresh_token === "string" ? row.refresh_token.trim() : "";
  if (!row || !refreshToken) {
    return emptyConnection(
      "not_configured",
      "لا يوجد حساب TikTok مربوط بعد. الربط يبدأ من هذه البطاقة ويعود إليها.",
    );
  }
  const grantedScopes = Array.isArray(row.granted_scopes)
    ? row.granted_scopes.filter((scope): scope is string => typeof scope === "string" && scope.trim().length > 0)
    : [];
  const missingScopes = TIKTOK_REQUIRED_SCOPES.filter((scope) => !grantedScopes.includes(scope));
  // Publishing is a separate grant from linking. Naming the missing publish
  // scope is the point: a count of granted scopes reads as "one permission is
  // enough" when the one it lacks is the only one that could publish.
  const missingPublishScopes = TIKTOK_PUBLISH_SCOPES.filter((scope) => !grantedScopes.includes(scope));
  const publishReady = missingPublishScopes.length === 0;
  const displayName = typeof row.channel_name === "string" && row.channel_name.trim() ? row.channel_name.trim() : null;
  const openId = typeof row.channel_id === "string" && row.channel_id.trim() ? row.channel_id.trim() : null;
  return {
    state: missingScopes.length ? "degraded" : "connected",
    displayName,
    openId,
    connectedAt: typeof row.connected_at === "string" ? row.connected_at : null,
    lastVerifiedAt:
      typeof row.last_validated_at === "string" && row.last_validated_at.trim()
        ? row.last_validated_at
        : null,
    grantedScopes,
    missingScopes,
    publishReady,
    missingPublishScopes,
    publishMessage: publishReady
      ? null
      : "النشر إلى TikTok غير ممنوح: " + missingPublishScopes.join("، ") +
        " مفقود. إعادة الربط والموافقة على نشر الفيديو تمنحه؛ والنشر يبقى متوقفًا حتى يُشغَّل مفتاحه.",
    message: missingScopes.length
      ? "الاتصال محفوظ، لكن الصلاحيات الناقصة (" + missingScopes.join("، ") + ") تمنع قراءة بيانات الحساب. أعد الربط للموافقة عليها."
      : null,
  };
}

export async function readTikTokConnection(): Promise<TikTokConnection> {
  try {
    const rows = await supabaseServerAdminRequest<StoredTikTokRow[]>(
      "/rest/v1/youtube_oauth_credentials?provider=eq." + TIKTOK_PROVIDER +
        "&select=refresh_token,channel_id,channel_name,granted_scopes,connected_at&limit=1",
    );
    return evaluateTikTokRow(rows?.[0] ?? null);
  } catch (error) {
    // A failed read is "unknown", never "connected" and never a silent zero.
    console.warn(
      "[tiktok-connection] credential read failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return emptyConnection(
      "unknown",
      "تعذر قراءة اعتماد TikTok الآن. الحالة غير معروفة، ولم يُفترض أنها متصلة.",
    );
  }
}

/** Removes the stored credential. The queue and its history are untouched. */
export async function clearTikTokConnection(): Promise<void> {
  await supabaseServerAdminRequest(
    "/rest/v1/youtube_oauth_credentials?provider=eq." + TIKTOK_PROVIDER,
    { method: "DELETE", headers: { Prefer: "return=minimal" } },
  );
}
