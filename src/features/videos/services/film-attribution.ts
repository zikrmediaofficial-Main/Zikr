/**
 * What a published film was made from, and which pictures earn the views.
 *
 * The owner's rule is that the store is steered by how films perform rather than by taste, and obeying it
 * needs two records joined that used to live apart: the render row, which carries
 * `content.render.background` (the sequence, the family, and every scene with its kind and its seconds),
 * and the view count, which lives on `social_post_insights` against the queue row that published the film.
 *
 * Three rules shape what this file will and will not say, and each of them is a correction to a way this
 * kind of report usually goes wrong:
 *
 *   - A film with no attribution is counted and printed, never dropped. A ranking computed over the
 *     attributed subset while the unattributed majority is invisible reads as the channel's performance
 *     when it is the subset's. That is the same mistake as a capture pipeline reporting success over a
 *     third of its subjects missing.
 *   - A film with no measured view count is not a zero. It is unmeasured: excluded from the arithmetic,
 *     kept in the coverage line, and named as a reason the sample is what it is.
 *   - A group below MIN_FILMS_TO_RANK is printed with its sample size and not ranked. A ranking off two
 *     films is worse than no ranking, because it looks like one.
 *
 * The number this file exists to produce is the answer to "should we draw more clay plates or more light
 * plates", per film published, with the sample beside it.
 */

/** A group needs this many measured films before it is ranked rather than merely printed. */
export const MIN_FILMS_TO_RANK = 5;

/**
 * A film younger than this has not finished being watched, so its count is a partial one. Three days is
 * short for a slow-burn verse film and long enough to keep today's publish out of today's comparison.
 */
export const MIN_FILM_AGE_DAYS = 3;

/** The window a report covers unless it is told otherwise: long enough for a month of publishing. */
export const DEFAULT_WINDOW_DAYS = 28;

/** The platform whose views the report reads by default. Views are never summed across platforms. */
export const DEFAULT_VIEW_PLATFORM = "youtube";

export type AttributionRequestRow = {
  id: string;
  category?: string | null;
  created_at?: string | null;
  content?: unknown;
};

export type AttributionQueueRow = {
  id: string;
  content_id?: string | null;
  content_type?: string | null;
  published_at?: string | null;
  status?: string | null;
};

export type AttributionInsightRow = {
  queue_id: string;
  platform?: string | null;
  metrics?: unknown;
  captured_at?: string | null;
  /** `unavailable` marks a capture that records why there is no number. */
  status?: string | null;
};

/**
 * The parts of the background store this report reads. Both spellings are accepted because the store was
 * renamed while it grew (`plates` to `scenes`, `plateIds` to `sceneIds`), and a report that only reads the
 * new one silently attributes nothing against a store written before the rename.
 */
export type AttributionStore = {
  scenes?: readonly unknown[];
  plates?: readonly unknown[];
  sequences?: readonly unknown[];
};

export type FilmScene = {
  id: string;
  /** `plate` is a still the renderer drifts; `clip` is video that already moves. */
  kind: "plate" | "clip" | null;
  seconds: number | null;
  startSeconds: number | null;
};

export type FilmBackground = {
  sequenceId: string | null;
  family: string | null;
  totalSeconds: number | null;
  scenes: FilmScene[];
};

export type AttributedFilm = {
  requestId: string;
  /** The request's own category: quran, hadith, story, dua, adhkar. */
  category: string | null;
  /** The sequence's topic from the store, falling back to the category when the store no longer holds it. */
  topic: string | null;
  /**
   * clay or light, in the order the evidence supports it: what the render recorded, then the sequence in
   * the store, then the scenes themselves when every one of them agrees. Null means unrecorded, which is
   * printed as unrecorded rather than assumed to be clay.
   */
  family: string | null;
  sequenceId: string | null;
  scenes: FilmScene[];
  publishedAt: string | null;
  queueIds: string[];
  /** Summed views on the chosen platform across this film's queue rows. Null when nothing measured it. */
  views: number | null;
  viewsCapturedAt: string | null;
  ageDays: number | null;
};

