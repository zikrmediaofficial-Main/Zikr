/**
 * The series library: the one place that decides whether an episode may be generated.
 *
 * The tables have existed since 20 December and nothing read them, so "which episode is next, and may
 * it run" had no answer a person could check. This module is that answer, and it is deliberately a
 * pure function over rows: the panel and the action both call it, so the reason printed beside a
 * disabled button is the same reason the action would give if the button were pressed anyway. A
 * refusal that is computed twice by two pieces of code drifts; a refusal computed once cannot.
 *
 * The four refusals are the four ways a generation would spend a render and produce nothing worth
 * publishing:
 *   - the series is not active;
 *   - there is no approved scenario to film (a draft is not a script, and an episode is a scenario
 *     plus a render);
 *   - the cast is incomplete, and the refusal names the characters, because "incomplete cast" is a
 *     message nobody can act on and «نور، فلفل» is;
 *   - the episode already exists, so the press is a no-op rather than a second render.
 *
 * The cast check reads `studio_character_readiness`, which counts a deliberate absence (a cat that
 * does not talk) as complete rather than as a gap. That distinction lives in the view, not here.
 */

export type StudioSeriesRow = {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string | null;
  type_slug: string;
  format: string | null;
  status: string;
  episodes_planned: number | null;
  cadence: string | null;
  character_ids: string[];
  description: string | null;
  /** Declarations a series makes about itself. `castDesign: "none"` means castless on purpose. */
  metadata?: { castDesign?: string; [key: string]: unknown } | null;
};

export type StudioScenarioRow = {
  id: string;
  series_id: string;
  part_number: number;
  episode_number: number;
  title: string;
  status: string;
  version: number;
  scenario_body?: string | null;
};

export type StudioEpisodeRow = {
  id: string;
  series_id: string;
  part_number: number;
  episode_number: number;
  status: string;
  scenario_id: string | null;
  /** The film this episode is, once one is attached. Null while the episode has no film. */
  video_id?: string | null;
};

export type CharacterReadinessRow = {
  character_id: string;
  name_ar: string;
  complete: boolean;
  present_count: number;
  required_count: number;
};

export type SeriesLibrary = {
  series: StudioSeriesRow[];
  scenarios: StudioScenarioRow[];
  episodes: StudioEpisodeRow[];
  readiness: CharacterReadinessRow[];
};

export type NextEpisodePlan =
  | {
      ok: true;
      seriesId: string;
      seriesSlug: string;
      seriesNameAr: string;
      scenario: StudioScenarioRow;
      partNumber: number;
      episodeNumber: number;
      durationSeconds: number;
      preview: string;
      /** The library row this episode already has at scenario_ready, if the seeder placed one. */
      existingEpisodeId: string | null;
    }
  | {
      ok: false;
      seriesId: string;
      seriesSlug: string;
      seriesNameAr: string;
      reason: string;
    };

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

/** Episode numbers read as digits on screen and in the log, so they are printed as digits here too. */
export function episodeLabel(partNumber: number, episodeNumber: number): string {
  const digits = (value: number) =>
    String(value)
      .split("")
      .map((character) => ARABIC_DIGITS[Number(character)] ?? character)
      .join("");
  return `الجزء ${digits(partNumber)}، الحلقة ${digits(episodeNumber)}`;
}

function previewOf(body: string | null | undefined): string {
  const text = String(body ?? "").replace(/\s+/gu, " ").trim();
  return text.length > 220 ? `${text.slice(0, 220)}…` : text;
}

/**
 * The next episode of one series, or the reason there is none.
 *
 * "Next" is the lowest part and episode number that has an approved scenario and no episode row yet.
 * Lowest, not latest: a series that skipped episode two because it was hard to write must not start
 * filming episode five and leave a hole in the order the audience watches.
 */
