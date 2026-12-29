import "server-only";

import { readPublicJson } from "@/lib/server/public-asset";

import type { ScholarNarrative, ScholarNarrativeView } from "../types/scholar-narrative";

/**
 * سرد العلماء يُؤلَّف كملفات JSON في content/narrative-corpus/scholars، ويجمعه
 * scripts/build-content-bundles.mjs في أصل واحد وقت البناء، لأن الـ Worker لا يملك نظام
 * ملفات وقت الطلب — نفس مسار السيرة والمقالات في هذا المستودع.
 *
 * ومجلد sources/ (نص الصفحات المخزّنة التي كُتب عليها المدخل) لا يدخل الأصل: هو دليل الفحص،
 * لا متنًا يُعرض.
 */
const BUNDLE = "content-bundles/scholar-narratives.json";

let cache: Record<string, ScholarNarrativeView> | null = null;

function normalise(row: ScholarNarrative): ScholarNarrativeView | null {
  if (!row || typeof row.slug !== "string" || !row.slug.trim()) return null;
  if (!Array.isArray(row.stations) || row.stations.length === 0) return null;
  const stations = [...row.stations]
    .filter(station => station && typeof station.body === "string" && station.body.trim())
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (stations.length === 0) return null;
  return {
    slug: row.slug,
    name: typeof row.name === "string" ? row.name : "",
    covers: typeof row.covers === "string" && row.covers.trim() ? row.covers : null,
    stations,
    sources: Array.isArray(row.sources) ? row.sources : [],
    contested: Array.isArray(row.contested) ? row.contested : [],
    weakReports: Array.isArray(row.weak_reports) ? row.weak_reports : [],
    notRecorded: Array.isArray(row.not_recorded) ? row.not_recorded : [],
    editorialNotes:
      typeof row.editorial_notes === "string" && row.editorial_notes.trim() ? row.editorial_notes : null,
  };
}

async function readAll(): Promise<Record<string, ScholarNarrativeView>> {
  if (cache) return cache;
  const rows = await readPublicJson<ScholarNarrative[]>(BUNDLE);
  const bySlug: Record<string, ScholarNarrativeView> = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const view = normalise(row);
    if (view) bySlug[view.slug] = view;
  }
  cache = bySlug;
  return bySlug;
}

export async function getScholarNarrative(slug: string): Promise<ScholarNarrativeView | null> {
  const all = await readAll();
  return all[slug] ?? null;
}

export async function listScholarNarrativeSlugs(): Promise<string[]> {
  const all = await readAll();
  return Object.keys(all);
}
