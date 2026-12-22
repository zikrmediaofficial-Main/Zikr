#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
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
 * Two different things can stop that call, and they are reported as different reasons:
 *
 *   authenticated_call_failed  Google answered about the credential or the request itself.
 *   provider_quota_exceeded    Google minted the token and then refused the read because the
 *                              project's YouTube quota is spent. That is the project's
 *                              allowance, not the credential, and re-authorising would change
 *                              nothing. On 2026-12-20 this path ended a publisher run red with
 *                              a message that read like a dead token; the next run, four
 *                              minutes later, minted a token and read the channel.
 *
 * Every reason carries the HTTP status it measured, as a number, so no reader ever has to
 * find Google's sentence where a status belongs.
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

// Google's own reason strings for "the project has no allowance left", plus the message text
// as a fallback, because a 403 whose error object is shaped differently must not be filed as
// a credential failure.
const QUOTA_REASONS = [
  "quotaExceeded",
  "dailyLimitExceeded",
  "rateLimitExceeded",
  "uploadLimitExceeded",
  "userRateLimitExceeded",
];

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";
const DB_URL = (process.env.SUPABASE_DB_URL ?? "").trim();
const CLIENT_ID = (process.env.YOUTUBE_CLIENT_ID ?? "").trim();
const CLIENT_SECRET = (process.env.YOUTUBE_CLIENT_SECRET ?? "").trim();

function report(payload) {
  process.stdout.write(JSON.stringify(payload) + "\n");
  publishReasonToEnv(payload);
}

/**
 * The lines the failing step reads. Status is always the measured HTTP status or the literal
 * "none"; Google's message travels in DETAIL, where a message belongs.
 *
 * This used to fall back to Google's message in the status slot, so a step summary printed
 * "Measured status: The request cannot be completed because you have exceeded your quota."
 * and a reader looking for a number found a sentence.
 */
export function readinessEnvLines(payload) {
  const status = payload?.status ?? "none";
  const detail = payload?.googleError ?? payload?.message ?? "";
  return [
    "YOUTUBE_READINESS_REASON=" + String(payload?.reason ?? "unknown"),
    "YOUTUBE_READINESS_STATUS=" + String(status),
    // Google's own error code (invalid_grant, ...) when there is one, so the failing step can say
    // which refusal it was instead of which HTTP status carried it.
    "YOUTUBE_READINESS_DETAIL=" + String(detail).replace(/[\r\n]+/g, " ").slice(0, 200),
  ];
}

/**
 * The reason travels to the step that fails the run.
 *
 * The failing step used to print one fixed sentence that named invalid_grant whatever had
 * happened, and it fired on a boolean. On 2026-12-18 the credential read failed while the
 * database was answering 522, and the run's own message told the owner to re-authorise an
 * account that had never been broken. The reason measured here is written where that step can
 * read it, so a 522 reads as a 522, an invalid_grant reads as an invalid_grant, and a spent
 * quota reads as a spent quota.
 */
function publishReasonToEnv(payload) {
  const file = process.env.GITHUB_ENV;
  if (!file) return;
  try {
    appendFileSync(file, readinessEnvLines(payload).join("\n") + "\n");
  } catch {
    // A missing or unwritable env file must not hide the reason: stdout already carries it.
    process.stderr.write("youtube-readiness: could not write the reason to GITHUB_ENV.\n");
  }
}

/**
 * Which refusal did the authenticated probe get?
 *
 * The access token was minted before this is asked, so neither answer here is a verdict on the
 * credential: the question is only whether Google refused on allowance or on the request.
 */
export function classifyProbeFailure(status, payload) {
  const error = payload?.error ?? {};
  const googleError = typeof error.message === "string" ? error.message : "HTTP " + status;
  const firstError = Array.isArray(error.errors) ? error.errors[0] : null;
  const googleReason = typeof firstError?.reason === "string" ? firstError.reason : "";
  const quotaRefusal =
    status === 403 &&
    (QUOTA_REASONS.includes(googleReason) ||
      (/exceeded your/i.test(googleError) && /quota/i.test(googleError)));
  return {
    reason: quotaRefusal ? "provider_quota_exceeded" : "authenticated_call_failed",
    status,
    googleError: googleError.slice(0, 200),
    quotaReason: quotaRefusal ? googleReason || "quotaExceeded" : "",
  };
}

function misconfigured(missing) {
  report({ ready: false, reason: "misconfigured", status: "none", missing });
  process.stderr.write("youtube-readiness: missing environment: " + missing.join(", ") + "\n");
  process.exit(2);
}

/**
 * The credential row, read over the database connection when one is configured.
 *
 * From 2026-12-21 the REST gateway answers 402 exceed_egress_quota to every /rest/v1 call while the
 * IPv4 pooler still answers psql. This probe decides whether a publisher run ends green, and on its
 * first 402 it reported credential_lookup_failed - which reads to a person as a token somebody broke,
 * when the truth was a closed gateway. One row over the connection the rest of the worker now uses
 * keeps the answer honest.
 */
