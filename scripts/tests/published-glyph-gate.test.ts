import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { checkPublishedVideoGlyphs, glyphSamplePoints, guardPublishedVideoGlyphs } from "../../src/features/social/services/published-glyph-gate";

const fixtureDir = path.join(process.cwd(), "scripts", "tests", "fixtures", "poster-glyphs");
const frameOf = (prefix: string) => {
  const name = readdirSync(fixtureDir).filter((f) => f.startsWith(prefix) && f.endsWith(".png"))[0];
  const png = PNG.sync.read(readFileSync(path.join(fixtureDir, name)));
  const gray = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) gray[i] = png.data[p];
  return { width: png.width, height: png.height, gray };
};
const bad = frameOf("bad-");
const good = frameOf("good-");

// Three sample points, start and middle and end, not one.
const points = glyphSamplePoints(25.3);
assert.deepEqual(points.map((p) => p.label), ["start", "middle", "end"]);
assert.ok(points[0].seconds < 2, "start sample is in the first seconds");
assert.ok(Math.abs(points[1].seconds - 12.65) < 0.01, "middle sample is the middle");
assert.ok(points[2].seconds > 24 && points[2].seconds < 25.3, "end sample is the end card, not the middle");
assert.equal(glyphSamplePoints(0.4).length, 1, "a very short video gets one sample, not three impossible ones");

// A video that is clean at the start and boxes at the end is blocked, and the
// failure names the sample.
const blocked = await checkPublishedVideoGlyphs({
  durationSeconds: 25.3,
  extract: async (seconds) => (seconds > 20 ? bad : good),
});
assert.equal(blocked.status, "tofu");
if (blocked.status === "tofu") {
  assert.equal(blocked.sample.label, "end");
  assert.ok(blocked.report.boxRow >= 4);
}

// All clean: publishes.
const clean = await checkPublishedVideoGlyphs({ durationSeconds: 25.3, extract: async () => good });
assert.equal(clean.status, "ok");

// A transient extraction failure is not evidence of tofu: retried once, then
// reported as unverified and NOT blocked.
let attempts = 0;
const flaky = await checkPublishedVideoGlyphs({
  durationSeconds: 25.3,
  extract: async () => {
    attempts += 1;
    if (attempts === 1) throw new Error("HTTP 503 from the CDN");
    return good;
  },
});
assert.equal(flaky.status, "ok", "one retry per sample recovers a transient error");
assert.equal(attempts, 4, "the failing sample was retried once, the other two were read once each");

const dead = await checkPublishedVideoGlyphs({
  durationSeconds: 25.3,
  extract: async () => { throw new Error("network unreachable"); },
});
assert.equal(dead.status, "unverified");
if (dead.status === "unverified") assert.equal(dead.failed.length, 3, "every sample named, not silently dropped");

// The guard the publish path calls: blocks tofu, lets a network failure through
// with a loud line rather than stopping the publisher.
const lines: string[] = [];
const guardBlocked = await guardPublishedVideoGlyphs({
  videoId: "row-1", videoUrl: "https://example.invalid/a.mp4", durationSeconds: 25.3,
  log: (l) => lines.push(l), extract: async (s) => (s > 20 ? bad : good),
});
assert.equal(guardBlocked.blocked, true);
assert.ok(lines.some((l) => l.includes("BLOCKED") && l.includes("row-1") && l.includes("end")));

const guardUnverified = await guardPublishedVideoGlyphs({
  videoId: "row-2", videoUrl: "https://example.invalid/b.mp4", durationSeconds: 25.3,
  log: (l) => lines.push(l), extract: async () => { throw new Error("503"); },
});
assert.equal(guardUnverified.blocked, false, "a provider hiccup must not stop publishing");
assert.ok(lines.some((l) => l.includes("row-2") && l.includes("unverified")));

const guardDurationFails = await guardPublishedVideoGlyphs({
  videoId: "row-3", videoUrl: "https://example.invalid/c.mp4",
  readDuration: async () => { throw new Error("ffprobe failed"); },
  log: (l) => lines.push(l), extract: async () => good,
});
assert.equal(guardDurationFails.blocked, false);
assert.ok(lines.some((l) => l.includes("row-3") && l.includes("duration unreadable")));

console.log("published-glyph-gate: ok — " + points.map((p) => p.label + "@" + p.seconds).join(", "));

// A gate that is blind on every row must not look like a gate that passes.
{
  const { publishedGlyphGateState, resetPublishedGlyphGateState, PUBLISHED_GLYPH_GATE_BLIND_LIMIT } = await import("../../src/features/social/services/published-glyph-gate");
  const blindLines: string[] = [];
  const blind = (id: string) => guardPublishedVideoGlyphs({
    videoId: id, videoUrl: "https://example.invalid/" + id + ".mp4", durationSeconds: 25.3,
    log: (l) => blindLines.push(l), extract: async () => { throw new Error("503"); },
  });
  resetPublishedGlyphGateState();
  assert.equal(PUBLISHED_GLYPH_GATE_BLIND_LIMIT, 3);
  assert.equal((await blind("b1")).blocked, false, "one blind row is a transient");
  assert.equal(publishedGlyphGateState().consecutiveUnverified, 1);
  assert.equal((await blind("b2")).blocked, false, "two blind rows is still a transient");
  await assert.rejects(blind("b3"), /glyph gate is blind: 3 consecutive rows/, "the third blind row fails the run loudly");
  assert.ok(blindLines.some((l) => l.includes("BLIND") && l.includes("extractor is broken")));

  // A row that actually reads pixels resets the count: either a clean one or one
  // that caught boxes proves the extractor works.
  resetPublishedGlyphGateState();
  await blind("c1");
  await blind("c2");
  await guardPublishedVideoGlyphs({
    videoId: "c3", videoUrl: "https://example.invalid/c3.mp4", durationSeconds: 25.3,
    log: () => {}, extract: async () => good,
  });
  assert.equal(publishedGlyphGateState().consecutiveUnverified, 0, "a verified row resets the count");
  assert.equal((await blind("c4")).blocked, false, "and the next blind row starts again at one");

  resetPublishedGlyphGateState();
  await blind("d1");
  await guardPublishedVideoGlyphs({
    videoId: "d2", videoUrl: "https://example.invalid/d2.mp4", durationSeconds: 25.3,
    log: () => {}, extract: async (s) => (s > 20 ? bad : good),
  });
  assert.equal(publishedGlyphGateState().consecutiveUnverified, 0, "catching tofu also resets: the gate was reading pixels");
  resetPublishedGlyphGateState();
  console.log("blind-gate counter: ok");
}

// Every platform that uploads a video must pass the same gate. The gate exists because a
// master with boxes shipped, and a platform path without the call is the door nobody
// watches: TikTok published ungated until it was added here.
{
  const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
  for (const platform of ["facebook", "youtube", "tiktok"]) {
    const at = publishing.indexOf(`assertPublishableVideoUrl(item.video_url, "${platform}")`);
    assert.ok(at > 0, "the " + platform + " path still resolves its media url");
    const after = publishing.slice(at, at + 700);
    assert.ok(
      after.includes("guardPublishedVideoGlyphs({"),
      "the " + platform + " path runs the glyph gate before it uploads",
    );
  }
  console.log("glyph gate call sites: ok — facebook, youtube, tiktok");
}
