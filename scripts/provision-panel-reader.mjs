/**
 * Make the panel's standing reader account exist, confirmed, and assigned panel_reader.
 *
 * The reader account is the point of the read/write split: an account that can open every area of the
 * admin and change nothing in any of them. Until it exists, "the panel can be looked at" is a claim
 * about a permission matrix, not about a person.
 *
 * Why a script and not a click. On 2026-12-17 the smoke account was confirmed by a direct
 * `update auth.users set email_confirmed_at = now()` from a laptop, and that production change lives
 * nowhere in this repository: a fresh environment cannot reproduce it and nobody reading the code
 * knows it happened. This is the same act written down, idempotent, and safe to re-run.
 *
 * What it does, in order, stopping at the first thing it cannot verify:
 *   1. Signs in with the password. If that works the account exists and the password is right, and
 *      nothing is created.
 *   2. Otherwise creates the user through the admin API with email_confirm set - the path a person
 *      adding a user takes - which runs the repository's own on_auth_user_created trigger, so the
 *      profile row appears with it.
 *   3. Assigns the role through public.admin_update_user_role, the same function the panel's own
 *      action calls, so the profile role, the assignment and the audit event are written in one
 *      transaction and the change is attributable to a real administrator.
 *   4. Reads the role and the profile back and prints them. A run that cannot read back what it
 *      wrote fails.
 *
 * What it will not do: print the password or the service key, touch any account whose email is not
 * PANEL_READER_EMAIL, change an existing account's password, or assign any role other than
 * panel_reader. The role is a constant here on purpose: this script provisions one account for one
 * purpose, and a role argument would make it a general-purpose promotion tool.
 */
const base = (
  process.env.SUPABASE_URL ??
  process.env.NEXT_PUBLIC_SUPABASE_URL ??
  ""
).replace(/\/+$/, "");
const anonKey =
  process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? "";
const email = (process.env.PANEL_READER_EMAIL ?? "").trim();
const password = process.env.PANEL_READER_PASSWORD ?? "";
const actorId = (process.env.PANEL_READER_ACTOR_ID ?? "").trim();

const ROLE = "panel_reader";

function stop(message) {
  console.error(`provision-panel-reader: ${message}`);
  process.exit(1);
}

const missing = [
  !base && "SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL",
  !anonKey && "SUPABASE_ANON_KEY",
  !serviceKey && "SUPABASE_SERVICE_ROLE_KEY",
  !email && "PANEL_READER_EMAIL",
  !password && "PANEL_READER_PASSWORD",
  !actorId && "PANEL_READER_ACTOR_ID (the profile id of the administrator the audit row names)",
].filter(Boolean);
// Nothing is written before this check: a half-configured run must not create a user with a
// password nobody knows, or assign a role with no actor to attribute it to.
if (missing.length) stop(`cannot run: ${missing.join(", ")} not set`);
if (!/^[^@\s]+@[^@\s]+$/.test(email)) stop(`PANEL_READER_EMAIL is not an email address: ${JSON.stringify(email)}`);

const target = email.toLowerCase();
const serviceHeaders = {
  apikey: serviceKey,
  authorization: `Bearer ${serviceKey}`,
  "content-type": "application/json",
};

const isTarget = (user) =>
  typeof user?.email === "string" && user.email.trim().toLowerCase() === target;

const signIn = async () => {
  const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { ok: response.ok, status: response.status, body: await response.json().catch(() => null) };
};

let path = null;
let userId = null;

const first = await signIn();
if (first.ok) {
  path = "existing";
  userId = first.body?.user?.id ?? null;
  if (!isTarget(first.body?.user)) {
    stop(
      `the credentials for ${email} signed in as a different account (${JSON.stringify(
        first.body?.user?.email ?? null,
      )}); refusing to continue`,
    );
  }
} else {
  const created = await fetch(`${base}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const body = await created.json().catch(() => null);
  if (!created.ok) {
    stop(`creating ${email} failed: ${created.status} ${JSON.stringify(body).slice(0, 300)}`);
  }
  if (!isTarget(body)) {
    stop(`the admin API created a different account (${JSON.stringify(body?.email ?? null)}); refusing to continue`);
  }
  path = "created";
  userId = body?.id ?? null;
}

if (!userId) stop("no user id came back for the account");

// The role goes through the panel's own function: one transaction, and an audit row naming the
// administrator whose id was passed in. A direct insert would be a write nobody can attribute.
const assigned = await fetch(`${base}/rest/v1/rpc/admin_update_user_role`, {
  method: "POST",
  headers: { ...serviceHeaders, Prefer: "return=minimal" },
  body: JSON.stringify({ p_user_id: userId, p_role: ROLE, p_actor_user_id: actorId }),
});
if (!assigned.ok) {
  const detail = await assigned.text().catch(() => "");
  stop(
    `assigning ${ROLE} failed: ${assigned.status} ${detail.slice(0, 400)}\n` +
      "A 23514 here means the role is not in admin_role_assignments' CHECK constraint: " +
      "see supabase/migrations/20261221130000_admin_role_assignments_reader_roles.sql.",
  );
}

const readBack = async (pathAndQuery) => {
  const response = await fetch(`${base}/rest/v1/${pathAndQuery}`, { headers: serviceHeaders });
  if (!response.ok) stop(`reading back ${pathAndQuery} failed: ${response.status}`);
  return response.json();
};

const assignments = await readBack(
  `admin_role_assignments?user_id=eq.${userId}&select=user_id,role,created_by,created_at,updated_at`,
);
const profiles = await readBack(`profiles?id=eq.${userId}&select=id,email,role`);

if (assignments.length !== 1 || assignments[0].role !== ROLE) {
  stop(`read back ${JSON.stringify(assignments)} - expected exactly one ${ROLE} assignment`);
}
if (profiles.length !== 1 || profiles[0].role !== "admin") {
  stop(
    `read back ${JSON.stringify(profiles)} - the profile must be role=admin, because "admin" is what ` +
      "resolveAdminRoleState checks before the delegated role applies",
  );
}

// The password is verified by the sign-in above on the "existing" path and by creation on the other,
// so one more sign-in here proves the account can actually be used rather than only that it exists.
const after = await signIn();
if (!after.ok) stop(`the account exists but cannot sign in: ${after.status}`);

console.log(
  JSON.stringify(
    {
      path,
      userId,
      email,
      role: assignments[0].role,
      assignment: assignments[0],
      profile: profiles[0],
      signedIn: true,
    },
    null,
    2,
  ),
);
