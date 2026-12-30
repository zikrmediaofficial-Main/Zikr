/**
 * The reads behind the video-types screen.
 *
 * Six reads, each of which reports its own failure. A screen that answers "I could not read the templates"
 * is more useful than one that answers nothing, and a failed read must never be rendered as an empty list:
 * an empty template list and an unreadable one look the same on screen and mean opposite things.
 */

import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

import { templatePinVerdict } from "@/features/videos/services/video-template-selection";
import {
  dayModes,
  resolveProgrammeSlotTime,
  typedMinutesForWeekday,
} from "@/features/videos/services/studio-slot-schedule";
import { gridMinutesForWeekday, gridModesForWeekday } from "@/features/videos/services/video-day-grid";

import { publishTimesFromRows, type TypePublishTime } from "./type-settings";

export type TypePanelRow = {
  type_slug: string;
  name_ar: string;
  name_en: string;
  source_kind: string;
  sort_order: number;
  active: boolean;
  plan_kind: string;
  plan_ref: string | null;
  template_slug: string | null;
  background_family: string | null;
  generation_lead_minutes: number;
  daily_target: number | null;
  platforms: string[];
  settings_updated_at: string | null;
  series_count: number;
  scenario_count: number;
  episode_count: number;
  ready_count: number;
  available_count: number | null;
  films_from_series: number;
  episodes_published: number;
};

export type TemplateOption = {
  slug: string;
  title: string | null;
  audience: string | null;
  /** False when automation refuses this background outright, with the reason the screen shows. */
  pinnable: boolean;
  pinnableReasonAr: string | null;
};

type TemplateRow = { slug: string; title: string | null; audience: string | null; asset_key: string | null };

export type KhatmahPlanProgress = {
  plan_id: string;
  slug: string;
  name_ar: string;
  status: string;
  units_total: number;
  units_published: number;
  units_generated: number;
  units_queued: number;
  units_awaiting_recording: number;
  units_open: number;
  ayahs_total: number;
  ayahs_filmed: number;
  next_surah_id: number | null;
  next_from_ayah: number | null;
  next_to_ayah: number | null;
};

export type KhatmahNextUnit = {
  position: number;
  surah_id: number;
  surah_name_ar: string;
  from_ayah: number;
  to_ayah: number;
  status: string;
  complete: boolean;
  surah_ayah_count: number;
  span_id: string;
  film_count: number;
};

export type ReadResult<T> = { state: "ok"; value: T } | { state: "failed"; reasonAr: string };

async function readJson<T>(path: string): Promise<ReadResult<T>> {
  try {
    const value = await supabaseServerAdminRequest<T>(path, { timeoutMs: 5_000, retries: 0 });
    return { state: "ok", value };
  } catch (error) {
    return { state: "failed", reasonAr: error instanceof Error ? error.message : String(error) };
  }
}

/** One film of today's programme: which type, and the minute it publishes. */
export type ProgrammeDaySlot = {
  typeSlug: string;
  nameAr: string;
  minuteOfDay: number;
  source: "type" | "programme";
  fellBack: boolean;
};

export type ProgrammeDay = {
  day: string;
  /** True when the day is a stored swap rather than the default four. */
  swapped: boolean;
  slots: ProgrammeDaySlot[];
  /** Types that have publish times and are not in today's four. */
  waiting: Array<{ typeSlug: string; nameAr: string }>;
};

/** One film the factory was asked for, with the state a person needs to see at a glance. */
export type TypeFilmRow = {
  id: string;
  typeSlug: string;
  status: string;
  createdAt: string | null;
  label: string | null;
};

export type TypePanelSnapshot = {
  types: ReadResult<TypePanelRow[]>;
  publishTimes: ReadResult<Record<string, TypePublishTime[]>>;
  templates: ReadResult<TemplateOption[]>;
  khatmah: ReadResult<KhatmahPlanProgress | null>;
  khatmahNext: ReadResult<KhatmahNextUnit[]>;
  programmeDay: ReadResult<ProgrammeDay | null>;
  recentFilms: ReadResult<Record<string, TypeFilmRow[]>>;
};

