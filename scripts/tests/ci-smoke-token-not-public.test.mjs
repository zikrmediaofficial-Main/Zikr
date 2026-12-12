/**
 * The CI smoke header value is what the zone's firewall skip rule matches on. A repository
 * variable is readable by anyone on a public repository, so the value must come from a secret.
 * This pins the rule: no workflow may read it from vars, and every reader uses secrets.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const dir = ".github/workflows";
let readers = 0;
for (const file of readdirSync(dir).filter((name) => name.endsWith(".yml"))) {
  const text = readFileSync(`${dir}/${file}`, "utf8");
  assert.ok(!/vars\.ZIKR_CI_SMOKE_TOKEN/.test(text), `${file} reads the smoke token from a public variable`);
  for (const match of text.matchAll(/ZIKR_CI_SMOKE_TOKEN:\s*(\$\{\{[^}]*\}\})/g)) {
    readers += 1;
    assert.match(match[1], /secrets\.ZIKR_CI_SMOKE_TOKEN/, `${file}: smoke token must come from secrets`);
  }
}
assert.ok(readers > 0, "at least one workflow still carries the smoke token");
console.log("ci-smoke-token-not-public: " + readers + " readers, all from secrets");
