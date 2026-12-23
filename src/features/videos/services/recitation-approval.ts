import { hashMediaUrl } from "../../social/services/social-manual-episode-approval";
import approvedSourcesFile from "../../../../scripts/clay-series/recitation/approved-sources.json";

/**
 * The recitation gate, on the publish side.
 *
 * `scripts/clay-series/recitation/gate.py` already refuses a render whose recitation has no
 * approved source, and `approved-sources.json` is empty on purpose. The episodes still shipped,
 * because the gate guards the builder and nothing guards the queue: the films were built outside
 * it and the publisher took them. That is how two videos ended up blocked by a claim from the
 * reciter's rights holder on 15 Dec.
 *
 * This is the same rule at the place the queue takes a row, and it fails closed the way the
 * Python gate does: a film that does not say where its recitation came from is refused, not
 * assumed clean. The approved list stays the data it already is, so choosing a source is still
 * one edit to that file and nothing here can widen it.
 */

/**
 * Content types that are a film we assemble ourselves, recitation and all.
 *
 * `quran_video` belongs here. It was left out because the licensed recitation path was said to keep
 * its own approval, and what that path actually keeps is a host check in quran-credit.ts: it asks
 * whether a recording came from somewhere we recognise, not whether a licence covers it. Every
 * bundled surah published on that host check alone, with the register never consulted once.
 */
const FILM_CONTENT_TYPES: ReadonlySet<string> = new Set(["clay_video", "quran_video"]);

/** Content types whose builder writes the `.recitation.json` sidecar beside the film. */
const SIDECAR_CONTENT_TYPES: ReadonlySet<string> = new Set(["clay_video"]);

type ApprovedSourceRecord = {
  id?: unknown;
  usable_chapters?: unknown;
  source_url?: unknown;
};

type ChapterRange = readonly [number, number];

function approvedSourcesFromFile(value: unknown): ApprovedSourceRecord[] {
  const sources = (value as { sources?: unknown } | null)?.sources;
  if (!Array.isArray(sources)) return [];
  return (sources as ApprovedSourceRecord[]).filter(
    (entry) => typeof entry?.id === "string" && entry.id.trim().length > 0,
  );
}

function usableRangesOf(entry: ApprovedSourceRecord): ChapterRange[] {
  if (!Array.isArray(entry.usable_chapters)) return [];
  const ranges: ChapterRange[] = [];
  for (const value of entry.usable_chapters) {
    if (!Array.isArray(value) || value.length !== 2) continue;
    const [from, to] = value;
    if (typeof from !== "number" || typeof to !== "number") continue;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) continue;
    ranges.push([from, to]);
  }
  return ranges;
}

function audioHostsOf(entry: ApprovedSourceRecord & { audio_hosts?: unknown }): string[] {
  const recorded = (entry.audio_hosts as { hosts?: unknown } | null | undefined)?.hosts;
  if (!Array.isArray(recorded)) return [];
  return recorded
    .filter((host): host is string => typeof host === "string")
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0);
}

/**
 * The URL path prefix a source's recordings live under, from the register's own source_url.
 *
 * A host is not a reciter. verses.quran.com serves several, and on 2026-12-20 the host-only match
 * resolved 29 films playing /Alafasy/ to the register's one verses.quran.com entry, whose path is
 * /AbdulBaset/Murattal/mp3/ - a name that is not what those films play. The path is the evidence the
 * host was standing in for, so a source that records a path is matched on it too.
 */
function sourcePathPrefixOf(entry: ApprovedSourceRecord): string | null {
  const raw = typeof entry.source_url === "string" ? entry.source_url.trim() : "";
  if (!raw) return null;
  try {
    const path = new URL(raw).pathname;
    return path && path !== "/" ? path : null;
  } catch {
    return null;
  }
}

/**
 * Every path prefix a source's recordings are addressed by, per reciter where the register names them.
 *
 * On 2026-12-20 the gate keyed on the single path in the register's source_url, and refused 29 live
 * films playing verses.quran.com/Alafasy/ because the entry's path was /AbdulBaset/Murattal/mp3/.
 * That was the gate measuring how the provider addresses a file and calling it a rights statement.
 * The licence is the provider's; a reciter is a path under it. So the register lists reciters under
 * the provider, and the gate accepts any recorded path - and still refuses one it has never seen,
 * which is the property the path check was there for.
 */