export async function loadTypePanel(): Promise<TypePanelSnapshot> {
  // Four reads, because a page that opens eight rows must not cost eight round trips. The khatmah plan and
  // its next units used to be two reads (the plan, then its units by id); they are one read that embeds the
  // plan and the surah into each unit row, and the progress numbers are counted here from those rows rather
  // than asked for separately by a view.
  const todayCairo = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const weekdayCairo = Math.max(
    0,
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
      new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", weekday: "short" }).format(new Date()),
    ),
  );

  const [types, slots, templates, units, programmeRow, filmRows] = await Promise.all([
    readJson<TypePanelRow[]>("/rest/v1/studio_type_panel?select=*&order=sort_order.asc"),
    readJson<Array<{ type_slug: string; time_local: string | null; weekday: number | null; platforms: string[] | null }>>(
      "/rest/v1/studio_publish_slots?select=type_slug,time_local,weekday,platforms&order=time_local.asc",
    ),
    readJson<TemplateRow[]>("/rest/v1/video_templates?select=slug,title,audience,asset_key&order=slug.asc&limit=200"),
    readJson<KhatmahUnitRow[]>(
      "/rest/v1/quran_khatmah_units?select=position,surah_id,from_ayah,to_ayah,status,request_id,video_id," +
        "quran_khatmah_plans!inner(slug,name_ar,status),quran_surahs!inner(name_ar,ayahs_count)" +
        "&quran_khatmah_plans.slug=eq.mushaf-khatmah&order=position.asc&limit=200",
    ),
    readJson<Array<{ type_slugs: string[] | null }>>(
      `/rest/v1/studio_programme_days?day=eq.${todayCairo}&select=type_slugs&limit=1`,
    ),
    readJson<Array<{ id: string; category: string | null; status: string | null; created_at: string | null; automation_key: string | null }>>(
      "/rest/v1/video_generation_requests?select=id,category,status,created_at,automation_key&order=created_at.desc&limit=80",
    ),
  ]);

  const publishTimes: ReadResult<Record<string, TypePublishTime[]>> =
    slots.state === "failed"
      ? { state: "failed", reasonAr: slots.reasonAr }
      : {
          state: "ok",
          value: (() => {
            const grouped: Record<string, Array<{ time_local: string | null; weekday: number | null; platforms: string[] | null }>> = {};
            for (const row of slots.value ?? []) {
              (grouped[row.type_slug] ??= []).push(row);
            }
            const result: Record<string, TypePublishTime[]> = {};
            for (const [slug, rows] of Object.entries(grouped)) result[slug] = publishTimesFromRows(rows);
            return result;
          })(),
        };

  // Which templates automation will actually accept, decided by the same function the worker ranks with.
  const templateOptions: ReadResult<TemplateOption[]> =
    templates.state === "failed"
      ? { state: "failed", reasonAr: templates.reasonAr }
      : {
          state: "ok",
          value: (templates.value ?? []).map((row) => {
            const verdict = row.asset_key
              ? templatePinVerdict(row.asset_key, row.audience === "kids" ? "kids" : "general")
              : { pinnable: false, reasonAr: "لا خلفية مسجّلة" };
            return {
              slug: row.slug,
              title: row.title,
              audience: row.audience,
              pinnable: verdict.pinnable,
              pinnableReasonAr: verdict.reasonAr,
            };
          }),
        };

  const khatmah: ReadResult<KhatmahPlanProgress | null> =
    units.state === "failed"
      ? { state: "failed", reasonAr: units.reasonAr }
      : { state: "ok", value: summariseKhatmah(units.value ?? []) };

  const nextUnits: ReadResult<KhatmahNextUnit[]> =
    units.state === "failed"
      ? { state: "failed", reasonAr: units.reasonAr }
      : { state: "ok", value: nextKhatmahUnits(units.value ?? [], 6) };

  const programmeDay = buildProgrammeDay({
    types,
    slots,
    programmeRow,
    weekday: weekdayCairo,
    day: todayCairo,
  });

  const recentFilms: ReadResult<Record<string, TypeFilmRow[]>> =
    filmRows.state === "failed"
      ? { state: "failed", reasonAr: filmRows.reasonAr }
      : {
          state: "ok",
          value: (() => {
            const grouped: Record<string, TypeFilmRow[]> = {};
            for (const row of filmRows.value ?? []) {
              const slug = (row.category ?? "").trim();
              if (!slug) continue;
              (grouped[slug] ??= []).push({
                id: row.id,
                typeSlug: slug,
                status: (row.status ?? "unknown").trim(),
                createdAt: row.created_at,
                label: row.automation_key,
              });
            }
            for (const slug of Object.keys(grouped)) grouped[slug] = grouped[slug].slice(0, 4);
            return grouped;
          })(),
        };

  return { types, publishTimes, templates: templateOptions, khatmah, khatmahNext: nextUnits, programmeDay, recentFilms };
}

type KhatmahUnitRow = {
  position: number;
  surah_id: number;
  from_ayah: number;
  to_ayah: number;
  status: string;
  request_id: string | null;
  video_id: string | null;
  quran_khatmah_plans: { slug: string; name_ar: string; status: string } | null;
  quran_surahs: { name_ar: string; ayahs_count: number } | null;
};

/** The plan's state, counted from its own unit rows. */
export function summariseKhatmah(rows: readonly KhatmahUnitRow[]): KhatmahPlanProgress | null {
  const first = rows[0];
  if (!first?.quran_khatmah_plans) return null;
  const plan = first.quran_khatmah_plans;
  const open = rows
    .filter((row) => row.status === "pending" || row.status === "awaiting_recording")
    .sort((a, b) => a.position - b.position);
  const ayahs = (row: KhatmahUnitRow) => row.to_ayah - row.from_ayah + 1;
  return {
    plan_id: plan.slug,
    slug: plan.slug,
    name_ar: plan.name_ar,
    status: plan.status,
    units_total: rows.length,
    units_published: rows.filter((row) => row.status === "published").length,
    units_generated: rows.filter((row) => row.status === "generated").length,
    units_queued: rows.filter((row) => row.status === "queued").length,
    units_awaiting_recording: rows.filter((row) => row.status === "awaiting_recording").length,
    units_open: open.length,
    ayahs_total: rows.reduce((total, row) => total + ayahs(row), 0),
    ayahs_filmed: rows
      .filter((row) => row.status === "generated" || row.status === "published")
      .reduce((total, row) => total + ayahs(row), 0),
    next_surah_id: open[0]?.surah_id ?? null,
    next_from_ayah: open[0]?.from_ayah ?? null,
    next_to_ayah: open[0]?.to_ayah ?? null,
  };
}