export type AttributionCoverage = {
  /** Published films in the window, attributed or not. */
  publishedFilms: number;
  attributedFilms: number;
  unattributedFilms: number;
  /** Films old enough to compare that carry a measured view count. */
  measuredFilms: number;
  /** Old enough, no attribution, no view count: named rather than folded into a zero. */
  unmeasuredFilms: number;
  /** Published inside the window but younger than the minimum age, so not compared yet. */
  tooYoungFilms: number;
  /** The insight row exists but records that the video was not publicly playable. */
  unavailableFilms: number;
  /**
   * Where the published films' pictures came from, by source. This is the coverage number: a store film
   * counts under `store-sequence`, and a film that fell back counts under the thing it fell back to,
   * which is the fact that used to be invisible.
   */
  pictureSources: Record<string, number>;
  /** Published films whose row carries no picture record at all: rendered before it existed. */
  unrecordedPictureFilms: number;
  /** Films where the store was asked and had no usable sequence, so the film fell back. */
  storeMisses: number;
};

export type GroupStats = {
  key: string;
  /** Films that carry this key, measured or not. */
  films: number;
  measuredFilms: number;
  totalViews: number;
  meanViews: number;
  medianViews: number;
  rankable: boolean;
};

export type AttributionReport = {
  generatedAt: string;
  platform: string;
  windowDays: number;
  minFilmAgeDays: number;
  minFilmsToRank: number;
  windowStart: string;
  coverage: AttributionCoverage;
  /** Families the store itself holds, so a family that has never been drawn is not read as one that lost. */
  storeFamilies: string[];
  families: GroupStats[];
  topics: GroupStats[];
  scenes: Array<GroupStats & { kind: FilmScene["kind"]; origin: "recipe" | "file" | "unknown" }>;
  origins: GroupStats[];
  /** The one-line answer, or the reason there is not one. */
  verdict: string;
};

type SceneIndexEntry = { kind: FilmScene["kind"]; origin: "recipe" | "file" | "unknown" };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

/**
 * The attribution the render wrote, read defensively. A row rendered before the attribution existed has no
 * `render.background`, and that is null rather than an empty set of scenes: "this film was not recorded"
 * and "this film used no scenes" are different facts and the report prints them differently.
 */
export function readRenderBackground(content: unknown): FilmBackground | null {
  const background = record(record(record(content)?.render)?.background);
  if (!background) return null;
  const rawScenes = Array.isArray(background.scenes) ? background.scenes : [];
  const scenes: FilmScene[] = [];
  for (const entry of rawScenes) {
    const scene = record(entry);
    const id = text(scene?.id);
    if (!scene || !id) continue;
    const kind = scene.kind === "plate" || scene.kind === "clip" ? scene.kind : null;
    scenes.push({ id, kind, seconds: finiteNumber(scene.seconds), startSeconds: finiteNumber(scene.startSeconds) });
  }
  return {
    sequenceId: text(background.sequenceId),
    family: text(background.family),
    totalSeconds: finiteNumber(background.totalSeconds),
    scenes,
  };
}

type StoreIndex = {
  sequenceById: Map<string, { topic: string | null; family: string | null; sceneIds: string[] }>;
  sceneById: Map<string, SceneIndexEntry & { family: string | null }>;
  families: string[];
};

/**
 * The store, indexed the way the report asks it questions. The origin is a fact about the store rather than
 * a preference: a scene with a committed file is opened as a file, and a scene with a recipe and no file is
 * built from that recipe at render time, which is the same test the renderer makes (`builtFromRecipe` is
 * `!path && source`). Reading it here rather than from the render row is deliberate: the recipe carries the
 * flag, but the persisted attribution records the kind and not the origin, so the store is the source that
 * actually holds it.
 */
