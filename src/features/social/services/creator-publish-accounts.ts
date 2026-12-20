import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  deleteCreatorTikTokAccount,
  getCreatorTikTokAccount,
  readCreatorTikTokRefreshToken,
  saveCreatorTikTokCredential,
} from "./creator-tiktok-credentials";
import { TIKTOK_LOGIN_SCOPES, TIKTOK_PUBLISH_SCOPES } from "./tiktok-oauth-credentials";
import {
  FACEBOOK_REQUIRED_PUBLISH_PERMISSIONS,
} from "./facebook-oauth-policy";

/**
 * A creator's own publishing accounts, on the three platforms the site publishes to.
 *
 * The TikTok store came first and keeps its own module, because the contract test
 * beside it reads that file for the user-id rule. This module is the one place
 * that knows there are three providers, what each of them must be granted before
 * it can publish, and how a row is read back for the profile card. TikTok reads
 * and writes are delegated there, so the user-id-or-nothing rule is not copied:
 * it is inherited.
 *
 * THE RULE, unchanged and not negotiable: a credential is never read or written
 * without a user id, and a provider is never selected on its own. The table's
 * unique (user_id, provider) constraint is the same rule in the database.
 *
 * No `server-only` guard, for the reason written at the top of
 * `creator-tiktok-credentials.ts`: the background publishing worker reads and
 * rotates these credentials, and the guard throws outside a server render. The
 * client boundary is declared by the card that renders the rows.
 */
export type CreatorPublishProvider = "youtube" | "facebook" | "tiktok";

/** The order the profile card renders, and the order every other surface should use. */
export const CREATOR_PUBLISH_PROVIDERS: readonly CreatorPublishProvider[] = [
  "youtube",
  "facebook",
  "tiktok",
];

/**
 * YouTube: reading the channel is what makes the link a connection, uploading is
 * what makes it a publishing account. yt-analytics is deliberately not requested
 * here - a creator linking an account to publish is not asking to hand over their
 * analytics, and the admin channel keeps that scope for the site's own numbers.
 */
export const YOUTUBE_CREATOR_LOGIN_SCOPES: readonly string[] = [
  "https://www.googleapis.com/auth/youtube.readonly",
];
export const YOUTUBE_CREATOR_PUBLISH_SCOPES: readonly string[] = [
  "https://www.googleapis.com/auth/youtube.upload",
];
export const YOUTUBE_CREATOR_SCOPES: readonly string[] = [
  ...YOUTUBE_CREATOR_LOGIN_SCOPES,
  ...YOUTUBE_CREATOR_PUBLISH_SCOPES,
];

/**
 * Facebook: pages_show_list is what lets us find the Page at all, the other two
 * are what Meta requires to post to it. The set is imported from the policy
 * module rather than retyped, so the creator flow and the admin flow cannot
 * drift apart on what "may publish" means.
 */
export const FACEBOOK_CREATOR_LOGIN_SCOPES: readonly string[] = ["pages_show_list"];
export const FACEBOOK_CREATOR_PUBLISH_SCOPES: readonly string[] =
  FACEBOOK_REQUIRED_PUBLISH_PERMISSIONS;
export const FACEBOOK_CREATOR_SCOPES: readonly string[] = [
  ...new Set([...FACEBOOK_CREATOR_LOGIN_SCOPES, ...FACEBOOK_CREATOR_PUBLISH_SCOPES]),
];

export const TIKTOK_CREATOR_LOGIN_SCOPES: readonly string[] = [...TIKTOK_LOGIN_SCOPES];
export const TIKTOK_CREATOR_PUBLISH_SCOPES: readonly string[] = [...TIKTOK_PUBLISH_SCOPES];

export type CreatorPublishAccount = {
  provider: CreatorPublishProvider;
  /** TikTok open_id, YouTube channel id, or Facebook Page id. */
  accountId: string;
  accountName: string | null;
  grantedScopes: string[];
  connectedAt: string | null;
  /** Whether this grant can actually publish, which is a different question from "connected". */
  publishReady: boolean;
  missingScopes: string[];
};

type CreatorScopes = { login: readonly string[]; publish: readonly string[]; all: readonly string[] };

const SCOPES: Record<CreatorPublishProvider, CreatorScopes> = {
  youtube: {
    login: YOUTUBE_CREATOR_LOGIN_SCOPES,
    publish: YOUTUBE_CREATOR_PUBLISH_SCOPES,
    all: YOUTUBE_CREATOR_SCOPES,
  },
  facebook: {
    login: FACEBOOK_CREATOR_LOGIN_SCOPES,
    publish: FACEBOOK_CREATOR_PUBLISH_SCOPES,
    all: FACEBOOK_CREATOR_SCOPES,
  },
  tiktok: {
    login: TIKTOK_CREATOR_LOGIN_SCOPES,
    publish: TIKTOK_CREATOR_PUBLISH_SCOPES,
    all: [...TIKTOK_CREATOR_LOGIN_SCOPES, ...TIKTOK_CREATOR_PUBLISH_SCOPES],
  },
};

export function isCreatorPublishProvider(value: unknown): value is CreatorPublishProvider {
  return value === "youtube" || value === "facebook" || value === "tiktok";
}

