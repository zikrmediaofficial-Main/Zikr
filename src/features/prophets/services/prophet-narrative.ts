/**
 * The narrative block on a prophet page.
 *
 * The prophet rows carry `metadata.narrative` - the contested readings, the weak reports, the
 * Isra'iliyyat and what the source does not record - and the page rendered only
 * `metadata.references`, so the most careful part of the corpus was invisible while the entries
 * that have it looked thinner than they are.
 *
 * The contract is snake_case: `weak_reports`, `not_recorded`, `israiliyyat`, `quranic`. That is
 * what the stories lane writes. camelCase (`weakReports`, `notRecorded`) is legacy: the battles
 * field drifted into it once, so it is accepted here as a courtesy to rows written before the
 * standard settled. If nothing has needed the camelCase path once the corpus is full, it can go.
 */

export type NarrativeContested = {
  claim: string;
  positions: string;
  resolution?: string;
};

export type NarrativeReport = {
  report: string;
  grading?: string;
  source?: string;
};

export type NarrativeSource = {
  work: string;
  author?: string;
  edition?: string;
  locator?: string;
  url?: string;
};

export type ProphetNarrative = {
  covers?: string;
  contested: NarrativeContested[];
  weakReports: NarrativeReport[];
  israiliyyat: NarrativeReport[];
  notRecorded: string[];
  sources: NarrativeSource[];
};

function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/** True when the block would render something, so an empty narrative is not an empty heading. */
export function hasProphetNarrative(narrative: ProphetNarrative | null): narrative is ProphetNarrative {
  if (!narrative) return false;
  return Boolean(
    (narrative.covers && narrative.covers.trim()) ||
      narrative.contested.length ||
      narrative.weakReports.length ||
      narrative.israiliyyat.length ||
      narrative.notRecorded.length ||
      narrative.sources.length,
  );
}

export function readProphetNarrative(
  metadata: Record<string, unknown> | null | undefined,
): ProphetNarrative | null {
  const raw = metadata?.narrative;
  if (!raw || typeof raw !== "object") return null;
  const n = raw as Record<string, unknown>;
  return {
    covers: typeof n.covers === "string" && n.covers.trim() ? n.covers : undefined,
    contested: asList<NarrativeContested>(n.contested),
    weakReports: asList<NarrativeReport>(n.weakReports ?? n.weak_reports),
    israiliyyat: asList<NarrativeReport>(n.israiliyyat ?? n.isrāʾīliyyāt),
    notRecorded: asList<string>(n.notRecorded ?? n.not_recorded),
    sources: asList<NarrativeSource>(n.sources),
  };
}
