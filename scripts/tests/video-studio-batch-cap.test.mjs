import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const studio = stripComments(readFileSync(new URL("../../src/features/admin/video-studio/components/admin-video-studio-client.tsx", import.meta.url), "utf8"));

// The studio's cap is the shared daily target now, not a studio-local number, so
// the contract binds it to the one source of truth instead of to a literal.
assert.ok(studio.includes("const DAILY_SHORT_VIDEO_CAP = MAX_VIDEO_DAILY_TARGET"));
assert.ok(studio.includes('from "@/features/videos/config/daily-target"'));
assert.ok(studio.includes("if (plans.length >= DAILY_SHORT_VIDEO_CAP) break"));
assert.ok(studio.includes("data.sources[0] as Source | undefined"));
assert.ok(
  !studio.includes("slice(0, 2)"),
  "The studio must not recreate the former multi-item burst."
);
assert.ok(studio.includes("دفعة اليوم المضبوطة"));

console.log("Video Studio daily batch cap contract passed.");
