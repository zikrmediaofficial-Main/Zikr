import "server-only";

import { readPublicJson } from "@/lib/server/public-asset";

import type {
  StoryNarrative,
  StoryNarrativeStation,
  StoryNarrativeView,
} from "../types/story-narrative";
import { orderEntries } from "./entry-order";

/**
 * نصوص القصص تُؤلَّف كملفات JSON في content/narrative-corpus/stories، ويجمعها
 * scripts/build-content-bundles.mjs في أصل واحد وقت البناء، لأن الـ Worker لا يملك نظام
 * ملفات وقت الطلب — نفس مسار السيرة والعلماء في هذا المستودع.
 *
 * ومجلد sources/ (نص صفحات التفسير المخزّنة التي كُتب عليها المدخل) لا يدخل الأصل: هو دليل
 * الفحص، لا متنًا يُعرض.
 *
 * القسم هنا ليس صفوف public.stories: تلك صفوف نص واحد بحساب مستخدم وموافقة، وهذه مداخل
 * تحريرية بمحطات وإحالات. المساران منفصلان بقرار، و/service في features/stories لا يقرأ
 * هذا الأصل.
 */
const BUNDLE = "content-bundles/story-narratives.json";

let cache: Record<string, StoryNarrativeView> | null = null;

/** A station without a body is not a station: it would render a heading with nothing under it. */
function usableStations(row: StoryNarrative): StoryNarrativeStation[] {
  if (!Array.isArray(row.stations)) return [];
  return row.stations
    .filter(
      (station) =>
        station &&
        typeof station.body === "string" &&
        station.body.trim().length > 0 &&
        typeof station.title === "string" &&
        station.title.trim().length > 0,
    )
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function normalise(row: StoryNarrative): StoryNarrativeView | null {
  if (!row || typeof row.slug !== "string" || !row.slug.trim()) return null;
  const stations = usableStations(row);
  if (stations.length === 0) return null;
  return {
    slug: row.slug,
    order:
      typeof row.order === "number" && Number.isFinite(row.order) ? row.order : null,
    title: typeof row.title === "string" ? row.title : row.slug,
    summary: typeof row.summary === "string" && row.summary.trim() ? row.summary : null,
    covers: typeof row.covers === "string" && row.covers.trim() ? row.covers : null,
    stations,
    quranRefs: Array.isArray(row.quran_refs) ? row.quran_refs : [],
    sources: Array.isArray(row.sources) ? row.sources : [],
    contested: Array.isArray(row.contested) ? row.contested : [],
    weakReports: Array.isArray(row.weak_reports) ? row.weak_reports : [],
    notRecorded: Array.isArray(row.not_recorded) ? row.not_recorded : [],
    editorialNotes:
      typeof row.editorial_notes === "string" && row.editorial_notes.trim()
        ? row.editorial_notes
        : null,
  };
}

async function readAll(): Promise<Record<string, StoryNarrativeView>> {
  if (cache) return cache;
  const rows = await readPublicJson<StoryNarrative[]>(BUNDLE);
  const bySlug: Record<string, StoryNarrativeView> = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const view = normalise(row);
    if (view) bySlug[view.slug] = view;
  }
  cache = bySlug;
  return bySlug;
}

/**
 * The entry index: the corpus's own `order` where an entry carries one, then the entries that
 * carry none, by slug. The rule lives in entry-order.ts so it can be tested on its own.
 */
export async function listQisasStories(): Promise<StoryNarrativeView[]> {
  const all = await readAll();
  return orderEntries(Object.values(all));
}

export async function listQisasSlugs(): Promise<string[]> {
  const all = await readAll();
  return Object.keys(all);
}

export async function getQisasStory(slug: string): Promise<StoryNarrativeView | null> {
  const all = await readAll();
  return all[slug] ?? null;
}