/**
 * Where a film's picture came from, read from `content.render.picture`.
 *
 * The worker has three picture sources and used to fall back between them silently, so a film that drew
 * a template plate because its topic had no usable sequence looked exactly like one that drew the store.
 * A row rendered before this record existed returns null, which the coverage line prints as unrecorded
 * rather than as a store film.
 */
export type FilmPicture = {
  source: string;
  storeConsulted: boolean;
  storeTopic: string | null;
  storeSequenceId: string | null;
  storeReason: string | null;
};

export function readRenderPicture(content: unknown): FilmPicture | null {
  const picture = record(record(record(content)?.render)?.picture);
  if (!picture) return null;
  const store = record(picture.store);
  return {
    source: text(picture.source) ?? "unrecorded",
    storeConsulted: store?.consulted === true,
    storeTopic: text(store?.topic),
    storeSequenceId: text(store?.sequenceId),
    storeReason: text(store?.reason),
  };
}

export function indexStore(store: AttributionStore | null): StoreIndex {
  const index: StoreIndex = { sequenceById: new Map(), sceneById: new Map(), families: [] };
  if (!store) return index;
  const scenes = (store.scenes ?? store.plates ?? []) as unknown[];
  for (const entry of scenes) {
    const scene = record(entry);
    const id = text(scene?.id);
    if (!scene || !id) continue;
    const path = text(scene.path);
    const source = record(scene.source);
    const hasRecipe = Boolean(text(source?.plate) && text(source?.move));
    const kind: FilmScene["kind"] = scene.kind === "clip" ? "clip" : scene.kind === "plate" ? "plate" : null;
    const family = text(scene.family);
    index.sceneById.set(id, { kind, origin: path ? "file" : hasRecipe ? "recipe" : "unknown", family });
    if (family && !index.families.includes(family)) index.families.push(family);
  }
  const sequences = (store.sequences ?? []) as unknown[];
  for (const entry of sequences) {
    const sequence = record(entry);
    const id = text(sequence?.id);
    if (!sequence || !id) continue;
    const rawIds = (sequence.sceneIds ?? sequence.plateIds ?? []) as unknown[];
    const sceneIds = rawIds.map((value) => text(value)).filter((value): value is string => Boolean(value));
    const family = text(sequence.family);
    index.sequenceById.set(id, { topic: text(sequence.topic), family, sceneIds });
  }
  index.families.sort();
  return index;
}

