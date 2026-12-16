import { NextResponse } from "next/server";
import {
  exchangeCodeForTokens,
  fetchTikTokDisplayName,
  tiktokRedirectUri,
  verifyState,
} from "@/features/social/services/tiktok-oauth";
import { parseTikTokScopeList, saveTikTokCredential } from "@/features/social/services/tiktok-oauth-credentials";
import { saveCreatorTikTokCredential } from "@/features/social/services/creator-tiktok-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function page(input: { ok: boolean; title: string; lines: string[]; back?: { href: string; label: string } }): NextResponse {
  const color = input.ok ? "#0a332b" : "#3a1212";
  const accent = input.ok ? "#c7a86b" : "#e9b4b4";
  const body = input.lines.map((line) => `<p>${line}</p>`).join("");
  return new NextResponse(
    `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${input.title}</title></head>` +
      `<body style="margin:0;background:${color};color:#f3efe6;font-family:system-ui,'Noto Sans Arabic',sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center">` +
      `<main style="max-width:34rem;padding:2.5rem;text-align:center">` +
      `<div style="font-size:0.8rem;letter-spacing:0.2em;color:${accent};text-transform:uppercase">ZIKR · TikTok</div>` +
      `<h1 style="margin:0.75rem 0 1rem;font-size:1.6rem;color:${accent}">${input.title}</h1>` +
      `<div style="line-height:2;color:#f3efe6">${body}</div>` +
      `<p style="margin-top:2rem"><a href="${input.back?.href ?? "/admin/social"}" style="color:${accent}">${input.back?.label ?? "العودة إلى لوحة النشر"}</a></p>` +
      `</main></body></html>`,
    { status: input.ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

/**
 * TikTok sends the browser back here with a code. The exchange happens on the
 * server with the app secret; the refresh token is stored where the publisher
 * keeps every platform's credential, so a later publish needs no one present.
 */
export async function GET(request: Request) {
  // This route lives on the public Worker, which is built without the admin
  // trees, so it cannot import an admin guard. What authorises the exchange is
  // the signed state below: only a flow started from the admin connect route
  // (which is guarded) can produce a state this secret signs.
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  if (error) {
    return page({
      ok: false,
      title: "لم يكتمل الربط",
      lines: [`أعاد TikTok الخطأ: ${error}`, url.searchParams.get("error_description") ?? ""],
    });
  }

  const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  if (!clientKey || !clientSecret) {
    return page({ ok: false, title: "TikTok غير مهيأ", lines: ["مفتاح التطبيق أو سره غير مضبوط على العامل."] });
  }

  const state = url.searchParams.get("state");
  if (!verifyState(clientSecret, state)) {
    return page({ ok: false, title: "طلب غير موثوق", lines: ["حالة الطلب لا تطابق ما بدأناه هنا، لذلك لم يُحفظ شيء."] });
  }
  // The admin id rode inside the signed nonce, so this route records the person
  // who started the flow without needing an admin session of its own.
  const nonce = (state ?? "").slice(0, (state ?? "").lastIndexOf("."));
  const stateParts = nonce.split(".");
  // A creator flow signs "creator.<user id>.<nonce>"; an admin flow signs
  // "<admin id>.<nonce>". Which store the credential belongs in is decided here,
  // from the signed state, and never from a query parameter.
  const isCreatorFlow = stateParts[0] === "creator";
  const connectedBy = (isCreatorFlow ? stateParts[1] : stateParts[0]) ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(connectedBy)) {
    return page({
      ok: false,
      title: "لم يُحفظ الربط",
      lines: ["لم يصل معرّف المدير الذي بدأ الربط، لذلك لم يُسجَّل شيء. ابدأ الربط من زر البطاقة في لوحة النشر."],
    });
  }

  const code = url.searchParams.get("code");
  if (!code) {
    return page({ ok: false, title: "لا يوجد رمز", lines: ["لم يصل رمز التفويض من TikTok."] });
  }

  const tokens = await exchangeCodeForTokens({
    clientKey,
    clientSecret,
    code,
    redirectUri: tiktokRedirectUri(url.origin),
  });
  if (!tokens.access_token || !tokens.refresh_token || !tokens.open_id) {
    return page({
      ok: false,
      title: "فشل تبادل الرمز",
      lines: [`${tokens.error ?? "unknown_error"}: ${tokens.error_description ?? ""}`],
    });
  }

  const scopes = parseTikTokScopeList(tokens.scope);
  const displayName = await fetchTikTokDisplayName(tokens.access_token);

  if (isCreatorFlow) {
    try {
      await saveCreatorTikTokCredential(connectedBy, {
        refreshToken: tokens.refresh_token,
        accountId: tokens.open_id,
        accountName: displayName,
        grantedScopes: scopes,
      });
    } catch (saveError) {
      return page({
        ok: false,
        title: "لم يُحفظ الربط",
        lines: [saveError instanceof Error ? saveError.message : "خطأ غير معروف أثناء الحفظ."],
        back: { href: "/profile", label: "العودة إلى الملف الشخصي" },
      });
    }
    return page({
      ok: true,
      title: "تم ربط حسابك على TikTok",
      lines: [
        `الحساب: ${displayName ?? tokens.open_id}`,
        `الصلاحيات الممنوحة: ${scopes.join(", ") || "غير معلنة"}`,
        "الحساب مربوط بحسابك أنت وحده، ولا يراه أو ينشر عليه أحد غيرك.",
      ],
      back: { href: "/profile", label: "العودة إلى الملف الشخصي" },
    });
  }

  try {
    await saveTikTokCredential(
      { refreshToken: tokens.refresh_token, openId: tokens.open_id, displayName, grantedScopes: scopes },
      connectedBy,
    );
  } catch (saveError) {
    return page({
      ok: false,
      title: "لم يُحفظ الربط",
      lines: [saveError instanceof Error ? saveError.message : "خطأ غير معروف أثناء الحفظ."],
    });
  }

  return page({
    ok: true,
    title: "تم ربط حساب TikTok",
    lines: [
      `الحساب: ${displayName ?? tokens.open_id}`,
      `الصلاحيات الممنوحة: ${scopes.join(", ") || "غير معلنة"}`,
      "حُفظ رمز التجديد على الخادم، ولا يحتاج أحد إلى إعادة الربط عند انتهاء رمز الوصول.",
    ],
  });
}
