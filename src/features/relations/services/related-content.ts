/**
 * Related content.
 *
 * `content_relations` stores one directed edge per pair of content rows. This module owns
 * two things: the pure function that decides which edges a set of rows should produce, and
 * the server read the public detail pages use to render them.
 *
 * Every edge is directed outward from the page that shows it. A pair therefore usually ends
 * up with two rows, one from each side, because both pages' own best lists name each other;
 * a page only ever reads the edges it is the source of.
 */

import { CONTENT_TOPICS, TOPIC_OCCASIONS, type ContentTopicSlug } from "@/lib/content-topics";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { getFallbackRelatedArticles } from "@/features/relations/services/related-fallback";

export type RelatedContentType = "article" | "dua" | "video" | "occasion";

export type RelatedContentInput = {
  type: RelatedContentType;
  slug: string;
  titleAr: string;
  topics: string[];
};

export type RelatedContentEdge = {
  source_type: RelatedContentType;
  source_slug: string;
  target_type: RelatedContentType;
  target_slug: string;
  relation_kind: "topic" | "occasion";
  weight: number;
  is_published: boolean;
};

export type RelatedContentLink = {
  type: RelatedContentType;
  slug: string;
  titleAr: string;
  /** English title where the target has one. Videos carry a single title, so it is absent. */
  titleEn?: string;
  relationKind: "topic" | "occasion";
};

const DEFAULT_MAX_PER_ITEM = 6;
const TOPIC_WEIGHT = 10;
const OCCASION_WEIGHT = 20;

function edgeKey(edge: RelatedContentEdge): string {
  return `${edge.source_type}:${edge.source_slug}->${edge.target_type}:${edge.target_slug}:${edge.relation_kind}`;
}

function sharedTopics(a: string[], b: string[]): number {
  const setB = new Set(b);
  return a.reduce((total, topic) => (setB.has(topic) ? total + 1 : total), 0);
}

/**
 * Build the edges a batch of content rows should produce.
 *
 * Items sharing a topic are linked, strongest overlap first, capped per item so a broad
 * topic cannot bury a page in links. Occasion edges come from the fixed topic-to-occasion
 * map, so the calendar and the content sections point at each other without hand work.
 */