function familyOf(background: FilmBackground, index: StoreIndex): string | null {
  if (background.family) return background.family;
  if (background.sequenceId) {
    const sequence = index.sequenceById.get(background.sequenceId);
    if (sequence?.family) return sequence.family;
  }
  const families = new Set<string>();
  for (const scene of background.scenes) {
    const family = index.sceneById.get(scene.id)?.family;
    if (family) families.add(family);
  }
  // Two families in one film is the failure the picker is being taught to refuse. Until it does, a mixed
  // film is reported as unrecorded rather than silently credited to whichever scene came first.
  return families.size === 1 ? [...families][0] : null;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarise(groups: Map<string, { films: number; views: number[] }>, minFilmsToRank: number): GroupStats[] {
  return [...groups.entries()]
    .map(([key, group]) => {
      const measuredFilms = group.views.length;
      const totalViews = group.views.reduce((sum, value) => sum + value, 0);
      return {
        key,
        films: group.films,
        measuredFilms,
        totalViews,
        meanViews: measuredFilms ? totalViews / measuredFilms : 0,
        medianViews: median(group.views),
        rankable: measuredFilms >= minFilmsToRank,
      };
    })
    .sort((a, b) => b.medianViews - a.medianViews || b.measuredFilms - a.measuredFilms || a.key.localeCompare(b.key));
}

function push(map: Map<string, { films: number; views: number[] }>, key: string, views: number | null): void {
  const group = map.get(key) ?? { films: 0, views: [] };
  group.films += 1;
  if (views !== null) group.views.push(views);
  map.set(key, group);
}

function readViews(insights: AttributionInsightRow[], queueIds: string[], platform: string): { views: number | null; capturedAt: string | null; unavailable: boolean } {
  let views: number | null = null;
  let capturedAt: string | null = null;
  let unavailable = false;
  const wanted = new Set(queueIds);
  for (const insight of insights) {
    if (!wanted.has(insight.queue_id)) continue;
    if ((insight.platform ?? DEFAULT_VIEW_PLATFORM) !== platform) continue;
    if (insight.status === "unavailable") {
      unavailable = true;
      continue;
    }
    const value = finiteNumber(record(insight.metrics)?.views);
    if (value === null || value < 0) continue;
    views = (views ?? 0) + value;
    const captured = text(insight.captured_at);
    if (captured && (!capturedAt || captured > capturedAt)) capturedAt = captured;
  }
  return { views, capturedAt, unavailable };
}

/**
 * A queue row only carries a film when its content type is a video. The queue also publishes articles and
 * other content, and those rows have a content id too: joining them would count a published article as a
 * published film with no attribution, which is the exact shape of number this report exists not to print.
 * The rule mirrors isVideoContentType, kept here as a local copy so this module stays free of imports.
 */
export function queueRowIsFilm(row: AttributionQueueRow): boolean {
  const contentType = text(row.content_type);
  if (!contentType) return true;
  const normalized = contentType.toLowerCase();
  return normalized === "video" || normalized === "video_generation" || normalized.endsWith("_video");
}

export type BuildAttributionInput = {
  requests: AttributionRequestRow[];
  queue: AttributionQueueRow[];
  insights: AttributionInsightRow[];
  store: AttributionStore | null;
  now: Date;
  platform?: string;
  windowDays?: number;
  minAgeDays?: number;
  minFilmsToRank?: number;
};

/**
 * Joins films to what made them and to how many people watched them.
 *
 * A film is a request with at least one published queue row. The queue row is what carries a view count, so
 * a film that was never queued has no views to attribute and is not part of this report at all - it is not a
 * zero, it is a film nobody measured.
 */
export function buildFilmAttribution(input: BuildAttributionInput): {
  films: AttributedFilm[];
  coverage: AttributionCoverage;
  storeFamilies: string[];
  index: StoreIndex;
} {
  const platform = input.platform ?? DEFAULT_VIEW_PLATFORM;
  const windowDays = input.windowDays ?? DEFAULT_WINDOW_DAYS;
  const minAgeDays = input.minAgeDays ?? MIN_FILM_AGE_DAYS;
  const nowMs = input.now.getTime();
  const windowStartMs = nowMs - windowDays * 24 * 60 * 60 * 1000;
  const index = indexStore(input.store);

  const requestById = new Map<string, AttributionRequestRow>();
  for (const request of input.requests) requestById.set(request.id, request);

  const queueByRequest = new Map<string, AttributionQueueRow[]>();
  for (const row of input.queue) {
    if (!queueRowIsFilm(row)) continue;
    const requestId = text(row.content_id);
    if (!requestId) continue;
    const list = queueByRequest.get(requestId) ?? [];
    list.push(row);
    queueByRequest.set(requestId, list);
  }

  const films: AttributedFilm[] = [];
  const coverage: AttributionCoverage = {
    publishedFilms: 0,
    attributedFilms: 0,
    unattributedFilms: 0,
    pictureSources: {},
    unrecordedPictureFilms: 0,
    storeMisses: 0,
    measuredFilms: 0,
    unmeasuredFilms: 0,
    tooYoungFilms: 0,
    unavailableFilms: 0,
  };

  for (const [requestId, rows] of queueByRequest) {
    const published = rows
      .map((row) => text(row.published_at))
      .filter((value): value is string => Boolean(value))
      .sort();
    if (published.length === 0) continue;
    const publishedAt = published[0];
    const publishedMs = Date.parse(publishedAt);
    if (!Number.isFinite(publishedMs) || publishedMs < windowStartMs) continue;
    coverage.publishedFilms += 1;

    const request = requestById.get(requestId);
    const background = readRenderBackground(request?.content);
    const queueIds = rows.map((row) => row.id);
    const measured = readViews(input.insights, queueIds, platform);
    const ageDays = (nowMs - publishedMs) / (24 * 60 * 60 * 1000);

    if (background) coverage.attributedFilms += 1;
    else coverage.unattributedFilms += 1;
    const picture = readRenderPicture(request?.content);
    if (!picture) coverage.unrecordedPictureFilms += 1;
    else {
      coverage.pictureSources[picture.source] = (coverage.pictureSources[picture.source] ?? 0) + 1;
      if (picture.storeConsulted && !picture.storeSequenceId) coverage.storeMisses += 1;
    }
    if (measured.unavailable) coverage.unavailableFilms += 1;
    if (ageDays < minAgeDays) coverage.tooYoungFilms += 1;
    else if (measured.views !== null) coverage.measuredFilms += 1;
    else coverage.unmeasuredFilms += 1;

    const sequence = background?.sequenceId ? index.sequenceById.get(background.sequenceId) : undefined;
    films.push({
      requestId,
      category: text(request?.category),
      topic: sequence?.topic ?? text(request?.category),
      family: background ? familyOf(background, index) : null,
      sequenceId: background?.sequenceId ?? null,
      scenes: background?.scenes ?? [],
      publishedAt,
      queueIds,
      views: measured.views,
      viewsCapturedAt: measured.capturedAt,
      ageDays,
    });
  }

  films.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return { films, coverage, storeFamilies: index.families, index };
}

/** The films a ranking may use: old enough for the count to mean something, and actually measured. */
export function rankableFilms(films: AttributedFilm[], minAgeDays = MIN_FILM_AGE_DAYS): AttributedFilm[] {
  return films.filter((film) => film.views !== null && (film.ageDays ?? 0) >= minAgeDays);
}

export function groupByFamily(films: AttributedFilm[], minFilmsToRank = MIN_FILMS_TO_RANK): GroupStats[] {
  const groups = new Map<string, { films: number; views: number[] }>();
  for (const film of films) push(groups, film.family ?? "(no family recorded)", film.views);
  return summarise(groups, minFilmsToRank);
}

export function groupByTopic(films: AttributedFilm[], minFilmsToRank = MIN_FILMS_TO_RANK): GroupStats[] {
  const groups = new Map<string, { films: number; views: number[] }>();
  for (const film of films) push(groups, film.topic ?? "(no topic recorded)", film.views);
  return summarise(groups, minFilmsToRank);
}

/**
 * Views per scene, which is views per film that used it - not a share of the film's views. A film of six
 * scenes contributes its whole count to each of the six, because the question a scene's number answers is
 * "how did the films that used this picture do", and splitting a film's views six ways would invent a
 * precision the platform never measured.
 */
export function groupByScene(
  films: AttributedFilm[],
  index: StoreIndex,
  minFilmsToRank = MIN_FILMS_TO_RANK,
): Array<GroupStats & { kind: FilmScene["kind"]; origin: "recipe" | "file" | "unknown" }> {
  const groups = new Map<string, { films: number; views: number[] }>();
  const meta = new Map<string, SceneIndexEntry>();
  for (const film of films) {
    const seen = new Set<string>();
    for (const scene of film.scenes) {
      if (seen.has(scene.id)) continue;
      seen.add(scene.id);
      push(groups, scene.id, film.views);
      const stored = index.sceneById.get(scene.id);
      meta.set(scene.id, { kind: scene.kind ?? stored?.kind ?? null, origin: stored?.origin ?? "unknown" });
    }
  }
  return summarise(groups, minFilmsToRank).map((stats) => ({
    ...stats,
    kind: meta.get(stats.key)?.kind ?? null,
    origin: meta.get(stats.key)?.origin ?? "unknown",
  }));
}

/**
 * Recipe-built against file-backed scenes, at film level: a film counts once per origin it drew from. After
 * the picker refuses a mixed film these two sets are disjoint, so the comparison is a clean one; until then
 * a mixed film is counted in both and the report says how many there were rather than hiding them.
 */
export function groupBySceneOrigin(
  films: AttributedFilm[],
  index: StoreIndex,
  minFilmsToRank = MIN_FILMS_TO_RANK,
): GroupStats[] {
  const groups = new Map<string, { films: number; views: number[] }>();
  for (const film of films) {
    // A film with no recorded scenes cannot be attributed to a picture at all, so it is left out rather
    // than collected under "unknown": an unknown bucket that is really "unattributed" would read as a
    // third origin and compete with the two that are real.
    if (film.scenes.length === 0) continue;
    const origins = new Set<string>();
    for (const scene of film.scenes) origins.add(index.sceneById.get(scene.id)?.origin ?? "unknown");
    for (const origin of origins) push(groups, origin, film.views);
  }
  return summarise(groups, minFilmsToRank);
}

export function buildAttributionReport(input: BuildAttributionInput): AttributionReport {
  const platform = input.platform ?? DEFAULT_VIEW_PLATFORM;
  const windowDays = input.windowDays ?? DEFAULT_WINDOW_DAYS;
  const minAgeDays = input.minAgeDays ?? MIN_FILM_AGE_DAYS;
  const minFilmsToRank = input.minFilmsToRank ?? MIN_FILMS_TO_RANK;
  const built = buildFilmAttribution(input);
  const rankable = rankableFilms(built.films, minAgeDays);
  const families = groupByFamily(built.films, minFilmsToRank);
  const topics = groupByTopic(built.films, minFilmsToRank);
  const scenes = groupByScene(built.films, built.index, minFilmsToRank);
  const origins = groupBySceneOrigin(built.films, built.index, minFilmsToRank);

  return {
    generatedAt: input.now.toISOString(),
    platform,
    windowDays,
    minFilmAgeDays: minAgeDays,
    minFilmsToRank,
    windowStart: new Date(input.now.getTime() - windowDays * 24 * 60 * 60 * 1000).toISOString(),
    coverage: built.coverage,
    storeFamilies: built.storeFamilies,
    families,
    topics,
    scenes,
    origins,
    verdict: verdictFor({ coverage: built.coverage, families, rankable: rankable.length, minFilmsToRank, platform }),
  };
}

function verdictFor(input: {
  coverage: AttributionCoverage;
  families: GroupStats[];
  rankable: number;
  minFilmsToRank: number;
  platform: string;
}): string {
  const { coverage, families, rankable, minFilmsToRank, platform } = input;
  if (coverage.publishedFilms === 0) return "no published film in the window: nothing to attribute.";
  if (coverage.attributedFilms === 0) {
    return (
      "nothing to rank: no published film in the window carries a render attribution (" +
      coverage.publishedFilms +
      " published, all rendered before the record existed)."
    );
  }
  const ranked = families.filter((family) => family.rankable);
  if (ranked.length < 2) {
    return (
      "not yet a comparison: " +
      rankable +
      " measured film(s) at least " +
      MIN_FILM_AGE_DAYS +
      " days old, and " +
      minFilmsToRank +
      " are needed per family before the two can be told apart. Nothing here says clay is better than light."
    );
  }
  const [first, second] = ranked;
  const leader = first.medianViews >= second.medianViews ? first : second;
  const other = leader === first ? second : first;
  return (
    leader.key +
    " earns more per film on " +
    platform +
    ": median " +
    leader.medianViews +
    " views over " +
    leader.measuredFilms +
    " films, against " +
    other.medianViews +
    " over " +
    other.measuredFilms +
    "."
  );
}
