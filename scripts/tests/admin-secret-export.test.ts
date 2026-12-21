import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

import {
  buildSecretsExport,
  escapeEnvValue,
  exportFilename,
  type ExportEntry,
} from "../../src/lib/secrets/secret-export";

/**
 * The plaintext export is the most dangerous file the project can produce, so
 * this test pins the parts that make it safe to hand over: a warning that reads
 * as a warning, a filename that cannot collide, values that survive an env file,
 * and a route that keeps the file in memory only.
 */

const at = new Date("2026-12-13T09:15:00.000Z");
const entries: ExportEntry[] = [
  { key: "GEMINI_API_KEY", value: "AIza-safe-looking-value", source: "stored" },
  { key: "CLOUDINARY_API_SECRET", value: 'has "quotes" and spaces', source: "stored" },
  { key: "MULTILINE_TOKEN", value: "line-one\nline-two", source: "environment" },
  { key: "ZIKR_SECRETS_KEY", value: "bWFzdGVyLWtleS12YWx1ZS0zMi1ieXRlcw==", source: "environment" },
];

const body = buildSecretsExport(entries, at);

// 1. The file says what it is, in both languages, before any key.
const warningIndex = body.indexOf("LIVE CREDENTIALS");
assert.ok(warningIndex >= 0, "the file must carry a live-credentials warning");
assert.ok(warningIndex < body.indexOf("GEMINI_API_KEY"), "the warning must come before the first key");
assert.ok(body.includes("أي شخص أو برنامج يقرأ الملف يستطيع أن"), "the warning must also be in Arabic");
assert.ok(body.includes("password manager"), "the file must say where it belongs");
assert.ok(body.includes("2026-12-13T09:15:00.000Z"), "the file must be stamped with when it was made");

// 2. Counts are stated, and the two sections are separated.
assert.ok(body.includes("Keys: 4 (2 from the encrypted store, 2 from the host environment)"));
assert.ok(body.includes("From the encrypted store (2)"));
assert.ok(body.includes("Only in the host environment (2)"));

// 3. Every non-comment line is a valid env assignment, and values survive.
const valueLines = body.split("\n").filter((line) => line.trim().length > 0 && !line.startsWith("#"));
assert.equal(valueLines.length, entries.length, "one line per key, nothing else");
for (const line of valueLines) {
  assert.match(line, /^[A-Z][A-Z0-9_]{2,63}=.+$/, `not a valid env assignment: ${line}`);
}
assert.ok(body.includes("GEMINI_API_KEY=AIza-safe-looking-value"), "a bare value stays bare");
assert.ok(
  body.includes('CLOUDINARY_API_SECRET="has \\"quotes\\" and spaces"'),
  "a value with spaces and quotes is quoted and escaped",
);
assert.ok(body.includes("MULTILINE_TOKEN=\"line-one\\nline-two\""), "a newline is escaped, not broken across lines");

// 4. Escaping round-trips the characters that would break a file.
assert.equal(escapeEnvValue("plain-token_123"), "plain-token_123");
assert.equal(escapeEnvValue("a b"), '"a b"');
assert.equal(escapeEnvValue('a"b'), '"a\\"b"');
assert.equal(escapeEnvValue("a\\b"), '"a\\\\b"');
assert.equal(escapeEnvValue("a\nb"), '"a\\nb"');
assert.equal(escapeEnvValue(""), '""');

// 5. Filenames are timestamped, sortable, and two exports cannot collide.
assert.equal(exportFilename(at), "zikr-keys-20261213-091500.txt");
assert.notEqual(
  exportFilename(at),
  exportFilename(new Date("2026-12-13T09:15:01.000Z")),
  "two exports a second apart must not share a name",
);

// 6. The route keeps the file in memory and guards the download.
const route = stripComments(stripComments(readFileSync(new URL("../../src/app/api/admin/secrets/export/route.ts", import.meta.url), "utf8")));
assert.ok(route.includes('requireAdminApi("settings.manage")'), "the route must require the admin permission");
assert.ok(route.includes("signInWithPassword"), "the route must re-authenticate with the password");
assert.ok(route.includes("REAUTH_WINDOW_SECONDS"), "the route must bound how old a sign-in can be");
assert.ok(route.includes("getTrustedAuthOrigin"), "the route must check the request origin");
assert.ok(route.includes("no-store"), "the response must not be cacheable");
assert.ok(route.includes("content-disposition"), "the response must download as a file");
assert.ok(route.includes("admin_secret_exports"), "the route must record that an export happened");
assert.ok(route.includes("key_count"), "the audit must record how many keys");
assert.ok(!/console\.(log|info|warn|error)/.test(route), "the export route must write no log line");
assert.ok(!/from ["']node:fs["']|writeFile|createWriteStream/.test(route), "the export must never touch a file");
assert.ok(
  !/key_name|key_names|keys:\s*\[/.test(route),
  "the audit row must never carry which keys were exported",
);

// 7. The screen explains what the file is for and warns before the button.
const page = stripComments(readFileSync(new URL("../../src/app/(ar)/admin/secrets/page.tsx", import.meta.url), "utf8"));
assert.ok(page.includes('action="/api/admin/secrets/export"'), "the screen must post to the export route");
assert.ok(page.includes('name="password"'), "the screen must ask for the password");
assert.ok(page.includes("مدير كلمات مرور"), "the screen must say where the file belongs");
assert.ok(page.includes("لو ضاع الموقع"), "the screen must say what the file is for");

console.log("admin-secret-export: OK — warning, escaping, timestamped name, memory-only route, count-only audit");
