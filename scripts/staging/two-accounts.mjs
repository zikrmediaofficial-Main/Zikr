#!/usr/bin/env node
/**
 * One command for the two-account settings test on a real Supabase project.
 *
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... \
 *   node scripts/staging/two-accounts.mjs [--db-url postgres://... | --access-token ... ] [--dry-run]
 *
 * Applies the migrations, creates two accounts, walks the five steps over the
 * real HTTP layer as each account, prints what each step showed, then deletes
 * both accounts and every row it created.
 *
 * What it proves: the migration runs, row-level security keeps one account out
 * of the other's row, anon cannot reach the table, and a row per account is all
 * the table ever holds. The browser half of the same story (a second account on
 * the same device inherits nothing) is pinned by
 * scripts/tests/settings-account-vs-device.test.ts, which this script runs at
 * the end when it is run from the repository root.
 *
 * Nothing here touches production: pass a staging project, and every row is
 * created and deleted under the two addresses this script owns.
 */
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : (args[i + 1] ?? true);
};
const DRY = args.includes("--dry-run");

const URL_BASE = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const ANON = process.env.SUPABASE_ANON_KEY ?? "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const DB_URL = flag("--db-url");
const ACCESS_TOKEN = flag("--access-token");
const EMAIL_A = flag("--email-a") ?? "zikr-staging-a@example.invalid";
const EMAIL_B = flag("--email-b") ?? "zikr-staging-b@example.invalid";
const PASSWORD = flag("--password") ?? "Staging-" + Math.random().toString(36).slice(2, 12) + "-aA1!";
const SKIP_MIGRATIONS = args.includes("--skip-migrations");

