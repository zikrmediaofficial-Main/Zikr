/**
 * The rule under test: a credit nobody can read is not a credit.
 *
 * On 2026-12-20 a published master carried the Quran Foundation line and Tanzil's at 10 px of ink on a
 * 1920-tall frame - 0.52% of the height, 0.76 mm on a 6.1" phone - and every check that asked whether
 * the credits were there said yes. So the gate measures ink height on the rendered frame, at the anchors
 * the ASS itself declares, and refuses anything under 1.25% of the height.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  END_CARD_MIN_INK_FRACTION,
  END_CARD_SECONDS,
  assertCreditInkHeights,
  assertCreditInkHeightsAcrossFrames,
  creditFactsForQueue,
  endCardCreditAnchors,
  lastVerseFrameSeconds,
  measureCreditInkHeights,
} from "../../src/features/videos/services/end-card-credit";

const W = 1080;
const H = 1920;

function frameWithBands(bands: { bottom: number; rows: number }[]): Uint8Array {
  const gray = new Uint8Array(W * H);
  for (const band of bands) {
    for (let y = band.bottom - band.rows + 1; y <= band.bottom; y += 1) {
      for (let x = 100; x < 900; x += 1) gray[y * W + x] = 200;
    }
  }
  return gray;
}

test("the floor is 1.25% of the frame height", () => {
  assert.equal(END_CARD_MIN_INK_FRACTION, 0.0125);
  assert.equal(Math.round(H * END_CARD_MIN_INK_FRACTION), 24, "24 px at 1080x1920");
  assert.equal(Math.round(1080 * END_CARD_MIN_INK_FRACTION), 14, "14 px at 1920x1080");
});

test("a readable credit measures its own ink, not its style", () => {
  const gray = frameWithBands([{ bottom: Math.round(H * 0.985), rows: 27 }]);
  const heights = measureCreditInkHeights({ gray, width: W, height: H, anchors: [Math.round(H * 0.985)] });
  assert.deepEqual(heights, [27]);
});

test("a credit at the old size is refused, and the message says how small", () => {
  const anchor = Math.round(H * 0.985);
  const gray = frameWithBands([{ bottom: anchor, rows: 10 }]);
  assert.throws(
    () => assertCreditInkHeights({ gray, width: W, height: H, anchors: [anchor], atSeconds: 24.7 }),
    /10 px tall on a 1080x1920 frame; the floor is 24 px/,
  );
});

test("each line is measured at the anchor the ASS declares", () => {
  const lower = Math.round(H * 0.985);
  const upper = Math.round(H * 0.955);
  const gray = frameWithBands([{ bottom: lower, rows: 27 }, { bottom: upper, rows: 26 }]);
  const heights = measureCreditInkHeights({ gray, width: W, height: H, anchors: [lower, upper] });
  assert.deepEqual(heights, [27, 26]);
});

test("a feed film's credits are measured in the safe band, not at the frame's bottom", () => {
  const inBand = Math.round(H * 0.65);
  const gray = frameWithBands([{ bottom: inBand, rows: 26 }]);
  assert.deepEqual(measureCreditInkHeights({ gray, width: W, height: H, anchors: [inBand] }), [26]);
  assert.deepEqual(
    measureCreditInkHeights({ gray, width: W, height: H, anchors: [Math.round(H * 0.985)] }),
    [0],
    "nothing is measured where the block is not",
  );
});

test("the anchors come from the EndCard dialogues and nothing else", () => {
  const ass = [
    "Dialogue: 7,0:00:20.00,0:00:24.00,CTA,,0,0,0,,{\\an2\\pos(540,1766)}تأمل",
    "Dialogue: 8,0:00:21.00,0:00:24.00,EndCard,,0,0,0,,{\\fad(200,300)\\an2\\pos(540,1891)}Quran data provided by Quran Foundation",
    "Dialogue: 9,0:00:21.00,0:00:24.00,EndCard,,0,0,0,,{\\fad(200,300)\\an2\\pos(540,1834)}Tanzil Quran Text (Uthmani) 1.1 — tanzil.net — CC BY 3.0",
  ].join("\n");
  assert.deepEqual(endCardCreditAnchors(ass), [1891, 1834]);
});

test("a film with no credit line is not measured at all", () => {
  assert.deepEqual(endCardCreditAnchors("Dialogue: 1,0:00:00.00,0:00:05.00,Verse,,0,0,0,,{\\an2\\pos(540,900)}نص"), []);
});

test("the queue row carries the rule version and the smallest credit line", () => {
  const facts = creditFactsForQueue({
    render: {
      creditRuleVersion: 1,
      creditInkPx: 26,
      creditLineCount: 2,
      creditFloorPx: 24,
      generatedAt: "2026-12-21T03:20:00.000Z",
    },
  });
  assert.deepEqual(facts, {
    creditRuleVersion: 1,
    creditInkPx: 26,
    creditLineCount: 2,
    creditFloorPx: 24,
    generatedAt: "2026-12-21T03:20:00.000Z",
  });
});

test("a master rendered before the rule carries nulls, not a version it never had", () => {
  const facts = creditFactsForQueue({ render: { generatedAt: "2026-12-19T07:20:04.000Z" } });
  assert.equal(facts?.creditRuleVersion, null);
  assert.equal(facts?.creditInkPx, null);
  assert.equal(facts?.generatedAt, "2026-12-19T07:20:04.000Z");
});

test("a request with no render block says nothing rather than guessing", () => {
  assert.equal(creditFactsForQueue({ textAr: "نص" }), null);
  assert.equal(creditFactsForQueue(null), null);
});

test("a taller line above the credit is not counted as the credit", () => {
  // The call to action sits above the credits at 0.92 of the height, and the window for the upper
  // credit reaches it. Measured on a real render on 2026-12-21 this read 68 px for a credit whose own
  // line was 29, so the run the anchor sits in is the only one that counts.
  const cta = Math.round(H * 0.92);
  const lower = Math.round(H * 0.985);
  const upper = Math.round(H * 0.955);
  const gray = frameWithBands([
    { bottom: cta, rows: 32 },
    { bottom: lower, rows: 27 },
    { bottom: upper, rows: 26 },
  ]);
  const heights = measureCreditInkHeights({ gray, width: W, height: H, anchors: [lower, upper] });
  assert.deepEqual(heights, [27, 26]);
});

function frameWithContrast(bands: { bottom: number; rows: number; dark: number; light: number; background: number }[]): Uint8Array {
  const gray = new Uint8Array(W * H).fill(0);
  for (const band of bands) {
    gray.fill(band.background);
    for (let y = band.bottom - band.rows + 1; y <= band.bottom; y += 1) {
      for (let x = 100; x < 900; x += 1) {
        // The style draws a 1 px outline and a shadow, so a row of lettering holds both tones in one row.
        gray[y * W + x] = x % 2 === 0 ? band.light : band.dark;
      }
    }
  }
  return gray;
}

test("a bright end card is not ink: the background no longer reads as the credit", () => {
  // 2026-12-21: a credit on a cream card measured 91 px - the entire search window (67 above the anchor
  // plus 23 below plus 1) - because every background pixel was above the absolute threshold of 90. That
  // was recorded as a pass on a film two days from publishing.
  const anchor = Math.round(H * 0.985);
  const cream = new Uint8Array(W * H).fill(232);
  assert.deepEqual(measureCreditInkHeights({ gray: cream, width: W, height: H, anchors: [anchor] }), [0],
    "a flat bright frame carries no credit, and must not measure as the whole window");

  const withCredit = frameWithContrast([{ bottom: anchor, rows: 27, dark: 16, light: 232, background: 232 }]);
  assert.deepEqual(measureCreditInkHeights({ gray: withCredit, width: W, height: H, anchors: [anchor] }), [27],
    "lettering on cream measures the lettering");
});

test("a credit caught mid-fade is judged on its best frame, not its faintest", () => {
  const anchor = Math.round(H * 0.985);
  // The fade: at 0.2 s into a 200 ms fade the strokes carry 15 levels of contrast, at mid-card 200.
  const fading = frameWithContrast([{ bottom: anchor, rows: 27, dark: 120, light: 135, background: 120 }]);
  const settled = frameWithContrast([{ bottom: anchor, rows: 27, dark: 16, light: 216, background: 16 }]);
  assert.deepEqual(measureCreditInkHeights({ gray: fading, width: W, height: H, anchors: [anchor] }), [0]);
  const measured = assertCreditInkHeightsAcrossFrames({
    frames: [
      { gray: fading, width: W, height: H, atSeconds: 23.7 },
      { gray: settled, width: W, height: H, atSeconds: 24.5 },
    ],
    anchors: [anchor],
  });
  assert.deepEqual(measured.inkHeights, [27]);
  assert.equal(measured.floorPx, 24);
});

test("the best frame still has to clear the floor", () => {
  const anchor = Math.round(H * 0.985);
  const tiny = frameWithContrast([{ bottom: anchor, rows: 10, dark: 16, light: 216, background: 16 }]);
  assert.throws(
    () => assertCreditInkHeightsAcrossFrames({ frames: [{ gray: tiny, width: W, height: H, atSeconds: 24.5 }], anchors: [anchor] }),
    /10 px tall on a 1080x1920 frame at 24\.50s; the floor is 24 px/,
  );
});

// The differential measurement: the credit is what the render added, not what is bright.
import { measureCreditInkHeightsBetween, assertCreditInkHeightsBetween } from "../../src/features/videos/services/end-card-credit";

const DW = 400, DH = 1920, ANCHOR = 1800;
function card(base: number, inkRows: [number, number] | null, ink: number) {
  const gray = new Uint8Array(DW * DH).fill(base);
  if (inkRows) {
    for (let y = inkRows[0]; y <= inkRows[1]; y += 1) {
      for (let x = 120; x < 280; x += 1) gray[y * DW + x] = ink;
    }
  }
  return { gray, width: DW, height: DH };
}

// A dark card: cream credit on near-black. The old absolute threshold read 3 px here.
const darkWith = card(18, [1800, 1823], 235);
const darkWithout = card(18, null, 235);
assert.deepEqual(measureCreditInkHeightsBetween({ withCredit: darkWith, withoutCredit: darkWithout, anchors: [ANCHOR] }), [24], "the dark card's credit is 24 rows tall");

// A cream card: dark credit on paper. Every background pixel is above the old threshold, so the old
// measurement returned the whole search window - the card, not the lettering.
const creamWith = card(236, [1800, 1823], 96);
const creamWithout = card(236, null, 96);
assert.deepEqual(measureCreditInkHeightsBetween({ withCredit: creamWith, withoutCredit: creamWithout, anchors: [ANCHOR] }), [24], "the cream card's credit is 24 rows tall");

// No credit drawn: nothing changed, so the height is zero and the render is refused rather than passed.
assert.deepEqual(measureCreditInkHeightsBetween({ withCredit: creamWithout, withoutCredit: creamWithout, anchors: [ANCHOR] }), [0], "a card with no credit measures nothing");
assert.throws(
  () => assertCreditInkHeightsBetween({ withCredit: creamWithout, withoutCredit: creamWithout, anchors: [ANCHOR], atSeconds: 9 }),
  /carries a credit 0 px tall/,
  "a card with no credit is refused",
);

// The real floor still applies: a 10 px credit on a 1920 frame is refused at its measured height.
const tiny = card(18, [1800, 1809], 235);
assert.throws(
  () => assertCreditInkHeightsBetween({ withCredit: tiny, withoutCredit: darkWithout, anchors: [ANCHOR], atSeconds: 9 }),
  /credit 10 px tall on a 400x1920 frame; the floor is 24 px/,
  "a 10 px credit is refused at the height it measured",
);
console.log("end-card-credit differential: 24 rows on a dark card, 24 on a cream card, 0 with no credit, 10 px refused");

// The 2026-12-13 case is why the last page is held at all: the verse vanished at 24.5 s against a 25.71 s
// runtime and the master finished on an empty panel. That rule was right, and it is narrowed here rather
// than deleted - a film without a card still holds its verse to its last frame.
//
// What was wrong on 2026-12-21: the film's last page was held to `duration`, so the closing ayah of المسد
// was still drawn at 44.2 s - two and a half seconds after the recitation's last word and on top of "Quran
// data provided by Quran Foundation" - because the caption block and the credits share the safe band's
// bottom. The verse belongs on the frame where the card begins, and the card begins three seconds early.
test("the last verse holds to the end card, not to the end of the film", () => {
  // The 2026-12-21 master: 44.37 s of film, a three-second card, so the verse's last frame is 41.37 s.
  assert.equal(lastVerseFrameSeconds({ durationSeconds: 44.37, endCardPresent: true }), 41.37);
  // The old rule would have said 44.37, and this is the assertion that fails on it.
  assert.notEqual(lastVerseFrameSeconds({ durationSeconds: 44.37, endCardPresent: true }), 44.37);
  assert.equal(END_CARD_SECONDS, 3);
});

test("a film without an end card still holds its verse to its last frame", () => {
  // The 2026-12-13 master, whose rule this keeps.
  assert.equal(lastVerseFrameSeconds({ durationSeconds: 25.71, endCardPresent: false }), 25.71);
});

test("a film shorter than its card cannot produce a zero-length final cue", () => {
  assert.equal(lastVerseFrameSeconds({ durationSeconds: 2, endCardPresent: true }), 0.6);
});
