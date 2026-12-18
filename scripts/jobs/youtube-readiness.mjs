#!/usr/bin/env node
import { appendFileSync } from "node:fs";
/**
 * Is the stored YouTube credential actually usable right now?
 *
 * The publisher used to answer this by reading the database row: it checked that a refresh
 * token existed and that granted_scopes carried what we ask for, and printed "ready" if so.
 * A row saying we once had permission is not permission. On 2026-12-16 the refresh token had
 * been expired or revoked for hours while that check still reported ready, so the publisher
 * went green every run and nothing published - a green check that cannot fail.
 *
 * So this asks the provider. It exchanges the stored refresh token for an access token and
 * then makes one cheap authenticated call. Anything other than a working access token exits
 * non-zero, which is what makes the calling workflow go red.
 *
 * Exit codes: 0 usable, 1 not usable, 2 misconfigured (missing environment).
 * It never prints a token, a client secret, or a refresh token: only Google's error code and
 * the channel id it reached.
 */

const REQUIRED_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];
// youtube.force-ssl is the delete scope the owner approved. The two broader channel scopes
// stay refused, exactly as the publisher's own gate refused them.
const REFUSED_SCOPES = [
  "https://www.googleapis.com/auth/youtube",
  "https://www.googleapis.com/auth/youtubepartner",
];

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";
const CLIENT_ID = (process.env.YOUTUBE_CLIENT_ID ?? "").trim();
const CLIENT_SECRET = (process.env.YOUTUBE_CLIENT_SECRET ?? "").trim();

function report(payload) {
  process.stdout.write(JSON.stringify(payload) + "\n");
  publishReasonToEnv(payload);
}

/**
 * The reason travels to the step that fails the run.
 *
 * The failing step used to print one fixed sentence that named invalid_grant whatever had
 * happened, and it fired on a boolean. On 2026-12-18 the credential read failed while the
 * database was answering 522, and the run's own message told the owner to re-authorise an
 * account that had never been broken. The reason measured here is written where that step can
 * read it, so a 522 reads as a 522 and an invalid_grant reads as an invalid_grant.
 */
function publishReasonToEnv(payload) {
  const file = process.env.GITHUB_ENV;
  if (!file) return;
  const status = payload?.status ?? payload?.googleError ?? "none";
  const detail = payload?.googleError ?? payload?.message ?? "";
  const lines = [
    "YOUTUBE_READINESS_REASON=" + String(payload?.reason ?? "unknown"),
    "YOUTUBE_READINESS_STATUS=" + String(status),
    // Google's own error code (invalid_grant, ...) when there is one, so the failing step can say
    // which refusal it was instead of which HTTP status carried it.
    "YOUTUBE_READINESS_DETAIL=" + String(detail).replace(/[\r\n]+/g, " ").slice(0, 200),
  ];
  try {
    appendFileSync(file, lines.join("\n") + "\n");
  } catch {
    // A missing or unwritable env file must not hide the reason: stdout already carries it.
    process.stderr.write("youtube-readiness: could not write the reason to GITHUB_ENV.\n");
  }
}

function misconfigured(missing) {
  report({ ready: false, reason: "misconfigured", missing });
  process.stderr.write("youtube-readiness: missing environment: " + missing.join(", ") + "\n");
  process.exit(2);
}

if (!SUPABASE_URL) misconfigured(["SUPABASE_URL"]);
if (!SERVICE_KEY) misconfigured(["SUPABASE_SERVICE_ROLE_KEY"]);
if (!CLIENT_ID) misconfigured(["YOUTUBE_CLIENT_ID"]);
if (!CLIENT_SECRET) misconfigured(["YOUTUBE_CLIENT_SECRET"]);

async function main() {
  const lookup = await fetch(
    SUPABASE_URL + "/rest/v1/youtube_oauth_credentials?provider=eq.youtube&select=refresh_token,channel_id,granted_scopes&limit=1",
    { headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY } },
  );
  if (!lookup.ok) {
    report({ ready: false, reason: "credential_lookup_failed", status: lookup.status });
    process.stderr.write("youtube-readiness: could not read the stored credential (HTTP " + lookup.status + ").\n");
    process.exit(1);
  }
  const rows = await lookup.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  const refreshToken = typeof row?.refresh_token === "string" ? row.refresh_token.trim() : "";
  const channelId = typeof row?.channel_id === "string" ? row.channel_id : null;
  const scopes = Array.isArray(row?.granted_scopes) ? row.granted_scopes : [];

  if (!refreshToken || !channelId) {
    report({ ready: false, reason: "no_stored_credential", channelId });
    process.stderr.write("youtube-readiness: no stored YouTube credential. Re-authorise at /admin/social/youtube/connect.\n");
    process.exit(1);
  }
  const missingScopes = REQUIRED_SCOPES.filter((scope) => !scopes.includes(scope));
  const refused = REFUSED_SCOPES.filter((scope) => scopes.includes(scope));
  if (missingScopes.length || refused.length) {
    report({ ready: false, reason: "scope_policy", missingScopes, refusedScopes: refused, channelId });
    process.stderr.write("youtube-readiness: the stored grant does not carry the scopes the publisher requires. Re-authorise at /admin/social/youtube/connect.\n");
    process.exit(1);
  }

  // The part the old check never did: ask Google for an access token.
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const tokenPayload = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || typeof tokenPayload?.access_token !== "string") {
    const googleError = typeof tokenPayload?.error === "string" ? tokenPayload.error : "unknown";
    report({ ready: false, reason: "refresh_rejected", googleError, status: tokenResponse.status, channelId });
    process.stderr.write(
      "youtube-readiness: Google refused the stored refresh token (" + googleError + ", HTTP " + tokenResponse.status +
        "). Re-authorise at /admin/social/youtube/connect.\n",
    );
    process.exit(1);
  }

  // And one cheap authenticated call, because a token that mints but cannot read is not usable either.
  const probe = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=id&mine=true",
    { headers: { Authorization: "Bearer " + tokenPayload.access_token } },
  );
  const probePayload = await probe.json().catch(() => ({}));
  const probedChannel = probePayload?.items?.[0]?.id ?? null;
  if (!probe.ok || !probedChannel) {
    const googleError = probePayload?.error?.message ?? ("HTTP " + probe.status);
    report({ ready: false, reason: "authenticated_call_failed", googleError: String(googleError).slice(0, 200), channelId });
    process.stderr.write("youtube-readiness: the access token could not read the channel (" + String(googleError).slice(0, 200) + ").\n");
    process.exit(1);
  }
  if (probedChannel !== channelId) {
    report({ ready: false, reason: "channel_mismatch", storedChannelId: channelId, probedChannelId: probedChannel });
    process.stderr.write("youtube-readiness: the credential now points at a different channel than the stored row.\n");
    process.exit(1);
  }

  report({ ready: true, reason: "access_token_obtained", channelId });
  process.stdout.write("youtube-readiness: the stored credential can obtain an access token and read the channel.\n");
}

main().catch((error) => {
  report({ ready: false, reason: "unexpected_error", message: String(error).slice(0, 200) });
  process.stderr.write("youtube-readiness: " + String(error).slice(0, 200) + "\n");
  process.exit(1);
});
