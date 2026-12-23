/**
 * Provision the configured smoke account if absent, then verify its sign-in, email, and existing admin role.
 *
 * The smoke and the admin contrast sweep both sign in as one account, and nothing in this
 * repository ever created it. On 2026-12-17 the account was confirmed by a direct
 * `update auth.users set email_confirmed_at = now()` from a laptop, which is a production change
 * that lives nowhere in the repository: a fresh environment cannot reproduce it, and nobody
 * reading the code knows it happened. This script is the replacement.
 *
 * It is idempotent by construction and it only ever writes in one case: the account does not
 * exist. It signs in first; if that works there is nothing to do. If it does not, it creates the
 * user through the admin API with email_confirm set, which is the same path a person takes when
 * they add a user, and which runs the repository's own on_auth_user_created trigger so the
 * profile row appears with it. It never changes the password or the confirmation of an account
 * that already exists - an existing account whose password does not match is a finding for a
 * person, not something to overwrite at 7am.
 *
 * Two guards, both deliberate:
 *   - Every user object this script acts on is checked against SMOKE_TEST_EMAIL before anything
 *     is written. If the API ever answers with a different account, the run stops.
 *   - It prints which path it took, `created` or `existing`, so a run that did nothing cannot be
 *     mistaken for a run that fixed something.
 *
 * It asserts the account is an admin and does not make it one: `profiles.role` must be the
 * string "admin", because that is what resolveAdminRoleState reads before any delegated role
 * applies. Granting that is a decision about who can open the panel, not a provisioning step.
 */
import { appendFileSync } from "node:fs";

const base = (process.env.SMOKE_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const anonKey = process.env.SMOKE_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? "";
const email = (process.env.SMOKE_TEST_EMAIL ?? "").trim();
const password = process.env.SMOKE_TEST_PASSWORD ?? "";

function stop(message) {
  console.error(`provision-smoke-account: ${message}`);
  process.exit(1);
}

const missing = [
  !base && "SMOKE_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL",
  !anonKey && "SMOKE_SUPABASE_ANON_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY",
  !serviceKey && "SUPABASE_SERVICE_ROLE_KEY",
  !email && "SMOKE_TEST_EMAIL",
  !password && "SMOKE_TEST_PASSWORD",
].filter(Boolean);
// Nothing is written before this check: a half-configured run must not create a user with a
// password nobody knows.
if (missing.length) stop(`cannot run: ${missing.join(", ")} not set`);

if (!/^[^@\s]+@[^@\s]+$/.test(email)) stop(`SMOKE_TEST_EMAIL is not an email address: ${JSON.stringify(email)}`);
const target = email.toLowerCase();

const signIn = async () => {
  const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { ok: response.ok, status: response.status, body: await response.json().catch(() => null) };
};

const isTarget = (user) =>
  typeof user?.email === "string" && user.email.trim().toLowerCase() === target;

let path = null;
let userId = null;

const first = await signIn();
if (first.ok) {
  path = "existing";
  userId = first.body?.user?.id ?? null;
  if (!isTarget(first.body?.user)) {
    stop(`the credentials for ${email} signed in as a different account (${JSON.stringify(first.body?.user?.email ?? null)}); refusing to continue`);
  }
} else {
  const created = await fetch(`${base}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const body = await created.json().catch(() => null);
  if (!created.ok) {
    const detail = JSON.stringify(body?.msg ?? body?.message ?? body ?? created.status);
    // 422 with "already registered" is the one case that must never be repaired by writing: the
    // account exists and the password in the environment does not open it.
    if (created.status === 422 || /already/i.test(detail)) {
      stop(`${email} exists but SMOKE_TEST_PASSWORD does not sign in as it (${detail}). Refusing to change an existing account's credentials; set the secret to the account's real password, or delete the account deliberately.`);
    }
    stop(`creating ${email} failed with ${created.status}: ${detail}`);
  }
  if (!isTarget(body)) {
    stop(`the API created ${JSON.stringify(body?.email ?? null)} when asked for ${email}; refusing to continue`);
  }
  userId = body?.id ?? null;
  path = "created";
  const second = await signIn();
  if (!second.ok) stop(`created ${email} but signing in with SMOKE_TEST_PASSWORD still fails (${second.status})`);
}

if (!userId) stop(`signed in as ${email} but the response carried no user id, so the profile cannot be read`);

const profileRes = await fetch(`${base}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(userId)}`, {
  headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
});
if (!profileRes.ok) stop(`reading the profile for ${email} failed with ${profileRes.status}; an unreadable profile is not an admin and is not a pass`);
const profiles = await profileRes.json().catch(() => null);
if (!Array.isArray(profiles) || profiles.length === 0) {
  stop(`${email} has no profiles row, so access cannot resolve. The on_auth_user_created trigger should have made one; that is a finding, not something to paper over here`);
}
const role = profiles[0]?.role;
if (role !== "admin") {
  stop(`${email} has profiles.role ${JSON.stringify(role)}, and the admin contrast sweep signs in as this account. resolveAdminRoleState reads exactly that column, so the sweep would report an unmeasured panel. Granting admin is a decision about who can open the panel; this script does not make it`);
}

const assignmentRes = await fetch(`${base}/rest/v1/admin_role_assignments?select=role&user_id=eq.${encodeURIComponent(userId)}`, {
  headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
});
const assignment = assignmentRes.ok ? (await assignmentRes.json().catch(() => null))?.[0]?.role ?? null : null;

const summary = `provision-smoke-account: ${path} (${email}, profiles.role=admin${assignment ? `, delegated role ${assignment}` : ""})`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
