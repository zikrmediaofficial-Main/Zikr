// A public-asset read must not start the Cloudflare runtime when a filesystem is available.
//
// On 2026-12-13 the build's page-data collection hit `SQLITE_BUSY` from workerd, and every content
// read after it aborted. The aborts fell through to repo fallback data and 384 pages were
// prerendered from it while the deploy reported success. The cause was this module asking the
// Cloudflare context for assets first, on every read, in a process that has a filesystem: that call
// starts a local workerd instance with its own SQLite state, and the build has two in one job.
//
// The order is the contract, so the order is what this test pins.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../../src/lib/server/public-asset.ts", import.meta.url), "utf8");
const body = source.slice(source.indexOf("export async function readPublicText"));

test("the disk is read before the Cloudflare assets binding", () => {
  const diskAt = body.indexOf("readFromDisk(");
  const workerAt = body.indexOf("readFromWorkerAssets(");
  assert.ok(diskAt >= 0, "readPublicText must try the disk");
  assert.ok(workerAt >= 0, "readPublicText must still have the assets fallback for the Worker");
  assert.ok(diskAt < workerAt, "the disk read must come first: the Cloudflare context starts workerd");
});

test("a read that finds nothing in either place throws instead of returning empty", () => {
  assert.match(body, /throw new Error\(/, "an unreadable asset must not become an empty document");
});

test("the Worker path is still reached when the disk read throws", () => {
  assert.match(body, /catch \{[\s\S]{0,80}text = null;/, "a filesystem-less runtime must fall through, not fail");
  assert.match(body, /if \(text === null\) text = await readFromWorkerAssets/, "the fallback must be the assets binding");
});
