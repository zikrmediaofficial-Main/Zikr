import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PRODUCTION_URL } from "@/lib/site";
import { requireAdminApi } from "@/features/admin/services/admin";
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { verifySignedOAuthState } from "@/features/social/services/oauth-state";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { saveFacebookPageCredential, saveFacebookPublicProfile } from "@/features/social/services/facebook-credentials";
import { getServerEnv } from "@/lib/env";
import { recordCheck } from "@/features/admin/services/secret-vault";
import {
  findFacebookPageAcrossPages,
  hasFacebookInsightsPermission,
  hasFacebookPagePublishingTask,
  hasFacebookPublishingPermissions,
} from "@/features/social/services/facebook-oauth-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STATE_COOKIE = "zikr-facebook-oauth-state";
// Redirect target comes from the canonical origin helper, which reads
// NEXT_PUBLIC_SITE_URL, so a moved deployment never points at a dead host.
const siteOrigin = () => PRODUCTION_URL;
const FACEBOOK_REDIRECT_URI = siteOrigin() + "/api/admin/social/facebook/callback";
type MetaTokenResponse = {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  error?: { message?: string; type?: string; code?: number };
};

type MetaPermissionResponse = {
  data?: Array<{ permission?: string; status?: string }>;
};

type MetaPagesResponse = {
  data?: Array<{
    id?: string;
    name?: string;
    access_token?: string;
    tasks?: string[];
  }>;
  paging?: { cursors?: { after?: string }; next?: string };
  error?: { code?: number; message?: string };
};

type MetaPageResponse = {
  id?: string;
  name?: string;
  error?: { message?: string; code?: number };
};

/**
 * Meta answers an exchange with a wrong app secret using code 1 and the message
 * "Error validating client secret". Reporting that as a generic oauth_failed
 * sent three separate diagnoses hunting through redirect URIs and permissions
 * when the secret was the whole problem, so it gets its own status.
 */
function exchangeFailureStatus(error: { code?: number; message?: string } | undefined): string {
  const message = typeof error?.message === "string" ? error.message : "";
  if (error?.code === 1 || /client secret/i.test(message)) return "app_secret_invalid";
  if (error?.code === 100) return "oauth_failed";
  return "oauth_failed";
}

function graphBase(version: string) {
  return "https://graph.facebook.com/" + version;
}

function redirectResult(status: string, extraQuery: Record<string, string> = {}) {
  const query = new URLSearchParams({ facebook: status, ...extraQuery });
  const response = NextResponse.redirect(
    new URL("/admin/social?" + query.toString(), siteOrigin()),
  );
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(STATE_COOKIE, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/admin/social/facebook/callback",
    maxAge: 0,
  });
  return response;
}

function redirectToStepUp(nextPath: string) {
  const response = NextResponse.redirect(new URL(nextPath, siteOrigin()));
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(STATE_COOKIE, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/admin/social/facebook/callback",
    maxAge: 0,
  });
  return response;
}

