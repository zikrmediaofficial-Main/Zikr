import "server-only";

import { readPublicJson } from "@/lib/server/public-asset";

import type { SeerahNarrative } from "../narrative-types";

/**
 * نصوص المراحل تُؤلَّف كملفات JSON في content/narrative-corpus/seerah، ويجمعها
 * scripts/build-content-bundles.mjs في أصل واحد وقت البناء، لأن الـ Worker لا
 * يملك نظام ملفات وقت الطلب. نفس مسار المقالات والمسابقات في هذا المستودع.
 */
const BUNDLE = "content-bundles/seerah-narratives.json";

let cache: Record<string, SeerahNarrative> | null = null;

async function readAll(): Promise<Record<string, SeerahNarrative>> {
  if (cache) return cache;
  const rows = await readPublicJson<SeerahNarrative[]>(BUNDLE);
  const bySlug: Record<string, SeerahNarrative> = {};
  for (const row of rows) bySlug[row.slug] = row;
  cache = bySlug;
  return bySlug;
}

export async function getSeerahNarrative(slug: string): Promise<SeerahNarrative | null> {
  const all = await readAll();
  return all[slug] ?? null;
}

export async function listSeerahNarrativeSlugs(): Promise<string[]> {
  const all = await readAll();
  return Object.keys(all);
}
