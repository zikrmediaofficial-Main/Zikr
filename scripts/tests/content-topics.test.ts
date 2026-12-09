import assert from "node:assert/strict";
import { normalizeTopicText, topicsForArticle, topicsForDua, topicsForVideo } from "../../src/lib/content-topics";
import { buildRelatedContentEdges, relatedContentHref } from "../../src/features/relations/services/related-content";

// Arabic orthography folds so tags written with or without hamza still meet.
assert.equal(normalizeTopicText("القرآن"), normalizeTopicText("القران"));
assert.equal(normalizeTopicText("الأسرة"), normalizeTopicText("الاسرة"));

// Tags are the main signal on articles: a category alone under-describes a row.
const quranArticle = topicsForArticle({ categorySlug: "quran", tags: ["تفسير"], titleAr: "سورة الفاتحة" });
assert.ok(quranArticle.includes("quran"));
assert.ok(quranArticle.includes("tafsir"));

// A row that matches nothing must stay unlinked rather than inherit a category guess.
assert.deepEqual(topicsForArticle({ categorySlug: "unknown-section", tags: [], titleAr: "خبر عاجل" }), []);

// Duas always carry the dua topic, and their occasion sentence contributes the rest.
const familyDua = topicsForDua({ occasionAr: "للدعاء للأسرة والذرية", titleAr: "دعاء" });
assert.ok(familyDua.includes("dua"));
assert.ok(familyDua.includes("family"));

// Video categories map straight across to the shared vocabulary.
const kidsVideo = topicsForVideo({ categorySlug: "kids-stories", title: "قصة قصيرة" });
assert.ok(kidsVideo.includes("kids"));

const items = [
  { type: "article" as const, slug: "a-one", titleAr: "مقال", topics: ["quran", "tafsir"] },
  { type: "article" as const, slug: "a-two", titleAr: "مقال ٢", topics: ["quran", "tafsir"] },
  { type: "dua" as const, slug: "d-one", titleAr: "دعاء", topics: ["dua"] },
  { type: "video" as const, slug: "v-one", titleAr: "فيديو", topics: ["quran"] },
];

const edges = buildRelatedContentEdges(items);
const find = (source: string, target: string, kind: string) =>
  edges.find(edge => edge.source_slug === source && edge.target_slug === target && edge.relation_kind === kind);

// Overlap strength is the weight, so a two-topic match outranks a one-topic match.
assert.ok(find("a-one", "a-two", "topic"));
assert.ok(find("a-two", "a-one", "topic"));
assert.equal(find("a-one", "a-two", "topic")?.weight, 20);
assert.equal(find("a-one", "v-one", "topic")?.weight, 10);

// Edges are written both ways so a detail page only ever reads its own side.
assert.ok(find("v-one", "a-one", "topic"));
assert.ok(!find("d-one", "a-one", "topic"), "unrelated topics must not be linked");

// Topics that map to the calendar hang content off the occasion hub.
assert.ok(find("a-one", "ramadan", "occasion"));
assert.ok(find("ramadan", "a-one", "occasion"));

// The cap keeps a broad topic from burying a page in links.
const wide = Array.from({ length: 12 }, (_, index) => ({
  type: "article" as const,
  slug: `w-${index}`,
  titleAr: "مقال",
  topics: ["quran"],
}));
const capped = buildRelatedContentEdges(wide, { maxPerItem: 3 }).filter(
  edge => edge.relation_kind === "topic" && edge.source_slug === "w-0",
);
assert.equal(capped.length, 3);

// Rebuilding the same catalog produces the same edges, so the pass is idempotent.
assert.deepEqual(
  buildRelatedContentEdges(items).map(edge => `${edge.source_slug}->${edge.target_slug}:${edge.relation_kind}`).sort(),
  edges.map(edge => `${edge.source_slug}->${edge.target_slug}:${edge.relation_kind}`).sort(),
);

assert.equal(relatedContentHref({ type: "article", slug: "abc" }), "/articles/abc");
assert.equal(relatedContentHref({ type: "occasion", slug: "ramadan" }), "/occasions#ramadan");

console.log("content topics and relations: ok");
