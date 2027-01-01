/**
 * Which plate and which family a film actually drew, and why.
 *
 * The factory chose a background for every film and then said so only in a log line: the sequence id,
 * the family and the list of families it passed over all went to stdout and nowhere else. So the plates
 * library could list what exists and could not answer "where has this one been used", which is the
 * difference between a studio and a folder. This module is the join: the renderer records the choice on
 * the film, and the library reads it back.
 *
 * Two rules it keeps. A film that drew no sequence records nothing - a flat plate or a generated picture
 * is not a sequence, and an attribution naming one would be a fact about a film that never happened. And
 * a film rendered before this existed reads as unknown, never as unused: `parseBackgroundAttribution`
 * returns null, and the library says so rather than counting it as a plate nobody used.
 */
import type { BackgroundSequence } from "./background-store";

export type BackgroundAttribution = {
  /** The sequence the render drew. */
  sequenceId: string;
  /** The family it belongs to, as the chooser resolved it. */
  family: string | null;
  /** Every plate in the sequence, in the order the film crossfaded them. */
  plateIds: string[];
  /** Every family the chooser passed over, with the reason it gave. This is the "why". */
  considered: Array<{ family: string; reason: string }>;
  /**
   * Present when a person chose this background rather than the chooser. The film then says so, and the
   * chooser's own reasons are not offered as the reason for a choice it did not make.
   */
  override?: { kind: "sequence" | "family"; requested: string; recordedAt: string; recordedBy: string | null };
  /** A person's choice that could not be honoured, and why: the film then says the chooser picked instead. */
  overrideRejected?: string;
  recordedAt: string;
};

/** What the renderer hands over. A film with no sequence has no attribution. */
export function backgroundAttribution(input: {
  sequence: BackgroundSequence | null | undefined;
  family?: string | null;
  considered?: ReadonlyArray<{ family: string; reason: string }>;
  override?: { kind: "sequence" | "family"; requested: string; recordedAt: string; recordedBy: string | null } | null;
  overrideRejected?: string | null;
  recordedAt?: string;
}): BackgroundAttribution | null {
  const sequence = input.sequence ?? null;
  if (!sequence || !sequence.id) return null;
  return {
    sequenceId: sequence.id,
    family: input.family ?? sequence.family ?? null,
    plateIds: [...sequence.plateIds],
    considered: (input.considered ?? []).map((entry) => ({ family: String(entry.family), reason: String(entry.reason) })),
    ...(input.override ? { override: input.override } : {}),
    ...(input.overrideRejected ? { overrideRejected: input.overrideRejected } : {}),
    recordedAt: input.recordedAt ?? new Date().toISOString(),
  };
}

/**
 * The attribution stored on a film, or null when the film does not carry one.
 *
 * Null means unknown. It does not mean "no background": every film before this field existed has a
 * background and no record of it, and a reader that treated that as "unused" would report the whole
 * library as untouched.
 */
export function parseBackgroundAttribution(value: unknown): BackgroundAttribution | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const sequenceId = typeof record.sequenceId === "string" ? record.sequenceId.trim() : "";
  if (!sequenceId) return null;
  const plateIds = Array.isArray(record.plateIds)
    ? record.plateIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  const considered = Array.isArray(record.considered)
    ? record.considered
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
        .map((entry) => ({ family: String(entry.family ?? ""), reason: String(entry.reason ?? "") }))
        .filter((entry) => entry.family.length > 0)
    : [];
  const override =
    record.override && typeof record.override === "object" && !Array.isArray(record.override)
      ? (() => {
          const entry = record.override as Record<string, unknown>;
          const kind: "sequence" | "family" | null =
            entry.kind === "sequence" || entry.kind === "family" ? entry.kind : null;
          const requested = typeof entry.requested === "string" ? entry.requested : "";
          if (!kind || !requested) return undefined;
          return {
            kind,
            requested,
            recordedAt: typeof entry.recordedAt === "string" ? entry.recordedAt : "",
            recordedBy: typeof entry.recordedBy === "string" ? entry.recordedBy : null,
          };
        })()
      : undefined;
  return {
    sequenceId,
    family: typeof record.family === "string" && record.family.trim() ? record.family.trim() : null,
    plateIds,
    considered,
    ...(override ? { override } : {}),
    ...(typeof record.overrideRejected === "string" && record.overrideRejected
      ? { overrideRejected: record.overrideRejected }
      : {}),
    recordedAt: typeof record.recordedAt === "string" ? record.recordedAt : "",
  };
}

/** One plate's or sequence's use: which films, and the newest of them. */
export type BackgroundUse = { filmIds: string[]; lastUsedAt: string | null };

export type BackgroundUsageIndex = {
  bySequence: Map<string, BackgroundUse>;
  byPlate: Map<string, BackgroundUse>;
  /** Films whose row carries no attribution, so the library can say how much of its history is dark. */
  unattributedFilmIds: string[];
};

/**
 * Where each sequence and each plate has been used, from the films that carry an attribution.
 *
 * A film appears once per key however many times its row is read, and a plate that two sequences share
 * collects both films: the question the library answers is "which films drew this plate", not "which
 * sequence was named".
 */
export function backgroundUsageIndex(
  rows: ReadonlyArray<{ id?: string | null; content?: unknown }>,
): BackgroundUsageIndex {
  const bySequence = new Map<string, BackgroundUse>();
  const byPlate = new Map<string, BackgroundUse>();
  const unattributedFilmIds: string[] = [];
  const add = (map: Map<string, BackgroundUse>, key: string, filmId: string, at: string | null) => {
    const entry = map.get(key) ?? { filmIds: [], lastUsedAt: null };
    if (!entry.filmIds.includes(filmId)) entry.filmIds.push(filmId);
    if (at && (!entry.lastUsedAt || at > entry.lastUsedAt)) entry.lastUsedAt = at;
    map.set(key, entry);
  };
  for (const row of rows) {
    const filmId = typeof row?.id === "string" ? row.id : "";
    if (!filmId) continue;
    const content = (row.content ?? {}) as Record<string, unknown>;
    const render = (content.render ?? {}) as Record<string, unknown>;
    const attribution = parseBackgroundAttribution(render.background ?? content.background);
    if (!attribution) {
      unattributedFilmIds.push(filmId);
      continue;
    }
    add(bySequence, attribution.sequenceId, filmId, attribution.recordedAt || null);
    for (const plateId of attribution.plateIds) add(byPlate, plateId, filmId, attribution.recordedAt || null);
  }
  return { bySequence, byPlate, unattributedFilmIds };
}
