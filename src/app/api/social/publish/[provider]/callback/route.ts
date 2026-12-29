// resource-gate: cost requests=5 bytes=3000 one OAuth callback: the Facebook path spends the most (short token, long token, permissions, pages, then one upsert of the caller's own row), the YouTube path three (token, channels, upsert)
// resource-gate: bounded an OAuth callback cannot be crawled, because it needs a provider code and a signed state, so it runs once per link attempt and its extra requests are the account's own page enumeration rather than a per-visitor or per-crawl cost
import { timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/lib/env";
import { PRODUCTION_URL } from "@/lib/site";
import { creatorOAuthStateCookieName, readSignedOAuthState } from "@/features/social/services/oauth-state";
import { OAUTH_REDIRECT_PATHS, OAUTH_REDIRECT_URIS } from "@/features/social/services/oauth-redirect-uris";
import { oauthResultPage } from "@/features/social/services/oauth-result-page";
import {
  findFacebookPageAcrossPages,
  hasFacebookPublishingPermissions,
} from "@/features/social/services/facebook-oauth-policy";
import { findYouTubeChannelAcrossPages } from "@/features/social/services/youtube-oauth-credentials";
import {
  isCreatorPublishProvider,
  saveCreatorPublishCredential,
} from "@/features/social/services/creator-publish-accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ provider: string }> };

const REDIRECT_PATHS = {
  youtube: OAUTH_REDIRECT_PATHS.youtubeCreator,
  facebook: OAUTH_REDIRECT_PATHS.facebookCreator,
} as const;

type CreatorProvider = keyof typeof REDIRECT_PATHS;

function isCreatorProvider(value: string): value is CreatorProvider {
  return value === "youtube" || value === "facebook";
}

function matchesState(expected: string, actual: string) {
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Clear the state cookie on the way out. The cookie is what binds this browser to
 * the flow it started; leaving it behind would let a stale one be replayed.
 */
function withClearedStateCookie(response: Response, provider: CreatorProvider, state: string): Response {
  const cookieName = creatorOAuthStateCookieName(provider, state);
  if (!cookieName) return response;
  const secure = PRODUCTION_URL.startsWith("https://") ? "; Secure" : "";
  response.headers.append(
    "Set-Cookie",
    `${cookieName}=; Path=${REDIRECT_PATHS[provider]}; Max-Age=0; HttpOnly; SameSite=Lax${secure}`,
  );
  return response;
}

type GoogleTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
};

type YouTubeChannel = { id?: string; snippet?: { title?: string } };

type MetaTokenResponse = {
  access_token?: string;
  expires_in?: number;
  error?: { message?: string; type?: string; code?: number };
};

type MetaPermissionResponse = { data?: Array<{ permission?: string; status?: string }> };

type MetaPage = { id?: string; name?: string; access_token?: string };

type MetaPagesResponse = {
  data?: MetaPage[];
  paging?: { cursors?: { after?: string }; next?: string };
  error?: { code?: number; message?: string };
};

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    return {} as T;
  }
}

/**
 * The creator half of a YouTube or Facebook OAuth flow comes back here.
 *
 * Two checks decide whether anything is stored, and neither can be satisfied by
 * the query string alone: the state must match the cookie this browser was given
 * when the flow started, and its signature must verify against the app's signing
 * secret. Only then does the user id inside it name the account to write, which
 * is why this route needs no session of its own.
 *
 * TikTok is not handled here: its app is registered against its own callback
 * path, and a redirect URI TikTok has not been told about is refused outright.
 */
