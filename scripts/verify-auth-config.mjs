#!/usr/bin/env node

import { readFileSync, existsSync } from "node:fs";
import { stripComments } from "./lib/source-code.mjs";

const failures = [];
// Source files are read with comments stripped: every assertion below is that a guard is present in
// the code, and a comment naming the guard is not the guard. `supabase/config.toml` and `.env.example`
// are read raw on purpose - they have no `//` comment, and stripping one would blank the text after a
// URL and hide the very literal being checked.
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const readSource = (file) => (existsSync(file) ? stripComments(readFileSync(file, "utf8")) : "");

const config = read("supabase/config.toml");
const env = read(".env.example");
const enhanced = readSource("src/lib/auth-enhanced.ts");
const callback = readSource("src/app/(ar)/auth/callback/route.ts");
const googleRoute = readSource("src/features/auth/integrations/google-oauth.ts");
const proxy = readSource("src/proxy.ts");
const authActions = readSource("src/features/auth/actions.ts");
const resetPasswordPage = readSource("src/features/auth/components/reset-password-page.tsx");
const pwnedPassword = readSource("src/lib/security/pwned-password.ts");
const button = readSource("src/features/auth/components/google-oauth-button.tsx");
const native = readSource("src/components/layout/native-google-oauth-handler.tsx");

const production = "https://zikrmediaofficial.vercel.app";
const supabaseProvider = "https://zqtssvlvmkzeeyqghqfk.supabase.co/auth/v1/callback";
const nativeCallback = "com.zikr.app://auth/callback";

function requireText(label, source, token) {
  if (!source.includes(token)) failures.push(label + ": missing " + token);
}

const expectedRedirects = [
  nativeCallback,
  "http://localhost:3000/**",
  "http://127.0.0.1:3000/**",
  "http://[::1]:3000/**",
  production + "/auth/callback",
];

const authBlockMatch = config.match(/\[auth\]([\s\S]*?)(?=\n\[|$)/);
const authBlock = authBlockMatch ? authBlockMatch[0] : "";
const siteUrlMatch = authBlock.match(/^site_url\s*=\s*"([^"]+)"/m);
const redirectsMatch = authBlock.match(/additional_redirect_urls\s*=\s*\[([\s\S]*?)\n\s*\]/m);
const configuredRedirects = redirectsMatch
  ? Array.from(redirectsMatch[1].matchAll(/"([^"]+)"/g), match => match[1])
  : [];

if (siteUrlMatch?.[1] !== production) {
  failures.push("supabase/config.toml: site_url is not the locked canonical production URL");
}
if (JSON.stringify(configuredRedirects) !== JSON.stringify(expectedRedirects)) {
  failures.push(
    "supabase/config.toml: additional_redirect_urls must exactly match the five approved production/native/loopback entries",
  );
}

requireText(".env.example", env, "AUTH_CALLBACK_URL=" + production + "/auth/callback");
requireText("auth-enhanced", enhanced, 'new URL("/auth/callback"');
const trustedOriginStart = enhanced.indexOf("export function getTrustedAuthOrigin(request: Request): string {");
const trustedOriginEnd = enhanced.indexOf("\n}", trustedOriginStart);
const trustedOriginBody = trustedOriginStart >= 0 && trustedOriginEnd > trustedOriginStart
  ? enhanced.slice(trustedOriginStart, trustedOriginEnd)
  : "";
if (!trustedOriginBody.includes("new URL(request.url).origin") || /x-forwarded-(?:host|proto)/.test(trustedOriginBody)) {
  failures.push("auth-enhanced: OAuth error redirects must derive their origin from the trusted request URL, not forwarded headers");
}

