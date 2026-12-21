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
  assertCreditInkHeights,
  creditFactsForQueue,
  endCardCreditAnchors,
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
