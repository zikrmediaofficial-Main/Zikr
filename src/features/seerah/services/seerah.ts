import { SEERAH_ERAS, SEERAH_SOURCE, SEERAH_STAGES, type SeerahEra, type SeerahStage } from "../data";

/** The stages in order, which is the order the book follows. */
export function getSeerahStages(): SeerahStage[] {
  return [...SEERAH_STAGES].sort((a, b) => a.order - b.order);
}

export function getSeerahStage(slug: string): SeerahStage | null {
  return SEERAH_STAGES.find((stage) => stage.slug === slug) ?? null;
}

export function getSeerahStagesByEra(era: SeerahEra): SeerahStage[] {
  return getSeerahStages().filter((stage) => stage.era === era);
}

/** The stage before and after this one, so a reader can keep walking the timeline. */
export function getSeerahNeighbours(slug: string): { previous: SeerahStage | null; next: SeerahStage | null } {
  const stages = getSeerahStages();
  const index = stages.findIndex((stage) => stage.slug === slug);
  if (index === -1) return { previous: null, next: null };
  return { previous: stages[index - 1] ?? null, next: stages[index + 1] ?? null };
}

export function getSeerahEraTitle(era: SeerahEra): string {
  return SEERAH_ERAS.find((row) => row.id === era)?.title ?? "";
}

export { SEERAH_ERAS, SEERAH_SOURCE };
export type { SeerahEra, SeerahStage };