function sourcePathPrefixesOf(entry: ApprovedSourceRecord): string[] {
  const reciters = (entry as { reciters?: unknown }).reciters;
  const prefixes: string[] = [];
  if (Array.isArray(reciters)) {
    for (const reciter of reciters) {
      const prefix = (reciter as { path_prefix?: unknown } | null)?.path_prefix;
      if (typeof prefix === "string" && prefix.trim().startsWith("/")) prefixes.push(prefix.trim());
    }
  }
  if (prefixes.length > 0) return prefixes;
  const single = sourcePathPrefixOf(entry);
  return single ? [single] : [];
}

export const APPROVED_RECITATION_PATH_PREFIXES: ReadonlyMap<string, readonly string[]> = new Map(
  approvedSourcesFromFile(approvedSourcesFile)
    .map((entry) => [String(entry.id).trim(), sourcePathPrefixesOf(entry)] as const)
    .filter((pair) => pair[1].length > 0),
);

function sourcePathHostOf(entry: ApprovedSourceRecord): string | null {
  const raw = typeof entry.source_url === "string" ? entry.source_url.trim() : "";
  if (!raw) return null;
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export const APPROVED_RECITATION_PATH_HOSTS: ReadonlyMap<string, string> = new Map(
  approvedSourcesFromFile(approvedSourcesFile)
    .map((entry) => [String(entry.id).trim(), sourcePathHostOf(entry)] as const)
    .filter((pair): pair is readonly [string, string] => Boolean(pair[1])),
);

/** Every source id a film may name. */
export const APPROVED_RECITATION_SOURCE_IDS: ReadonlySet<string> = new Set(
  approvedSourcesFromFile(approvedSourcesFile).map((entry) => String(entry.id).trim()),
);

/** The chapters each approved source may be used for, as inclusive ranges. */
/**
 * The hosts each approved source's recordings are served from.
 *
 * This is what makes the gate a rights check rather than a check of a claim: a row can name an
 * approved source and play somebody else's recording, and a source id alone cannot tell. The hosts
 * are recorded in the register beside the licence, so widening them is the same edit as widening the
 * list, in the same reviewed file.
 */
export const APPROVED_RECITATION_AUDIO_HOSTS: ReadonlyMap<string, readonly string[]> = new Map(
  approvedSourcesFromFile(approvedSourcesFile).map((entry) => [
    String(entry.id).trim(),
    audioHostsOf(entry),
  ]),
);

export const APPROVED_RECITATION_CHAPTERS: ReadonlyMap<string, readonly ChapterRange[]> = new Map(
  approvedSourcesFromFile(approvedSourcesFile).map((entry) => [
    String(entry.id).trim(),
    usableRangesOf(entry),
  ]),
);

/**
 * The version of the register these decisions were made against.
 *
 * The file is bundled at build time, so a deploy keeps the list it was built with. Logging the version
 * makes that visible: a decision made by an older deploy says so, and the alternative is a gate that
 * looks current while judging an old list.
 */
export const APPROVED_RECITATION_REGISTER_VERSION = Number(
  (approvedSourcesFile as { version?: unknown }).version ?? 0,
);

/**
 * The source whose register entry carries the bundled copy: the recitation the app already ships.
 * The register says which set the bundled files are, so no caller has to guess or hard-code the id.
 */
export const APPROVED_BUNDLED_RECITATION_SOURCE_ID: string = (() => {
  const entries = approvedSourcesFromFile(approvedSourcesFile) as Array<
    ApprovedSourceRecord & { bundled_copy?: unknown }
  >;
  const bundled = entries.find((entry) => entry.bundled_copy != null);
  return typeof bundled?.id === "string" ? bundled.id.trim() : "";
})();

/** Whether a URL is recitation audio, judged from the URL and not from what the row calls itself.
 *
 * On 20 December a row carried a verse source, category "other", and TTS narration: it never entered
 * the recitation gate, because every recitation decision in the render was keyed on the category
 * label a caller had set. A verse is a verse whether the row calls itself quran, editorial or other.
 */
export function isRecitationAudioUrl(url: string | null | undefined): boolean {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value) return false;
  if (value.startsWith("bundled-quran://")) return true;
  const host = hostOf(value);
  if (!host) return false;
  for (const hosts of APPROVED_RECITATION_AUDIO_HOSTS.values()) {
    for (const allowed of hosts) {
      if (host === allowed || host.endsWith("." + allowed)) return true;
    }
  }
  return false;
}

