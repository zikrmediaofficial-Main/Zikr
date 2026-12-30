import assert from "node:assert/strict";
import { resolveCuratedVideoSource } from "../../src/features/videos/data/curated-content";
import { resolveComparableSourceText } from "../../src/features/videos/services/video-source-text-gate";
import {
  contentText,
  refreshRequestTextFromCuratedSource,
  validateSourceContent,
} from "../jobs/template-video-automation";

type Request = Parameters<typeof validateSourceContent>[0];

function buildRequest(sourceId: string, textAr: string): Request {
  return {
    category: "adhkar",
    title: "ذكر",
    description: "ذكر موثق من مكتبة ذِكر.",
    content: {
      renderer: "template",
      type: "adhkar",
      sourceType: "adhkar",
      sourceId,
      sourceUrl: "https://zikrmediaofficial.vercel.app/adhkar",
      sourceLabel: "رياض الصالحين — كتاب الاستغفار",
      textAr,
    },
  } as unknown as Request;
}

async function main() {
  // The row that failed on 2026-12-17: a curated entry whose text resolves through its corpus
  // pointer, and a request whose stored text no longer matches it.
  const id = "curated-adhkar-istighfar";
  const source = resolveCuratedVideoSource(id);
  assert.ok(source, `${id} must resolve from the curated registry`);
  const current = resolveComparableSourceText(source);
  assert.ok(current, `${id} must resolve a comparable text through its corpus pointer`);

  const stale = buildRequest(id, "نص قديم كتبه المحرر قبل تصحيح المصدر");
  assert.equal(contentText(stale), "نص قديم كتبه المحرر قبل تصحيح المصدر");

  // The defect, restated as a test: the stored text is what the gate compares, so a stale
  // request can never pass, however many times it is retried.
  await assert.rejects(
    () => validateSourceContent(stale),
    /does not exactly match/,
    "a request whose stored text drifted from its source is refused",
  );

  // The fix: the text is re-read from the source before the gate runs.
  assert.equal(refreshRequestTextFromCuratedSource(stale), true, "a drifted request is refreshed");
  assert.equal(contentText(stale), current, "the refreshed text is the current published source text");
  await validateSourceContent(stale);

  // A request already in step is left alone: no write, no log line, no surprise.
  const fresh = buildRequest(id, current);
  assert.equal(refreshRequestTextFromCuratedSource(fresh), false, "a request in step is not rewritten");
  assert.equal(contentText(fresh), current);

  // A request that names no curated entry is untouched - a uuid source is resolved elsewhere.
  const uuidRequest = buildRequest("293dd491-0000-4000-8000-000000000000", "نص الحديث");
  assert.equal(refreshRequestTextFromCuratedSource(uuidRequest), false, "a non-curated source is not rewritten");
  assert.equal(contentText(uuidRequest), "نص الحديث");

  // A curated entry with no resolvable text must not be blanked out to fix a mismatch.
  const emptyPointer = buildRequest("curated-adhkar-subhanallah-100", "نص محفوظ");
  const emptySource = resolveCuratedVideoSource("curated-adhkar-subhanallah-100");
  if (emptySource && !resolveComparableSourceText(emptySource)) {
    assert.equal(refreshRequestTextFromCuratedSource(emptyPointer), false, "an unresolvable source never blanks the text");
    assert.equal(contentText(emptyPointer), "نص محفوظ");
  }

  // The empty-text row (3d06d3e1, curated-adhkar-subhanallah-100): the entry's own text is empty
  // and the dhikr lives behind its corpus pointer, so the request was written with no text at all
  // and the render refused it for being textless. The source is fine; the request resolves it now.
  const subhanallah = buildRequest("curated-adhkar-subhanallah-100", "");
  assert.equal((subhanallah.content as Record<string, unknown>).textAr, "");
  // contentText falls back to the description, so the request does not look textless to it -
  // but the card gate reads the text fields, and it saw "". That is the failure it hit.
  assert.equal(contentText(subhanallah), subhanallah.description);
  await validateSourceContent(subhanallah);
  assert.ok(contentText(subhanallah).length > 0, "the corpus-backed dhikr reaches the request text");
  assert.equal(
    contentText(subhanallah),
    resolveComparableSourceText(resolveCuratedVideoSource("curated-adhkar-subhanallah-100")!),
    "the request text is exactly the resolved dhikr",
  );

  // A request with no text and no resolvable source is still refused: this fix must not make an
  // empty render legal.
  const textless = buildRequest("293dd491-0000-4000-8000-000000000000", "");
  // The refusal is the property; which guard refuses first is not. Since the source-locked guard
  // landed it fires before the card gate and names the empty body, which is the more useful sentence
  // of the two - so the assertion accepts either, and still fails if nothing refuses at all.
  await assert.rejects(
    () => validateSourceContent(textless),
    (error: Error) => /would draw text that is not the dhikr|empty textAr/u.test(error.message),
    "a request with no text and no curated source is still refused, and the reason names the empty body",
  );

  console.log("Request text refresh contract passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
