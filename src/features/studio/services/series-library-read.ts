/**
 * Reading the series library, and saying so when the read failed.
 *
 * The panel must not print an empty library when the database did not answer: "no series" and "could
 * not read" look identical on screen and mean opposite things, and the person pressing generate is
 * the one who pays for the difference. So a failed read comes back as a failure with its reason, and
 * the panel renders that instead of five empty rows.
 */

import { supabaseServerAdminRequest } from "@/lib/supabase/server";

import type {
  CharacterReadinessRow,
  SeriesLibrary,
  StudioEpisodeRow,
  StudioScenarioRow,
  StudioSeriesRow,
} from "./series-library";

export type SeriesLibraryRead =
  | { ok: true; library: SeriesLibrary }
  | { ok: false; error: string };

const SERIES_COLUMNS =
  "id,slug,name_ar,name_en,type_slug,format,status,episodes_planned,cadence,character_ids,description,metadata";
const SCENARIO_COLUMNS =
  "id,series_id,part_number,episode_number,title,status,version,scenario_body";
const EPISODE_COLUMNS = "id,series_id,part_number,episode_number,status,scenario_id,video_id";
const READINESS_COLUMNS = "character_id,name_ar,complete,present_count,required_count";

export async function readSeriesLibrary(): Promise<SeriesLibraryRead> {
  try {
    const [series, scenarios, episodes, readiness] = await Promise.all([
      supabaseServerAdminRequest<StudioSeriesRow[]>(
        `/rest/v1/studio_series?select=${SERIES_COLUMNS}&order=name_ar.asc`,
      ),
      supabaseServerAdminRequest<StudioScenarioRow[]>(
        `/rest/v1/studio_scenarios?select=${SCENARIO_COLUMNS}&order=part_number.asc,episode_number.asc`,
      ),
      supabaseServerAdminRequest<StudioEpisodeRow[]>(
        `/rest/v1/studio_episodes?select=${EPISODE_COLUMNS}&order=part_number.asc,episode_number.asc`,
      ),
      supabaseServerAdminRequest<CharacterReadinessRow[]>(
        `/rest/v1/studio_character_readiness?select=${READINESS_COLUMNS}`,
      ),
    ]);

    return {
      ok: true,
      library: {
        series: Array.isArray(series) ? series : [],
        scenarios: Array.isArray(scenarios) ? scenarios : [],
        episodes: Array.isArray(episodes) ? episodes : [],
        readiness: Array.isArray(readiness) ? readiness : [],
      },
    };
  } catch (error) {
    console.error("[studio/series-library] read failed:", error);
    return {
      ok: false,
      error: "تعذر قراءة مكتبة المسلسلات من قاعدة البيانات، فالشاشة مش هتقول إن المكتبة فاضية وهي مش عارفة.",
    };
  }
}
