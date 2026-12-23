import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { occasionDateFromRow, resolveOccasionDate } from "@/lib/occasions/dates";

export const dynamic = "force-dynamic";

type OccasionRow = {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string | null;
  hijri_month: number | null;
  hijri_day: number | null;
  gregorian_date: string | null;
  recurrence: string | null;
  gregorian_month: number | null;
  gregorian_day: number | null;
  weekday: number | null;
  hijri_day_start: number | null;
  hijri_day_end: number | null;
  coptic_offset: number | null;
  date_confidence: string | null;
  announced_date: string | null;
  announced_hijri_year: number | null;
  description_ar: string | null;
  sort_order: number;
  occasion_reminders: Array<{
    id: string;
    days_before: number;
    title_ar: string;
    body_ar: string | null;
  }>;
};

const MAX_WINDOW_DAYS = 400;

/**
 * Published occasions with their next Gregorian date and enabled reminders.
 *
 * The date is resolved here rather than stored, so a recurring Hijri occasion stays correct
 * across years. `?days=N` limits the answer to occasions occurring within N days.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedDays = Number.parseInt(url.searchParams.get("days") ?? "30", 10);
  const windowDays = Number.isFinite(requestedDays) && requestedDays > 0 ? Math.min(requestedDays, MAX_WINDOW_DAYS) : 30;

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("occasions")
      .select(
        "id,slug,title_ar,title_en,hijri_month,hijri_day,gregorian_date,recurrence,gregorian_month,gregorian_day,weekday,hijri_day_start,hijri_day_end,coptic_offset,date_confidence,announced_date,announced_hijri_year,description_ar,sort_order,occasion_reminders(id,days_before,title_ar,body_ar)",
      )
      .eq("is_published", true)
      .order("sort_order", { ascending: true });

    if (error) throw error;

    const now = new Date();
    const occasions = ((data ?? []) as unknown as OccasionRow[])
      .map((row) => {
        const announcement =
          row.date_confidence === "announced" && row.announced_date
            ? { date: row.announced_date, hijriYear: row.announced_hijri_year ?? null }
            : null;
        const resolved = resolveOccasionDate(occasionDateFromRow(row), now, announcement);

        return {
          id: row.id,
          slug: row.slug,
          title_ar: row.title_ar,
          title_en: row.title_en,
          description_ar: row.description_ar,
          date: resolved.date,
          days_away: resolved.daysAway,
          date_confidence: resolved.confidence,
          calculated_date: resolved.calculatedDate ?? null,
          reminders: (row.occasion_reminders ?? [])
            .map((reminder) => ({
              id: reminder.id,
              days_before: reminder.days_before,
              title_ar: reminder.title_ar,
              body_ar: reminder.body_ar,
              remind_on: resolved.date
                ? new Date(new Date(`${resolved.date}T00:00:00Z`).getTime() - reminder.days_before * 86_400_000)
                    .toISOString()
                    .slice(0, 10)
                : null,
            }))
            .sort((left, right) => right.days_before - left.days_before),
        };
      })
      .filter((occasion) => occasion.date !== null && occasion.days_away !== null && occasion.days_away >= 0 && occasion.days_away <= windowDays)
      .sort((left, right) => (left.days_away ?? 0) - (right.days_away ?? 0));

    return NextResponse.json(
      { window_days: windowDays, count: occasions.length, occasions },
      { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } },
    );
  } catch (error) {
    console.error("[api/occasions/upcoming] occasions unavailable:", error);
    return NextResponse.json({ error: "Occasions are temporarily unavailable." }, { status: 503 });
  }
}