function readCredentialOverDatabase() {
  const sql =
    "select coalesce(refresh_token,''), coalesce(channel_id,''), coalesce(array_to_json(granted_scopes)::text,'[]') " +
    "from public.youtube_oauth_credentials where provider = 'youtube' limit 1";
  // Unit separator: a refresh token never contains one, and neither does a channel id.
  const out = execFileSync("psql", [DB_URL, "-tA", "-F", "\u001f", "-c", sql], { encoding: "utf8" }).trim();
  if (!out) return { ok: true, status: "database", row: null };
  const [refresh_token, channel_id, scopesJson] = out.split("\u001f");
  let granted_scopes = [];
  try {
    granted_scopes = JSON.parse(scopesJson || "[]");
  } catch {
    granted_scopes = [];
  }
  return { ok: true, status: "database", row: { refresh_token, channel_id, granted_scopes } };
}

async function readCredential() {
  if (!DB_URL) {
    const response = await fetch(
      SUPABASE_URL + "/rest/v1/youtube_oauth_credentials?provider=eq.youtube&select=refresh_token,channel_id,granted_scopes&limit=1",
      { headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY } },
    );
    const rows = response.ok ? await response.json() : [];
    return { ok: response.ok, status: response.status, row: Array.isArray(rows) ? rows[0] : null };
  }
  try {
    return readCredentialOverDatabase();
  } catch (error) {
    const message = error instanceof Error ? String(error.message).split("\n")[0] : String(error);
    return { ok: false, status: "database", row: null, error: message };
  }
}

async function main() {
  if (!DB_URL && !SUPABASE_URL) misconfigured(["SUPABASE_URL"]);
  if (!DB_URL && !SERVICE_KEY) misconfigured(["SUPABASE_SERVICE_ROLE_KEY"]);
  if (!CLIENT_ID) misconfigured(["YOUTUBE_CLIENT_ID"]);
  if (!CLIENT_SECRET) misconfigured(["YOUTUBE_CLIENT_SECRET"]);

  const lookup = await readCredential();
  if (!lookup.ok) {
    report({ ready: false, reason: "credential_lookup_failed", status: lookup.status });
    process.stderr.write(
      "youtube-readiness: could not read the stored credential (" +
        (lookup.error ? "database: " + lookup.error : "HTTP " + lookup.status) +
        ").\n",
    );
    process.exit(1);
  }
  const row = lookup.row;
  const refreshToken = typeof row?.refresh_token === "string" ? row.refresh_token.trim() : "";
  const channelId = typeof row?.channel_id === "string" ? row.channel_id : null;
  const scopes = Array.isArray(row?.granted_scopes) ? row.granted_scopes : [];

  if (!refreshToken || !channelId) {
    report({ ready: false, reason: "no_stored_credential", status: lookup.status, channelId });
    process.stderr.write("youtube-readiness: no stored YouTube credential. Re-authorise at /admin/social/youtube/connect.\n");
    process.exit(1);
  }
  const missingScopes = REQUIRED_SCOPES.filter((scope) => !scopes.includes(scope));
  const refused = REFUSED_SCOPES.filter((scope) => scopes.includes(scope));
  if (missingScopes.length || refused.length) {
    report({ ready: false, reason: "scope_policy", status: lookup.status, missingScopes, refusedScopes: refused, channelId });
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
    const verdict = classifyProbeFailure(probe.status, probePayload);
    report({
      ready: false,
      reason: verdict.reason,
      status: verdict.status,
      googleError: verdict.googleError,
      ...(verdict.quotaReason ? { quotaReason: verdict.quotaReason } : {}),
      channelId,
    });
    if (verdict.reason === "provider_quota_exceeded") {
      process.stderr.write(
        "youtube-readiness: the access token was minted and Google refused the read on quota (" +
          verdict.quotaReason + ", HTTP " + verdict.status +
          "). The credential is not the problem and re-authorising would change nothing; uploads resume when the quota day resets.\n",
      );
    } else {
      process.stderr.write(
        "youtube-readiness: the access token could not read the channel (" + verdict.googleError + ", HTTP " + verdict.status + ").\n",
      );
    }
    process.exit(1);
  }
  if (probedChannel !== channelId) {
    report({ ready: false, reason: "channel_mismatch", status: probe.status, storedChannelId: channelId, probedChannelId: probedChannel });
    process.stderr.write("youtube-readiness: the credential now points at a different channel than the stored row.\n");
    process.exit(1);
  }

  report({ ready: true, reason: "access_token_obtained", status: probe.status, channelId });
  process.stdout.write("youtube-readiness: the stored credential can obtain an access token and read the channel.\n");
}

// Run only when invoked as a script. Imported by scripts/tests/youtube-readiness-quota.test.mjs,
// which pins the classification above and must not reach the network.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    report({ ready: false, reason: "unexpected_error", status: "none", message: String(error).slice(0, 200) });
    process.stderr.write("youtube-readiness: " + String(error).slice(0, 200) + "\n");
    process.exit(1);
  });
}
