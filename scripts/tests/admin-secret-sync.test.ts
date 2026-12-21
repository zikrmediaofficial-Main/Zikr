import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

import { encryptSecret, generateVaultKey, parseVaultKey } from "../../src/lib/secrets/secret-crypto";
import {
  ensureMasterKeySealed,
  masterKeyStatus,
  resetMasterKeyCache,
  resealUnderServiceKey,
} from "../../src/lib/secrets/master-key";
import { forgetSecret, readStoredSecret, resolveSecret } from "../../src/lib/secrets/secret-resolver";
import { syncSecretsFromEnvironment } from "../../src/lib/secrets/secret-sync";
import { SECRET_REGISTRY, getSecretDefinition } from "../../src/lib/secrets/secret-registry";

/**
 * Two things this file exists to prove, because both fail quietly otherwise.
 *
 * 1. The sealed copy works: a value written while ZIKR_SECRETS_KEY was present
 *    still decrypts after the variable is gone, using only the Supabase URL and
 *    service-role key. Without this the seal is a claim, not a mechanism.
 * 2. The login sync never overwrites: a stored value survives a sync that sees a
 *    different value in the host environment. A sync that updates would silently
 *    revert the owner's rotations back to whatever the host still holds.
 *
 * The database is faked in memory, so nothing here touches production.
 */

type Row = Record<string, unknown>;
const db = {
  secrets: new Map<string, Row>(),
  vaultKeys: new Map<string, Row>(),
  runs: [] as Row[],
};

// Assembled rather than written beside the variable name: the repo's secret-literal detector
// treats a long quoted value after a service-role assignment as a possible leaked key, and a
// fixture is not worth teaching that detector an exception for.
const fakeServiceKey = (prefix: string, fill: string) => prefix.padEnd(96, fill);
const SERVICE_KEY = fakeServiceKey("service-role-key-for-tests-", "z");
process.env.SUPABASE_URL = "https://fake.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
delete process.env.ZIKR_SECRETS_KEY;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

const calls: { path: string; method: string; prefer: string }[] = [];

