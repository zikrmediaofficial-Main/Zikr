import { NextResponse, type NextRequest } from "next/server";
import { createMiddlewareClient } from "@/lib/supabase/middleware";
import { copyResponseCookies } from "@/lib/supabase/copy-response-cookies";
import { getCanonicalAuthBaseUrl } from "@/lib/auth-enhanced";
import { PRODUCTION_URL } from "@/lib/site";
import { buildContentSecurityPolicy } from "@/lib/csp";
import { classifyRequest } from "@/lib/request-class";
import { recordRequestClassSample } from "@/lib/request-class-sample";

const PROTECTED_PREFIXES = ["/profile", "/favorites", "/admin", "/wird", "/memorization"];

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
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // A sampled record of what this request was. It is awaited so the write survives the response,
  // and it can never throw: instrumentation must not be able to break a page.
  await recordRequestClassSample({
    pathname,
    search: request.nextUrl.search,
    headers: request.headers,
  }).catch(() => null);

  // Keep every production request on the canonical public origin so browser
  // cookies, OAuth PKCE verifiers, and callbacks share one host.
  const rawRequestHost =
    request.headers.get("host") ??
    request.headers.get("x-forwarded-host") ??
    request.nextUrl.hostname;
  const requestHost = rawRequestHost.split(",")[0].trim().toLowerCase();
  const canonicalHost = new URL(PRODUCTION_URL).hostname.toLowerCase();
  const isProductionDeployment = process.env.VERCEL_ENV === "production";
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
  const { supabase, configured } = createMiddlewareClient(request, response);

  if (!configured || !supabase) {
    return isProtected ? redirectToLogin(request, response) : response;
  }

  // getUser() validates the JWT and refreshes tokens when needed.
  // The refreshed session cookies are written onto `response` by the
  // cookie callbacks inside createMiddlewareClient.
  let user = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
  } catch {
    // Malformed or stale cookies must not turn every request into a 500.
    user = null;
  }

  if (!user && isProtected) {
    return redirectToLogin(request, response);
  }

  if (user && isAuthOnlyPage) {
    return copyResponseCookies(
      response,
      NextResponse.redirect(
        new URL("/profile", getCanonicalAuthBaseUrl(request.nextUrl.origin)),
      ),
    );
  }

  // Return the same `response` so Set-Cookie headers are forwarded
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|\\.well-known/|sitemap\\.xml|robots\\.txt|manifest\\.(?:json|webmanifest)|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|xml|txt|css|js|map|woff2?)$).*)",
  ],
};