export function buildRelatedContentEdges(
  items: RelatedContentInput[],
  options: { maxPerItem?: number } = {},
): RelatedContentEdge[] {
  const maxPerItem = Math.max(1, Math.min(24, options.maxPerItem ?? DEFAULT_MAX_PER_ITEM));
  const usable = items.filter(item => item.slug.trim().length > 0);
  const edges = new Map<string, RelatedContentEdge>();

  const byTopic = new Map<string, RelatedContentInput[]>();
  for (const item of usable) {
    for (const topic of new Set(item.topics)) {
      if (!CONTENT_TOPICS.some(candidate => candidate.slug === topic)) continue;
      const bucket = byTopic.get(topic) ?? [];
      bucket.push(item);
      byTopic.set(topic, bucket);
    }
  }

  const ranked = new Map<ContentTopicSlug | string, Map<string, { item: RelatedContentInput; score: number }>>();
  for (const item of usable) {
    ranked.set(`${item.type}:${item.slug}`, new Map());
  }

  for (const [topic, bucket] of byTopic) {
    for (const item of bucket) {
      const key = `${item.type}:${item.slug}`;
      const candidates = ranked.get(key);
      if (!candidates) continue;
      for (const other of bucket) {
        if (other.type === item.type && other.slug === item.slug) continue;
        const otherKey = `${other.type}:${other.slug}`;
        const score = sharedTopics(item.topics, other.topics);
        if (score <= 0) continue;
        const existing = candidates.get(otherKey);
        if (existing) {
          existing.score = Math.max(existing.score, score);
        } else {
          candidates.set(otherKey, { item: other, score });
        }
      }
      // `topic` is only used to seed the candidate pool; the score is the real overlap.
      void topic;
    }
  }

  for (const item of usable) {
    const candidates = ranked.get(`${item.type}:${item.slug}`);
    if (!candidates) continue;
    const best = [...candidates.values()]
      .sort((a, b) => b.score - a.score || a.item.slug.localeCompare(b.item.slug))
      .slice(0, maxPerItem);
    for (const { item: other, score } of best) {
      // One edge per pair, from this item outward. The reverse edge is that item's own
      // business: it appears when its own best list includes this one, so the cap holds
      // per page instead of being inflated by every neighbour's list.
      const edge: RelatedContentEdge = {
        source_type: item.type,
        source_slug: item.slug,
        target_type: other.type,
        target_slug: other.slug,
        relation_kind: "topic",
        weight: score * TOPIC_WEIGHT,
        is_published: true,
      };
      edges.set(edgeKey(edge), edge);
    }
  }

  // Content points at its occasions, and each occasion points back at a bounded set of the
  // strongest material, so the hub stays readable instead of listing the whole catalogue.
  const occasionOut = new Map<string, Array<{ item: RelatedContentInput; weight: number }>>();

  for (const item of usable) {
    const occasionMatches = new Map<string, number>();
    for (const topic of new Set(item.topics)) {
      for (const occasion of TOPIC_OCCASIONS[topic as ContentTopicSlug] ?? []) {
        occasionMatches.set(occasion, (occasionMatches.get(occasion) ?? 0) + 1);
      }
    }

    for (const [occasion, matches] of occasionMatches) {
      if (item.type === "occasion" && item.slug === occasion) continue;
      const weight = OCCASION_WEIGHT + matches * TOPIC_WEIGHT;
      const edge: RelatedContentEdge = {
        source_type: item.type,
        source_slug: item.slug,
        target_type: "occasion",
        target_slug: occasion,
        relation_kind: "occasion",
        weight,
        is_published: true,
      };
      edges.set(edgeKey(edge), edge);

      const bucket = occasionOut.get(occasion) ?? [];
      bucket.push({ item, weight });
      occasionOut.set(occasion, bucket);
    }
  }

  for (const [occasion, bucket] of occasionOut) {
    const best = bucket
      .sort((a, b) => b.weight - a.weight || a.item.slug.localeCompare(b.item.slug))
      .slice(0, maxPerItem);
    for (const { item, weight } of best) {
      const edge: RelatedContentEdge = {
        source_type: "occasion",
        source_slug: occasion,
        target_type: item.type,
        target_slug: item.slug,
        relation_kind: "occasion",
        weight,
        is_published: true,
      };
      edges.set(edgeKey(edge), edge);
    }
  }

  return [...edges.values()];
}

type RelationRow = {
  target_type: RelatedContentType;
  target_slug: string;
  relation_kind: "topic" | "occasion";
  weight: number;
};

const TITLE_ENDPOINTS: Record<RelatedContentType, { table: string; titleColumn: string }> = {
  article: { table: "articles", titleColumn: "title_ar" },
  dua: { table: "duas", titleColumn: "title_ar" },
  video: { table: "videos", titleColumn: "title" },
  occasion: { table: "occasions", titleColumn: "title_ar" },
};

async function fetchTitles(type: RelatedContentType, slugs: string[]): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  if (slugs.length === 0) return titles;
  const endpoint = TITLE_ENDPOINTS[type];
  if (!endpoint) return titles;
  const query = new URLSearchParams({
    select: `slug,${endpoint.titleColumn}`,
    slug: `in.(${slugs.map(slug => `"${slug.replace(/"/g, "")}"`).join(",")})`,
  });
  const rows = await supabaseServerAdminRequest<Array<Record<string, string>>>(`/rest/v1/${endpoint.table}?${query}`);
  for (const row of rows ?? []) {
    const slug = row.slug;
    const title = row[endpoint.titleColumn];
    if (typeof slug === "string" && typeof title === "string" && title.trim()) {
      titles.set(slug, title.trim());
    }
  }
  return titles;
}