function matchesState(expected: string, actual: string) {
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function graphGet<T>(url: URL, timeoutMs = 20_000): Promise<{ ok: boolean; status: number; data: T }> {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await response.json().catch(() => ({})) as T;
  return { ok: response.ok, status: response.status, data };
}

export async function GET(request: NextRequest) {
  const manageAuth = await requireAdminApi("social.manage");
  if (!manageAuth.ok) {
    return redirectResult(manageAuth.status === 403 ? "permission_missing" : "admin_session_missing");
  }

  const auth = await requireAdminStepUpApi("social.publish", "/admin/social");
  if (!auth.ok) {
    if (auth.error === "step_up_required" && "nextPath" in auth && typeof auth.nextPath === "string") return redirectToStepUp(auth.nextPath);
    return redirectResult("admin_session_missing");
  }
  if (manageAuth.profile.id !== auth.profile.id) return redirectResult("state_mismatch");

  const state = request.nextUrl.searchParams.get("state") ?? "";
  const expectedState = request.cookies.get(STATE_COOKIE)?.value ?? "";
  if (!state || !expectedState || !matchesState(expectedState, state) || !verifySignedOAuthState(state, auth.profile.id, "facebook")) {
    return redirectResult("state_mismatch");
  }

  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError) {
    return redirectResult(providerError === "access_denied" ? "authorization_denied" : "oauth_failed");
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return redirectResult("missing_code");

  const env = getServerEnv();
  const appId = env.FACEBOOK_APP_ID?.trim() ?? "";
  const appSecret = env.FACEBOOK_APP_SECRET?.trim() ?? "";
  if (!appId || !appSecret) return redirectResult("configuration_missing");

  const version = (env.FACEBOOK_GRAPH_API_VERSION || "v26.0").trim();
  const base = graphBase(version);

  try {
    const shortTokenUrl = new URL(base + "/oauth/access_token");
    shortTokenUrl.searchParams.set("client_id", appId);
    shortTokenUrl.searchParams.set("client_secret", appSecret);
    shortTokenUrl.searchParams.set("redirect_uri", FACEBOOK_REDIRECT_URI);
    shortTokenUrl.searchParams.set("code", code);
    const shortTokenResult = await graphGet<MetaTokenResponse>(shortTokenUrl);
    const shortToken = shortTokenResult.data.access_token;
    if (!shortTokenResult.ok || !shortToken) {
      // A code exchange is the only proof that this app id and secret belong together, so its answer
      // is recorded against the stored secret. Before this, the panel showed four configured-looking
      // rows with last_check_ok null: nobody had ever confirmed the pair, and a wrong secret read
      // exactly like a right one until someone pressed connect.
      await recordCheck(
        "FACEBOOK_APP_SECRET",
        false,
        `Meta rejected the code exchange (${exchangeFailureStatus(shortTokenResult.data.error)}): ${shortTokenResult.data.error?.message ?? "no message returned"}`,
      );
      return redirectResult(exchangeFailureStatus(shortTokenResult.data.error));
    }
    await recordCheck(
      "FACEBOOK_APP_SECRET",
      true,
      "Verified by a real code exchange with Meta; the app id and secret belong together.",
    );

    const longTokenUrl = new URL(base + "/oauth/access_token");
    longTokenUrl.searchParams.set("grant_type", "fb_exchange_token");
    longTokenUrl.searchParams.set("client_id", appId);
    longTokenUrl.searchParams.set("client_secret", appSecret);
    longTokenUrl.searchParams.set("fb_exchange_token", shortToken);
    const longTokenResult = await graphGet<MetaTokenResponse>(longTokenUrl);
    const userToken = longTokenResult.data.access_token;
    if (!longTokenResult.ok || !userToken) {
      return redirectResult(exchangeFailureStatus(longTokenResult.data.error));
    }

    const permissionsUrl = new URL(base + "/me/permissions");
    permissionsUrl.searchParams.set("access_token", userToken);
    const permissionsResult = await graphGet<MetaPermissionResponse>(permissionsUrl);
    if (!permissionsResult.ok) return redirectResult("oauth_failed");
    const grantedPermissions = (permissionsResult.data.data ?? [])
      .filter((item) => item.status === "granted" && typeof item.permission === "string")
      .map((item) => item.permission as string);
    if (!hasFacebookPublishingPermissions(grantedPermissions)) {
      return redirectResult("permission_missing");
    }

    const configuredPageId = env.FACEBOOK_PAGE_ID?.trim() ?? "";
    const pageLookup = await findFacebookPageAcrossPages(async (after) => {
      const pagesUrl = new URL(base + "/me/accounts");
      pagesUrl.searchParams.set("fields", "id,name,access_token,tasks");
      pagesUrl.searchParams.set("limit", "100");
      pagesUrl.searchParams.set("access_token", userToken);
      if (after) pagesUrl.searchParams.set("after", after);
      const pagesResult = await graphGet<MetaPagesResponse>(pagesUrl, 8_000);
      if (!pagesResult.ok || pagesResult.data.error) {
        return {
          data: [],
          error: {
            status: pagesResult.status,
            code: pagesResult.data.error?.code ?? null,
          },
        };
      }
      return {
        data: Array.isArray(pagesResult.data.data) ? pagesResult.data.data : [],
        paging: pagesResult.data.paging,
      };
    }, configuredPageId, 3);

    if (pageLookup.error) {
      const code = String(pageLookup.error.code ?? "");
      if (code === "190" || pageLookup.error.status === 401) return redirectResult("reauthorization_required");
      if (code === "10" || code === "200" || pageLookup.error.status === 403) return redirectResult("permission_missing");
      return redirectResult("oauth_failed");
    }
    if (!pageLookup.page) {
      if (!pageLookup.complete) return redirectResult("page_lookup_incomplete");
      if (!configuredPageId && pageLookup.multiplePages) {
        return redirectResult("page_selection_required");
      }
      // Say what the lookup actually saw. "This account manages no Pages" and "this account manages
      // three Pages, none of them the one in your settings" are different problems, and until now both
      // answered page_not_found - so the person reading it could not tell whether to change accounts or
      // change the configured id. Ids and names only: never a token, never a permission list.
      const seen = pageLookup.seen ?? [];
      const summary = seen.slice(0, 10).map((entry) => `${entry.id}~${(entry.name ?? "").slice(0, 40)}`).join("|");
      console.warn(
        `[facebook-connect] page_not_found: configured=${configuredPageId || "(unset)"} pages_visible=${seen.length} [${summary || "none"}]`,
      );
      if (!seen.length) return redirectResult("no_pages_visible");
      return redirectResult("page_not_found", { pages: String(seen.length), page_list: summary });
    }
    const selectedPage = pageLookup.page;
    if (!selectedPage.id || !selectedPage.access_token) return redirectResult("page_validation_failed");
    if (!hasFacebookPagePublishingTask(selectedPage.tasks)) {
      return redirectResult("permission_missing");
    }

    const pageUrl = new URL(base + "/" + encodeURIComponent(selectedPage.id));
    pageUrl.searchParams.set("fields", "id,name");
    pageUrl.searchParams.set("access_token", selectedPage.access_token);
    const pageResult = await graphGet<MetaPageResponse>(pageUrl);
    if (!pageResult.ok || pageResult.data.id !== selectedPage.id) {
      return redirectResult("page_validation_failed");
    }

    await saveFacebookPageCredential({
      pageId: selectedPage.id,
      pageName: pageResult.data.name || selectedPage.name || "Facebook Page",
      accessToken: selectedPage.access_token,
      expiresAt: null,
      grantedPermissions,
    });
    try {
      await saveFacebookPublicProfile({
        pageId: selectedPage.id,
        pageName: pageResult.data.name || selectedPage.name || "Facebook Page",
      });
    } catch {
      // The publishing credential is already stored; a public profile cache can be refreshed later.
    }

    try {
      await recordAdminAuditEvent({
        action: "social.facebook.oauth.connect",
        permission: "social.manage",
        resourceType: "facebook_page",
        resourceId: selectedPage.id,
        metadata: {
          pageName: pageResult.data.name || selectedPage.name || "Facebook Page",
          grantedPermissions,
          tokenType: "page",
          queueRecoveryRequiresExplicitPublishStepUp: true,
          stepUpPermission: "social.publish",
        },
      });
    } catch {
      // A valid Page credential remains stored if the optional audit event fails.
    }

    return redirectResult("connected", hasFacebookInsightsPermission(grantedPermissions) ? {} : { insights: "missing" });
  } catch {
    // Never log authorization codes, user/Page tokens, or provider response bodies.
    return redirectResult("oauth_failed");
  }
}
