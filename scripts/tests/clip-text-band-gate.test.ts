import assert from "node:assert/strict";
import { clipFrameLook, clipSafeBand, fullFrameCaptionMargin, fullFrameLook, fullFrameScrimBoxes, lookForFilmShape, SHORT_FORM_MAX_SECONDS } from "../../src/features/videos/services/full-frame-look";
import { evaluateClipTextBand, evaluateClipTextBandFrames, measureClipTextRows, type ClipTextFrame } from "../../src/features/videos/services/clip-text-band-gate";
import { planClipAyahPages } from "../../src/features/videos/services/quran-ayah-pages";
import {
  buildVideoApprovalSnapshotHashForRequest,
  inspectVideoClipApproval,
  isVideoQueueItemApprovedForPublishing,
  REQUIRED_VIDEO_APPROVAL_CHECKS,
  type VideoPublishRequestSnapshot,
} from "../../src/features/videos/services/video-publish-approval";

const WIDTH = 1080;
const HEIGHT = 1920;
const now = "2026-12-20T00:00:00.000Z";

// ---------------------------------------------------------------- the band itself

const band = clipSafeBand(HEIGHT);
assert.equal(band.top, 269, "the band top is 14% of the height");
assert.equal(band.bottom, 1248, "the band bottom is 35% of the height: 1248 on a 1920 frame");
const clipLook = clipFrameLook();

// ---------------------------------------------------------------- which band a film draws in
//
// A vertical film at or under a minute is watched in the Shorts feed, whose own interface covers the bottom
// of the frame, so it draws its caption in the clip band. Everything else keeps the film band. The look is
// resolved from the file's own shape at render time, so no film needs a second upload to be readable.

const verticalShort = lookForFilmShape({ width: 1080, height: 1920, durationSeconds: 30 });
assert.equal(verticalShort.clip, true, "a vertical film of 30 s draws with the clip band");
assert.equal(fullFrameCaptionMargin(HEIGHT, verticalShort), 672, "so its caption's bottom edge sits on 1248, not 1757");
assert.equal(HEIGHT - fullFrameCaptionMargin(HEIGHT, verticalShort), clipSafeBand(HEIGHT).bottom, "which is the band's own bottom line");

const verticalAtLimit = lookForFilmShape({ width: 1080, height: 1920, durationSeconds: SHORT_FORM_MAX_SECONDS });
assert.equal(verticalAtLimit.clip, true, "60 s is still a Short: the rule is at or under a minute");

const verticalLong = lookForFilmShape({ width: 1080, height: 1920, durationSeconds: SHORT_FORM_MAX_SECONDS + 1 });
assert.equal(verticalLong.clip, false, "a second over the limit is a watch-page film and keeps the film band");
assert.equal(fullFrameCaptionMargin(HEIGHT, verticalLong), 163, "its caption stays where the films have always drawn it");

const horizontal = lookForFilmShape({ width: 1920, height: 1080, durationSeconds: 30 });
assert.equal(horizontal.clip, false, "a horizontal film is never a Short, whatever its length");

const longEpisode = lookForFilmShape({ width: 1080, height: 1920, durationSeconds: 421 });
assert.equal(longEpisode.clip, false, "an episode over a minute keeps the film band");

const aClip = lookForFilmShape({ width: 1080, height: 1920, durationSeconds: 240, clip: true });
assert.equal(aClip.clip, true, "a clip is always the clip band, whatever its length");

const unknownDuration = lookForFilmShape({ width: 1080, height: 1920, durationSeconds: Number.NaN });
assert.equal(unknownDuration.clip, false, "a length that is not a number does not turn a film into a Short");
assert.equal(clipLook.clip, true, "the clip look says it is a clip");
assert.equal(fullFrameCaptionMargin(HEIGHT, clipLook), 672, "the clip's caption margin is 672");
assert.equal(HEIGHT - fullFrameCaptionMargin(HEIGHT, clipLook), 1248, "which puts the block's bottom edge exactly on 1248");
assert.equal(fullFrameCaptionMargin(HEIGHT, fullFrameLook({})), 163, "the film's margin is unchanged at 163");
assert.equal(clipLook.captionHeightFraction, fullFrameLook({}).captionHeightFraction, "clip mode moves the anchor, not the font size");
assert.equal(clipLook.enabled, true, "clip mode is still the full-frame look");