/** Whether a row's source is a verse of the Quran, whatever its category says.
 *
 * `quran:49:6` is a verse citation. So is a row carrying surahId and ayahNumber. A film that cites
 * scripture and carries no recitation is legitimate, but it has to say so: silence is the shape of
 * the row that was created with every recitation field null.
 */
export function citesScripture(value: Record<string, unknown> | null | undefined): boolean {
  if (!value) return false;
  for (const key of ["sourceId", "source_id", "sourceKey"]) {
    const raw = value[key];
    if (typeof raw === "string" && /^quran:\d{1,3}:\d{1,3}$/.test(raw.trim())) return true;
  }
  const surahId = Number(value.surahId);
  const ayahNumber = Number(value.ayahNumber);
  return Number.isInteger(surahId) && surahId >= 1 && surahId <= 114 && Number.isInteger(ayahNumber) && ayahNumber >= 1;
}

/** The approved source an audio URL belongs to, or null when the register does not record its host.
 *
 * Silence that the audio can fill is filled rather than refused: 33 rows cited scripture and declared
 * nothing while their audio named its own source, and refusing them would strand films that are live
 * and correct. The register decides which host belongs to which source; this only reads it.
 */
export function recitationSourceFromAudioUrls(urls: readonly string[]): string | null {
  const resolved = new Set<string>();
  for (const url of urls) {
    const value = typeof url === "string" ? url.trim() : "";
    if (!value) continue;
    if (value.startsWith(BUNDLED_AUDIO_SCHEME)) {
      if (!APPROVED_BUNDLED_RECITATION_SOURCE_ID) return null;
      resolved.add(APPROVED_BUNDLED_RECITATION_SOURCE_ID);
      continue;
    }
    const host = hostOf(value);
    if (!host) return null;
    let path = "";
    try {
      path = new URL(value).pathname;
    } catch {
      path = "";
    }
    let matched: string | null = null;
    for (const [sourceId, hosts] of APPROVED_RECITATION_AUDIO_HOSTS) {
      if (!hosts.some((allowed) => host === allowed || host.endsWith("." + allowed))) continue;
      // The host matches; the path decides whether this is the source's own recording or another
      // reciter's file served from the same CDN. A source that records a path is only satisfied by it.
      const prefixes = APPROVED_RECITATION_PATH_PREFIXES.get(sourceId);
      const prefixHost = APPROVED_RECITATION_PATH_HOSTS.get(sourceId);
      // The provider check is the host. The path is the secondary assertion: on the host the register
      // read, a path no reciter entry records is still refused, so a wrong host fails at the host and
      // an unknown reciter fails at the path.
      if (prefixes && prefixHost && host === prefixHost && !prefixes.some((prefix) => path.startsWith(prefix))) continue;
      if (matched && matched !== sourceId) return null;
      matched = sourceId;
    }
    if (!matched) return null;
    resolved.add(matched);
  }
  if (resolved.size !== 1) return null;
  return [...resolved][0] ?? null;
}

/** The chapters an audio URL names, where the URL names them: our bundled scheme, or the per-ayah
 * path whose filename is SSSAAA.mp3. A URL that names its chapter is better evidence than a field on
 * the row, because it is the file that will actually play. */
export function chaptersFromAudioUrls(urls: readonly string[]): number[] | null {
  const chapters = new Set<number>();
  for (const url of urls) {
    const value = typeof url === "string" ? url.trim() : "";
    if (!value) continue;
    const bundled = /^bundled-quran:\/\/surah\/(\d{1,3})$/.exec(value);
    if (bundled) {
      const chapter = Number(bundled[1]);
      if (Number.isInteger(chapter) && chapter >= 1 && chapter <= 114) chapters.add(chapter);
      continue;
    }
    const perAyah = /\/(\d{3})(\d{3})\.mp3$/i.exec(value);
    if (perAyah) {
      const chapter = Number(perAyah[1]);
      if (Number.isInteger(chapter) && chapter >= 1 && chapter <= 114) chapters.add(chapter);
    }
  }
  if (chapters.size === 0) return null;
  return [...chapters].sort((a, b) => a - b);
}