export async function GET(request: Request, context: RouteContext) {
  const { provider } = await context.params;
  if (!isCreatorPublishProvider(provider) || !isCreatorProvider(provider)) {
    return Response.json({ error: "Unknown publishing platform." }, { status: 404 });
  }
  const platformName = provider === "youtube" ? "YouTube" : "Facebook";

  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const cookieName = creatorOAuthStateCookieName(provider, state);
  const cookieState = cookieName ? readCookie(request, cookieName) : "";
  if (!state || !cookieName || !cookieState || !matchesState(cookieState, state)) {
    return withClearedStateCookie(
      oauthResultPage({
        platform: platformName,
        ok: false,
        title: "طلب غير موثوق",
        lines: ["حالة الطلب لا تطابق ما بدأناه هنا، لذلك لم يُحفظ شيء.", "ابدأ الربط من زر البطاقة في صفحتك الشخصية."],
      }),
      provider,
      state,
    );
  }
  const signed = readSignedOAuthState(state, provider);
  if (!signed) {
    return withClearedStateCookie(
      oauthResultPage({
        platform: platformName,
        ok: false,
        title: "طلب غير موثوق",
        lines: ["انتهت صلاحية الطلب أو أن توقيعه غير صحيح، لذلك لم يُحفظ شيء.", "أعد المحاولة من الزر نفسه."],
      }),
      provider,
      state,
    );
  }

  const providerError = url.searchParams.get("error");
  if (providerError) {
    return withClearedStateCookie(
      oauthResultPage({
        platform: platformName,
        ok: false,
        title: "لم يكتمل الربط",
        lines: [
          providerError === "access_denied"
            ? "رفضت المنصة منح الصلاحيات، فلا شيء تغيّر في حسابك."
            : `أعادت المنصة الخطأ: ${providerError}`,
          url.searchParams.get("error_description") ?? "",
        ],
      }),
      provider,
      state,
    );
  }

  const code = url.searchParams.get("code");
  if (!code) {
    return withClearedStateCookie(
      oauthResultPage({
        platform: platformName,
        ok: false,
        title: "لا يوجد رمز",
        lines: [`لم يصل رمز التفويض من ${platformName}.`],
      }),
      provider,
      state,
    );
  }

  const env = getServerEnv();
  try {
    if (provider === "youtube") {
      const clientId = env.YOUTUBE_CLIENT_ID?.trim();
      const clientSecret = env.YOUTUBE_CLIENT_SECRET?.trim();
      if (!clientId || !clientSecret) {
        return withClearedStateCookie(
          oauthResultPage({
            platform: platformName,
            ok: false,
            title: "YouTube غير مهيأ",
            lines: ["YOUTUBE_CLIENT_ID أو YOUTUBE_CLIENT_SECRET غير مضبوط على العامل."],
          }),
      provider,
      state,
    );
      }

      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: OAUTH_REDIRECT_URIS.googleYouTubeCreator,
          grant_type: "authorization_code",
        }).toString(),
        signal: AbortSignal.timeout(20_000),
      });
      const tokens = await readJson<GoogleTokenResponse>(tokenResponse);
      if (!tokenResponse.ok || !tokens.access_token || !tokens.refresh_token) {
        return withClearedStateCookie(
          oauthResultPage({
            platform: platformName,
            ok: false,
            title: "فشل تبادل الرمز",
            lines: [
              tokens.error_description || tokens.error || "لم يُرجع Google رمز تجديد، فلا يمكن النشر لاحقًا بلا حضورك.",
            ],
          }),
      provider,
      state,
    );
      }
      const grantedScopes = (tokens.scope ?? "").split(/\s+/).filter(Boolean);

      const lookup = await findYouTubeChannelAcrossPages<YouTubeChannel>(async (pageToken) => {
        const channelsUrl = new URL("https://www.googleapis.com/youtube/v3/channels");
        channelsUrl.searchParams.set("part", "snippet");
        channelsUrl.searchParams.set("mine", "true");
        channelsUrl.searchParams.set("maxResults", "50");
        if (pageToken) channelsUrl.searchParams.set("pageToken", pageToken);
        const response = await fetch(channelsUrl, {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        });
        const body = await readJson<{
          items?: YouTubeChannel[];
          nextPageToken?: string;
          error?: { code?: number; message?: string };
        }>(response);
        if (!response.ok || body.error) {
          return {
            items: [],
            nextPageToken: null,
            error: { status: response.status, reason: body.error?.message ?? null },
          };
        }
        return { items: body.items ?? [], nextPageToken: body.nextPageToken ?? null };
      });

      if (!lookup.channel?.id) {
        return withClearedStateCookie(
          oauthResultPage({
            platform: platformName,
            ok: false,
            title: "لم نجد قناة واحدة",
            lines: [
              lookup.multipleChannels
                ? "هذا الحساب على Google يدير أكثر من قناة، وربط واحدة منهن بلا اختيار صريح ينشر على القناة الخطأ. لم يُحفظ شيء."
                : "لم نجد قناة YouTube على هذا الحساب. تأكد أنك تختار الحساب الذي تملك به القناة.",
              lookup.error ? `سبب من Google: ${lookup.error.reason ?? lookup.error.status}` : "",
            ],
          }),
      provider,
      state,
    );
      }

      await saveCreatorPublishCredential(signed.profileId, "youtube", {
        refreshToken: tokens.refresh_token,
        accountId: lookup.channel.id,
        accountName: lookup.channel.snippet?.title ?? null,
        grantedScopes,
      });

      return withClearedStateCookie(
        oauthResultPage({
          platform: platformName,
          ok: true,
          title: "تم ربط قناتك على YouTube",
          lines: [
            `القناة: ${lookup.channel.snippet?.title ?? lookup.channel.id}`,
            `الصلاحيات الممنوحة: ${grantedScopes.join(", ") || "غير معلنة"}`,
            "القناة مربوطة بحسابك أنت وحده، ولا يراها أو ينشر عليها أحد غيرك.",
          ],
        }),
      provider,
      state,
    );
    }

    const appId = env.FACEBOOK_APP_ID?.trim();
    const appSecret = env.FACEBOOK_APP_SECRET?.trim();
    if (!appId || !appSecret) {
      return withClearedStateCookie(
        oauthResultPage({
          platform: platformName,
          ok: false,
          title: "Facebook غير مهيأ",
          lines: ["FACEBOOK_APP_ID أو FACEBOOK_APP_SECRET غير مضبوط على العامل."],
        }),
      provider,
      state,
    );
    }
    const base = "https://graph.facebook.com/" + ((env.FACEBOOK_GRAPH_API_VERSION || "v26.0").trim());
    const redirectUri = OAUTH_REDIRECT_URIS.facebookCreator;

    const shortTokenUrl = new URL(base + "/oauth/access_token");
    shortTokenUrl.searchParams.set("client_id", appId);
    shortTokenUrl.searchParams.set("client_secret", appSecret);
    shortTokenUrl.searchParams.set("redirect_uri", redirectUri);
    shortTokenUrl.searchParams.set("code", code);
    const shortTokenResponse = await fetch(shortTokenUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const shortToken = await readJson<MetaTokenResponse>(shortTokenResponse);
    if (!shortTokenResponse.ok || !shortToken.access_token) {
      return withClearedStateCookie(
        oauthResultPage({
          platform: platformName,
          ok: false,
          title: "فشل تبادل الرمز",
          lines: [shortToken.error?.message ?? "رفض Meta رمز التفويض."],
        }),
      provider,
      state,
    );
    }

    const longTokenUrl = new URL(base + "/oauth/access_token");
    longTokenUrl.searchParams.set("grant_type", "fb_exchange_token");
    longTokenUrl.searchParams.set("client_id", appId);
    longTokenUrl.searchParams.set("client_secret", appSecret);
    longTokenUrl.searchParams.set("fb_exchange_token", shortToken.access_token);
    const longTokenResponse = await fetch(longTokenUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const longToken = await readJson<MetaTokenResponse>(longTokenResponse);
    if (!longTokenResponse.ok || !longToken.access_token) {
      return withClearedStateCookie(
        oauthResultPage({
          platform: platformName,
          ok: false,
          title: "فشل تمديد الرمز",
          lines: [longToken.error?.message ?? "لم يُرجع Meta رمزًا طويل الأجل."],
        }),
      provider,
      state,
    );
    }
    const userToken = longToken.access_token;

    const permissionsUrl = new URL(base + "/me/permissions");
    permissionsUrl.searchParams.set("access_token", userToken);
    const permissionsResponse = await fetch(permissionsUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const permissions = await readJson<MetaPermissionResponse>(permissionsResponse);
    if (!permissionsResponse.ok) {
      return withClearedStateCookie(
        oauthResultPage({
          platform: platformName,
          ok: false,
          title: "لم نقرأ الصلاحيات",
          lines: ["رفض Meta قراءة الصلاحيات الممنوحة، فلا شيء حُفظ."],
        }),
      provider,
      state,
    );
    }
    const grantedScopes = (permissions.data ?? [])
      .filter((item) => item.status === "granted" && typeof item.permission === "string")
      .map((item) => item.permission as string);

    const pageLookup = await findFacebookPageAcrossPages<MetaPage>(async (after) => {
      const pagesUrl = new URL(base + "/me/accounts");
      pagesUrl.searchParams.set("access_token", userToken);
      pagesUrl.searchParams.set("fields", "id,name,access_token");
      pagesUrl.searchParams.set("limit", "100");
      if (after) pagesUrl.searchParams.set("after", after);
      const response = await fetch(pagesUrl, {
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      const body = await readJson<MetaPagesResponse>(response);
      if (!response.ok || body.error) {
        return { data: [], error: { status: response.status, code: body.error?.code ?? null } };
      }
      return { data: body.data ?? [], paging: body.paging };
    });

    if (!pageLookup.page?.id) {
      const seen = (pageLookup.seen ?? [])
        .map((page) => page.name ?? page.id)
        .filter(Boolean)
        .slice(0, 10);
      return withClearedStateCookie(
        oauthResultPage({
          platform: platformName,
          ok: false,
          title: "لم نجد صفحة واحدة",
          lines: [
            pageLookup.multiplePages
              ? "هذا الحساب يدير أكثر من صفحة، وربط واحدة منهن بلا اختيار صريح ينشر على الصفحة الخطأ. لم يُحفظ شيء."
              : "لم نجد صفحة تديرها بهذا الحساب.",
            seen.length ? `الصفحات التي رآها الطلب: ${seen.join("، ")}` : "",
            "اختيار الصفحة عند تعددها لم يُبنَ بعد؛ سيُضاف كخطوة اختيار صريحة.",
          ],
        }),
      provider,
      state,
    );
    }

    if (!pageLookup.page.access_token) {
      return withClearedStateCookie(
        oauthResultPage({
          platform: platformName,
          ok: false,
          title: "الصفحة بلا رمز نشر",
          lines: ["أعاد Meta الصفحة بلا رمز وصول، فلا يمكن النشر عليها. لم يُحفظ شيء."],
        }),
      provider,
      state,
    );
    }

    await saveCreatorPublishCredential(signed.profileId, "facebook", {
      refreshToken: pageLookup.page.access_token,
      accountId: pageLookup.page.id,
      accountName: pageLookup.page.name ?? null,
      grantedScopes,
    });

    return withClearedStateCookie(
      oauthResultPage({
        platform: platformName,
        ok: true,
        title: "تم ربط صفحتك على Facebook",
        lines: [
          `الصفحة: ${pageLookup.page.name ?? pageLookup.page.id}`,
          `الصلاحيات الممنوحة: ${grantedScopes.join(", ") || "غير معلنة"}`,
          hasFacebookPublishingPermissions(grantedScopes)
            ? "الصفحة مربوطة بحسابك أنت وحده، ولا يراها أو ينشر عليها أحد غيرك."
            : "الصفحة مربوطة، لكن صلاحية النشر لم تُمنح. أعد الربط ووافق على إدارة المنشورات.",
        ],
      }),
      provider,
      state,
    );
  } catch (error) {
    return withClearedStateCookie(
      oauthResultPage({
        platform: platformName,
        ok: false,
        title: "لم يُحفظ الربط",
        lines: [error instanceof Error ? error.message : "خطأ غير معروف أثناء الربط."],
      }),
      provider,
      state,
    );
  }
}

function readCookie(request: Request, name: string): string {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== name) continue;
    return decodeURIComponent(part.slice(index + 1).trim());
  }
  return "";
}
