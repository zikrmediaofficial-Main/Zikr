/**
 * Cloudflare Access: verifying the assertion, and knowing which paths need one.
 *
 * The panel signs in with Supabase Auth today, and Supabase Auth is on the API host that answers
 * 402 from 21 December - including the refresh and the sign-in itself, so a session lasts one access
 * token and cannot be renewed. Access puts the identity in front of a hostname instead and issues a
 * JWT the Worker verifies locally.
 *
 * Two rules this file exists to keep:
 *
 * 1. The JWT is verified, never merely read. `Cf-Access-Authenticated-User-Email` is a header, and a
 *    header is a claim until the token behind it checks out against the team's published keys, the
 *    application's audience tag, and the clock.
 * 2. The check runs on every admin path regardless of host. Access protects the hostname it is
 *    attached to; the Worker is reachable at others, and a request that arrives without a valid
 *    assertion must be refused wherever it came from. A gate that only holds where Access is
 *    configured is decorative.
 */

export type AccessClaims = {
  email: string;
  /** The application's audience tag, from the token. */
  aud: string[];
  exp: number;
  iat?: number;
};

export type AccessVerifyOptions = {
  /** The team domain, e.g. `zikr.cloudflareaccess.com`. */
  teamDomain: string;
  /** The Access application's AUD tag. A token for another application is not this one. */
  audience: string;
  /** Injectable for tests; defaults to `Date.now()`. */
  now?: () => number;
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
};

const CERTS_PATH = "/cdn-cgi/access/certs";

/** Paths that must never be served without a verified assertion. */
export function isAdminPath(pathname: string): boolean {
  const path = pathname.split("?")[0] ?? pathname;
  return path === "/admin" || path.startsWith("/admin/") || path === "/api/admin" || path.startsWith("/api/admin/");
}

/**
 * The one deliberate exception: the deploy runner's health probe, which has no browser session and
 * carries its own shared secret. It answers 404 to anything without that token, so it is not a hole -
 * but it IS an exception, and it is written here so nobody later "fixes" it and breaks the deploy.
 */
export const ACCESS_EXEMPT_PATHS = ["/api/admin/data-health"] as const;

export function accessAppliesTo(pathname: string): boolean {
  if (!isAdminPath(pathname)) return false;
  const path = (pathname.split("?")[0] ?? pathname).replace(/\/$/, "") || "/";
  return !ACCESS_EXEMPT_PATHS.some(exempt => path === exempt);
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  // An explicit ArrayBuffer, not a view over a possibly-shared one: Web Crypto's BufferSource wants
  // ArrayBuffer-backed views, and a SharedArrayBuffer is not one.
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJson(segment: string): Record<string, unknown> | null {
  try {
    return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment))) as Record<string, unknown>;
  } catch {
    return null;
  }
}

type Jwk = JsonWebKey & { kid?: string };

/** The team's signing keys, cached for the isolate's life: they rotate rarely and a fetch per request is a cost with no benefit. */
const certCache = new Map<string, { keys: Jwk[]; fetchedAt: number }>();
const CERT_TTL_MS = 60 * 60 * 1000;

async function teamKeys(options: AccessVerifyOptions): Promise<Jwk[]> {
  const cached = certCache.get(options.teamDomain);
  const now = (options.now ?? Date.now)();
  if (cached && now - cached.fetchedAt < CERT_TTL_MS) return cached.keys;
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(`https://${options.teamDomain}${CERTS_PATH}`);
  if (!response.ok) throw new Error(`the Access key set answered HTTP ${response.status}`);
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  if (!keys.length) throw new Error("the Access key set was empty");
  certCache.set(options.teamDomain, { keys, fetchedAt: now });
  return keys;
}

/**
 * Verify an assertion. Returns the claims, or null when the token is not one this application
 * issued - which is not an error to explain to a caller, it is a refusal.
 */
export async function verifyAccessJwt(token: string | null | undefined, options: AccessVerifyOptions): Promise<AccessClaims | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];

  const header = decodeJson(headerPart);
  const payload = decodeJson(payloadPart);
  if (!header || !payload) return null;
  if (header.alg !== "RS256") return null;

  const nowSeconds = Math.floor((options.now ?? Date.now)() / 1000);
  const exp = typeof payload.exp === "number" ? payload.exp : null;
  // Sixty seconds of clock skew, not more: a token that expired a minute ago is expired.
  if (exp === null || exp + 60 < nowSeconds) return null;
  if (typeof payload.iat === "number" && payload.iat - 60 > nowSeconds) return null;

  const audience = Array.isArray(payload.aud) ? payload.aud.map(String) : typeof payload.aud === "string" ? [payload.aud] : [];
  if (!audience.includes(options.audience)) return null;

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email) return null;

  let keys: Jwk[];
  try {
    keys = await teamKeys(options);
  } catch {
    // A key set that cannot be read is not a pass. The caller refuses, and the reason is logged by
    // the caller rather than swallowed here.
    return null;
  }
  const kid = typeof header.kid === "string" ? header.kid : "";
  const candidates = kid ? keys.filter(key => key.kid === kid) : keys;
  const signature = base64UrlToBytes(signaturePart);
  const signed = new TextEncoder().encode(`${headerPart}.${payloadPart}`);

  for (const jwk of candidates) {
    try {
      const key = await crypto.subtle.importKey(
        "jwk",
        { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature as BufferSource, signed as BufferSource);
      if (valid) return { email, aud: audience, exp, iat: typeof payload.iat === "number" ? payload.iat : undefined };
    } catch {
      // A key that will not import is not the key that signed this token; try the next.
    }
  }
  return null;
}
