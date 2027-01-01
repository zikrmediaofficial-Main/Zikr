import { createAdminClient, supabaseServerContentRequest } from "@/lib/supabase/server";
import { occasionDateFromRow, resolveOccasionDate, type DateConfidence } from "@/lib/occasions/dates";

export type RelatedLink = {
  type: string;
  slug: string;
  kind: string;
  weight: number;
};

export type UpcomingOccasion = {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string | null;
  descriptionAr: string | null;
  date: string;
  daysAway: number;
  /** How sure the date is. A calculated Hijri date must not be printed as if it were settled. */
  confidence: DateConfidence;
  /** When an announcement replaced a calculation, what the calendar would otherwise have said. */
  calculatedDate: string | null;
  reminders: Array<{ daysBefore: number; titleAr: string; remindOn: string | null }>;
  related: RelatedLink[];
};

type OccasionRow = {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string | null;
  description_ar: string | null;
  hijri_month: number | null;
  hijri_day: number | null;
  gregorian_date: string | null;
  recurrence: string | null;
  gregorian_month: number | null;
  gregorian_day: number | null;
  weekday: number | null;
  hijri_day_start: number | null;
  hijri_day_end: number | null;
  date_confidence: string | null;
  announced_date: string | null;
  announced_hijri_year: number | null;
  coptic_offset: number | null;
  sort_order: number;
  occasion_reminders: Array<{ days_before: number; title_ar: string; is_enabled: boolean }>;
};

/**
 * The announcement a row carries, in the shape the resolver takes.
 *
 * Only a row that says it is announced can supply one: a row with a leftover announced_date from a
 * previous year but a confidence of "calculated" is a row somebody has already withdrawn.
 */
function announcementFromRow(row: OccasionRow): { date: string; hijriYear: number | null } | null {
  if (row.date_confidence !== "announced") return null;
  if (!row.announced_date) return null;
  return { date: row.announced_date, hijriYear: row.announced_hijri_year ?? null };
}

type RelationRow = {
  source_slug: string;
  target_type: string;
  target_slug: string;
  relation_kind: string;
  weight: number;
};

