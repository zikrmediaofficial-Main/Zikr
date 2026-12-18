import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { missingRequiredSecretNamesResolved } from "../../src/features/videos/services/provider-health";
import { forgetSecret } from "../../src/lib/secrets/secret-resolver";

/**
 * A value can live in the vault now, and the vault wins over the environment.
 * Code that asks `process.env` about a key the vault holds reports it missing,
 * which tells the owner his own site is unconfigured when it is configured.
 *
 * These are the three places a person met that message on 2026-12-16: the
 * provider health panel, the narration upload, and the purge route. The panel
 * is the one that matters most, because it is a statement about his secrets
 * shown to him on his own screen.
 */

const REQUIRED = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
] as const;

// 1. Behaviour: with nothing set anywhere, all four are reported missing.
for (const name of REQUIRED) {
  delete process.env[name];
  forgetSecret(name);
}
delete process.env.SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.ZIKR_SECRETS_KEY;
assert.deepEqual(await missingRequiredSecretNamesResolved(), [...REQUIRED]);

// 2. A value in the environment is found, and the others are still reported.
process.env.CLOUDINARY_CLOUD_NAME = "a-cloud";
process.env.CLOUDINARY_API_KEY = "an-api-key";
for (const name of REQUIRED) forgetSecret(name);
assert.deepEqual(
  await missingRequiredSecretNamesResolved(),
  ["SUPABASE_SERVICE_ROLE_KEY", "CLOUDINARY_API_SECRET"],
  "only the names with no value anywhere may be reported",
);

for (const name of REQUIRED) {
  delete process.env[name];
  forgetSecret(name);
}

// 3. The panel asks the resolver, not the environment.
const section = readFileSync(
  new URL("../../src/features/videos/components/provider-health-section.tsx", import.meta.url),
  "utf8",
);
assert.ok(
  section.includes("missingRequiredSecretNamesResolved"),
  "the panel must ask the resolver-backed check",
);
assert.ok(
  !/missingRequiredSecretNames\(\s*process\.env\s*\)/.test(section),
  "the panel must not ask process.env about the vault's keys",
);
assert.ok(
  !section.includes("قد تكون موجودة في بيئة GitHub Actions فقط"),
  "the panel must not explain a false absence with a guess about another environment",
);

// 4. The two routes that refused with a 503 about unconfigured storage.
for (const [path, label] of [
  ["../../src/app/api/admin/video-generation/narration-upload/route.ts", "narration upload"],
  ["../../src/app/api/admin/video-purge/route.ts", "purge"],
] as const) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  for (const name of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
    assert.ok(
      source.includes(`getSecretValue("${name}")`),
      `${label} must resolve ${name} through the vault`,
    );
    assert.ok(
      !new RegExp(`process\\.env\\.${name}\\b`).test(source),
      `${label} must not read ${name} from the environment`,
    );
  }
}

console.log(
  "secrets-read-through-resolver: OK — the panel and the two 503 routes resolve through the vault",
);