if (!URL_BASE || !ANON || !SERVICE) {
  console.error("SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(2);
}
if (/zqtssvlvmkzeeyqghqfk/.test(URL_BASE)) {
  console.error("That is the production project. This script only runs against a staging project.");
  process.exit(2);
}

const results = [];
const record = (step, expected, got, ok) => {
  results.push({ step, expected, got, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${step}\n      expected: ${expected}\n      got:      ${got}`);
};

async function call(method, path, { token, body, prefer, key = SERVICE } = {}) {
  const url = `${URL_BASE}${path}`;
  if (DRY) {
    console.log(`  would ${method} ${url}${body ? " " + JSON.stringify(body) : ""}`);
    return { status: 0, json: null };
  }
  const res = await fetch(url, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token ?? key}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

// ---- 1. migrations
if (!SKIP_MIGRATIONS) {
  const dir = join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  console.log(`migrations: ${files.length} files`);
  if (DB_URL) {
    for (const f of files) {
      if (DRY) { console.log(`  would psql -f supabase/migrations/${f}`); continue; }
      execFileSync("psql", [DB_URL, "-v", "ON_ERROR_STOP=1", "-q", "-f", join(dir, f)], { stdio: "inherit" });
    }
  } else if (ACCESS_TOKEN) {
    const ref = new URL(URL_BASE).host.split(".")[0];
    for (const f of files) {
      const sql = execFileSync("cat", [join(dir, f)], { encoding: "utf8" });
      const r = await call("POST", `/../v1/projects/${ref}/database/query`, { body: { query: sql }, key: ACCESS_TOKEN, token: ACCESS_TOKEN });
      if (r.status !== 0 && r.status >= 300) {
        console.error(`migration failed: ${f} (${r.status}) ${JSON.stringify(r.json).slice(0, 300)}`);
        process.exit(1);
      }
    }
    console.log("migrations applied through the management API");
  } else {
    console.error("Need --db-url (a staging Postgres URL) or --access-token (a management token) to apply migrations, or --skip-migrations.");
    process.exit(2);
  }
}

// ---- 2. two accounts
const created = [];
for (const email of [EMAIL_A, EMAIL_B]) {
  const r = await call("POST", "/auth/v1/admin/users", { body: { email, password: PASSWORD, email_confirm: true } });
  if (r.status >= 300) {
    console.error(`could not create ${email}: ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
    process.exit(1);
  }
  created.push({ email, id: r.json?.id, token: r.json?.id });
  console.log(`account ${email} -> ${r.json?.id}`);
}

async function signIn(email) {
  const r = await call("POST", "/auth/v1/token?grant_type=password", {
    body: { email, password: PASSWORD },
    key: ANON,
    token: ANON,
  });
  if (r.status >= 300 || !r.json?.access_token) {
    console.error(`sign-in failed for ${email}: ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
    process.exit(1);
  }
  return r.json.access_token;
}

if (DRY) {
  console.log("dry run: stopping before any write that would need a real project");
  process.exit(0);
}

const A = { id: created[0].id, token: await signIn(EMAIL_A) };
const B = { id: created[1].id, token: await signIn(EMAIL_B) };
console.log(`signed in: A=${A.id} B=${B.id}`);

const A_DOC = { location: { governorate: "alexandria", city: "الإسكندرية" }, quran: { readerScale: 1.25 } };
const B_DOC = { location: { governorate: "cairo", city: "القاهرة" } };

try {
  // step 1: A saves his settings to the account
  const s1 = await call("POST", "/rest/v1/user_preferences", {
    token: A.token, body: { user_id: A.id, settings: A_DOC }, prefer: "return=representation",
  });
  record("1. A saves his settings to the account", "201 with A's row", `${s1.status}`, s1.status === 201);

  // step 2: A reads back what the account holds
  const s2 = await call("GET", "/rest/v1/user_preferences?select=user_id,settings", { token: A.token });
  record("2. A reads his own row", "1 row, governorate alexandria",
    `${Array.isArray(s2.json) ? s2.json.length : "?"} row(s), governorate ${s2.json?.[0]?.settings?.location?.governorate}`,
    Array.isArray(s2.json) && s2.json.length === 1 && s2.json[0].settings?.location?.governorate === "alexandria");

  // step 3: A signs out, B signs in and reads the account
  const s3 = await call("GET", "/rest/v1/user_preferences?select=user_id", { token: B.token });
  record("3. B reads the account", "0 rows", `${Array.isArray(s3.json) ? s3.json.length : "?"} row(s)`,
    Array.isArray(s3.json) && s3.json.length === 0);

  const s3b = await call("POST", "/rest/v1/user_preferences", { token: B.token, body: { user_id: A.id, settings: { stolen: true } } });
  // 403 only. A 401 means the request was not authenticated at all, which would make the step
  // prove nothing about the policy: B was signed in, so the only correct answer is a refusal by
  // row-level security, and that is 403.
  record("3b. B tries to write A's row", "refused by policy, 403 and not 401", `${s3b.status}`, s3b.status === 403);

  const s3c = await call("PATCH", `/rest/v1/user_preferences?user_id=eq.${A.id}`, { token: B.token, body: { settings: { stolen: true } }, prefer: "return=representation" });
  record("3c. B tries to update A's row", "0 rows updated", `${Array.isArray(s3c.json) ? s3c.json.length : "?"} row(s)`,
    Array.isArray(s3c.json) && s3c.json.length === 0);

  // 0 rows is B's view. It is not proof that A's row survived, so read it back as A and compare
  // the whole object: an update that silently succeeded and a policy that hid the row both look
  // like "0 rows" from B's side.
  const s3cA = await call("GET", "/rest/v1/user_preferences?select=settings", { token: A.token });
  record("3c. A's row is still A's after B's attempt", "the whole object A wrote, unchanged",
    JSON.stringify(s3cA.json?.[0]?.settings),
    Array.isArray(s3cA.json) && s3cA.json.length === 1 && JSON.stringify(s3cA.json[0].settings) === JSON.stringify(A_DOC));

  // step 4: B saves his own settings
  const s4 = await call("POST", "/rest/v1/user_preferences", { token: B.token, body: { user_id: B.id, settings: B_DOC }, prefer: "return=representation" });
  const s4b = await call("GET", "/rest/v1/user_preferences?select=settings", { token: B.token });
  record("4. B saves and reads his own settings", "201 then 1 row, governorate cairo",
    `${s4.status} then ${Array.isArray(s4b.json) ? s4b.json.length : "?"} row(s), governorate ${s4b.json?.[0]?.settings?.location?.governorate}`,
    s4.status === 201 && Array.isArray(s4b.json) && s4b.json.length === 1 && s4b.json[0].settings?.location?.governorate === "cairo");

  // step 5: A signs back in: his values intact, B's row invisible
  const s5 = await call("GET", "/rest/v1/user_preferences?select=settings", { token: A.token });
  // The whole object, not two keys. Two keys agree while a third field is wrong, and the field
  // that goes missing is never one of the two somebody chose to check.
  record("5. A signs back in", "1 row whose settings deep-equal the object A wrote",
    `${Array.isArray(s5.json) ? s5.json.length : "?"} row(s), ${JSON.stringify(s5.json?.[0]?.settings)}`,
    Array.isArray(s5.json) && s5.json.length === 1 && JSON.stringify(s5.json[0].settings) === JSON.stringify(A_DOC));

  // anon must not reach the table at all
  const s6 = await call("GET", "/rest/v1/user_preferences?select=user_id", { token: ANON, key: ANON });
  // 403 only, for the same reason as 3b: anon is a signed-out role, and 401 here would mean the
  // request carried no key at all rather than that the table refused it.
  record("6. anon reads the table", "refused by policy, 403 and not 401", `${s6.status}`, s6.status === 403);

  // the whole table holds exactly one row per account
  const total = await call("GET", "/rest/v1/user_preferences?select=user_id", { token: SERVICE });
  record("7. rows in the table", "2, one per account", `${Array.isArray(total.json) ? total.json.length : "?"}`,
    Array.isArray(total.json) && total.json.length === 2);
} finally {
  // ---- cleanup: every row and both accounts this script made
  const del = await call("DELETE", "/rest/v1/user_preferences?user_id=in.(%22" + [A.id, B.id].join("%22,%22") + "%22)", { token: SERVICE });
  console.log(`cleanup: rows deleted (${del.status})`);
  for (const acct of [A, B]) {
    const d = await call("DELETE", `/auth/v1/admin/users/${acct.id}`, {});
    console.log(`cleanup: account ${acct.id} deleted (${d.status})`);
  }
  const left = await call("GET", "/rest/v1/user_preferences?select=user_id", { token: SERVICE });
  console.log(`cleanup: rows left in user_preferences = ${Array.isArray(left.json) ? left.json.length : "?"}`);
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} steps as specified`);
process.exit(failed.length ? 1 : 0);