/** The chapters a row's own verse fields name, or null when they name none. */
export function chaptersFromVerseFields(value: Record<string, unknown> | null | undefined): number[] | null {
  if (!value) return null;
  const surahId = Number(value.surahId);
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) return null;
  return [surahId];
}

function chapterIsUsable(sourceId: string, chapter: number): boolean {
  const ranges = APPROVED_RECITATION_CHAPTERS.get(sourceId) ?? [];
  return ranges.some(([from, to]) => chapter >= from && chapter <= to);
}

export function isFilmContentType(contentType: string | null | undefined): boolean {
  return typeof contentType === "string" && FILM_CONTENT_TYPES.has(contentType.trim().toLowerCase());
}

export type RecitationSourceVerdict = { ok: true } | { ok: false; reason: string };

/**
 * Where a film's sidecar lives: beside the film, same prefix, `.recitation.json`.
 *
 * The builder writes it next to the output, so once the film is in storage the declaration travels
 * with the artefact. Keying the gate to the object that produced the film is what makes the
 * handmade path need nobody to remember a field.
 */
export function recitationSidecarUrl(videoUrl: string | null | undefined, storageUrl: string): string | null {
  if (!videoUrl || !storageUrl) return null;
  try {
    const video = new URL(videoUrl);
    const storage = new URL(storageUrl);
    const prefix = "/storage/v1/object/public/videos/clay-series/";
    if (video.protocol !== "https:" || video.origin !== storage.origin || video.username || video.password ||
        !video.pathname.startsWith(prefix) || !/^[a-z0-9_.-]+\.(mp4|mov|m4v|webm)$/i.test(video.pathname.slice(prefix.length))) return null;
    return video.origin + video.pathname.replace("/public/videos/", "/public/public-assets/")
      .replace(/\.(mp4|mov|m4v|webm)$/i, ".recitation.json");
  } catch {
    return null;
  }
}

/**
 * Why this hashes the media instead of reading the row's film_hash.
 *
 * film_hash is not a digest of the film's bytes: it is filmContentHash(resolveFilmIdentity({category,
 * content, description})) - a dedupe key over the row's identity fields, which is why a master and its
 * row carry different values (Badr: 59e485c3 for the file, 7a740c46 on the row, measured 2026-12-21).
 * A rights check anchored to that field would be anchored to a description. This one hashes what is
 * served at video_url and compares the sidecar against that, so the check follows the media.
 *
 * Do not "fix" this by reading the stored value: the stored value changes whenever the description
 * changes, and the sidecar is a claim about bytes.
 */
export async function checkFilmRecitation(input: Parameters<typeof inspectRecitationSource>[0] & {
  videoUrl: string | null;
  storageUrl: string;
}, fetchImpl: typeof fetch = fetch): Promise<RecitationSourceVerdict> {
  const carriesSidecar = SIDECAR_CONTENT_TYPES.has(String(input.contentType ?? "").trim().toLowerCase());
  if (!isFilmContentType(input.contentType) || !carriesSidecar ||
      hasDeclaration(input.content) || hasDeclaration(input.metadata)) {
    return inspectRecitationSource(input);
  }
  try {
    if (!input.videoUrl || new URL(input.videoUrl).origin !== new URL(input.storageUrl).origin) {
      return { ok: false, reason: "Recitation sidecar not fetched: the film origin is not our configured storage origin." };
    }
  } catch {
    return { ok: false, reason: "Recitation sidecar not fetched: the film origin is not our configured storage origin." };
  }
  const sidecarUrl = recitationSidecarUrl(input.videoUrl, input.storageUrl);
  if (!sidecarUrl || !input.videoUrl) return { ok: false, reason: "No recitation declaration and the film is not in the configured clay film storage path." };
  const safeFetch: typeof fetch = (url, init) => fetchImpl(url, {
    ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(30_000),
  });
  let sidecar: Record<string, unknown>;
  try {
    const response = await safeFetch(sidecarUrl);
    if (!response.ok) {
      const missing = response.status === 404 || (response.status === 400 &&
        (await response.json().catch(() => null))?.code === "NoSuchKey");
      if (missing) return inspectRecitationSource({ ...input, sidecarUrl });
      return { ok: false, reason: "Recitation sidecar could not be read (HTTP " + response.status + ")." };
    }
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false, reason: "Recitation sidecar is not a JSON object." };
    }
    sidecar = body as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "Recitation sidecar could not be read or parsed." };
  }
  if (!validSha256(sidecar.sha256)) return { ok: false, reason: "Recitation sidecar has no valid film SHA-256." };
  let filmSha256: string;
  try {
    filmSha256 = await hashMediaUrl(input.videoUrl, async (url, init) => {
      const response = await safeFetch(url, init);
      if (response.status !== 200 || response.headers.has("content-range")) {
        throw new Error("Did not receive a complete film response.");
      }
      return response;
    });
  } catch {
    return { ok: false, reason: "Film could not be read to verify its recitation sidecar." };
  }
  return inspectRecitationSource({ ...input, sidecar, sidecarUrl, filmSha256 });
}

