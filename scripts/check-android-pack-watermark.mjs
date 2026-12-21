#!/usr/bin/env node
// The Android release must not build from a pack whose migration watermark is absent or stale.
//
// scripts/lib/android-pack-freshness.mjs already refuses both cases, and until now nothing called
// it: the only reference was its own test. So a build could ship an eighteen-day-old corpus and
// report success, which is exactly what happened - the pack main carried was the 3 December one
// with 2,964 of 36,296 hadith rows.
//
// This is a read. No network, no database, no write: it opens the committed manifest and asks the
// library whether the watermark matches the migration inventory of this checkout. A release that
// cannot prove its pack is current should fail here, before anything expensive runs.

import { readFileSync } from "node:fs";
import { assertFreshAndroidPack } from "./lib/android-pack-freshness.mjs";

const MANIFEST = "public/offline-content/v1/manifest.json";

let manifest;
try {
  manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
} catch (error) {
  console.error(`::error::Cannot read ${MANIFEST}: ${error.message}`);
  process.exit(1);
}

try {
  const latest = assertFreshAndroidPack(manifest);
  console.log(
    `Android data pack ${manifest.version ?? "(unknown version)"} is verified through migration ${latest}.`,
  );
} catch (error) {
  console.error(`::error::${error.message}`);
  process.exit(1);
}
