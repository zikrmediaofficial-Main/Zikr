import { NextResponse, type NextRequest } from "next/server";
import { createMiddlewareClient } from "@/lib/supabase/middleware";
import { copyResponseCookies } from "@/lib/supabase/copy-response-cookies";
import { carriesSupabaseSession, withRefreshedCookies } from "@/lib/supabase/forward-refreshed-cookies";
import { getCanonicalAuthBaseUrl } from "@/lib/auth-enhanced";
import { signedInLandingPath } from "@/lib/auth/signed-in-landing";
import {
  SESSION_RETRY_COOKIE,
  SESSION_RETRY_MAX_AGE_SECONDS,
  decideAfterRetry,
  decideSessionRecovery,
} from "@/lib/auth/session-recovery";
import { sanitizeInternalPath } from "@/lib/safe-redirect";
import { PRODUCTION_URL } from "@/lib/site";
import { buildContentSecurityPolicy } from "@/lib/csp";
import { classifyRequest } from "@/lib/request-class";
import { stampTiming } from "@/lib/observability/route-timing";
import { getPublicEnv } from "@/lib/env";
import { deploymentEnvironment } from "@/lib/deployment-environment";

const PROTECTED_PREFIXES = ["/profile", "/favorites", "/admin", "/wird", "/wird/memorization"];

const AUTH_ONLY_PATHS = ["/auth/login", "/auth/register"];
const AUTH_CALLBACK_PREFIX = "/auth/callback";

