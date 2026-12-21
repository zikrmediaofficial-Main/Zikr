/**
 * A card says what kind of thing it is, when the title alone would make a viewer guess wrong.
 *
 * The defect: `metadata.content_kind` was on the row and rendered nowhere. A card titled
 * «سورة العصر: رأس مال الوقت والعمل الصالح» looked exactly like a recitation of العصر, and pressing
 * play produced 49 words of narrated reflection instead. Nothing on the row lied; the card misled by
 * omission, and the omission was the template's.
 *
 * These assertions are about the rule, not the eight rows: a known kind gets its own word in both
 * languages, an unlabelled kind gets the neutral word rather than a blank, and a row with no kind
 * renders nothing at all - because a badge on every card is decoration, and a card that says
 * «فيديو» on 119 of 127 rows has told nobody anything.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Source text is read with its comments stripped: a guard that greps raw text can be satisfied by a
// comment describing the thing instead of the thing itself, which is what
// scripts/tests/source-text-guards-strip-comments.test.mjs exists to catch.
import { stripComments } from "../lib/source-code.mjs";

import { labelledContentKinds, readVideoContentKind } from "../../src/features/videos/services/video-content-kind";

// ── the four kinds the data actually holds ──────────────────────────────────────────────────
// Read from the table on 21 December 2026: 127 video rows, 8 carrying content_kind, four values, all
// of them from 20261002090000_verified_video_content_pack.sql. Pinned by name so a new kind shows up
// here as a decision rather than as a fallback nobody noticed.
const IN_THE_DATA: Record<string, { ar: string; en: string }> = {
  verified_editorial: { ar: "تأمل", en: "Reflection" },
  verified_story: { ar: "قصة", en: "Story" },
  verified_adhkar: { ar: "ذكر", en: "Dhikr" },
  general_reminder: { ar: "تذكير", en: "Reminder" },
};
for (const [kind, label] of Object.entries(IN_THE_DATA)) {
  const read = readVideoContentKind({ content_kind: kind });
  assert.deepEqual(read, { kind, labelAr: label.ar, labelEn: label.en }, `${kind} must carry its own word`);
  assert.ok(labelledContentKinds().includes(kind), `${kind} must be in the labelled set`);
}

// ── what renders nothing ───────────────────────────────────────────────────────────────────
for (const empty of [undefined, null, {}, { content_kind: "" }, { content_kind: "   " }, { content_kind: 42 }, { content_kind: ["x"] }]) {
  assert.equal(readVideoContentKind(empty as Record<string, unknown> | null | undefined), null, `no badge for ${JSON.stringify(empty)}`);
}

// ── a kind nobody has labelled yet ─────────────────────────────────────────────────────────
{
  const read = readVideoContentKind({ content_kind: "quran_recitation" });
  assert.ok(read, "an unknown kind still renders: a card whose form matters must not be silent");
  assert.equal(read!.labelAr, "فيديو", "and it says something honest rather than claiming a form");
  assert.equal(read!.labelEn, "Video");
  assert.equal(read!.kind, "quran_recitation", "the raw kind is kept, so the label map can be extended from the row");
}

// ── the two surfaces ──────────────────────────────────────────────────────────────────────
// The shell renders the badge and the video page passes it. Asserted from source text because the
// page is a server component that cannot be imported into Node.
const shell = stripComments(readFileSync("src/features/sections/components/detail-shell.tsx", "utf8"));
assert.match(shell, /eyebrow\?: string \| null;/, "the shell takes an optional eyebrow");
assert.match(shell, /\{eyebrow \? \(/, "and renders it only when it is there");

const page = stripComments(readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8"));
assert.match(page, /readVideoContentKind\(video\.metadata\)/, "the video page reads the kind");
assert.match(page, /eyebrow=\{contentKindLabel\}/, "and passes it to the shell");
assert.match(page, /readRequestLocaleSlot\(\) === 'en'/, "the label follows the request locale, because the English route wraps this same page");

console.log("video content kind: four kinds labelled, unknown kinds honest, no kind no badge.");
