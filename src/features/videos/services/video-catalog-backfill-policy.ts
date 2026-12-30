/**
 * Which completed films may be registered in the public catalog, and why the others may not.
 *
 * On 30 December 2026 twenty-four completed requests had no `videos` row. The catalog row is written
 * by the render path, and the social queue does not require it, so a film can be published to YouTube
 * and Facebook while the site that owns it has no page, no slug and no listing. The first studio
 * episode was one of the twenty-four and was due to publish on Saturday.
 *
 * The decision lives here rather than in the script so it can be tested without a database, and so a
 * refusal is one string a report can print verbatim. Registering everything to make the count zero
 * would be the wrong repair: a QA-only render is deliberately not in the catalog, and a Layl episode
 * is registered but held unpublished for a person to approve.
 */
export type CatalogBackfillCandidate = {
  id: string;
  status: string | null;
  video_url: string | null;
  content: Record<string, unknown> | null;
};

/** A catalog row that may already describe this film. */
export type ExistingCatalogRow = {
  id: string;
  /** The request id the row records, when it records one. */
  requestId: string | null;
  /** The media the row serves, when it serves one. */
  videoUrl: string | null;
};

export type CatalogBackfillDecision =
  | { action: "register"; note: string | null }
  | { action: "skip"; reason: string };

/**
 * Whether this film needs a catalog row, and what kind.
 *
 * A row that already exists under another request id but serves the same media is the same film, not
 * a gap: registering it again would mint a second page for one film. That is the check that makes the
 * pass safe to run over a whole backlog rather than only over ids a person has read.
 */
export function catalogBackfillDecision(
  candidate: CatalogBackfillCandidate,
  existing: readonly ExistingCatalogRow[],
): CatalogBackfillDecision {
  if (!candidate.id) return { action: "skip", reason: "the request has no id" };
  if (candidate.status !== "completed") {
    return { action: "skip", reason: `the request is ${candidate.status ?? "without a status"}, and only a completed request has a film to register` };
  }
  const videoUrl = (candidate.video_url ?? "").trim();
  if (!videoUrl) return { action: "skip", reason: "the request has no video_url, so there is no film to register" };

  const content = candidate.content ?? {};
  if (content.qaOnly === true) {
    return { action: "skip", reason: "a QA-only render: it exists to be read, and the render path deliberately writes no catalog row for it" };
  }

  const byRequestId = existing.find((row) => row.requestId === candidate.id);
  if (byRequestId) return { action: "skip", reason: `already registered as catalog row ${byRequestId.id}` };
  const byMedia = existing.find((row) => row.videoUrl && row.videoUrl.trim() === videoUrl);
  if (byMedia) {
    return {
      action: "skip",
      reason: `the same media is already served by catalog row ${byMedia.id}${byMedia.requestId ? ` (request ${byMedia.requestId})` : ""}, so this is a re-render of a registered film, not a gap`,
    };
  }
  if (existing.length > 0) {
    return { action: "skip", reason: `the request maps to ${existing.length} catalog rows already; a person has to say which one is the film` };
  }

  // A Layl episode is registered and left unpublished, which is the render path's own rule: the
  // series waits for a human approval, and a backfill must not be the thing that publishes it.
  if (content.workflow === "layl-program") {
    return { action: "register", note: "registered unpublished: a Layl episode waits for human approval, exactly as the render path leaves it" };
  }
  return { action: "register", note: null };
}

/** Whether the row this pass would write should be public on the site afterwards. */
export function catalogBackfillPublishes(candidate: CatalogBackfillCandidate): boolean {
  const content = candidate.content ?? {};
  return content.workflow !== "layl-program";
}
