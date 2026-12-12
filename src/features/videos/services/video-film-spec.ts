/**
 * One film, as a record you can read.
 *
 * A hundred films waiting in inventory are only useful if they can be chosen
 * rather than watched one by one. This is the shape that makes that possible:
 * everything a reviewer needs to accept or reject a film before it renders —
 * what it says, who reads it, how it looks, how long it is, and where its word
 * timings came from.
 *
 * It is derived, never stored twice: the request already carries these fields in
 * its `content` object, and the spec is the one place they are read back in a
 * fixed order with fixed defaults, so a review screen cannot disagree with the
 * renderer about what a film is.
 */

export type FilmTimingSource = "alignment" | "proportional" | "none";

export type FilmSpecWord = {
  text: string;
  startMs: number;
  endMs: number;
};

export type VideoFilmSpec = {
  requestId: string;
  sourceId: string;
  category: string;
  audience: "general" | "kids";
  title: string;
  /** Who says it: a reciter name for Quran, a voice profile for everything else. */
  voice: string;
  /** Template asset key or pinned template version, whichever the request carries. */
  template: string;
  palette: string;
  durationSeconds: number;
  /** The exact text the film will say. Never rewritten here. */
  text: string;
  wordCount: number;
  timingSource: FilmTimingSource;
  words: FilmSpecWord[];
};

type SpecRequest = {
  id?: unknown;
  category?: unknown;
  title?: unknown;
  content?: Record<string, unknown> | null;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function countWords(value: string): number {
  return value.split(/\s+/).filter(Boolean).length;
}

function readWords(value: unknown): FilmSpecWord[] {
  if (!Array.isArray(value)) return [];
  const words: FilmSpecWord[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const label = text(row.text);
    const startMs = Number(row.startMs);
    const endMs = Number(row.endMs);
    if (!label || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) continue;
    words.push({ text: label, startMs, endMs });
  }
  return words;
}

/**
 * Monotonic means every word starts no earlier than the one before it ends. A
 * film whose timings overlap cannot be captioned correctly, so the spec says so
 * rather than letting the renderer discover it.
 */
export function timingsAreMonotonic(words: readonly FilmSpecWord[]): boolean {
  for (let index = 1; index < words.length; index += 1) {
    if (words[index].startMs < words[index - 1].endMs) return false;
  }
  return true;
}

export function buildVideoFilmSpec(request: SpecRequest): VideoFilmSpec {
  const content = request.content ?? {};
  const audience = content.audience === "kids" ? "kids" : "general";
  const body = text(content.textAr) || text(content.narration) || text(content.text);
  const words = readWords(content.wordTimings);
  const declared = text(content.timingSource);
  const timingSource: FilmTimingSource = words.length
    ? declared === "alignment" ? "alignment" : "proportional"
    : "none";
  const durationSeconds = Number(content.durationSeconds ?? content.duration);

  return {
    requestId: text(request.id),
    sourceId: text(content.sourceId) || text(content.curatedSourceId),
    category: text(request.category),
    audience,
    title: text(request.title) || text(content.title),
    voice: text(content.reciterNameAr) || text(content.reciterNameEn) || text(content.voiceProfile),
    template: text(content.templateAssetKey) || text(content.templateVersionId),
    palette: text(content.palette),
    durationSeconds: Number.isFinite(durationSeconds) && durationSeconds > 0 ? Math.round(durationSeconds) : 0,
    text: body,
    wordCount: countWords(body),
    timingSource,
    words,
  };
}

/**
 * The one line a reviewer reads in a list. Arabic labels, because the review
 * screen is the owner's, and the numbers before the prose so a column of these
 * scans vertically.
 */
export function filmSpecReviewLine(spec: VideoFilmSpec): string {
  const parts = [
    spec.sourceId || "بلا مصدر",
    spec.category || "بلا نوع",
    spec.voice || "بلا صوت",
    spec.template || "بلا قالب",
    spec.palette || "بلا لوحة",
    `${spec.durationSeconds || "?"}ث`,
    `${spec.wordCount} كلمة`,
    spec.timingSource === "alignment" ? "توقيت محاذاة" : spec.timingSource === "proportional" ? "توقيت نسبي" : "بلا توقيت",
  ];
  return parts.join(" · ");
}