// ---------------------------------------------------------------- the measurement

/** A frame with a plate of one brightness and a block of "glyphs" between two rows. */
function frameWithBlock(input: { plate: number; top: number; bottom: number; text?: number }): ClipTextFrame {
  const gray = new Uint8Array(WIDTH * HEIGHT).fill(input.plate);
  const text = input.text ?? 240;
  // Strokes three pixels wide, which is what the gate measures: a run of one pixel is not a stroke and a run of
  // hundreds is a lit surface, so a synthetic line of type has to be drawn like type.
  for (let row = input.top; row <= input.bottom; row += 1) {
    for (let column = 100; column < WIDTH - 100; column += 8) {
      for (let offset = 0; offset < 3; offset += 1) gray[row * WIDTH + column + offset] = text;
    }
  }
  return { width: WIDTH, height: HEIGHT, gray };
}

// A block well inside the band passes, and the measurement reports the rows it found.
const inside = evaluateClipTextBand({ frame: frameWithBlock({ plate: 90, top: 1000, bottom: 1240 }) });
assert.equal(inside.ok, true, "a block between 1000 and 1240 is inside the band");
assert.equal(inside.minRow, 997, "the top of the measured range includes the 3 px outline");
assert.equal(inside.maxRow, 1243, "the bottom of the measured range includes the 3 px outline");

// The outline is the difference between passing and failing: a glyph body ending at 1245 is drawn to 1248 and
// passes, and one ending at 1246 is drawn to 1249 and does not. A gate that measured only the glyph body would
// pass both, and the second one has three pixels of outline under the platform's caption bar.
assert.equal(
  evaluateClipTextBand({ frame: frameWithBlock({ plate: 90, top: 1000, bottom: 1245 }) }).ok,
  true,
  "a glyph body ending at 1245 draws to exactly 1248, which is on the line",
);
const outlineOver = evaluateClipTextBand({ frame: frameWithBlock({ plate: 90, top: 1000, bottom: 1246 }) });
assert.equal(outlineOver.ok, false, "a glyph body ending at 1246 draws to 1249 and must be refused");
assert.equal(outlineOver.maxRow, 1249);
assert.match(String(outlineOver.reason), /below the band bottom 1248/);

// Below the band: the defect this gate exists for.
const low = evaluateClipTextBand({ frame: frameWithBlock({ plate: 90, top: 1300, bottom: 1500 }) });
assert.equal(low.ok, false, "text in the covered zone is refused");
assert.match(String(low.reason), /below the band bottom 1248/);

// Above the band: the platform draws over the top of a Reels frame too.
const high = evaluateClipTextBand({ frame: frameWithBlock({ plate: 90, top: 100, bottom: 200 }) });
assert.equal(high.ok, false, "text under the top overlay is refused");
assert.match(String(high.reason), /above the band top 269/);

// A bright plate with no text in the frame is a refusal, not a pass. The absolute threshold alone would have
// found the plate; the row-relative test is what stops a dawn sky from being read as a line of verse.
const brightPlate = frameWithBlock({ plate: 232, top: 0, bottom: 0, text: 232 });
const noText = evaluateClipTextBand({ frame: brightPlate });
assert.equal(noText.ok, false, "a frame with no text cannot be shown to sit inside the band");
assert.match(String(noText.reason), /no caption text found/);
assert.equal(measureClipTextRows(brightPlate).minRow, null);

// A real caption on a bright plate: the plate is 232 in the picture and 116 where the scrim darkens it, and the
// glyphs are 240. Both halves of the test matter here - the glyphs stand above their row, and the 232 rows above
// and below the band do not register as ink even though they are brighter than the absolute threshold.
const scrimmedBright = (() => {
  const gray = new Uint8Array(WIDTH * HEIGHT).fill(232);
  for (let row = 560; row < 1440; row += 1) {
    for (let column = 0; column < WIDTH; column += 1) gray[row * WIDTH + column] = 116;
  }
  for (let row = 1100; row <= 1240; row += 1) {
    for (let column = 100; column < WIDTH - 100; column += 8) {
      for (let offset = 0; offset < 3; offset += 1) gray[row * WIDTH + column + offset] = 240;
    }
  }
  return { width: WIDTH, height: HEIGHT, gray };
})();
const brightWithText = evaluateClipTextBand({ frame: scrimmedBright });
assert.equal(brightWithText.ok, true, "a bright plate does not hide the caption: " + String(brightWithText.reason));
assert.equal(brightWithText.minRow, 1097, "and the bright rows outside the band are not measured as text");