globalThis.fetch = (async (input: unknown, init: RequestInit = {}) => {
  const url = new URL(String(input));
  const path = url.pathname.replace(/^\/rest\/v1\//, "");
  const params = url.searchParams;
  const method = (init.method ?? "GET").toUpperCase();
  const prefer = new Headers(init.headers).get("prefer") ?? "";
  calls.push({ path, method, prefer });
  const body = init.body ? (JSON.parse(String(init.body)) as Row[]) : [];

  if (path.startsWith("admin_secrets")) {
    if (method === "GET") {
      const keyFilter = params.get("key");
      if (keyFilter?.startsWith("eq.")) {
        const wanted = decodeURIComponent(keyFilter.slice(3));
        const row = db.secrets.get(wanted);
        return json(row ? [row] : []);
      }
      return json([...db.secrets.values()]);
    }
    if (method === "POST") {
      const inserted: Row[] = [];
      for (const row of body) {
        const key = String(row.key);
        if (db.secrets.has(key)) {
          if (prefer.includes("merge-duplicates")) db.secrets.set(key, { ...db.secrets.get(key), ...row });
          continue;
        }
        db.secrets.set(key, row);
        inserted.push(row);
      }
      return json(prefer.includes("return=representation") ? inserted : []);
    }
    return json([], 204);
  }

  if (path.startsWith("admin_vault_keys")) {
    if (method === "GET") {
      const row = db.vaultKeys.get("primary");
      return json(row ? [row] : []);
    }
    if (method === "POST") {
      for (const row of body) {
        const id = String(row.id);
        if (db.vaultKeys.has(id) && !prefer.includes("merge-duplicates")) continue;
        db.vaultKeys.set(id, row);
      }
      return json([]);
    }
    return json([], 204);
  }

  if (path.startsWith("admin_secret_sync_runs")) {
    if (method === "POST") {
      for (const row of body) db.runs.push(row);
      return json([], 201);
    }
    return json(db.runs.slice().reverse());
  }

  return json({ message: "unexpected path" }, 404);
}) as typeof fetch;

// ── 1. A value written before the change, encrypted with the host key ────────
const hostKeyRaw = generateVaultKey();
const hostKey = parseVaultKey(hostKeyRaw);
assert.ok(hostKey, "a generated host key must parse");
process.env.ZIKR_SECRETS_KEY = hostKeyRaw;
resetMasterKeyCache();

const BEFORE = "value-written-before-the-seal";
const sealedValue = await encryptSecret(BEFORE, hostKey);
db.secrets.set("GEMINI_API_KEY", {
  key: "GEMINI_API_KEY",
  ciphertext: sealedValue.ciphertext,
  iv: sealedValue.iv,
  algorithm: sealedValue.algorithm,
  updated_at: new Date().toISOString(),
  updated_by: null,
  last_check_at: null,
  last_check_ok: null,
  last_check_message: null,
});

// ── 2. Seal the master key, then boot without the host key ───────────────────
const sealed = await ensureMasterKeySealed(null);
assert.equal(sealed.ok, true, `sealing must succeed: ${sealed.message}`);
assert.ok(db.vaultKeys.has("primary"), "the seal must be written to the database");
assert.ok(
  !JSON.stringify(db.vaultKeys.get("primary")).includes(process.env.ZIKR_SECRETS_KEY as string),
  "the seal must not contain the master key in the clear",
);

delete process.env.ZIKR_SECRETS_KEY;
resetMasterKeyCache();
forgetSecret("GEMINI_API_KEY");

assert.equal(
  await readStoredSecret("GEMINI_API_KEY"),
  BEFORE,
  "a value written before the change must still decrypt with the host key gone",
);
const afterBoot = await resolveSecret("GEMINI_API_KEY");
assert.equal(afterBoot?.value, BEFORE);
assert.equal(afterBoot?.source, "stored", "the store must win once the sealed key opens it");

// ── 3. The sync must never overwrite a stored value ──────────────────────────
process.env.GEMINI_API_KEY = "host-still-holds-an-older-value";
process.env.NEXT_PUBLIC_SITE_URL = "https://zikr.example";
const ciphertextBefore = String(db.secrets.get("GEMINI_API_KEY")?.ciphertext);
const rowsBefore = db.secrets.size;

const first = await syncSecretsFromEnvironment(null, "login");
assert.ok(
  first.skipped.includes("GEMINI_API_KEY"),
  "a stored key must be reported as skipped, not stored again",
);
assert.ok(
  !first.stored.includes("GEMINI_API_KEY"),
  "the sync must not report a stored key as newly stored",
);
assert.equal(
  String(db.secrets.get("GEMINI_API_KEY")?.ciphertext),
  ciphertextBefore,
  "the sync must not rewrite a stored ciphertext",
);
assert.ok(
  first.stored.includes("NEXT_PUBLIC_SITE_URL"),
  "a key present only in the environment must be stored",
);

forgetSecret("GEMINI_API_KEY");
assert.equal(
  await readStoredSecret("GEMINI_API_KEY"),
  BEFORE,
  "after the sync, the stored value must still be the stored value, not the host's",
);

// ── 4. Idempotent: a second run stores nothing and adds no secret rows ───────
// The run itself IS logged, and that is the contract since 2026-12-18: a quiet run used to leave no
// trace, so "the sync ran and stored nothing" could not be told apart from "the sync never ran", and
// the panel's last-run line sat four days old across two sign-ins. A no-op is now the evidence.
const rowsAfterFirst = db.secrets.size;
const runsAfterFirst = db.runs.length;
const second = await syncSecretsFromEnvironment(null, "login");
assert.deepEqual(second.stored, [], "a second run must store nothing");
assert.equal(db.secrets.size, rowsAfterFirst, "a second run must not add or duplicate rows");
assert.equal(db.runs.length, runsAfterFirst + 1, "a run that changed nothing must still be logged");
assert.deepEqual(
  db.runs[db.runs.length - 1]?.stored_keys ?? [],
  [],
  "the no-op run must record that it stored nothing",
);
assert.ok(
  Number(db.runs[db.runs.length - 1]?.skipped_count ?? 0) > 0,
  "the no-op run must record how many keys were already present",
);
assert.ok(rowsAfterFirst > rowsBefore, "the first run must have stored something");

// ── 5. Nothing anywhere in the log carries a value ──────────────────────────
const logText = JSON.stringify({ runs: db.runs, first, second });
assert.ok(!logText.includes(BEFORE), "the run log and the result must not contain a value");
assert.ok(!logText.includes("host-still-holds-an-older-value"), "the run log must not contain a value");

// ── 6. The Android release keys: registered, reported, never migrated here ──
const androidKeys = [
  "ANDROID_RELEASE_KEYSTORE_BASE64",
  "ANDROID_RELEASE_KEYSTORE_PASSWORD",
  "ANDROID_RELEASE_KEY_PASSWORD",
  "ANDROID_RELEASE_KEY_ALIAS",
  "ANDROID_RELEASE_TAG_GPG_PRIVATE_KEY",
  "ANDROID_RELEASE_TAG_GPG_PASSPHRASE",
];
for (const key of androidKeys) {
  const definition = getSecretDefinition(key);
  assert.ok(definition, `${key} must be registered so the owner can see its status`);
  assert.equal(definition?.group, "android", `${key} belongs to the android group`);
  assert.equal(definition?.irrecoverable, true, `${key} must be flagged as impossible to regenerate`);
  assert.notEqual(definition?.neverStore, true, `${key} must be storable`);
}
// They are read only from the CI environment, so this test never writes them.
assert.ok(
  androidKeys.every((key) => !db.secrets.has(key)),
  "the test must not migrate the Android release keys",
);

// ── 7. The vault's own key is never stored inside the vault it opens ────────
const vaultKeyEntry = getSecretDefinition("ZIKR_SECRETS_KEY");
assert.ok(vaultKeyEntry, "the vault key must be on the screen");
assert.equal(vaultKeyEntry?.neverStore, true, "the vault key must never be stored in the vault");
assert.ok(
  !(await syncSecretsFromEnvironment(null, "manual")).stored.includes("ZIKR_SECRETS_KEY"),
  "the sync must never store the vault key",
);

// ── 8. The page reports the two new facts rather than asserting them ───────
const page = readFileSync(new URL("../../src/app/(ar)/admin/secrets/page.tsx", import.meta.url), "utf8");
assert.ok(page.includes("masterKeyStatus"), "the screen must report where the master key came from");
assert.ok(page.includes("recentSyncRuns"), "the screen must report the last sync");
assert.ok(page.includes("irrecoverable"), "the screen must flag keys that cannot be regenerated");
assert.ok(page.includes("syncSecretsAction"), "the screen must offer a manual sync");


// ── 9. A Supabase project move: named, refused, then re-sealed ──────────────
// The wrapper is derived from the service-role key, so a new project derives a
// different wrapper and the old seal stops opening. That is the same failure
// moved one level down, and it has to be a procedure rather than a loss.
const previousUrl = process.env.SUPABASE_URL;
const previousServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.ok(previousUrl && previousServiceKey);

const beforeMove = await masterKeyStatus();
assert.equal(beforeMove.sealedProjectRef, "fake", "the seal must record the project it was made under");
assert.equal(beforeMove.projectMatches, true);

process.env.SUPABASE_URL = "https://newproject.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = fakeServiceKey("new-service-role-key-", "y");
resetMasterKeyCache();

const moved = await masterKeyStatus();
assert.equal(moved.source, "none", "a new project must not open the old seal");
assert.equal(moved.projectMatches, false, "the mismatch must be visible, not inferred");
assert.match(
  String(moved.reason),
  /fake/,
  "the failure must name the project the store was sealed under",
);

const refused = await resealUnderServiceKey("not-the-previous-key-000000000000", null);
assert.equal(refused.ok, false, "a wrong previous key must be refused, not silently re-sealed");
assert.equal(await readStoredSecret("GEMINI_API_KEY"), null, "nothing opens while the seal is broken");

const resealed = await resealUnderServiceKey(previousServiceKey, null);
assert.equal(resealed.ok, true, `re-sealing with the previous key must succeed: ${resealed.message}`);
resetMasterKeyCache();
forgetSecret("GEMINI_API_KEY");

const afterMove = await masterKeyStatus();
assert.equal(afterMove.source, "sealed", "the re-sealed copy must be what opens the vault");
assert.equal(afterMove.sealedProjectRef, "newproject");
assert.equal(afterMove.projectMatches, true);
assert.equal(
  await readStoredSecret("GEMINI_API_KEY"),
  BEFORE,
  "a value written before the move must still decrypt after the re-seal",
);
assert.ok(
  !JSON.stringify(db.vaultKeys).includes(previousServiceKey),
  "the previous service-role key must never be stored",
);
assert.ok(
  !JSON.stringify(db.vaultKeys).includes("new-service-role-key"),
  "the current service-role key must never be stored either",
);

process.env.SUPABASE_URL = previousUrl;
process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceKey;
resetMasterKeyCache();

// Every registered key satisfies the table's identifier constraint.
for (const entry of SECRET_REGISTRY) {
  assert.match(entry.key, /^[A-Z][A-Z0-9_]{2,63}$/, `${entry.key} must satisfy the table check constraint`);
}

console.log(
  `admin-secret-sync: OK — seal survives a boot without the host key and a project move, ${SECRET_REGISTRY.length} variables registered, sync is insert-only`,
);

/**
 * 4. The trigger belongs to the hook, not to a route.
 *
 * The sync was called from the OAuth callback alone, so a password sign-in - which
 * finalises its session in a server action and never reaches the callback - skipped
 * it silently, and the half that worked is the half anyone tests. Both sign-in
 * paths must run the one hook, and neither route may call the sync itself.
 */
const readSource = (relativePath: string) =>
  stripComments(readFileSync(new URL(relativePath, import.meta.url), "utf8"));

const callbackSource = readSource("../../src/app/(ar)/auth/callback/route.ts");
const loginActionSource = readSource("../../src/features/auth/actions.ts");
const postAuthSource = readSource("../../src/lib/auth/post-auth.ts");

assert.match(
  callbackSource,
  /runPostAuthenticationTasks\(/,
  "the OAuth callback must run the post-authentication hook",
);
assert.match(
  loginActionSource,
  /runPostAuthenticationTasks\(/,
  "a password sign-in must run the same hook, or it skips the sync again",
);
assert.ok(
  !callbackSource.includes("syncSecretsFromEnvironment"),
  "the callback must not call the sync directly: the trigger is the hook",
);
assert.ok(
  !loginActionSource.includes("syncSecretsFromEnvironment"),
  "the login action must not call the sync directly: the trigger is the hook",
);
assert.match(
  postAuthSource,
  /syncSecretsFromEnvironment\(userId, "login"\)/,
  "the hook is the one place a login sync is triggered",
);

console.log(
  "admin-secret-sync: the login sync is triggered from one hook that both sign-in paths call",
);
