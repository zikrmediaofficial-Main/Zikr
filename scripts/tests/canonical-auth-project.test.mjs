import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const canonical = "https://ntflviervzcsrxndbpuk.supabase.co";
const retired = /zqtssvlvmkzeeyqghqfk|https:\/\/zqtssvlvmkzeeyqghqfk\.supabase\.co/;

const files = [
  "docs/AUTH_SYSTEM_GUIDE.md",
  "src/features/auth/integrations/google-oauth.ts",
  "src/app/(ar)/auth/google/route.ts",
  "src/app/(ar)/auth/callback/route.ts",
  "src/lib/auth-enhanced.ts",
  "src/lib/env.ts",
  "supabase/config.toml",
  "wrangler.jsonc",
  "wrangler.admin.jsonc",
  ".env.example",
  ".github/workflows/deploy-cloudflare.yml",
  ".github/workflows/quality-gate.yml",
];

for (const path of files) {
  const content = readFileSync(path, "utf8");
  assert.doesNotMatch(content, retired, `${path} must not target the retired Supabase project`);
}

const guide = readFileSync("docs/AUTH_SYSTEM_GUIDE.md", "utf8");
assert.ok(guide.includes(canonical + "/auth/v1/callback"));
assert.match(guide, /GitHub sign-in status[\s\S]*does not implement a GitHub sign-in button/i);
assert.match(guide, /GitHub OAuth provider callback[\s\S]*same canonical project callback/i);

console.log("Canonical auth project: login, Google and GitHub callback documentation contain no retired project URL");
