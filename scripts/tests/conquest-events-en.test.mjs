import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const content = JSON.parse(
  readFileSync(path.join(process.cwd(), "content/i18n/conquest-events.en.json"), "utf8"),
);
const shared = content.shared ?? {};
const events = Object.entries(content.events ?? {});

test("the two repeated section types are written once, in English", () => {
  assert.equal(Object.keys(shared).length, 2, "expected background and treaties");
  for (const [title, body] of Object.entries(shared)) {
    assert.ok(body.trim(), `${title} has no English`);
    assert.doesNotMatch(body, /[\u0600-\u06FF]/, `${title} still contains Arabic`);
    assert.doesNotMatch(body, /Original educational chronology note/i, `${title} kept the placeholder`);
  }
});

test("the per-conquest sections are covered and clean", () => {
  assert.equal(events.length, 30, "expected fifteen campaign and fifteen impact sections");
  for (const [id, entry] of events) {
    assert.ok(entry.expectedTitleAr?.trim(), `${id} has no expectedTitleAr`);
    assert.ok(entry.contentEn?.trim(), `${id} has no English`);
    assert.doesNotMatch(entry.contentEn, /[\u0600-\u06FF]/, `${id} still contains Arabic`);
    assert.doesNotMatch(entry.contentEn, /Original educational chronology note/i, `${id} kept the placeholder`);
  }
});

test("impact sections are distinct per conquest, so the table stops repeating one line", () => {
  const impacts = events.filter(([, e]) => e.expectedTitleAr === "الأثر التاريخي").map(([, e]) => e.contentEn.trim());
  assert.equal(impacts.length, 15);
  assert.equal(new Set(impacts).size, impacts.length, "two conquests share the same impact line");
});