// Every sampled frame is measured, and the first one outside the band is the verdict.
const sampled = evaluateClipTextBandFrames(
  [frameWithBlock({ plate: 90, top: 1000, bottom: 1200 }), frameWithBlock({ plate: 90, top: 1000, bottom: 1400 })],
  { labels: ["start", "end"] },
);
assert.equal(sampled.ok, false, "a clip that is only low at its end is still a clip that is low");
assert.match(String(sampled.reason), /^end: /);
assert.equal(
  evaluateClipTextBandFrames([frameWithBlock({ plate: 90, top: 1000, bottom: 1200 })]).ok,
  true,
  "one clean frame passes when it is the only one",
);
assert.equal(evaluateClipTextBandFrames([]).ok, false, "no frames is not a pass");

// ---------------------------------------------------------------- the scrim

const BOX = /y=(\d+):w=\d+:h=(\d+):color=black@([\d.]+)/g;

/** The alpha the drawboxes put on each row, which is what the picture actually gets. */
function alphaPerRow(boxes: string[], height: number): number[] {
  const alpha = new Array<number>(height).fill(0);
  for (const box of boxes) {
    BOX.lastIndex = 0;
    const match = BOX.exec(box);
    if (!match) continue;
    const from = Number(match[1]);
    const to = Math.min(height, from + Number(match[2]));
    const value = Number(match[3]);
    for (let row = from; row < to; row += 1) alpha[row] = Math.max(alpha[row], value);
  }
  return alpha;
}

function largestStep(alpha: number[], from: number, to: number): number {
  let largest = 0;
  for (let row = Math.max(1, from); row < Math.min(alpha.length, to); row += 1) {
    largest = Math.max(largest, Math.abs(alpha[row] - alpha[row - 1]));
  }
  return largest;
}

// The film's scrim is unchanged: it still runs solid to the bottom edge.
const filmAlpha = alphaPerRow(fullFrameScrimBoxes({ width: WIDTH, height: HEIGHT, look: fullFrameLook({}) }), HEIGHT);
assert.equal(filmAlpha[HEIGHT - 1], 0.5, "the film's scrim is still solid at the bottom edge");
assert.equal(filmAlpha[1400], 0.5, "and solid through the band under the caption");
// The film's ramp is unchanged, including the one thing about it that is not continuous: its first slice opens at
// a quarter of the opacity rather than at nothing, so there is a 12.5% step at the top of its feather. That is the
// shipped look and this change does not touch it; it is recorded here so the clip's ramp can be held to a stricter
// standard without the film's numbers moving.
assert.ok(Math.abs(filmAlpha[1229] - filmAlpha[1228]) > 0.1, "the film's feather still opens at a quarter opacity");
assert.ok(largestStep(filmAlpha, 1240, 1340) <= 0.05, "and the rest of the film's ramp is continuous");

// The clip's scrim: no edge at the safe line, and nothing at the bottom of the frame.
const clipAlpha = alphaPerRow(fullFrameScrimBoxes({ width: WIDTH, height: HEIGHT, look: clipLook }), HEIGHT);
assert.equal(clipAlpha[1247], 0.5, "the band is at full strength where the caption's bottom edge is");
assert.ok(clipAlpha[1248] >= 0.48, "and still at almost full strength on the safe line itself, where the falloff begins");
assert.equal(clipAlpha[HEIGHT - 1], 0, "the scrim has faded out before the bottom of the frame");
assert.equal(clipAlpha[100], 0, "and it does not reach the top of the frame");
assert.ok(clipAlpha[1300] < 0.5 && clipAlpha[1300] > 0, "the falloff below the safe line is gradual, not a step");
// This is the measurement the whole change is for: the largest change between two adjacent rows anywhere near the
// safe line is under a fifth of a percent per row, so there is no horizontal line for a bright plate to show.
assert.ok(
  largestStep(clipAlpha, 1100, 1500) <= 0.02,
  "no row-to-row alpha step anywhere around the safe line: largest is " + largestStep(clipAlpha, 1100, 1500).toFixed(4),
);
assert.ok(largestStep(clipAlpha, 500, 700) <= 0.05, "and the rise above the band is continuous too");

