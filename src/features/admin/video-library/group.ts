/**
 * Which programme an episode belongs to, and how the shelf groups them.
 *
 * Every request already carries its programme inside `content.workflow`, and nothing has ever read
 * it: the queue filters by status, so ليل and هادي and the children's series arrive as one flat list.
 * This is the whole of the grouping rule, kept free of server imports so it can be tested without a
 * database.
 */

import { readMasterMeasurement, type MasterMeasurement } from "./master-state";

export const PROGRAMMES = [
  { key: "layl-program", labelAr: "ليل", descriptionAr: "برنامج ليل وحلقاته.", route: "/admin/video/requests" },
  { key: "hady-program", labelAr: "هادي", descriptionAr: "برنامج هادي وحلقاته.", route: "/admin/video/requests" },
  { key: "prophet-story", labelAr: "قصص الأنبياء", descriptionAr: "سلسلة قصص الأنبياء.", route: "/admin/video/requests" },
  { key: "kids-series", labelAr: "قصص الأطفال", descriptionAr: "سلاسل قصص الأطفال بحلقاتها.", route: "/admin/video/requests" },
  { key: "promo-campaign", labelAr: "الحملات", descriptionAr: "طلبات الحملات الترويجية.", route: "/admin/video/requests" },
] as const;

export type ProgrammeKey = (typeof PROGRAMMES)[number]["key"];

export type EpisodeRow = {
  id: string;
  /** Whether the film behind this row still exists, and when that was measured. */
  master: MasterMeasurement;
  title: string;
  status: string;
  created_at: string;
  seriesTitle?: string | null;
  episodeNumber?: number | null;
  seasonNumber?: number | null;
  /** The kids factory's own sequence number; the only stable key for "the next one" there. */
  factorySequence?: number | null;
};

export type EpisodeRequest = {
  id: string;
  title: string;
  status: string;
  created_at: string;
  content: unknown;
};

/** The programme named on the row, or null when the row is not a programme episode. */
export function programmeOf(content: unknown): ProgrammeKey | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const workflow = (content as Record<string, unknown>).workflow;
  if (typeof workflow !== "string") return null;
  const match = PROGRAMMES.find((programme) => programme.key === workflow);
  return match ? match.key : null;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  // The shelf reads these out of a JSON column, so they arrive as text; an integer string is the
  // same number and treating it as absent made a shelf read "0 episodes" beside eight of them.
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

export function toEpisode(request: EpisodeRequest): EpisodeRow | null {
  const programme = programmeOf(request.content);
  if (!programme) return null;
  const content = request.content as Record<string, unknown>;
  return {
    id: request.id,
    title: request.title,
    status: request.status,
    created_at: request.created_at,
    master: readMasterMeasurement(content),
    seriesTitle: readString(content.seriesTitle),
    // هادي numbers its episodes as `week`, not `episodeNumber`; without the fallback its shelf would
    // read "0 episodes" beside eight written scripts.
    episodeNumber: readNumber(content.episodeNumber) ?? readNumber(content.week),
    seasonNumber: readNumber(content.seasonNumber),
    factorySequence: readNumber(content.factorySequence),
  };
}

/**
 * Rows per programme, newest first, plus the total that did not belong to any programme so the
 * shelf can say what it left out rather than implying it holds everything.
 */
export function groupByProgramme(requests: readonly EpisodeRequest[]): {
  byProgramme: Record<ProgrammeKey, EpisodeRow[]>;
  ungrouped: number;
} {
  const byProgramme = Object.fromEntries(
    PROGRAMMES.map((programme) => [programme.key, [] as EpisodeRow[]]),
  ) as Record<ProgrammeKey, EpisodeRow[]>;
  let ungrouped = 0;
  for (const request of requests) {
    const episode = toEpisode(request);
    const programme = programmeOf(request.content);
    if (!episode || !programme) {
      ungrouped += 1;
      continue;
    }
    byProgramme[programme].push(episode);
  }
  for (const key of Object.keys(byProgramme) as ProgrammeKey[]) {
    byProgramme[key].sort((left, right) => right.created_at.localeCompare(left.created_at));
  }
  return { byProgramme, ungrouped };
}
