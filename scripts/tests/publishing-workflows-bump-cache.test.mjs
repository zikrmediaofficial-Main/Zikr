import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

/**
 * A workflow that publishes site content must also retire the cache.
 *
 * On 22 December publish-social.yml ran the site publisher on its own schedule and had the rebuild
 * step but no cache bump, so a row it published was live in the database and invisible on the site
 * until the 24h TTL: the Worker keys every cached page on content_cache_version, and that workflow
 * never wrote the row. It was found by reading a workflow, not by a failure, which is the only
 * reason it did not cost a night.
 *
 * This is a file-level assertion on purpose. The next person who adds a third publishing workflow
 * gets a red test with the file's name in it, instead of a support message a week later.
 */

const PUBLISHES = "pnpm content:publish";
const RETIRES = "scripts/ci/refresh-published-pages.mjs";

const dir = ".github/workflows";
const files = readdirSync(dir).filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"));

const publishers = [];
for (const name of files) {
  const text = readFileSync(`${dir}/${name}`, "utf8");
  if (!text.includes(PUBLISHES)) continue;
  publishers.push(name);
  assert.ok(
    text.includes(RETIRES),
    `${name} runs the site publisher ("${PUBLISHES}") but never runs ${RETIRES}, so a row it publishes is live and invisible until the cache TTL. Add the cache step - and make it continue-on-error, because a stale cache is recoverable and a rolled-back publish is not.`,
  );
}

// A test that passes because it found nothing is the defect it exists to catch: if the publisher
// call is ever renamed, this must fail here rather than quietly stop checking anything.
assert.ok(
  publishers.length >= 2,
  `expected at least two workflows to publish site content (publish-site-content.yml and publish-social.yml); found ${publishers.length} (${publishers.join(", ") || "none"}). If the publisher entry point was renamed, update "${PUBLISHES}" in this test rather than deleting it.`,
);

console.log(`publishing workflows that retire the cache: ${publishers.join(", ")}`);