// ---------------------------------------------------------------- the clip's own card plan

const ayahs = [
  { ayahNumber: 1, text: "الآية الأولى من السورة" },
  { ayahNumber: 2, text: "الآية الثانية وهي أطول قليلاً من الأولى" },
  { ayahNumber: 3, text: "الآية الثالثة" },
];
const clipPlan = planClipAyahPages(ayahs, { fromAyah: 2, toAyah: 2 }, { lineChars: 34, linesPerPage: 3 });
assert.equal(clipPlan.pages.length, 1, "one ayah is one card, whatever the film's page count was");
assert.equal(clipPlan.text, ayahs[1].text, "the clip's caption text is that ayah's text, token for token");
assert.equal(clipPlan.pageAyahs[0].ayahNumber, 2);
assert.ok(!clipPlan.pages.join(" ").includes("الثالثة"), "the neighbouring ayah is not in the plan, so it cannot be drawn");
assert.equal(
  planClipAyahPages(ayahs, { fromAyah: 1, toAyah: 3 }, { lineChars: 34, linesPerPage: 3 }).pages.length,
  1,
  "a clip covering the whole chapter keeps the film's plan",
);
assert.throws(
  () => planClipAyahPages(ayahs, { fromAyah: 7, toAyah: 8 }, { lineChars: 34, linesPerPage: 3 }),
  /carries none of them/,
  "a window outside the film is refused rather than silently empty",
);

// ---------------------------------------------------------------- the inherited approval

const checks = Object.fromEntries(REQUIRED_VIDEO_APPROVAL_CHECKS.map((key) => [key, true])) as Record<string, true>;
const tanzil = "النص: Tanzil Quran Text (Uthmani) 1.1 — https://tanzil.net — CC BY 3.0";
const credits = "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: مشاري راشد العفاسي\n" + tanzil;
const parentUrl = "https://www.youtube.com/watch?v=gyygzU-nqUI";

const parentBase = {
  status: "completed",
  category: "quran",
  video_url: "https://res.cloudinary.com/dcuveyab9/video/upload/v1797602316/auto-friday-quran-2026-12-18.mp4",
  source_hash: "source-hash",
  content_hash: "content-hash",
  template_version: "template-1.1.24",
  content: {
    audience: "general",
    quranAyahs: ayahs.map((ayah) => ({ ayahNumber: ayah.ayahNumber, text: ayah.text })),
  },
};
const parentHash = buildVideoApprovalSnapshotHashForRequest(parentBase as VideoPublishRequestSnapshot);
assert.ok(parentHash, "the parent fixture must produce an approval fingerprint");
const parentRequest = {
  ...parentBase,
  content: {
    ...parentBase.content,
    approvalStatus: "approved",
    approvalReviewerId: "admin-user-1",
    approvalReviewedAt: now,
    approvalSnapshotHash: parentHash,
    qualityReview: { ...checks, reviewedAt: now, mode: "human", reviewerId: "admin-user-1" },
  },
} as VideoPublishRequestSnapshot;

const clipBlock = {
  parentRequestId: "request-parent-1",
  parentApprovalSnapshotHash: parentHash,
  parentUrl,
  fromAyah: 2,
  toAyah: 2,
  text: ayahs[1].text,
  caption: ayahs[1].text + "\nالفيديو الكامل: " + parentUrl + "\n" + credits,
};
const clipRequest = {
  status: "completed",
  category: "quran",
  video_url: "https://res.cloudinary.com/dcuveyab9/video/upload/v1797602400/clip-ayah02.mp4",
  source_hash: "clip-source-hash",
  content_hash: "clip-content-hash",
  template_version: "template-1.1.24",
  content: { audience: "general", clip: clipBlock },
} as VideoPublishRequestSnapshot;

const approvedClip = inspectVideoClipApproval({
  contentId: "request-clip-1",
  queuedVideoUrl: clipRequest.video_url,
  request: clipRequest,
  parentRequest,
});
assert.equal(approvedClip.approved, true, "an approved film's clip inherits the approval: " + String(approvedClip.reason));
assert.equal(approvedClip.approvalStatus, "inherited_from_parent");

