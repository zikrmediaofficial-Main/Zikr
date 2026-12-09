import { readPublicJson } from "@/lib/server/public-asset";

/**
 * Competitions live as files so the admin flow can publish one with a start
 * and an end date, and nothing shows before the admin publishes it.
 */
export type CompetitionFile = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  prize: string | null;
  rules: string | null;
  imageUrl: string | null;
  starts_at: string | null;
  ends_at: string | null;
  published: boolean;
};

// Generated from content/competitions/**/*.json by
// scripts/build-content-bundles.mjs. The Worker cannot walk the repository at
// request time, so the files are bundled into one asset at build time.
const BUNDLE = "content-bundles/competitions.json";

let cache: CompetitionFile[] | null = null;

export async function readCompetitionFiles(): Promise<CompetitionFile[]> {
  if (cache) return cache;
  try {
    cache = await readPublicJson<CompetitionFile[]>(BUNDLE);
  } catch (error) {
    console.error("[competitions] unreadable bundle:", error);
    cache = [];
  }
  return cache;
}

/**
 * A competition is visible only when the admin has published it AND the clock
 * is inside its window. A missing end date means it runs until unpublished.
 */
export function isCompetitionVisible(competition: CompetitionFile, now: Date = new Date()): boolean {
  if (competition.published !== true) return false;
  const start = competition.starts_at ? new Date(competition.starts_at) : null;
  const end = competition.ends_at ? new Date(competition.ends_at) : null;
  if (start && Number.isNaN(start.getTime())) return false;
  if (end && Number.isNaN(end.getTime())) return false;
  if (start && now.getTime() < start.getTime()) return false;
  if (end && now.getTime() >= end.getTime()) return false;
  return true;
}

export async function getVisibleCompetitionFiles(now: Date = new Date(), limit = 20): Promise<CompetitionFile[]> {
  const rows = await readCompetitionFiles();
  return rows
    .filter((row) => isCompetitionVisible(row, now))
    .sort((a, b) => (b.starts_at ?? "").localeCompare(a.starts_at ?? ""))
    .slice(0, limit);
}

export async function getCompetitionCounts(now: Date = new Date()) {
  const rows = await readCompetitionFiles();
  return {
    total: rows.length,
    draft: rows.filter((row) => row.published !== true).length,
    scheduled: rows.filter((row) => row.published === true && row.starts_at && new Date(row.starts_at) > now).length,
    live: rows.filter((row) => isCompetitionVisible(row, now)).length,
    ended: rows.filter((row) => row.published === true && row.ends_at && new Date(row.ends_at) <= now).length,
  };
}
