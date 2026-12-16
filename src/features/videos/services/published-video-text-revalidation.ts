import { supabaseServerAdminRequest } from "../../../lib/supabase/admin-rest";
import {
  CURATED_VIDEO_SOURCES,
  resolveCuratedVideoSource,
} from "../data/curated-content";
import { ADHKAR_EDITORIAL_BRIEFS } from "../data/adhkar-editorial-briefs";
import {
  comparableSourceText,
  comparableSourceTextPreservingMarks,
  resolveComparableSourceText,
} from "./video-source-text-gate";

/**
 * Re-validating what is already published.
 *
 * The render gate only runs at generation time, so it is blind to everything created before it and
 * to anything that changed afterwards. On 2026-12-16 that meant 21 of 22 published adhkar videos
 * carried a card text that was a sentence about the dhikr, or an editorial brief, rather than the
 * dhikr - all of them rendered before the guards landed, and none of them ever looked at again.
 *
 * This pass reports. It never re-renders, withdraws or edits a video: what to do with a published
 * video that no longer matches its source is a decision for the owner, not a scheduled job.
 */

export type PublishedVideoRow = {
  id: string;
  created_at: string;
  status: string;
  content: Record<string, unknown> | null;
  video_url: string | null;
};

export type PublishedTextVerdict =
  | "matches"
  | "diacritics_only"
  | "editorial_brief"
  | "other_wording"
  | "empty"
  | "unknown_source";

export type PublishedTextFinding = {
  id: string;
  createdAt: string;
  sourceId: string;
  verdict: PublishedTextVerdict;
  said: string;
  source: string;
};

export type PublishedTextReport = {
  checked: number;
  counts: Record<PublishedTextVerdict, number>;
  findings: PublishedTextFinding[];
};

/** The card text a row was rendered with, whatever field the writer used. */
export function publishedCardText(content: Record<string, unknown> | null): string {
  const text = content?.textAr ?? content?.text;
  return typeof text === "string" ? text : "";
}

/** The curated source id a row names, if any. */
export function publishedSourceId(content: Record<string, unknown> | null): string {
  const curated = content?.curatedSourceId;
  if (typeof curated === "string" && curated.trim()) return curated.trim();
  const source = content?.sourceId;
  return typeof source === "string" ? source.trim() : "";
}

/**
 * Classify one row against the source it names. Pure, so the same rules can be asserted in a test.
 *
 * `resolveSource` is injected: the production caller resolves through the curated catalogue and its
 * corpus, and a test can hand in the exact source it wants to reason about.
 */
export function classifyPublishedText(
  row: { id: string; createdAt: string; content: Record<string, unknown> | null },
  resolveSource: (sourceId: string) => { text?: string | null; corpus?: unknown } | null,
): PublishedTextFinding {
  const sourceId = publishedSourceId(row.content);
  const said = comparableSourceText(publishedCardText(row.content));
  const entry = sourceId ? resolveSource(sourceId) : null;
  if (!entry) {
    return { id: row.id, createdAt: row.createdAt, sourceId, verdict: "unknown_source", said, source: "" };
  }
  const sourceText = resolveComparableSourceText(entry);
  const source = comparableSourceText(sourceText);
  if (!said) return { id: row.id, createdAt: row.createdAt, sourceId, verdict: "empty", said, source };
  if (said === source) {
    // Both sides are compared without marks, so this says the words match. Whether the row kept its
    // tashkeel is a separate fact, and it is the one the published rows differ by.
    const saidRaw = comparableSourceTextPreservingMarks(publishedCardText(row.content));
    const sourceRaw = comparableSourceTextPreservingMarks(sourceText);
    return {
      id: row.id,
      createdAt: row.createdAt,
      sourceId,
      verdict: saidRaw === sourceRaw ? "matches" : "diacritics_only",
      said,
      source,
    };
  }
  const briefTexts = new Set(ADHKAR_EDITORIAL_BRIEFS.map((brief) => comparableSourceText(brief.text)));
  const verdict: PublishedTextVerdict = briefTexts.has(said) ? "editorial_brief" : "other_wording";
  return { id: row.id, createdAt: row.createdAt, sourceId, verdict, said, source };
}

/**
 * Read the published adhkar videos and report which ones no longer match the source they name.
 * Read-only: it issues GETs and nothing else.
 */
export async function revalidatePublishedAdhkarText(limit = 200): Promise<PublishedTextReport> {
  const rows = await supabaseServerAdminRequest<PublishedVideoRow[]>(
    `/rest/v1/video_generation_requests?category=eq.adhkar&status=eq.completed&video_url=not.is.null&select=id,created_at,status,content,video_url&order=created_at.asc&limit=${limit}`,
  );
  const counts: Record<PublishedTextVerdict, number> = {
    matches: 0,
    diacritics_only: 0,
    editorial_brief: 0,
    other_wording: 0,
    empty: 0,
    unknown_source: 0,
  };
  const findings: PublishedTextFinding[] = [];
  for (const row of rows ?? []) {
    const finding = classifyPublishedText(
      { id: row.id, createdAt: row.created_at, content: row.content },
      (sourceId) => resolveCuratedVideoSource(sourceId),
    );
    counts[finding.verdict] += 1;
    findings.push(finding);
  }
  return { checked: findings.length, counts, findings };
}

/** A one-line summary a scheduled job can log without reading the whole report. */
export function summarisePublishedTextReport(report: PublishedTextReport): string {
  const wrong = report.counts.editorial_brief + report.counts.other_wording + report.counts.empty;
  return (
    `published adhkar videos checked: ${report.checked}; ` +
    `matching the source: ${report.counts.matches + report.counts.diacritics_only}; ` +
    `not matching: ${wrong} (brief ${report.counts.editorial_brief}, other wording ${report.counts.other_wording}, ` +
    `empty ${report.counts.empty}, unknown source ${report.counts.unknown_source}). ` +
    "Report only: nothing is re-rendered, withdrawn or edited."
  );
}
