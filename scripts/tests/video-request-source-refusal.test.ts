import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// A story request with no published source used to be accepted, attempted three
// times, and land on the panel as «فاشل» hours later with "a selected, published
// source is required". That reads as a system fault when it is a content gap, and
// the one useful fact - which story needs a source - was buried under a retry
// count. The refusal now happens at submission and names the request.
const route = stripComments(readFileSync("src/app/api/admin/videos/create/route.ts", "utf8"));

assert.match(
  route,
  /لم يُرسل طلب «\$\{title\}» إلى الطابور: فيديو \$\{SOURCE_LOCKED_CATEGORY_LABELS\[category\] \?\? category\} يحتاج مصدرًا منشورًا محددًا/,
  "a missing source must refuse the request by name and say nothing was queued",
);
assert.match(route, /code: "source_required"/, "the refusal must carry a machine-readable code");
assert.match(
  route,
  /لم يُرسل طلب «\$\{title\}» إلى الطابور: المصدر المحدد غير موجود أو غير منشور/,
  "an unpublished source must refuse by name too",
);
assert.match(route, /code: "source_unpublished"/, "the unpublished refusal must carry its own code");

for (const label of ["قرآن", "حديث", "دعاء", "أذكار", "قصة"]) {
  assert.ok(route.includes(`"${label}"`), `the refusal must be able to name a ${label} video in Arabic`);
}

// The refusal has to come before anything is written: a request that is refused and
// then created anyway is the defect this test exists for.
const refusalIndex = route.indexOf("code: \"source_required\"");
const createIndex = route.indexOf("const result = await createVideoGenerationRequest({");
assert.ok(refusalIndex > 0 && createIndex > 0, "both the refusal and the creation must be present");
assert.ok(refusalIndex < createIndex, "the source refusal must run before the request is created");

// And the old anonymous sentence must be gone, not left beside the new one.
assert.ok(
  !route.includes("اختر نصًا منشورًا من مكتبة المصادر قبل إنشاء الفيديو."),
  "the unnamed refusal must be replaced, not kept alongside the new one",
);

console.log("Video request source refusal contracts passed.");