function matchesPrefix(pathname: string, prefixes: readonly string[]) {
  return prefixes.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function redirectToLogin(request: NextRequest, response: NextResponse) {
  const loginUrl = new URL(
    "/auth/login",
    getCanonicalAuthBaseUrl(request.nextUrl.origin),
  );
  loginUrl.searchParams.set(
    "next",
    `${request.nextUrl.pathname}${request.nextUrl.search}`
  );
  return copyResponseCookies(response, NextResponse.redirect(loginUrl));
}

function withCsp(headers: Headers) {
  const csp = buildContentSecurityPolicy();
  headers.set("content-security-policy", csp);
  return csp;
}

function nextWithPathHeader(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-zikr-pathname", request.nextUrl.pathname);
  const csp = withCsp(headers);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("x-zikr-request-class", classifyRequest({ pathname: request.nextUrl.pathname, search: request.nextUrl.search, headers: request.headers }));
  // Pagination that used to live in the query string: /hadith/<book>?page=N.
  //
  // Page one of a collection became a prerendered route on 2026-12-31, and a page that reads a query
  // string cannot be prerendered, so later pages moved to /hadith/<book>/page/<n>. Old links,
  // bookmarks and crawler URLs still carry ?page=N, and ignoring the parameter would serve page one
  // under a page-N address - a wrong page rather than a redirect. This is the one place the old
  // address can be answered without rendering anything: a redirect costs no page render.
  const legacyPage = request.nextUrl.searchParams.get("page");
  if (legacyPage !== null) {
    const bookPath = /^\/(?:en\/)?hadith\/([^/]+)\/?$/.exec(pathname);
    const pageNumber = /^[1-9][0-9]*$/.test(legacyPage) ? Number(legacyPage) : null;
    if (bookPath && pageNumber !== null && pageNumber > 1) {
      const target = request.nextUrl.clone();
      target.pathname = `${pathname.replace(/\/$/, "")}/page/${pageNumber}`;
      target.searchParams.delete("page");
      // The redirect carries the response's cookies like every other one here: a bare redirect is
      // reserved for the canonical-host rewrite, which runs before the response exists at all.
      return copyResponseCookies(response, NextResponse.redirect(target, 308));
    }
  }

  return response;
}

export async function proxy(request: NextRequest) {
  const startedAt = performance.now();
  const marks: Array<[string, number]> = [];
  const { pathname } = request.nextUrl;

  // Keep every production request on the canonical public origin so browser
  // cookies, OAuth PKCE verifiers, and callbacks share one host.
  const rawRequestHost =
    request.headers.get("host") ??
    request.headers.get("x-forwarded-host") ??
    request.nextUrl.hostname;
  const requestHost = rawRequestHost.split(",")[0].trim().toLowerCase();
  const canonicalHost = new URL(PRODUCTION_URL).hostname.toLowerCase();
  const isProductionDeployment = deploymentEnvironment() === "production";
  if (
    isProductionDeployment &&
    requestHost !== canonicalHost
  ) {
    const canonicalUrl = new URL(request.url);
    canonicalUrl.protocol = "https:";
    canonicalUrl.host = canonicalHost;
    return NextResponse.redirect(canonicalUrl, 308);
  }

  // Let the OAuth callback through without session checks
  if (
    pathname === AUTH_CALLBACK_PREFIX ||
    pathname.startsWith(`${AUTH_CALLBACK_PREFIX}/`)
  ) {
    return nextWithPathHeader(request);
  }

  const isProtected = matchesPrefix(pathname, PROTECTED_PREFIXES);
  const isAuthOnlyPage = matchesPrefix(pathname, AUTH_ONLY_PATHS);

  // Build the mutable response ONCE — pass it to createMiddlewareClient so
  // any Set-Cookie headers Supabase writes are preserved on this response.
  const headers = new Headers(request.headers);
  headers.set("x-zikr-pathname", pathname);
  const csp = withCsp(headers);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  // What this request cost: a page view, a prefetch the reader never asked for, an API call or an
  // asset. Free-plan analytics cannot separate them, so the class travels with the response and
  // whoever counts requests reads it from here rather than guessing.
  response.headers.set("x-zikr-request-class", classifyRequest({ pathname: request.nextUrl.pathname, search: request.nextUrl.search, headers: request.headers }));
  // Pagination that used to live in the query string: /hadith/<book>?page=N.
  //
  // Page one of a collection became a prerendered route on 2026-12-31, and a page that reads a query
  // string cannot be prerendered, so later pages moved to /hadith/<book>/page/<n>. Old links,
  // bookmarks and crawler URLs still carry ?page=N, and ignoring the parameter would serve page one
  // under a page-N address - a wrong page rather than a redirect. This is the one place the old
  // address can be answered without rendering anything: a redirect costs no page render.
  const legacyPage = request.nextUrl.searchParams.get("page");
  if (legacyPage !== null) {
    const bookPath = /^\/(?:en\/)?hadith\/([^/]+)\/?$/.exec(pathname);
    const pageNumber = /^[1-9][0-9]*$/.test(legacyPage) ? Number(legacyPage) : null;
    if (bookPath && pageNumber !== null && pageNumber > 1) {
      const target = request.nextUrl.clone();
      target.pathname = `${pathname.replace(/\/$/, "")}/page/${pageNumber}`;
      target.searchParams.delete("page");
      // The redirect carries the response's cookies like every other one here: a bare redirect is
      // reserved for the canonical-host rewrite, which runs before the response exists at all.
      return copyResponseCookies(response, NextResponse.redirect(target, 308));
    }
  }

  // A request with no Supabase session cookie cannot belong to a signed-in user, so the
  // session read - and the client built before it - is pure cost there. On /auth/login,
  // which is no-store, that cost lands on the request that has to start a cold isolate.
  // A stale, expired or malformed token still counts as a session and is still read.
  const publicEnv = getPublicEnv();
  const carriesSession = carriesSupabaseSession(request.cookies.getAll(), publicEnv.NEXT_PUBLIC_SUPABASE_URL ?? "");
  if (!carriesSession) {
    const done = stampTiming(response, startedAt, marks, false);
    return isProtected ? redirectToLogin(request, done) : done;
  }

  const clientStart = performance.now();
  const { supabase, configured } = createMiddlewareClient(request, response);
  marks.push(["client", performance.now() - clientStart]);

  if (!configured || !supabase) {
    return isProtected ? redirectToLogin(request, response) : response;
  }

  // getUser() validates the JWT and refreshes tokens when needed.
  // The refreshed session cookies are written onto `response` by the
  // cookie callbacks inside createMiddlewareClient.
  let user = null;
  const sessionStart = performance.now();
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
  } catch {
    // Malformed or stale cookies must not turn every request into a 500.
    user = null;
  }
  marks.push(["session", performance.now() - sessionStart]);

  if (!user && isProtected) {
    // A session cookie that resolves to nobody is a refresh that lost a race, not a
    // visitor. Retry once here, then send the browser back to this same URL so it can
    // present the cookies the winning request rotated in - and only then, with the
    // marker already present, fall back to the login form. Measured 2026-12-29: 7 of
    // 18 admin navigations took 2-6 hops through /auth/login before this.
    const alreadyRetried = request.cookies.get(SESSION_RETRY_COOKIE)?.value === "1";
    const recovery = decideSessionRecovery({ carriedSession: true, hasUser: false, isProtected, alreadyRetried });
    if (recovery === "retry-in-request") {
      try {
        const again = await supabase.auth.getUser();
        user = again.data.user ?? null;
      } catch {
        user = null;
      }
    }
    if (!user) {
      if (decideAfterRetry(alreadyRetried) === "login") {
        const login = redirectToLogin(request, response);
        login.cookies.delete(SESSION_RETRY_COOKIE);
        return login;
      }
      // Same URL, sanitised, never a value taken from a header. The marker is scoped to
      // the path that failed and expires in seconds, so a dead session cannot ride it.
      const target = sanitizeInternalPath(`${request.nextUrl.pathname}${request.nextUrl.search}`);
      const retry = copyResponseCookies(
        response,
        NextResponse.redirect(new URL(target, getCanonicalAuthBaseUrl(request.nextUrl.origin))),
      );
      retry.cookies.set(SESSION_RETRY_COOKIE, "1", {
        path: request.nextUrl.pathname,
        maxAge: SESSION_RETRY_MAX_AGE_SECONDS,
        httpOnly: true,
        sameSite: "lax",
        secure: true,
      });
      return retry;
    }
  }

  if (user && isAuthOnlyPage) {
    // Keep the request the visitor already had. This branch used to answer /profile
    // unconditionally, so an admin who was bounced to /auth/login?next=/admin/video by a
    // refresh that lost its race landed on their own profile instead of the page they
    // clicked - half of admin navigations on 2026-12-29.
    return copyResponseCookies(
      response,
      NextResponse.redirect(
        new URL(
          signedInLandingPath(request.nextUrl.searchParams.get("next")),
          getCanonicalAuthBaseUrl(request.nextUrl.origin),
        ),
      ),
    );
  }

  // A refreshed session must reach the handler on THIS request. The headers above were
  // snapshotted before the refresh ran, so the handler's own client read the expired token,
  // resolved anonymous, and answered 401 to a signed-in admin. Rebuild the forwarded headers
  // from the cookie store the refresh wrote to, and keep the Set-Cookie headers on the
  // replacement response. One handler run, with the right cookie - not a retry.
  if (user) {
    const forwardedHeaders = withRefreshedCookies(request.headers, request.cookies.getAll());
    forwardedHeaders.set("x-zikr-pathname", pathname);
    const forwardedCsp = withCsp(forwardedHeaders);
    const forwarded = NextResponse.next({ request: { headers: forwardedHeaders } });
    forwarded.headers.set("Content-Security-Policy", forwardedCsp);
    forwarded.headers.set(
      "x-zikr-request-class",
      classifyRequest({ pathname, search: request.nextUrl.search, headers: request.headers }),
    );
    // Stamped in place: stampTiming returns the response it was given, so the
    // replacement this hands back is still the one carrying the refreshed cookies.
    stampTiming(forwarded, startedAt, marks, true);
    return copyResponseCookies(response, forwarded);
  }

  // Return the same `response` so Set-Cookie headers are forwarded
  return stampTiming(response, startedAt, marks, true);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|\\.well-known/|sitemap\\.xml|robots\\.txt|manifest\\.(?:json|webmanifest)|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|xml|txt|css|js|map|woff2?)$).*)",
  ],
};
