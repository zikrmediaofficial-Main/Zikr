#!/usr/bin/env node
/**
 * Mint the session cookie the admin contrast sweep needs, from an account the repo already has.
 *
 * postdeploy-smoke.mjs already signs a user in with Supabase's password grant and builds the
 * chunked sb-<ref>-auth-token cookie. The admin sweep wants exactly that value, and the deploy
 * threw it away one step later: the sweep ran with no cookie and printed "not a pass", which is
 * a green deploy that measured nothing.
 *
 * So the cookie is minted once, before the sweep, and handed over through GITHUB_ENV. The value
 * is masked before it is written, and this script never prints it: the parts go to the mask list
 * and to the env file, nowhere else. The length is printed, because "one cookie part" and "four"
 * are both useful to see and neither is a secret.
 *
 * Two account shapes, in order:
 *   ADMIN_SWEEP_EMAIL / ADMIN_SWEEP_PASSWORD  - an account that can open the panel
 *   SMOKE_TEST_EMAIL / SMOKE_TEST_PASSWORD    - the account the post-deploy smoke already uses
 *
 * The fallback is deliberate: if the smoke account turns out to be an admin, nothing has to be
 * configured. It is not assumed - the sweep step checks that the session actually opens /admin,
 * and fails saying so when it does not.
 */
import { appendFileSync } from "node:fs";
import { decide } from "./ci/restriction-hold.mjs";

const url = (process.env.ADMIN_SWEEP_SUPABASE_URL ?? process.env.SMOKE_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const anonKey = (process.env.ADMIN_SWEEP_SUPABASE_ANON_KEY ?? process.env.SMOKE_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

// Whether a missing session fails the deploy or is reported as a notice. It is a notice today
// because the account that can open the panel does not exist yet, and a pipeline that is
// permanently red for a known and accepted reason teaches people to ignore red. The commit that
// adds that account sets ADMIN_SWEEP_REQUIRED=true, and from that deploy onward the same missing
// session fails the job.
const REQUIRED = (process.env.ADMIN_SWEEP_REQUIRED ?? "false").trim().toLowerCase() === "true";

const pairs = [
  ["ADMIN_SWEEP_EMAIL", process.env.ADMIN_SWEEP_EMAIL, "ADMIN_SWEEP_PASSWORD", process.env.ADMIN_SWEEP_PASSWORD],
  ["SMOKE_TEST_EMAIL", process.env.SMOKE_TEST_EMAIL, "SMOKE_TEST_PASSWORD", process.env.SMOKE_TEST_PASSWORD],
];
const pair = pairs.find(([, email, , password]) => email && password);

// The same hold the sweep step below reads, from the same module and the same date. On 22 December
// this step was the one that ran FIRST and aborted the deploy on the 402 password grant, so the
// hold on the sweep could never take effect: the sweep was never reached.
const HOLD_UNTIL = (process.env.ADMIN_SWEEP_HOLD_UNTIL ?? "").trim();

function stop(message) {
  // Required: the deploy fails once the hold has passed. Held: it says in capitals what it did not
  // do and that the deploy is unverified, and lets the deploy stand, because the reason is known,
  // accepted, and nobody in this repository can fix it before 6 January.
  const verdict = decide({
    label: "ADMIN SURFACE UNMEASURED",
    reason: message,
    required: REQUIRED,
    today: new Date().toISOString().slice(0, 10),
    holdUntil: HOLD_UNTIL,
  });
  console.log(`${verdict.annotation}${verdict.message}`);
  process.exit(verdict.exitCode);
}

if (!url) stop("The admin contrast sweep cannot mint a session: no Supabase URL (ADMIN_SWEEP_SUPABASE_URL, SMOKE_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL). The panel is unmeasured until it exists.");
if (!anonKey) stop("The admin contrast sweep cannot mint a session: no Supabase anon key (ADMIN_SWEEP_SUPABASE_ANON_KEY, SMOKE_SUPABASE_ANON_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY).");
if (!pair) stop("The admin contrast sweep cannot mint a session: neither ADMIN_SWEEP_EMAIL/ADMIN_SWEEP_PASSWORD nor SMOKE_TEST_EMAIL/SMOKE_TEST_PASSWORD is set. An unmeasured panel is not a clean panel; this deploy reports it as unmeasured rather than reporting a sweep it did not run.");

const [emailVar, email, passwordVar, password] = pair;
const endpoint = `${url.replace(/\/$/, "")}/auth/v1/token?grant_type=password`;

let response;
try {
  response = await fetch(endpoint, {
    method: "POST",
    headers: { apikey: anonKey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
} catch (error) {
  stop(`The admin contrast sweep could not reach Supabase to mint its session: ${error instanceof Error ? error.message : String(error)}`);
}

if (!response.ok) {
  // The status and the account variable, never the address or the password.
  stop(`The admin contrast sweep's session could not be minted: the password grant for ${emailVar} answered ${response.status}. The panel is unmeasured, so this deploy fails rather than reporting a sweep it did not run.`);
}

const session = await response.json().catch(() => null);
if (!session || typeof session !== "object" || typeof session.access_token !== "string") {
  stop(`The admin contrast sweep's session could not be minted: the password grant for ${emailVar} answered without an access token.`);
}

const projectRef = new URL(url).hostname.split(".")[0];
const name = `sb-${projectRef}-auth-token`;
const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64")}`;
const chunks = value.match(/.{1,3180}/g) ?? [value];
const cookies = chunks.map((chunk, index) => ({
  name: chunks.length === 1 ? name : `${name}.${index}`,
  value: chunk,
}));

// Mask every part before anything can echo it, then hand the whole header over through the env
// file. A cookie in a log is a session anyone reading the log can use.
for (const cookie of cookies) console.log(`::add-mask::${cookie.value}`);
const header = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");

const envFile = process.env.GITHUB_ENV;
if (!envFile) stop("The admin contrast sweep's session was minted but there is no GITHUB_ENV to hand it to, so the sweep would still run without one.");

appendFileSync(envFile, `ADMIN_CONTRAST_COOKIE=${header}\n`);
console.log(`admin contrast session minted from ${emailVar}: ${chunks.length} cookie part(s), masked, written to the sweep's environment`);
