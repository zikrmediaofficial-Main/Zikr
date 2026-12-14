import { NextResponse } from "next/server";

/**
 * TikTok's webhook receiver.
 *
 * TikTok requires the callback URL to be HTTPS and to answer every delivery with
 * a 200 immediately; anything else is treated as an undelivered event and is
 * retried. The console also refuses to save the app without a callback URL, so
 * this route exists before the publisher uses it: it acknowledges, verifies the
 * signature when the app secret is configured, and records what arrived.
 *
 * Deliveries are signed: the `Tiktok-Signature` header carries `t=<unix>,s=<hex>`,
 * where s is HMAC-SHA256 over `<t>.<raw body>` keyed with the app secret.
 */
import { verifyTikTokSignature } from "@/features/social/services/tiktok-webhook-signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * A plain GET answers the challenge form some consoles probe with, and answers
 * a human checking that the URL exists. It never echoes anything but the
 * challenge value it was handed.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const challenge = url.searchParams.get("challenge") ?? url.searchParams.get("hub.challenge");
  if (challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return NextResponse.json({ ok: true, endpoint: "tiktok-webhook" }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "payload_too_large" }, { status: 413 });
  }

  const secret = process.env.TIKTOK_CLIENT_SECRET?.trim() || null;
  const verification = verifyTikTokSignature({
    header: request.headers.get("tiktok-signature"),
    rawBody,
    secret,
  });

  let event: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(rawBody);
    event = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    event = null;
  }

  // The delivery is recorded either way. A delivery we cannot verify is still
  // acknowledged, because a non-200 makes TikTok retry and, on the console's
  // own check, makes the app unsavable; but it is logged as unverified so a
  // forged event can never be mistaken for a real one.
  console.log("[tiktok-webhook]", JSON.stringify({
    verified: verification.ok,
    reason: verification.reason,
    eventType: typeof event?.event === "string" ? event.event : null,
    publishId: typeof event?.content === "object" && event.content && typeof (event.content as Record<string, unknown>).publish_id === "string"
      ? (event.content as Record<string, unknown>).publish_id
      : null,
    bodyBytes: rawBody.length,
  }));

  return NextResponse.json({ ok: true, verified: verification.ok }, { headers: { "Cache-Control": "no-store" } });
}
