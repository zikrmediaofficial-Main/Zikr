import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const configs = [
  "wrangler.jsonc",
  "wrangler.admin.jsonc",
  "workers/cron-trigger/wrangler.jsonc",
  "workers/queue-gateway/wrangler.jsonc",
  "wrangler.deaddb.jsonc",
];

for (const path of configs) {
  const source = readFileSync(path, "utf8");
  const block = source.match(/"observability"\s*:\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(block, /"enabled"\s*:\s*true/, `${path}: Worker observability remains enabled`);
  assert.match(
    block,
    /"redact_query_string"\s*:\s*true/,
    `${path}: request query strings must be redacted from Worker logs and traces`,
  );
  assert.doesNotMatch(
    block,
    /"redact_query_string"\s*:\s*false/,
    `${path}: an explicit false value must never override query-string redaction`,
  );
}

console.log("Cloudflare observability: query-string redaction is enabled on every maintained Worker config");