/**
 * Published links for one content row, newest strongest first. Never throws.
 *
 * A related-content rail is a nice-to-have on a page and a build-killer when it throws. On
 * 2026-12-21 a lookup in this chain aborted ("This operation was aborted", the shape a slow
 * Supabase minute takes) and /en/videos/quran-duas-collection failed to prerender, which failed
 * `Export encountered an error ... exiting the build` and took the entire static build with it. A
 * page missing its rail is a small loss; a build that cannot complete is every release blocked.
 *
 * So every lookup in here degrades to an empty rail, and says so in the build log with the page
 * and the lookup that failed. Loud, because a page that quietly lost its rail for a week is how
 * the rail stops being trusted: the line names the type and slug so the pages that lost content
 * can be found and re-run.
 */
export async function getRelatedContent(
  type: RelatedContentType,
  slug: string,
  options: { limit?: number } = {},
): Promise<RelatedContentLink[]> {
  try {
    return await loadRelatedContent(type, slug, options);
  } catch (error) {
    // The last line of defence. Nothing a rail does may reach the page: this catch is what makes
    // that true even for a lookup added later that forgets its own.
    console.error(
      `[relations] DEGRADED ${type}/${slug}: related content could not be read, so the page renders without its rail`,
      error,
    );
    return [];
  }
}

async function loadRelatedContent(
  type: RelatedContentType,
  slug: string,
  options: { limit?: number } = {},
): Promise<RelatedContentLink[]> {
  const limit = Math.max(1, Math.min(12, options.limit ?? 6));
  if (!slug) return [];

  let rows: RelationRow[] = [];
  try {
    const query = new URLSearchParams({
      select: "target_type,target_slug,relation_kind,weight",
      source_type: `eq.${type}`,
      source_slug: `eq.${slug}`,
      is_published: "eq.true",
      order: "weight.desc,target_slug.asc",
      limit: String(limit * 2),
    });
    rows = (await supabaseServerAdminRequest<RelationRow[]>(`/rest/v1/content_relations?${query}`)) ?? [];
  } catch (error) {
    console.error(
      `[relations] DEGRADED ${type}/${slug}: the content_relations lookup failed, so the page renders without its rail`,
      error,
    );
    return [];
  }

  if (rows.length === 0) {
    // The relation table only knows pairs that share a topic, so an article that matches
    // nothing has no edge and its block renders empty. The fallback is asked second and
    // returns nothing unless a candidate shares a tag or a topic, so an unlinked article
    // stays unlinked rather than borrowing the nearest row in the table.
    if (type === "article") return getFallbackRelatedArticles(slug, { limit });
    return [];
  }

  const slugsByType = new Map<RelatedContentType, string[]>();
  for (const row of rows) {
    const list = slugsByType.get(row.target_type) ?? [];
    list.push(row.target_slug);
    slugsByType.set(row.target_type, list);
  }

  const titles = new Map<string, string>();
  try {
    await Promise.all(
      [...slugsByType.entries()].map(async ([targetType, slugs]) => {
        const found = await fetchTitles(targetType, slugs);
        for (const [targetSlug, title] of found) titles.set(`${targetType}:${targetSlug}`, title);
      }),
    );
  } catch (error) {
    // This one was uncaught, and it is the lookup that took the build down: the relation rows were
    // read, then a title read aborted, and the rejection travelled out of the page's render. The
    // edges are known but unnamed, and an unnamed link is not something to render, so the rail
    // degrades rather than showing half a list.
    console.error(
      `[relations] DEGRADED ${type}/${slug}: the title lookup failed, so the page renders without its rail`,
      error,
    );
    return [];
  }

  return rows
    .map(row => ({
      type: row.target_type,
      slug: row.target_slug,
      titleAr: titles.get(`${row.target_type}:${row.target_slug}`) ?? "",
      relationKind: row.relation_kind,
    }))
    .filter(link => link.titleAr.length > 0)
    .slice(0, limit);
}

const TYPE_PATHS: Record<RelatedContentType, string> = {
  article: "/library",
  dua: "/dua",
  video: "/videos",
  occasion: "/occasions",
};

/**
 * Occasions all live on the single hub page, so an occasion link is an anchor rather than a
 * route of its own.
 */
export function relatedContentHref(link: { type: RelatedContentType; slug: string }): string {
  if (link.type === "occasion") return `/occasions#${link.slug}`;
  return `${TYPE_PATHS[link.type] ?? "/"}/${link.slug}`;
}
