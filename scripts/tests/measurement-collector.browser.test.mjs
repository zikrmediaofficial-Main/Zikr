import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { COLLECT_TEXT_BOXES_SOURCE, MEASUREMENT_RULES_VERSION } from "../contrast/measurement-rules.mjs";

// The collector half of the instrument, driven in a real browser from the repository.
//
// The capture harness cannot be committed, and for a while that made every contrast number unreproducible:
// the rules were readable but the thing that ran them was not. This closes the part that can be closed
// without the harness. It serves its own page, so it needs no stubs, no bundle and no signed-in session,
// and it asserts the exclusion rule that produced a year of "all elements at or above 4.5:1" reports that
// never included a disabled control.

const PAGE = `<!doctype html><html><body style="margin:0;font:16px/1.4 sans-serif;background:#fff">
  <main>
    <p id="normal" style="color:#111">نص عادي</p>
    <button id="disabled" disabled style="opacity:0.4;color:#0b5f46;background:#fff">نشر</button>
    <span id="faded" style="opacity:0.5;color:#111">باهت</span>
  </main>
</body></html>`;

test("the collector measures a disabled control, marks it, and still skips a faded enabled one", async (t) => {
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome" });
  } catch (error) {
    t.skip(`no Chrome to drive here: ${error.message.split("\n")[0]}`);
    return;
  }
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.setContent(PAGE);
    const collected = await page.evaluate(COLLECT_TEXT_BOXES_SOURCE);
    const byText = new Map(collected.boxes.map((box) => [box.text, box]));

    assert.ok(byText.has("نص عادي"), "an ordinary label is measured");
    const disabled = byText.get("نشر");
    assert.ok(disabled, "a disabled control is measured rather than skipped");
    assert.equal(disabled.disabled, true, "and it carries the flag the check needs to use its own floor");
    assert.equal(byText.has("باهت"), false, "a faded element that is not disabled is still excluded");
    assert.ok(MEASUREMENT_RULES_VERSION.length > 0);
  } finally {
    await browser.close();
  }
});
