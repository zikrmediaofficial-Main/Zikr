import assert from "node:assert/strict";
import {
  CURATED_DUA_SOURCES,
  EDITORIAL_FRIDAY_DUAS,
  resolveCuratedVideoSource,
} from "../../src/features/videos/data/curated-content";
import { resolveVideoSource } from "../../src/features/videos/services/video-sources";
import { validateSourceContent } from "../jobs/template-video-automation";

type Request = Parameters<typeof validateSourceContent>[0];

function buildRequest(id: string, textAr: string, sourceLabel: string): Request {
  return {
    category: "dua",
    title: "دعاء الجمعة",
    description: "دعاء موثق مرتبط بيوم الجمعة من مكتبة ذِكر.",
    content: {
      renderer: "template",
      type: "dua",
      sourceType: "dua",
      sourceId: id,
      sourceUrl: "https://zikrmediaofficial.vercel.app/adhkar",
      sourceLabel,
      textAr,
    },
  } as unknown as Request;
}

async function main() {
  assert.equal(EDITORIAL_FRIDAY_DUAS.length, 2, "the Friday program ships two editorial supplications");
  assert.equal(CURATED_DUA_SOURCES.length, EDITORIAL_FRIDAY_DUAS.length);

  for (const item of EDITORIAL_FRIDAY_DUAS) {
    const source = resolveCuratedVideoSource(item.id);
    assert.ok(source, `${item.id} must resolve from the curated registry`);
    assert.equal(source.category, "dua");
    assert.equal(source.text, item.textAr, "resolved source text must equal the rendered narration exactly");
    assert.equal(source.sourceLabel, item.sourceAr);
  }

  // The uuid column rejects a curated id (PostgREST 22P02), which used to fail the whole render.
  assert.equal(
    await resolveVideoSource("dua", EDITORIAL_FRIDAY_DUAS[0].id),
    null,
    "a non-uuid dua id must never reach the uuid filter",
  );

  const first = EDITORIAL_FRIDAY_DUAS[0];
  await validateSourceContent(buildRequest(first.id, first.textAr, first.sourceAr));

  await assert.rejects(
    () => validateSourceContent(buildRequest(first.id, "نص مختلف تمامًا عن المصدر المنشور", first.sourceAr)),
    /does not exactly match/,
    "drifted narration must still be rejected",
  );

  console.log("Friday dua source resolution contract passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