export function planNextEpisode(input: {
  series: StudioSeriesRow;
  scenarios: StudioScenarioRow[];
  episodes: StudioEpisodeRow[];
  readiness: CharacterReadinessRow[];
}): NextEpisodePlan {
  const { series } = input;
  const base = { seriesId: series.id, seriesSlug: series.slug, seriesNameAr: series.name_ar };

  if (series.status !== "active") {
    return { ...base, ok: false, reason: `«${series.name_ar}» ${series.status === "paused" ? "موقوفة" : "مكتملة"}، فمفيش حلقة جديدة تتولد منها.` };
  }

  const ownScenarios = input.scenarios.filter((scenario) => scenario.series_id === series.id);
  const ownEpisodes = input.episodes.filter((episode) => episode.series_id === series.id);
  // An episode row is not a filmed episode. The seeder places one at scenario_ready as soon as a
  // script enters the library, and the press is what turns that row into a render. Counting every row
  // as filmed made the panel say "every scenario of hers was generated already" while nineteen
  // episodes sat at scenario_ready that had never been generated at all.
  const filmed = new Set(
    ownEpisodes
      .filter((episode) => episode.status !== "scenario_ready")
      .map((episode) => `${episode.part_number}:${episode.episode_number}`),
  );

  const approved = ownScenarios
    .filter((scenario) => scenario.status === "approved")
    .filter((scenario) => !filmed.has(`${scenario.part_number}:${scenario.episode_number}`))
    .sort((left, right) =>
      left.part_number - right.part_number || left.episode_number - right.episode_number || right.version - left.version);

  if (approved.length === 0) {
    const drafts = ownScenarios.filter((scenario) => scenario.status === "draft").length;
    const used = ownScenarios.filter((scenario) => scenario.status === "used").length;
    // "She has no written scenario" was the message for a series whose every scenario was already
    // bound to a library row, which reads as a writing gap and is not one. Name the real state.
    const bound = ownScenarios.filter((scenario) =>
      filmed.has(`${scenario.part_number}:${scenario.episode_number}`)).length;
    const detail = drafts > 0
      ? `عندها ${drafts} سيناريو مسودة ومفيش سيناريو معتمد، والمسودة مش سكريبت.`
      : used > 0
        ? "كل سيناريوهاتها اتولّدت خلاص."
        : bound > 0
          ? `السيناريوهات المكتوبة عندها (${bound}) كلها اتحجزت لحلقات، ومفيش سيناريو جديد لسه.`
          : "معندهاش أي سيناريو مكتوب.";
    return { ...base, ok: false, reason: `«${series.name_ar}» ${detail}` };
  }

  const scenario = approved[0];
  const cast = Array.isArray(series.character_ids) ? series.character_ids : [];

  // An empty cast is two different facts. A documentary that films people at work has no drawn cast
  // and is complete; a drawn series with nobody written is a gap. Without the declaration on the row
  // the two look identical, so the declaration is what separates them - and its absence is a refusal
  // that says which one is missing, not a silent pass.
  const castlessByDesign = cast.length === 0 && series.metadata?.castDesign === "none";
  if (cast.length === 0 && !castlessByDesign) {
    return {
      ...base,
      ok: false,
      reason: `«${series.name_ar}»: الشخصيات مش مكتوبة، والمسلسل مش معلن إنه من غير شخصيات. يا تتكتب شخصياته، يا يتكتب في السيناريو إنه من غيرها بالتصميم.`,
    };
  }

  const incomplete = input.readiness
    .filter((row) => cast.includes(row.character_id) && row.complete === false)
    .map((row) => row.name_ar);

  if (incomplete.length > 0) {
    return {
      ...base,
      ok: false,
      reason: `«${series.name_ar}»: الشخصيات مش كاملة — ${incomplete.join("، ")}. الحلقة مش هتتولد بشخصية ناقصة، لأن الناقص بيتشاف في المونتاج مش عند الغلط.`,
    };
  }

  const waiting = ownEpisodes.find(
    (episode) =>
      episode.status === "scenario_ready" &&
      episode.part_number === scenario.part_number &&
      episode.episode_number === scenario.episode_number,
  );

  return {
    ...base,
    ok: true,
    scenario,
    partNumber: scenario.part_number,
    episodeNumber: scenario.episode_number,
    durationSeconds: 0,
    preview: previewOf(scenario.scenario_body),
    existingEpisodeId: waiting?.id ?? null,
  };
}

/**
 * The one write a press makes, decided in one place.
 *
 * The library row may already exist at scenario_ready - the seeder places it when the script lands -
 * so the press moves that row to queued rather than inserting a second one. The decision is returned
 * as a single value instead of being taken inline in the action, because that is the part worth
 * asserting: one press, one write, and a row that already exists is the row that moves.
 *
 * The duplicate insert is already impossible at the table: studio_episodes carries a unique index on
 * (series_id, part_number, episode_number), and the insert path posts on_conflict with
 * resolution=ignore-duplicates. What this guards is that the action does not ask for the duplicate in
 * the first place, so the size of the queue does not depend on the conflict handling being right.
 */
export type EpisodeWrite =
  | {
      kind: "patch";
      episodeId: string;
      scenarioId: string;
      status: "queued";
      characterIds: string[];
    }
  | {
      kind: "insert";
      seriesId: string;
      scenarioId: string;
      partNumber: number;
      episodeNumber: number;
      status: "queued";
      characterIds: string[];
    };

export function episodeWriteFor(
  plan: Extract<NextEpisodePlan, { ok: true }>,
  series: StudioSeriesRow,
): EpisodeWrite {
  const characterIds = Array.isArray(series.character_ids) ? series.character_ids : [];
  if (plan.existingEpisodeId) {
    return {
      kind: "patch",
      episodeId: plan.existingEpisodeId,
      scenarioId: plan.scenario.id,
      status: "queued",
      characterIds,
    };
  }
  return {
    kind: "insert",
    seriesId: plan.seriesId,
    scenarioId: plan.scenario.id,
    partNumber: plan.partNumber,
    episodeNumber: plan.episodeNumber,
    status: "queued",
    characterIds,
  };
}
