/**
 * The plates library, as a value: what the store holds, and which films drew each plate.
 *
 * The store already knows every plate and every sequence. The films now record which sequence they drew
 * (see background-attribution.ts), so the two can be joined. This module is the join and nothing else -
 * no database, no page, no rendering - so a test can hold the counts to the same rows the page shows.
 *
 * The one rule it keeps: a film that carries no attribution is unknown, not unused. Films rendered before
 * the field existed have a background and no record of it, and counting them as "this plate was never
 * used" would make the library's most useful column a lie for every film older than the field.
 */
import type { BackgroundPlate, BackgroundSequence } from "./background-store";
import type { BackgroundUsageIndex } from "./background-attribution";

export type PlateLibraryRow = {
  id: string;
  family: string | null;
  topic: string;
  path: string;
  licence: string;
  motionScore: number;
  cloudinary: string | null;
  /** Films that drew this plate, newest first. Empty with `usageKnown` false means unknown, not unused. */
  filmIds: string[];
  lastUsedAt: string | null;
};

export type SequenceLibraryRow = {
  id: string;
  topic: string;
  family: string | null;
  plateIds: string[];
  filmIds: string[];
  lastUsedAt: string | null;
  /** False when no plate in the sequence is missing from the store: the sequence can be drawn today. */
  complete: boolean;
};

export type FamilySummaryRow = {
  family: string;
  plates: number;
  sequences: number;
  films: number;
};

export type PlateLibrary = {
  plates: PlateLibraryRow[];
  sequences: SequenceLibraryRow[];
  families: FamilySummaryRow[];
  totals: {
    plates: number;
    sequences: number;
    filmsWithAttribution: number;
    filmsWithoutAttribution: number;
  };
};

export function buildPlateLibrary(input: {
  plates: readonly BackgroundPlate[];
  sequences: readonly BackgroundSequence[];
  usage: BackgroundUsageIndex;
}): PlateLibrary {
  const plateById = new Map(input.plates.map((plate) => [plate.id, plate]));
  const plates: PlateLibraryRow[] = input.plates.map((plate) => {
    const use = input.usage.byPlate.get(plate.id);
    return {
      id: plate.id,
      family: plate.family ?? null,
      topic: plate.topic,
      path: plate.path,
      licence: plate.licence,
      motionScore: plate.motionScore,
      cloudinary: plate.cloudinary,
      filmIds: use ? [...use.filmIds] : [],
      lastUsedAt: use?.lastUsedAt ?? null,
    };
  });
  const sequences: SequenceLibraryRow[] = input.sequences.map((sequence) => {
    const use = input.usage.bySequence.get(sequence.id);
    return {
      id: sequence.id,
      topic: sequence.topic,
      family: sequence.family ?? plateById.get(sequence.plateIds[0] ?? "")?.family ?? null,
      plateIds: [...sequence.plateIds],
      filmIds: use ? [...use.filmIds] : [],
      lastUsedAt: use?.lastUsedAt ?? null,
      complete: sequence.plateIds.every((id) => plateById.has(id)),
    };
  });
  const familyNames = new Set<string>();
  for (const plate of input.plates) if (plate.family) familyNames.add(plate.family);
  for (const sequence of input.sequences) if (sequence.family) familyNames.add(sequence.family);
  const families: FamilySummaryRow[] = [...familyNames].sort().map((family) => {
    const familyPlates = plates.filter((plate) => plate.family === family);
    const familySequences = sequences.filter((sequence) => sequence.family === family);
    const films = new Set<string>();
    for (const plate of familyPlates) for (const filmId of plate.filmIds) films.add(filmId);
    for (const sequence of familySequences) for (const filmId of sequence.filmIds) films.add(filmId);
    return { family, plates: familyPlates.length, sequences: familySequences.length, films: films.size };
  });
  const filmsWithAttribution = new Set<string>();
  for (const use of input.usage.bySequence.values()) for (const filmId of use.filmIds) filmsWithAttribution.add(filmId);
  return {
    plates,
    sequences,
    families,
    totals: {
      plates: plates.length,
      sequences: sequences.length,
      filmsWithAttribution: filmsWithAttribution.size,
      filmsWithoutAttribution: input.usage.unattributedFilmIds.length,
    },
  };
}

/** The newest date a library row knows about, or null. Kept here so the page does not format dates itself. */
export function lastUsed(library: PlateLibrary): string | null {
  const dates = [
    ...library.plates.map((plate) => plate.lastUsedAt),
    ...library.sequences.map((sequence) => sequence.lastUsedAt),
  ].filter((value): value is string => Boolean(value));
  if (!dates.length) return null;
  return dates.sort().at(-1) ?? null;
}