// The same verdict from the two entry points the queue actually calls.
assert.equal(
  isVideoQueueItemApprovedForPublishing({
    contentType: "video_clip",
    contentId: "request-clip-1",
    queuedVideoUrl: clipRequest.video_url,
    request: clipRequest,
    parentRequest,
  }),
  true,
);

// No parent approval: the clip is refused, so a clip cannot launder an unapproved film.
assert.equal(
  inspectVideoClipApproval({
    contentId: "request-clip-1",
    queuedVideoUrl: clipRequest.video_url,
    request: clipRequest,
    parentRequest: { ...parentRequest, content: { ...parentBase.content, approvalStatus: "pending" } } as VideoPublishRequestSnapshot,
  }).approved,
  false,
  "a parent that is not approved cannot hand out an approval",
);

// No parent at all: a refusal, not a pass.
assert.equal(
  inspectVideoClipApproval({ contentId: "request-clip-1", queuedVideoUrl: clipRequest.video_url, request: clipRequest, parentRequest: null }).approved,
  false,
  "a clip whose film cannot be read is refused",
);

// The parent was re-rendered after the clip was cut, so the fingerprint the clip carries is stale.
const rerenderedParent = { ...parentRequest, video_url: parentRequest.video_url + "?v=2" } as VideoPublishRequestSnapshot;
assert.equal(
  inspectVideoClipApproval({ contentId: "request-clip-1", queuedVideoUrl: clipRequest.video_url, request: clipRequest, parentRequest: rerenderedParent }).approved,
  false,
  "a re-rendered film invalidates the clips cut from the old master",
);

// The words drifted: the clip claims ayah 2 but draws different words.
const driftedClip = {
  ...clipRequest,
  content: { audience: "general", clip: { ...clipBlock, text: "كلمات أخرى تماماً" } },
} as VideoPublishRequestSnapshot;
assert.equal(
  inspectVideoClipApproval({ contentId: "request-clip-1", queuedVideoUrl: clipRequest.video_url, request: driftedClip, parentRequest }).approved,
  false,
  "an approval covers words, and these are not the approved words",
);

// The credits did not survive into the clip's caption: the parent's approval does not cover a caption that
// dropped the licence lines.
const uncaptionedClip = {
  ...clipRequest,
  content: { audience: "general", clip: { ...clipBlock, caption: ayahs[1].text + "\nالفيديو الكامل: " + parentUrl } },
} as VideoPublishRequestSnapshot;
const missingCredit = inspectVideoClipApproval({
  contentId: "request-clip-1",
  queuedVideoUrl: clipRequest.video_url,
  request: uncaptionedClip,
  parentRequest,
});
assert.equal(missingCredit.approved, false, "a clip that dropped the credits is refused");
assert.match(String(missingCredit.reason), /Quran Foundation/);

// The pointer back to the film is part of what a clip is.
const noPointerClip = {
  ...clipRequest,
  content: { audience: "general", clip: { ...clipBlock, caption: ayahs[1].text + "\n" + credits } },
} as VideoPublishRequestSnapshot;
assert.equal(
  inspectVideoClipApproval({ contentId: "request-clip-1", queuedVideoUrl: clipRequest.video_url, request: noPointerClip, parentRequest }).approved,
  false,
  "a clip whose description does not point at the full film is refused",
);

// The queue row naming a different FILE than the request is the defect the film gate already refuses.
//
// The fixture used to append "?other" to the URL, which was a different string and the same file: the
// comparison was on strings, so it passed for the wrong reason. Since the gate compares files (a
// release copy and a Cloudinary render of one film are one master), the fixture has to name a
// different file for this assertion to be about what it says it is about.
assert.equal(
  inspectVideoClipApproval({ contentId: "request-clip-1", queuedVideoUrl: String(clipRequest.video_url).replace(/\.mp4$/, "-other.mp4"), request: clipRequest, parentRequest }).approved,
  false,
  "the queue row and the request have to name the same file",
);
// And the same file behind a cache-busting query is still the same file, which is the case the string
// comparison got wrong in the other direction.
assert.equal(
  inspectVideoClipApproval({ contentId: "request-clip-1", queuedVideoUrl: String(clipRequest.video_url) + "?v=2", request: clipRequest, parentRequest }).approved,
  true,
  "a query string does not make it a different film",
);

console.log("clip-text-band-gate: ok");