requireText("browser Google button", button, "provider: \"google\"");
requireText("browser Google button", button, "redirectTo");
requireText("native Google handler", native, 'url.pathname === "/callback"');
requireText("native Google handler", native, 'url.searchParams.get("native") === "1"');
requireText("browser Google button", button, 'import { sanitizeInternalPath } from "@/lib/safe-redirect";');
requireText("browser Google button", button, "return sanitizeInternalPath(next)");
requireText("native Google handler", native, "getSafeInternalPath(parsed.searchParams.get(\"next\"), window.location.origin)");
requireText("auth-safe-path", read("src/lib/safe-relative-path.ts"), "target.origin !== base.origin");
requireText("callback route", callback, "exchangeCodeForSession");
requireText("callback route", callback, "extractNextPath");
requireText("callback route", callback, "getTrustedAuthOrigin");
requireText("Google route", googleRoute, "getCanonicalAuthBaseUrl");
requireText("Google route", googleRoute, 'new URL("/auth/callback", authOrigin)');
requireText("Google route", googleRoute, 'url.searchParams.set("native", "1")');
// These two checks used to assert on the sentences in the comments beside the code. A comment
// claiming the verifier stays on its callback's origin is not the guard, so each claim is now read
// off the code that makes it true: the preview host keeps its own redirect, and every other
// non-canonical host is sent to the canonical login before a verifier is written.
for (const token of [
  "isV0PreviewHost(window.location.hostname)",
  "currentOrigin !== canonicalOrigin",
  "window.location.assign(canonicalLogin.toString())",
]) {
  if (!button.includes(token)) failures.push("browser Google button: verifier origin guard is missing " + token);
}
requireText("Android Google button", button, 'Capacitor.isPluginAvailable("SocialLogin")');
requireText("Android Google button", button, "startBrowserGoogleOAuth(");
requireText("Android Google button", button, "browserFallbackAvailable");
requireText("Android Google button", button, "NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID");
if (/host\.endsWith\("\.vercel\.app"\)/.test(button)) {
  failures.push("browser Google button: untrusted Vercel preview aliases must not bypass the exact Supabase redirect allowlist");
}
const originGuard = googleRoute.indexOf("request.nextUrl.origin !== canonicalOrigin.origin");
const verifierCreation = googleRoute.indexOf("signInWithOAuth(");
if (originGuard < 0 || verifierCreation < 0 || originGuard > verifierCreation) {
  failures.push("Google route: a non-canonical origin must be redirected before the PKCE verifier is created");
}
if (!googleRoute.includes("NextResponse.redirect(canonicalStart, 307)")) {
  failures.push("Google route: the non-canonical origin must be answered with a redirect to the canonical one");
}
requireText("proxy", proxy, "getCanonicalAuthBaseUrl");

requireText("password update action", authActions, "export async function updatePasswordAction(formData: FormData)");
requireText("password update action", authActions, "await supabase.auth.getUser()");
requireText("password update action", authActions, "await isPwnedPassword(password)");
requireText("password update action", authActions, "supabase.auth.updateUser({ password })");
requireText("password reset page", resetPasswordPage, "updatePasswordAction(formData)");
requireText("HIBP range checker", pwnedPassword, "https://api.pwnedpasswords.com/range/");
requireText("HIBP range checker", pwnedPassword, "body.split(/\\r?\\n/u)");
if (resetPasswordPage.includes("createClient from '@/lib/supabase/client'")) {
  failures.push("password reset page must not bypass server-side password screening");
}


if (config.includes(supabaseProvider)) {
  failures.push("supabase/config.toml: provider callback must not be placed in the application redirect allowlist as AUTH_CALLBACK_URL");
}

if (/google\.(?:oauth2|provider).*vercelmedia/i.test(config)) {
  failures.push("supabase/config.toml: unexpected hard-coded Google provider credential reference");
}

const nativeDirect = native.includes('url.protocol === "com.zikr.app:"') && native.includes('url.hostname === "auth"');
if (!nativeDirect) failures.push("native Google handler: exact com.zikr.app://auth/callback validation is incomplete");

const callbackHost = callback.match(/new URL\('\/auth\/login', origin\)/);
if (!callbackHost) failures.push("callback route: error redirects must stay on trusted auth origin");

if (failures.length) {
  console.error("AUTH_CONFIG_CHECK_FAILED");
  for (const failure of failures) console.error("❌ " + failure);
  process.exit(1);
}

console.log("✅ Google/Supabase Auth configuration check passed");
