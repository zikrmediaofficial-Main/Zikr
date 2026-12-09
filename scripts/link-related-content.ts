/**
 * Link related content.
 *
 * Assigns every published article, dua, video and occasion a small set of topics, then
 * writes the resulting edges into `content_relations` so each detail page can show what
 * belongs with it and the occasions hub can show what it has prepared per occasion.
 *
 * Idempotent: it clears the two derived relation kinds it owns and rebuilds them from the
 * current published catalog, so running it twice changes nothing.
 *
 *   npx tsx scripts/link-related-content.ts --dry-run
 *   npx tsx scripts/link-related-content.ts
 */

import { buildRelatedContentEdges, type RelatedContentInput, type RelatedContentEdge } from "../src/features/relations/services/related-content";
import { topicsForArticle, topicsForDua, topicsForVideo } from "../src/lib/content-topics";
import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";

type CategoryRow = { id: string; slug: string };
type ArticleRow = { slug: string; title_ar: string | null; tags: string[] | null; category_id: string | null };
type DuaRow = { slug: string; title_ar: string | null; occasion_ar: string | null; category_id: string | null };
type VideoRow = { slug: string; title: string | null; description: string | null; category_id: string | null };
type OccasionRow = { slug: string; title_ar: string };

const OWNED_KINDS = ["topic", "occasion"];
const BATCH = 200;

function parseFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function selectAll<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += BATCH) {
    const query = path.includes("?") ? `${path}&limit=${BATCH}&offset=${offset}` : `${path}?limit=${BATCH}&offset=${offset}`;
    const page = await supabaseServerAdminRequest<T[]>(`/rest/v1/${query}`);
    const items = page ?? [];
    rows.push(...items);
    if (items.length < BATCH) break;
  }
  return rows;
}

function categoryMap(rows: CategoryRow[]): Map<string, string> {
  return new Map(rows.map(row => [row.id, row.slug]));
}

async function loadItems(): Promise<{ items: RelatedContentInput[]; stats: Record<string, number> }> {
  const [articleCategories, videoCategories, articles, duas, videos, occasions] = await Promise.all([
    selectAll<CategoryRow>("article_categories?select=id,slug"),
    selectAll<CategoryRow>("video_categories?select=id,slug"),
    selectAll<ArticleRow>("articles?select=slug,title_ar,tags,category_id&published=eq.true&order=slug.asc"),
    selectAll<DuaRow>("duas?select=slug,title_ar,occasion_ar,category_id&published=eq.true&order=slug.asc"),
    selectAll<VideoRow>("videos?select=slug,title,description,category_id&published=eq.true&order=slug.asc"),
    selectAll<OccasionRow>("occasions?select=slug,title_ar&is_published=eq.true&order=slug.asc"),
  ]);

  const articleCategorySlugs = categoryMap(articleCategories);
  const videoCategorySlugs = categoryMap(videoCategories);

  const items: RelatedContentInput[] = [];

  for (const row of articles) {
    items.push({
      type: "article",
      slug: row.slug,
      titleAr: row.title_ar ?? row.slug,
      topics: topicsForArticle({
        categorySlug: row.category_id ? articleCategorySlugs.get(row.category_id) ?? null : null,
        tags: row.tags ?? [],
        titleAr: row.title_ar,
      }),
    });
  }

  for (const row of duas) {
    items.push({
      type: "dua",
      slug: row.slug,
      titleAr: row.title_ar ?? row.slug,
      topics: topicsForDua({
        categorySlug: row.category_id ? articleCategorySlugs.get(row.category_id) ?? null : null,
        occasionAr: row.occasion_ar,
        titleAr: row.title_ar,
      }),
    });
  }

  for (const row of videos) {
    items.push({
      type: "video",
      slug: row.slug,
      titleAr: row.title ?? row.slug,
      topics: topicsForVideo({
        categorySlug: row.category_id ? videoCategorySlugs.get(row.category_id) ?? null : null,
        title: row.title,
        description: row.description,
      }),
    });
  }

  // Occasions are subjects in their own right: they carry no topics, so the topic map links
  // content to them and the reverse edges are added from the same pass.
  for (const row of occasions) {
    items.push({ type: "occasion", slug: row.slug, titleAr: row.title_ar, topics: [] });
  }

  const stats = {
    articles: articles.length,
    duas: duas.length,
    videos: videos.length,
    occasions: occasions.length,
    untopiced: items.filter(item => item.type !== "occasion" && item.topics.length === 0).length,
  };

  return { items, stats };
}

async function deleteOwnedEdges(): Promise<number> {
  const filter = `relation_kind=in.(${OWNED_KINDS.join(",")})`;
  const deleted = await supabaseServerAdminRequest<Array<{ id: string }>>(`/rest/v1/content_relations?${filter}`, {
    method: "DELETE",
    headers: { Prefer: "return=representation" },
  });
  return (deleted ?? []).length;
}

async function insertEdges(edges: RelatedContentEdge[]): Promise<number> {
  let inserted = 0;
  for (let index = 0; index < edges.length; index += BATCH) {
    const chunk = edges.slice(index, index + BATCH);
    await supabaseServerAdminRequest("/rest/v1/content_relations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal,resolution=merge-duplicates" },
      body: JSON.stringify(chunk),
    });
    inserted += chunk.length;
  }
  return inserted;
}

async function recordAudit(metadata: Record<string, unknown>): Promise<void> {
  try {
    await supabaseServerAdminRequest("/rest/v1/admin_audit_events", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify([
        {
          action: "admin.relations.topic_link_pass",
          permission: "content.manage",
          resource_type: "content_relations",
          resource_id: "topic-link-pass",
          metadata,
        },
      ]),
    });
  } catch (error) {
    console.error("[link-related-content] audit event failed after committed mutation:", error);
  }
}

async function main() {
  const dryRun = parseFlag("dry-run");
  const { items, stats } = await loadItems();
  const edges = buildRelatedContentEdges(items);

  const byKind = edges.reduce<Record<string, number>>((counts, edge) => {
    counts[edge.relation_kind] = (counts[edge.relation_kind] ?? 0) + 1;
    return counts;
  }, {});

  const summary = {
    dryRun,
    items: items.length,
    ...stats,
    edges: edges.length,
    byKind,
  };

  if (dryRun) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  const deleted = await deleteOwnedEdges();
  const inserted = await insertEdges(edges);
  await recordAudit({ ...summary, deleted, inserted });
  console.log(JSON.stringify({ ...summary, deleted, inserted }, null, 2));
}

main().catch(error => {
  console.error("[link-related-content] failed:", error);
  process.exitCode = 1;
});
