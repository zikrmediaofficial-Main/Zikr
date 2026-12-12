import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * TikTok signs each webhook delivery with the app secret: the `Tiktok-Signature`
 * header carries `t=<unix seconds>,s=<hex>`, and s is HMAC-SHA256 over
 * `<t>.<raw body>`. The raw body is what gets signed, so it must be hashed
 * before any parsing or re-serialisation.
 */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function parseSignatureHeader(header: string | null): { timestamp: string; signature: string } | null {
  if (!header) return null;
  const parts = new Map<string, string>();
  for (const element of header.split(",")) {
    const index = element.indexOf("=");
    if (index <= 0) continue;
    parts.set(element.slice(0, index).trim(), element.slice(index + 1).trim());
  }
  const timestamp = parts.get("t");
  const signature = parts.get("s");
  if (!timestamp || !signature) return null;
  return { timestamp, signature };
}

export function verifyTikTokSignature(input: {
  header: string | null;
  rawBody: string;
  secret: string | null;
  nowSeconds?: number;
}): { ok: boolean; reason: string } {
  if (!input.secret) return { ok: false, reason: "no_app_secret_configured" };
  const parsed = parseSignatureHeader(input.header);
  if (!parsed) return { ok: false, reason: "signature_header_missing_or_malformed" };
  const timestamp = Number(parsed.timestamp);
  if (!Number.isFinite(timestamp)) return { ok: false, reason: "signature_timestamp_not_a_number" };
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return { ok: false, reason: "signature_timestamp_outside_tolerance" };
  const expected = createHmac("sha256", input.secret)
    .update(`${parsed.timestamp}.${input.rawBody}`)
    .digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const providedBuffer = Buffer.from(parsed.signature.toLowerCase(), "utf8");
  if (expectedBuffer.length !== providedBuffer.length) return { ok: false, reason: "signature_length_mismatch" };
  if (!timingSafeEqual(expectedBuffer, providedBuffer)) return { ok: false, reason: "signature_mismatch" };
  return { ok: true, reason: "verified" };
}

