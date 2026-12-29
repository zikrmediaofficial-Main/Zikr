import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type SocialOAuthProvider = "facebook" | "youtube" | "ga4";

export type CreatorOAuthProvider = "facebook" | "youtube";

/**
 * Give every creator OAuth attempt its own short, opaque cookie name. A fixed
 * provider cookie lets a second tab overwrite the first tab's state.
 */
export function creatorOAuthStateCookieName(
  provider: CreatorOAuthProvider,
  state: string,
): string | null {
  if (!state || state.length > 1024) return null;
  const fingerprint = createHash("sha256").update(state).digest("hex").slice(0, 24);
  return `zikr-${provider}-creator-oauth-${fingerprint}`;
}

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_FUTURE_CLOCK_SKEW_MS = 30 * 1000;

function getSigningSecret() {
  const secret = process.env.OAUTH_STATE_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("OAuth state signing secret is not configured.");
  }
  return secret;
}

function signatureFor(payload: string, secret: string) {
  return createHmac("sha256", secret)
    .update("zikr-social-oauth-state:v1:")
    .update(payload)
    .digest();
}

export function createSignedOAuthState(
  profileId: string,
  provider: SocialOAuthProvider,
  now = Date.now(),
) {
  if (!profileId.trim() || profileId.length > 128 || !Number.isFinite(now)) {
    throw new Error("Invalid OAuth state context.");
  }
  const payload = Buffer.from(JSON.stringify({
    version: 1,
    profileId,
    provider,
    issuedAt: now,
    nonce: randomBytes(32).toString("hex"),
  })).toString("base64url");
  const signature = signatureFor(payload, getSigningSecret()).toString("base64url");
  return `${payload}.${signature}`;
}

export type SignedOAuthState = {
  profileId: string;
  provider: SocialOAuthProvider;
  issuedAt: number;
};

/**
 * Check the signature and the lifetime, and answer with what the state carries.
 *
 * verifySignedOAuthState below answers "is this state for this person and this
 * provider". A creator callback has no admin session to compare against, so it
 * needs the other half of the same check: the state is trusted only once its
 * signature and TTL pass here, and the person it names is then the only account
 * the flow is allowed to touch. Returning null is a refusal, never a guess.
 */
export function readSignedOAuthState(
  token: string,
  expectedProvider: SocialOAuthProvider,
  now = Date.now(),
): SignedOAuthState | null {
  if (!token || token.length > 1024 || !Number.isFinite(now)) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  try {
    const expectedSignature = signatureFor(parts[0], getSigningSecret());
    const suppliedSignature = Buffer.from(parts[1], "base64url");
    if (
      suppliedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(suppliedSignature, expectedSignature)
    ) return null;

    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
      version?: unknown;
      profileId?: unknown;
      provider?: unknown;
      issuedAt?: unknown;
      nonce?: unknown;
    };
    if (
      payload.version !== 1 ||
      typeof payload.profileId !== "string" ||
      !payload.profileId ||
      payload.provider !== expectedProvider ||
      typeof payload.issuedAt !== "number" ||
      !Number.isFinite(payload.issuedAt) ||
      payload.issuedAt > now + MAX_FUTURE_CLOCK_SKEW_MS ||
      now - payload.issuedAt > STATE_TTL_MS ||
      typeof payload.nonce !== "string" ||
      !/^[a-f0-9]{64}$/.test(payload.nonce)
    ) return null;

    return { profileId: payload.profileId, provider: expectedProvider, issuedAt: payload.issuedAt };
  } catch {
    return null;
  }
}

export function verifySignedOAuthState(
  token: string,
  expectedProfileId: string,
  expectedProvider: SocialOAuthProvider,
  now = Date.now(),
) {
  if (!expectedProfileId) return false;
  const state = readSignedOAuthState(token, expectedProvider, now);
  return state !== null && state.profileId === expectedProfileId;
}
