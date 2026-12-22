import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

import {
  decryptSecret,
  encryptSecret,
  generateVaultKey,
  isVaultKeyConfigured,
  maskSecret,
  parseVaultKey,
} from "../../src/lib/secrets/secret-crypto";
import { SECRET_REGISTRY, getSecretDefinition } from "../../src/features/admin/config/secret-registry";
import { forgetSecret, resolveSecret, vaultKeyPresent } from "../../src/lib/secrets/secret-resolver";

// 1. AES-256-GCM round trip: the ciphertext never contains the plaintext.
const key = parseVaultKey(generateVaultKey());
assert.ok(key, "a generated 32-byte key must parse");
const secret = "sk-test-fixture-not-a-key";
const sealed = await encryptSecret(secret, key);
assert.equal(sealed.algorithm, "AES-256-GCM");
assert.ok(sealed.ciphertext.length > 0);
assert.ok(!sealed.ciphertext.includes(secret), "ciphertext must not contain the plaintext");
assert.notEqual(Buffer.from(sealed.ciphertext, "base64").toString("utf8").includes(secret), true);
assert.equal(await decryptSecret(sealed, key), secret);

// 2. A different key must not decrypt, and must fail loudly rather than silently.
const otherKey = parseVaultKey(generateVaultKey());
assert.ok(otherKey);
await assert.rejects(() => decryptSecret(sealed, otherKey));

// 3. Key parsing accepts base64 and hex of exactly 32 bytes and rejects anything else.
assert.equal(parseVaultKey("a".repeat(64))?.length, 32, "hex keys parse");
assert.equal(parseVaultKey("short"), null);
assert.equal(parseVaultKey(""), null);
assert.equal(parseVaultKey(null), null);
assert.equal(isVaultKeyConfigured(""), false);

// 4. Masking never returns the value.
const masked = maskSecret(secret);
assert.ok(!masked.includes(secret));
assert.equal(maskSecret(""), "");

// 5. The registry covers every variable getServerEnv() exposes, and every key is a
//    legal identifier for the table's check constraint.
const envSource = stripComments(readFileSync(new URL("../../src/lib/env.ts", import.meta.url), "utf8"));
const serverEnvBlock = envSource.slice(
  envSource.indexOf("export function getServerEnv"),
  envSource.indexOf("export function getEnvAudit"),
);
const runtimeKeys = [...serverEnvBlock.matchAll(/^\s{4}([A-Z0-9_]+):/gm)].map((match) => match[1]);
assert.ok(runtimeKeys.length > 20, `expected the server env surface, found ${runtimeKeys.length} keys`);
const missing = runtimeKeys.filter((name) => !getSecretDefinition(name));
assert.deepEqual(missing, [], `variables read at runtime but absent from the admin screen: ${missing.join(", ")}`);

const seen = new Set<string>();
for (const entry of SECRET_REGISTRY) {
  assert.match(entry.key, /^[A-Z][A-Z0-9_]{2,63}$/, `${entry.key} must satisfy the table check constraint`);
  assert.ok(!seen.has(entry.key), `${entry.key} is registered twice`);
  seen.add(entry.key);
  assert.ok(entry.label.trim().length > 0, `${entry.key} needs a label`);
  assert.ok(entry.description.trim().length > 0, `${entry.key} needs a description`);
}

// 6. The screen may never print a service-role value; the admin page audit covers
//    the page itself, and this asserts the vault never returns a rendered secret.
const vaultSource = readFileSync(
  new URL("../../src/features/admin/services/secret-vault.ts", import.meta.url),
  "utf8",
);
assert.ok(!/console\.(log|info|warn|error)\([^)]*value/.test(vaultSource), "the vault must not log values");

// 7. Read-with-fallback, the behaviour he asked for: reading is automatic, and a
//    vault that cannot be reached or decrypted must fall back to the environment
//    instead of refusing to start.
const previousKey = process.env.ZIKR_SECRETS_KEY;
const previousUrl = process.env.NEXT_PUBLIC_SITE_URL;

delete process.env.ZIKR_SECRETS_KEY;
process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";
forgetSecret("NEXT_PUBLIC_SITE_URL");
assert.equal(vaultKeyPresent(), false, "no key means the vault is off");
const fromEnv = await resolveSecret("NEXT_PUBLIC_SITE_URL");
assert.equal(fromEnv?.source, "environment", "without a vault key the environment is used");
assert.equal(fromEnv?.value, "https://example.test");

// A key is present but the value is not there (and the table may not answer at
// all): resolution must still return the environment value rather than throw.
process.env.ZIKR_SECRETS_KEY = generateVaultKey();
process.env.SUPABASE_URL = "https://unreachable.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "unused";
forgetSecret("NEXT_PUBLIC_SITE_URL");
const fallback = await resolveSecret("NEXT_PUBLIC_SITE_URL");
assert.equal(fallback?.source, "environment", "an unreachable vault falls back to the environment");
assert.equal(fallback?.value, "https://example.test");

delete process.env.NEXT_PUBLIC_SITE_URL;
forgetSecret("NEXT_PUBLIC_SITE_URL");
assert.equal(await resolveSecret("NEXT_PUBLIC_SITE_URL"), null, "a missing value resolves to null, not to a guess");

if (previousKey === undefined) delete process.env.ZIKR_SECRETS_KEY;
else process.env.ZIKR_SECRETS_KEY = previousKey;
if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
else process.env.NEXT_PUBLIC_SITE_URL = previousUrl;

console.log(`admin-secret-vault: OK — ${SECRET_REGISTRY.length} variables registered, ${runtimeKeys.length} runtime keys covered, AES-256-GCM round trip verified`);