function shiftDays(isoDate: string, days: number): string {
  return new Date(new Date(`${isoDate}T00:00:00Z`).getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Published occasions happening within `windowDays`, nearest first, each with the published
 * relations that point at other content. Every recurrence kind resolves through the shared
 * date resolver, so a weekly or Hijri occasion is as correct here as in the API route.
 *
 * Returns an empty list when the catalogue is empty or unreadable; the hub renders a calm
 * empty state rather than an error page.
 */
async function loadUpcomingOccasions(
  windowDays = 400,
  limit = 60,
  now: Date = new Date(),
): Promise<UpcomingOccasion[]> {
  {
    const rows = await supabaseServerContentRequest<OccasionRow[]>(
      "/rest/v1/occasions?select=id,slug,title_ar,title_en,description_ar,hijri_month,hijri_day,gregorian_date,recurrence,gregorian_month,gregorian_day,weekday,hijri_day_start,hijri_day_end,coptic_offset,date_confidence,announced_date,announced_hijri_year,sort_order,occasion_reminders(days_before,title_ar,is_enabled)&is_published=eq.true&order=sort_order.asc",
    );
    if (rows.length === 0) return [];

    const resolved = rows
      .map((row) => {
        const date = resolveOccasionDate(occasionDateFromRow(row), now, announcementFromRow(row));
        return { row, date };
      })
      .filter(
        (entry) =>
          entry.date.date !== null &&
          entry.date.daysAway !== null &&
          entry.date.daysAway >= 0 &&
          entry.date.daysAway <= windowDays,
      )
      .sort((left, right) => (left.date.daysAway ?? 0) - (right.date.daysAway ?? 0))
      .slice(0, limit);

    if (resolved.length === 0) return [];

    const slugs = resolved.map((entry) => entry.row.slug);
    let relations: RelationRow[] = [];
    try {
      // Relations are high-cardinality and intentionally remain outside the D1 content cache.
      const supabase = createAdminClient();
      const { data: relationRows, error: relationError } = await supabase
        .from("content_relations")
        .select("source_slug,target_type,target_slug,relation_kind,weight")
        .eq("source_type", "occasion")
        .eq("is_published", true)
        .in("source_slug", slugs)
        .order("weight", { ascending: false });
      if (relationError) throw relationError;
      relations = (relationRows ?? []) as RelationRow[];
    } catch (relationError) {
      // Relations are an enhancement; an unreadable relations table must not hide the occasion.
      console.error("[occasions] published relations unavailable:", relationError);
    }

    return buildUpcomingOccasions(rows, relations, windowDays, limit, now);
  }
}


/**
 * The occasions catalogue, built from rows that are already in hand.
 *
 * Pure and exported because two callers now build the same list from two sources: the database at
 * request time, and the artefact the prebuild bakes, which is what the section reads when the
 * database cannot be read at all. Resolution of the date and the countdown stay here rather than in
 * the artefact, so a baked season still knows how many days away it is instead of freezing the number
 * on the day it was baked.
 */
export function buildUpcomingOccasions(
  rows: OccasionRow[],
  relations: RelationRow[],
  windowDays = 400,
  limit = 60,
  now: Date = new Date(),
): UpcomingOccasion[] {
  const resolved = rows
    .map((row) => {
      const date = resolveOccasionDate(occasionDateFromRow(row), now, announcementFromRow(row));
      return { row, date };
    })
    .filter(
      (entry) =>
        entry.date.date !== null &&
        entry.date.daysAway !== null &&
        entry.date.daysAway >= 0 &&
        entry.date.daysAway <= windowDays,
    )
    .sort((left, right) => (left.date.daysAway ?? 0) - (right.date.daysAway ?? 0))
    .slice(0, limit);

  if (resolved.length === 0) return [];

  const byOccasion = new Map<string, RelatedLink[]>();
  for (const relation of relations) {
    const bucket = byOccasion.get(relation.source_slug) ?? [];
    bucket.push({
      type: relation.target_type,
      slug: relation.target_slug,
      kind: relation.relation_kind,
      weight: relation.weight,
    });
    byOccasion.set(relation.source_slug, bucket);
  }

  return resolved.map(({ row, date }) => ({
    id: row.id,
    slug: row.slug,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    descriptionAr: row.description_ar,
    date: date.date as string,
    daysAway: date.daysAway as number,
    confidence: date.confidence,
    calculatedDate: date.calculatedDate ?? null,
    reminders: (row.occasion_reminders ?? [])
      .filter((reminder) => reminder.is_enabled)
      .map((reminder) => ({
        daysBefore: reminder.days_before,
        titleAr: reminder.title_ar,
        remindOn: date.date ? shiftDays(date.date, reminder.days_before) : null,
      }))
      .sort((left, right) => left.daysBefore - right.daysBefore),
    related: (byOccasion.get(row.slug) ?? []).slice(0, 6),
  }));
}

/** Where the prebuild writes the catalogue, and where this module reads it back. */
export const BAKED_OCCASIONS_PATH = "offline-content/v1/occasion-catalogue.json";

export type BakedOccasions = { generatedAt: string; rows: OccasionRow[]; relations: RelationRow[] };

async function readBakedOccasions(): Promise<BakedOccasions | null> {
  try {
    const { readPublicJson } = await import("@/lib/server/public-asset");
    const baked = await readPublicJson<BakedOccasions>(BAKED_OCCASIONS_PATH);
    if (!baked || !Array.isArray(baked.rows) || baked.rows.length === 0) return null;
    return baked;
  } catch (error) {
    console.error("[occasions] baked catalogue unreadable:", error);
    return null;
  }
}

/** The catalogue, or a plain statement that it could not be read. */
export type OccasionsCatalogue =
  | { ok: true; occasions: UpcomingOccasion[] }
  | { ok: false };

/**
 * Same list, but a failed read is reported as a failure instead of an empty list.
 * A page must never tell a visitor "there is nothing" when what happened is
 * "the catalogue could not be read" — the build has no service-role key, so a
 * prerendered page would otherwise bake that false claim into the HTML.
 */
export async function getUpcomingOccasionsState(
  windowDays = 400,
  limit = 60,
  now: Date = new Date(),
): Promise<OccasionsCatalogue> {
  try {
    return { ok: true, occasions: await loadUpcomingOccasions(windowDays, limit, now) };
  } catch (error) {
    console.error("[occasions] upcoming catalogue unavailable:", error);
    // The season section used to print "the season schedule could not be loaded" here, which is an
    // error string where a calendar should be. The dates are known at build time, so the section
    // carries them and says only what is genuinely unknown - the countdown is still resolved from
    // today rather than from the day the artefact was written.
    // The countdown below is computed from today, at request time, and that is the whole reason the
    // artefact stores rows rather than resolved entries: baking the resolved list would freeze
    // «3 days away» on the day of the bake, which is worse than an error because it is confidently
    // wrong. Anyone tempted to bake the resolved list is removing the only thing that keeps a baked
    // season honest after the day it was written.
    const baked = await readBakedOccasions();
    if (baked) {
      const occasions = buildUpcomingOccasions(baked.rows, baked.relations ?? [], windowDays, limit, now);
      if (occasions.length > 0) {
        console.error(`[occasions] serving the baked catalogue instead: ${occasions.length} occasion(s), written ${baked.generatedAt}`);
        return { ok: true, occasions };
      }
    }
    return { ok: false };
  }
}

/** Back-compat wrapper: callers that only need the list. */
export async function getUpcomingOccasions(
  windowDays = 400,
  limit = 60,
  now: Date = new Date(),
): Promise<UpcomingOccasion[]> {
  const catalogue = await getUpcomingOccasionsState(windowDays, limit, now);
  return catalogue.ok ? catalogue.occasions : [];
}

/** Detail route for a related content row, or null when the type has no public page. */
export function relatedHref(type: string, slug: string): string | null {
  switch (type) {
    case "article":
      return `/library/${slug}`;
    case "dua":
      return `/dua/${slug}`;
    case "video":
      return `/videos/${slug}`;
    default:
      return null;
  }
}