/** The units the plan walks next, in order, with what the choice needs to say about each. */
export function nextKhatmahUnits(rows: readonly KhatmahUnitRow[], limit: number): KhatmahNextUnit[] {
  return rows
    .filter((row) => row.status === "pending" || row.status === "awaiting_recording")
    .sort((a, b) => a.position - b.position)
    .slice(0, limit)
    .map((row) => ({
      position: row.position,
      surah_id: row.surah_id,
      surah_name_ar: row.quran_surahs?.name_ar ?? String(row.surah_id),
      from_ayah: row.from_ayah,
      to_ayah: row.to_ayah,
      status: row.status,
      complete: row.video_id !== null,
      span_id: `quran:${row.surah_id}:${row.from_ayah === row.to_ayah ? row.from_ayah : `${row.from_ayah}-${row.to_ayah}`}`,
      film_count: row.video_id ? 1 : 0,
      surah_ayah_count: row.quran_surahs?.ayahs_count ?? row.to_ayah,
    }));
}

/**
 * Today's programme, computed from the same decision the worker uses.
 *
 * A type with its own time shows that time; a type without one shows the programme's minute for its position;
 * a type whose times do not reach today shows the programme minute and is marked, because the worker prints
 * that same fallback and the screen must not disagree with the run.
 */
function buildProgrammeDay(input: {
  types: ReadResult<TypePanelRow[]>;
  slots: ReadResult<Array<{ type_slug: string; time_local: string | null; weekday: number | null; platforms: string[] | null }>>;
  programmeRow: ReadResult<Array<{ type_slugs: string[] | null }>>;
  weekday: number;
  day: string;
}): ReadResult<ProgrammeDay | null> {
  if (input.types.state === "failed") return { state: "failed", reasonAr: input.types.reasonAr };
  if (input.programmeRow.state === "failed") return { state: "failed", reasonAr: input.programmeRow.reasonAr };

  const rows = input.types.value ?? [];
  const nameBySlug = new Map(rows.map((row) => [row.type_slug, row.name_ar]));
  // The day's plan comes from the grid, so this screen shows the day the worker will actually make: five
  // slots, seven on Friday, in the grid's order and at the grid's minutes.
  const modes = gridModesForWeekday(input.weekday);
  const slotsInDay = modes.length;
  const storedTypes = input.programmeRow.value?.[0]?.type_slugs ?? null;
  const dayTypes = dayModes({ modes, slotsInDay, dayTypes: storedTypes });

  const typedMinutes = typedMinutesForWeekday(
    (input.slots.state === "ok" ? input.slots.value ?? [] : []).map((row) => ({
      type_slug: row.type_slug ?? "",
      weekday: row.weekday,
      time_local: row.time_local,
      active: true,
    })),
    input.weekday,
  );

  // The day's minutes, in the same order as the modes above. This was a copy of the worker's array, written
  // out here so the screen could read the schedule back - and a copy is what let the two disagree about which
  // minute belongs to which type. It comes from the grid now, the same call the worker makes.
  const programmeMinutes = gridMinutesForWeekday(input.weekday);
  const taken = new Map<string, number>();
  const slots: ProgrammeDaySlot[] = dayTypes.map((mode, index) => {
    const resolved = resolveProgrammeSlotTime({
      index,
      mode,
      programmeMinutes,
      typedMinutesByType: typedMinutes,
      takenByType: taken,
    });
    if (resolved.typeSlug) taken.set(resolved.typeSlug, (taken.get(resolved.typeSlug) ?? 0) + 1);
    return {
      typeSlug: resolved.typeSlug ?? "",
      nameAr: resolved.typeSlug ? nameBySlug.get(resolved.typeSlug) ?? resolved.typeSlug : "",
      minuteOfDay: resolved.minuteOfDay,
      source: resolved.source,
      fellBack: resolved.fellBack,
    };
  });

  const inDay = new Set(slots.map((slot) => slot.typeSlug));
  const waiting = [...typedMinutes.entries()]
    .filter(([slug]) => !inDay.has(slug) && slug.length > 0)
    .map(([slug]) => ({ typeSlug: slug, nameAr: nameBySlug.get(slug) ?? slug }));

  return {
    state: "ok",
    value: {
      day: input.day,
      swapped: Array.isArray(storedTypes) && storedTypes.length === slotsInDay,
      slots,
      waiting,
    },
  };
}
