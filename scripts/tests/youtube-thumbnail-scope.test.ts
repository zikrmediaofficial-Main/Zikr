import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { resolveYouTubeCoverTargets, selectYouTubeThumbnailScope, type CoverCatalogRow } from "../jobs/youtube-thumbnail-scope";

const a = "testVideo01";
const b = "testVideo02";
const unrelated = "testVideo03";
const cover = "https://example.invalid/cover.png";
const row = (id: string, url = cover): CoverCatalogRow => ({ title: id, image_url: url, metadata: { platformResults: { youtube: { remoteId: id } } } });

test("empty input does not even read the published catalog or select any thumbnail targets", async () => {
  for (const inputs of [{}, { videoIds: " \n", coverUrl: " ", bulkConfirm: "\t" }]) {
    const scope = selectYouTubeThumbnailScope(inputs);
    assert.deepEqual(scope, { mode: "none" });
    const targets = await resolveYouTubeCoverTargets(scope, async () => assert.fail("blank selector queried the catalog"));
    assert.deepEqual(targets, []);
  }
});

test("bulk mode is explicit and exclusive", async () => {
  for (const inputs of [{ bulkConfirm: "all" }, { bulkConfirm: "yes" }, { bulkConfirm: "ALL", videoIds: a }, { bulkConfirm: "ALL", coverUrl: cover }, { coverUrl: cover }]) {
    assert.throws(() => selectYouTubeThumbnailScope(inputs));
  }
  const all = selectYouTubeThumbnailScope({ bulkConfirm: "ALL" });
  assert.equal(all.mode, "all");
  assert.deepEqual((await resolveYouTubeCoverTargets(all, async (query) => {
    assert.equal(query.get("status"), "eq.published");
    assert.equal(query.get("image_url"), "like.*zikr-covers*");
    assert.equal(query.get("limit"), "501");
    return [row(a), row(a), row(b)];
  })).map((t) => t.youtubeId), [a, b]);
  await assert.rejects(resolveYouTubeCoverTargets(all, async () => Array.from({ length: 501 }, () => row(a))), /No thumbnails were changed/);
});

test("named batches require all named covers and cannot expand to other videos", async () => {
  const scope = selectYouTubeThumbnailScope({ videoIds: `${a}, ${b} ${a}` });
  assert.deepEqual(scope, { mode: "named", ids: [a, b] });
  const targets = await resolveYouTubeCoverTargets(scope, async (query) => {
    assert.equal(query.get("metadata->platformResults->youtube->>remoteId"), `in.(${a},${b})`);
    return [row(unrelated), row(b), row(a)];
  });
  assert.deepEqual(targets.map((t) => t.youtubeId), [a, b]);
  await assert.rejects(resolveYouTubeCoverTargets(scope, async () => [row(a)]), /No thumbnails were changed/);
  await assert.rejects(resolveYouTubeCoverTargets(scope, async () => [row(a), row(a, "https://example.invalid/second.png"), row(b)]), /conflicting covers/);
  assert.throws(() => selectYouTubeThumbnailScope({ videoIds: "not-an-id" }));
});

test("an explicit cover can be used only for one well-formed ID", async () => {
  const targets = await resolveYouTubeCoverTargets(selectYouTubeThumbnailScope({ videoIds: a, coverUrl: cover }), async () => assert.fail("explicit cover requires no catalog fetch"));
  assert.deepEqual(targets.map((t) => [t.youtubeId, t.cover]), [[a, cover]]);
  assert.throws(() => selectYouTubeThumbnailScope({ videoIds: `${a},${b}`, coverUrl: cover }));
  assert.throws(() => selectYouTubeThumbnailScope({ videoIds: a, coverUrl: "http://example.invalid/cover.png" }));
});

test("the main workflow passes the selected scope through the guarded CLI, not a fallback bulk flag", () => {
  const workflow = readFileSync(".github/workflows/set-youtube-thumbnails.yml", "utf8");
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main' && \(inputs\.video_id != '' \|\| inputs\.cover_url != '' \|\| inputs\.bulk_confirm != ''\)/);
  assert.match(workflow, /THUMBNAIL_VIDEO_IDS: \$\{\{ inputs\.video_id \}\}/);
  assert.match(workflow, /THUMBNAIL_BULK_CONFIRM: \$\{\{ inputs\.bulk_confirm \}\}/);
  assert.doesNotMatch(workflow, /--missing/);
});