function validSha256(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

/**
 * What one candidate object carried, so a refusal can name the split rather than a wall.
 *
 * Three lanes spent twenty minutes guessing at inputs because the refusal said only that chapters
 * were missing. They were not missing: they were on a different object from the source id.
 */
function describeDeclaration(label: string, value: Record<string, unknown> | null | undefined): string {
  if (!value) return label + ": absent";
  const source = value.recitationSourceId;
  const chapters = value.recitationChapters;
  const hasRecitation = value.hasRecitation;
  const parts = [
    source == null ? "no recitationSourceId" : "recitationSourceId " + JSON.stringify(source),
    chapters == null ? "no recitationChapters" : "recitationChapters " + JSON.stringify(chapters),
  ];
  if (hasRecitation != null) parts.push("hasRecitation " + JSON.stringify(hasRecitation));
  return label + ": " + parts.join("; ");
}

/**
 * THE definition of "this row states its recitation", and the only one.
 *
 * A row answers in one of three ways, and they are not equal alternatives:
 *   - it names the source its recitation came from (recitationSourceId), or
 *   - it names the chapters it recites (recitationChapters), or
 *   - it says it carries no recitation at all (hasRecitation === false).
 *
 * `hasRecitation: true` is NOT an answer. It says the row has recitation and does not say whose,
 * which is Badr's row with one field filled in instead of none - the shape this exists to refuse.
 * It is refused with a reason that names it, rather than folded into a three-way OR where a bare
 * boolean would read as a declaration.
 *
 * The creation-time trigger in the database restates this in SQL, because a trigger cannot call
 * TypeScript. scripts/tests/recitation-declaration-drift.test.ts feeds the same fixture rows through
 * this function and through the SQL function and fails when the two disagree, so the restatement
 * cannot drift into a second opinion.
 */
/**
 * What a writer must add to a row before inserting it, so the row can state its recitation.
 *
 * The creation-time trigger refuses a row that cannot state its recitation, and every in-repo
 * writer goes through createVideoGenerationRequest, so the declaration is written there rather than
 * hoped for. Two outcomes, and neither is a shrug:
 *
 *   - the row already states it (a source, chapters, or an explicit false) - nothing to add;
 *   - the row declares no audio at all - write hasRecitation: false, which is true rather than a
 *     convenience, and which the publish gate reads as "nothing to clear";
 *   - the row declares audio and no source - refused here, in the writer, with the reason, because
 *     the one thing this must never do is write hasRecitation: false over a film that has audio.
 */
export function recitationDeclarationForWrite(
  content: Record<string, unknown> | null | undefined,
): { content: Record<string, unknown> } | { refused: string } {
  const value = content ?? {};
  const verdict = statesItsRecitation(value);
  if (verdict.states) return { content: value };
  const declaresAudio = [value.audioUrl, value.humanAudioUrl].some(
    (url) => typeof url === "string" && url.trim() !== "",
  ) || (Array.isArray(value.recitationAudioUrls) && value.recitationAudioUrls.length > 0);
  if (declaresAudio) {
    return {
      refused:
        "this request declares audio and no recitation source, so it cannot state what it is: " +
        "name the approved source and the chapters it recites, or remove the audio",
    };
  }
  // A Quran request with no audio chosen yet is not a request that has no recitation; it is a
  // request that has not finished being specified. Writing hasRecitation: false there would be the
  // one shape the register exists to close - a Quran film publishing with its audio tied to no
  // source - so the write is refused instead, and the request can be finished and resubmitted.
  const type = typeof value.type === "string" ? value.type.trim() : "";
  if (type === "quran") {
    return {
      refused:
        "a Quran request that carries no audio has not stated its recitation: name the approved " +
        "source and the chapters it recites, or attach the audio the register can tie to a source",
    };
  }
  return { content: { ...value, hasRecitation: false } };
}

export type RecitationDeclaration =
  | { states: true; because: "source" | "chapters" | "none" }
  | { states: false; reason: string };

export function statesItsRecitation(value: Record<string, unknown> | null | undefined): RecitationDeclaration {
  if (!value) {
    return { states: false, reason: "the row declares no recitation source and does not say it carries no recitation" };
  }
  const source = typeof value.recitationSourceId === "string" ? value.recitationSourceId.trim() : "";
  if (source) return { states: true, because: "source" };
  const chapters = Array.isArray(value.recitationChapters) ? value.recitationChapters : [];
  if (chapters.length > 0) return { states: true, because: "chapters" };
  if (value.hasRecitation === false) return { states: true, because: "none" };
  if (value.hasRecitation === true) {
    return {
      states: false,
      reason: "the row says it carries recitation and does not say whose: hasRecitation is true with no source and no chapters",
    };
  }
  return { states: false, reason: "the row declares no recitation source and does not say it carries no recitation" };
}

function hasDeclaration(value: Record<string, unknown> | null | undefined): boolean {
  return value?.recitationSourceId != null || value?.recitationChapters != null || value?.hasRecitation != null;
}

/**
 * Whether this queue row may publish, on the recitation question alone.
 *
 * A film answers in one of two ways: it names the approved source its recitation came from, or it
 * declares that it carries none. Anything else - a film that says nothing, or names a source that
 * is not on the list - is refused. The refusal is the point: silence is what let the last two
 * episodes through.
 */
export type RecitationInspectionInput = {
  contentType: string | null | undefined;
  content: Record<string, unknown> | null | undefined;
  /** The queue row's own metadata: a handmade row has no generation request behind it, so the
   *  declaration it carries is the only one there is. */
  metadata?: Record<string, unknown> | null | undefined;
  /** The sidecar read from storage beside the film. */
  sidecar?: Record<string, unknown> | null | undefined;
  /** The URL that was looked for, so a missing sidecar can be reported as missing. */
  sidecarUrl?: string | null;
  /** SHA-256 calculated from the retrieved film bytes, never from row metadata. */
  filmSha256?: string;
};

/**
 * Whether this queue row may publish, on the recitation question alone. Every decision is logged with
 * the register version it was made against.
 */
export function inspectRecitationSource(input: RecitationInspectionInput): RecitationSourceVerdict {
  const verdict = judgeRecitationSource(input);
  const source = String(input.contentType ?? "").trim() || "(no content type)";
  console.info(
    "[recitation-approval] register v" + APPROVED_RECITATION_REGISTER_VERSION + ": " +
      (verdict.ok ? "approved" : "refused: " + verdict.reason) + " for " + source,
  );
  return verdict;
}

/** The scheme the app's own bundled recitation uses. The register says whose set those files are. */
const BUNDLED_AUDIO_SCHEME = "bundled-quran:";

/** Every audio URL the row records, from the generation request and from the row's own metadata. */
function audioUrlsOf(input: RecitationInspectionInput): string[] {
  const values: unknown[] = [input.content?.audioUrl, input.metadata?.audioUrl];
  for (const holder of [input.content, input.metadata]) {
    const declared = (holder as Record<string, unknown> | null | undefined)?.recitationAudioUrls;
    if (Array.isArray(declared)) values.push(...declared);
  }
  const urls: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const url = value.trim();
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

/**
 * The chapter a bundled URL names, or null when it names none.
 *
 * `bundled-quran://surah/105` is our own address for our own file, so the number in it is the chapter
 * the film plays rather than an inference about somebody else's recording.
 */
function bundledChapterOf(url: string): number | null {
  const match = /^bundled-quran:\/\/surah\/(\d{1,3})$/.exec(url.trim());
  if (!match) return null;
  const chapter = Number(match[1]);
  return Number.isInteger(chapter) && chapter >= 1 && chapter <= 114 ? chapter : null;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function judgeRecitationSource(input: RecitationInspectionInput): RecitationSourceVerdict {
  if (!isFilmContentType(input.contentType)) return { ok: true };

  const declaration = hasDeclaration(input.content) ? input.content
    : hasDeclaration(input.metadata) ? input.metadata : null;
  const sidecar = declaration ? null : input.sidecar;
  if (sidecar) {
    if (!validSha256(sidecar.sha256)) return { ok: false, reason: "Recitation sidecar has no valid film SHA-256." };
    if (!validSha256(input.filmSha256)) return { ok: false, reason: "Film hash unavailable; recitation sidecar cannot be verified." };
    if (sidecar.sha256.toLowerCase() !== input.filmSha256.toLowerCase()) {
      return { ok: false, reason: "sidecar does not match this film" };
    }
  }
  const declared = declaration?.recitationSourceId ?? sidecar?.source_id;
  const rowAudio = audioUrlsOf(input);
  const bundledOnly = rowAudio.length > 0 && rowAudio.every((url) => url.startsWith(BUNDLED_AUDIO_SCHEME));

  let sourceId = typeof declared === "string" ? declared.trim() : "";
  let declaredChapters: unknown = declaration?.recitationChapters ?? sidecar?.chapters;

  // A row that declares nothing but plays the bundled copy has a known source without a declaration:
  // the register records whose set that copy is, and the URL names the chapter it plays. Holding it
  // would refuse a fact we can prove. Anything else without a declaration stays refused, which is the
  // case the declaration exists for - a CDN URL or an unknown scheme says nothing about the licence.
  if (!sourceId && bundledOnly && APPROVED_BUNDLED_RECITATION_SOURCE_ID) {
    const chapters = rowAudio.map(bundledChapterOf);
    if (chapters.some((chapter) => chapter === null)) {
      return {
        ok: false,
        reason:
          "the row plays the bundled recitation but its audio URL does not name a chapter, " +
          "so the band cannot be checked",
      };
    }
    sourceId = APPROVED_BUNDLED_RECITATION_SOURCE_ID;
    declaredChapters = chapters;
  }

  // Silence the audio can fill is filled, not refused. Before this, a row that cited scripture and
  // declared nothing was refused even when its audio named its own source - which would have stranded
  // the 33 live rows found on 20 December. The declaration is derived here and written by the
  // reconciliation pass, so the data stops depending on the derivation.
  let derivedFrom: string | null = null;
  if (!sourceId) {
    const derivedSource = recitationSourceFromAudioUrls(rowAudio);
    if (derivedSource) {
      sourceId = derivedSource;
      derivedFrom = "the row's audio URL";
      if (!Array.isArray(declaredChapters) || declaredChapters.length === 0) {
        // The URL first: a per-ayah filename or a bundled address names the chapter of the file that
        // will play. The row's own surah field is the fallback, and it is the weaker evidence.
        const urlChapters = chaptersFromAudioUrls(rowAudio);
        const fieldChapters =
          chaptersFromVerseFields(declaration ?? null) ??
          chaptersFromVerseFields(input.content ?? null) ??
          chaptersFromVerseFields(input.metadata ?? null);
        // When the two disagree the row is not under-declared, it is wrong: the file that will play
        // names one chapter and the row names another. Filling the silence from either one would
        // approve a film on a chapter nobody can point at, so neither is used.
        if (
          urlChapters &&
          fieldChapters &&
          (urlChapters.length !== fieldChapters.length ||
            urlChapters.some((chapter, index) => chapter !== fieldChapters[index]))
        ) {
          return {
            ok: false,
            reason:
              "the row's audio names chapter " + urlChapters.join(", ") + " but its own verse field names chapter " +
              fieldChapters.join(", ") + "; one of them is wrong and neither can be trusted",
          };
        }
        const derivedChapters = urlChapters ?? fieldChapters;
        if (derivedChapters) declaredChapters = derivedChapters;
      }
    }
  }

  if (sourceId) {
    if (!APPROVED_RECITATION_SOURCE_IDS.has(sourceId)) {
      return {
        ok: false,
        reason:
          "the film's recitation source '" + sourceId + "' is not in the approved list " +
          "(scripts/clay-series/recitation/approved-sources.json)",
      };
    }
    // The source id is half the question. A film can name an approved source and still recite a
    // chapter that source has excluded, so the chapters it declares are checked against the band
    // the approved entry carries. A film that names a source and no chapters is cannot-tell.
    if (!Array.isArray(declaredChapters) || declaredChapters.length === 0) {
      // Name where each piece was found. The commonest shape is a source id on one object and the
      // chapters on another, which the precedence above refuses on purpose: content can name source
      // A while metadata carries chapters from source B, and merging the two would approve a film on
      // chapters that belong to a different recording.
      const readFrom = derivedFrom ?? (declaration === input.content ? "content"
        : declaration === input.metadata ? "metadata"
        : declaration ? "an object that is neither content nor metadata" : "the sidecar");
      return {
        ok: false,
        reason:
          "the film names an approved source but does not declare which chapters it recites; " +
          "the source id was read from " + readFrom + "; " +
          describeDeclaration("content", input.content) + "; " +
          describeDeclaration("metadata", input.metadata) + "; " +
          (declaration && input.sidecar
            ? "the sidecar was not read because " + readFrom + " already carries a declaration; "
            : "") +
          "the band cannot be checked without chapters on the same object as the source id",
      };
    }
    for (const value of declaredChapters) {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 114) {
        return {
          ok: false,
          reason: "the film declares a chapter that is not a surah number: " + String(value),
        };
      }
      if (!chapterIsUsable(sourceId, value)) {
        return {
          ok: false,
          reason:
            "the film recites chapter " + value + ", which source '" + sourceId +
            "' is not approved for (usable: " +
            (APPROVED_RECITATION_CHAPTERS.get(sourceId) ?? [])
              .map(([from, to]) => (from === to ? String(from) : from + "-" + to))
              .join(", ") + ")",
        };
      }
    }
    // The declaration says which source the film claims. The audio says what it plays. A gate that
    // checks only the claim is checking what we say, not what is in the file, and that is how a film
    // on one reciter's set was credited to another.
    const allowedHosts = APPROVED_RECITATION_AUDIO_HOSTS.get(sourceId) ?? [];
    for (const url of rowAudio) {
      if (url.startsWith(BUNDLED_AUDIO_SCHEME)) {
        if (sourceId !== APPROVED_BUNDLED_RECITATION_SOURCE_ID) {
          return {
            ok: false,
            reason:
              "the film plays the bundled recitation but names source '" + sourceId +
              "', and the bundled copy belongs to '" + APPROVED_BUNDLED_RECITATION_SOURCE_ID + "'",
          };
        }
        continue;
      }
      const host = hostOf(url);
      if (!host) {
        return {
          ok: false,
          reason: "the row's audio URL cannot be read as a URL, so it cannot be tied to '" + sourceId + "'",
        };
      }
      const recorded = allowedHosts.some((allowed) => host === allowed || host.endsWith("." + allowed));
      if (!recorded) {
        return {
          ok: false,
          reason:
            "the row plays audio from " + host + ", which the register does not record for source '" +
            sourceId + "'" + (allowedHosts.length === 0
              ? " (it records no hosts at all, so nothing can be tied to it)"
              : " (recorded: " + allowedHosts.join(", ") + ")"),
        };
      }
    }
    return { ok: true };
  }

  // The decision, not the three-way selector above: a row that says hasRecitation: true and names
  // nothing is refused here with that reason, where the selector would have called it a declaration.
  const declarationVerdict = statesItsRecitation(declaration);
  if (declarationVerdict.states) return { ok: true };

  const lookedFor = typeof input.sidecarUrl === "string" && input.sidecarUrl.trim() ? input.sidecarUrl.trim() : "";
  if (lookedFor && !sidecar) {
    return {
      ok: false,
      reason:
        "no recitation sidecar beside the film (looked for " + lookedFor + ") and the row declares " +
        "nothing, so there is no source to check against the approved list. A film cut before the " +
        "sidecar existed will hit this: the fix is to name its source and the chapters it recites on " +
        "the row, and if the recitation is one no approved source covers, no sidecar will make it " +
        "publishable",
    };
  }

  return {
    ok: false,
    reason:
      declarationVerdict.reason +
      "; a film with recitation needs a source from the approved list",
  };
}