/** What the connect screen asks for and what readiness is judged against. */
export function creatorScopesFor(provider: CreatorPublishProvider): CreatorScopes {
  return SCOPES[provider];
}

type StoredRow = {
  provider: CreatorPublishProvider;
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

function toAccount(row: StoredRow): CreatorPublishAccount {
  const granted = row.granted_scopes ?? [];
  const missing = SCOPES[row.provider].all.filter((scope) => !granted.includes(scope));
  return {
    provider: row.provider,
    accountId: row.account_id,
    accountName: row.account_name,
    grantedScopes: granted,
    connectedAt: row.connected_at,
    publishReady: missing.length === 0,
    missingScopes: missing,
  };
}

/**
 * Every one of this creator's links, in card order, with null where there is no
 * link. One query for the three rows rather than three round trips: the card is a
 * server component on a page the user opens often.
 */
export async function listCreatorPublishAccounts(
  userId: string,
): Promise<Record<CreatorPublishProvider, CreatorPublishAccount | null>> {
  const id = requireUserId(userId);
  const rows = await supabaseServerAdminRequest<StoredRow[]>(
    `/rest/v1/creator_publish_accounts?user_id=eq.${id}` +
      "&select=provider,account_id,account_name,granted_scopes,connected_at",
    { method: "GET" },
  );
  const found: Partial<Record<CreatorPublishProvider, CreatorPublishAccount>> = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isCreatorPublishProvider(row.provider)) continue;
    found[row.provider] = toAccount(row);
  }
  return {
    youtube: found.youtube ?? null,
    facebook: found.facebook ?? null,
    tiktok: found.tiktok ?? null,
  };
}

/** One creator's link on one platform, or null. Never returns the token. */
export async function getCreatorPublishAccount(
  userId: string,
  provider: CreatorPublishProvider,
): Promise<CreatorPublishAccount | null> {
  const id = requireUserId(userId);
  if (provider === "tiktok") {
    // The TikTok module owns its own read, and its contract test reads that file.
    const account = await getCreatorTikTokAccount(id);
    return account ? { provider: "tiktok", ...account } : null;
  }
  const rows = await supabaseServerAdminRequest<StoredRow[]>(
    `/rest/v1/creator_publish_accounts?user_id=eq.${id}&provider=eq.${provider}` +
      "&select=provider,account_id,account_name,granted_scopes,connected_at&limit=1",
    { method: "GET" },
  );
  const row = Array.isArray(rows) ? rows[0] : undefined;
  return row ? toAccount(row) : null;
}

export type CreatorPublishCredential = {
  /** TikTok refresh token, Google refresh token, or Facebook Page access token. */
  refreshToken: string;
  accountId: string;
  accountName: string | null;
  grantedScopes: string[];
};

/**
 * Store the link. A row without the login scope is not a connection - the name
 * and the account id could not have been read - so it is refused rather than
 * saved as a half-link the card would then have to explain.
 */
export async function saveCreatorPublishCredential(
  userId: string,
  provider: CreatorPublishProvider,
  credential: CreatorPublishCredential,
): Promise<void> {
  const id = requireUserId(userId);
  if (!credential.refreshToken.trim()) throw new Error(`${provider} returned no token to store.`);
  if (!credential.accountId.trim()) throw new Error(`${provider} returned no account id.`);
  const granted = new Set(credential.grantedScopes.map((scope) => scope.trim()));
  const missingLogin = SCOPES[provider].login.filter((scope) => !granted.has(scope));
  if (missingLogin.length) {
    throw new Error(
      `${provider} did not grant ${missingLogin.join(", ")}; without it the link is not a connection.`,
    );
  }
  if (provider === "tiktok") {
    await saveCreatorTikTokCredential(id, credential);
    return;
  }
  const now = new Date().toISOString();
  await supabaseServerAdminRequest(
    "/rest/v1/creator_publish_accounts?on_conflict=user_id,provider",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        user_id: id,
        provider,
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
export async function deleteCreatorPublishAccount(
  userId: string,
  provider: CreatorPublishProvider,
): Promise<void> {
  const id = requireUserId(userId);
  if (provider === "tiktok") {
    await deleteCreatorTikTokAccount(id);
    return;
  }
  await supabaseServerAdminRequest(
    `/rest/v1/creator_publish_accounts?user_id=eq.${id}&provider=eq.${provider}`,
    { method: "DELETE" },
  );
}

/**
 * The token, for a publish path only. Same rule: a user id or nothing. Nothing
 * in this phase posts as a creator; the publishing lane reads this seam next.
 */
export async function readCreatorPublishToken(
  userId: string,
  provider: CreatorPublishProvider,
): Promise<string | null> {
  const id = requireUserId(userId);
  if (provider === "tiktok") return readCreatorTikTokRefreshToken(id);
  const rows = await supabaseServerAdminRequest<Array<{ refresh_token: string }>>(
    `/rest/v1/creator_publish_accounts?user_id=eq.${id}&provider=eq.${provider}&select=refresh_token&limit=1`,
    { method: "GET" },
  );
  return Array.isArray(rows) && rows[0] ? rows[0].refresh_token : null;
}
