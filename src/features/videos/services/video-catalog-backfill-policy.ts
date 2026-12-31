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
import { allowedRenderEnvelopeSeconds, renderEnvelopeSeconds, resolveVideoDurationClass } from "./duration-ceilings";
import { renderLengthClass } from "./legacy-render-envelope";
import { declaredLengthClass } from "./video-auto-approval";

export type CatalogBackfillCandidate = {
  id: string;
  status: string | null;
  video_url: string | null;
  content: Record<string, unknown> | null;
  /**
   * The film's own identity, read from the request row.
   *
   * A catalog row records the request that registered it, never the hash, so a film already in the
   * catalog under a different request is invisible to a check that compares only request ids and
   * media URLs. On 30 December 2026 that was two films: cb68798e and c13857b2 are one Badr film, and
   * 365820a9 and 5081c2ac are one Yunus film. Registering both sides puts one film on the site twice.
   */
  filmHash?: string | null;
  /** The other requests that carry the same film hash. */
  siblingRequestIds?: readonly string[];
  /**
   * Whether a platform has published this film: a queue row that went out carrying a remote id.
   *
   * A queued or scheduled row is not a publication. Only a published row whose platform results
   * carry a remote id means the film is out there and a page for it is owed.
   */
  publishedSomewhere?: boolean;
  /** The request row's own duration column, which the render writes when it measures the film. */
  durationSeconds?: number | null;
  /** The request's category, which is what the duration class is read from. */
  category?: string | null;
  /** The template version, which is the other place a long-form render declares itself. */
  templateVersion?: string | null;
};

/** A catalog row that may already describe this film. */
export type ExistingCatalogRow = {
  id: string;
  /** The request id the row records, when it records one. */
  requestId: string | null;
  /** The media the row serves, when it serves one. */
  videoUrl: string | null;
};

/** The length to record, or the reason it cannot be recorded. */
export type CatalogBackfillDuration =
  | { ok: true; seconds: number; envelopeSeconds: number | null; note: string | null }
  | { ok: false; reason: string };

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
  // The same film under a different request. Checked before the "more than one row" refusal so the
  // reason names the hash rather than sending a person to compare rows by hand.
  const filmHash = String(candidate.filmHash ?? "").trim();
  const siblings = new Set((candidate.siblingRequestIds ?? []).map((id) => String(id ?? "").trim()).filter(Boolean));
  if (filmHash && siblings.size > 0) {
    const byHash = existing.find((row) => row.requestId !== null && siblings.has(row.requestId));
    if (byHash) {
      return {
        action: "skip",
        reason: `the film hash ${filmHash} is already registered as catalog row ${byHash.id} under request ${byHash.requestId}, so this is the same film, not a gap`,
      };
    }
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

/**
 * The length to record for this film.
 *
 * The measured length is on the request row when the render wrote it there, and in content.durationSeconds
 * when it did not - four of the five films of 30 December carry it only in the content. A default of 0 is
 * not a length, and a length taken from another family is worse than a refusal.
 *
 * The clip envelopes (60, 90, 120, 135, 300, 360) are ceilings for auto-generated clips of fixed length.
 * An episode runs for as long as it runs, and public.videos.duration has no ceiling at all - nullable
 * integer, no CHECK, 96 rows over 60 seconds up to 3600. So a long-form film is recorded at its measured
 * length with no envelope test, and the envelope is only applied to the family it belongs to.
 */
export function catalogBackfillDuration(candidate: CatalogBackfillCandidate): CatalogBackfillDuration {
  const content = candidate.content ?? {};
  const positive = (value: unknown): number | null => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.max(1, Math.round(number)) : null;
  };
  const seconds = positive(candidate.durationSeconds) ?? positive(content["durationSeconds"]);
  if (seconds === null) {
    return {
      ok: false,
      reason: "the request carries no measured duration in its duration column or in content.durationSeconds, so the catalog row would have no length to record",
    };
  }
  // The class, and what to do when the row does not state one.
  //
  // renderLengthClass answers "long" when the row declares it, "short" when it declares that, and
  // "unknown" when it declares nothing. On 30 December four films were "unknown" for reasons nobody could
  // see from the row - a backfill had set the flag on two of them and not the other two - so the catalog
  // reads the row's own measured length instead of the missing flag: declaredLengthClass's rule, which is
  // the same 30-second envelope the placement path and the studio route apply, on a number rather than an
  // estimate. A 256-second film is long; a 12-second film is short and is measured against its clip
  // envelope as before. A row that states its class is not affected at all.
  const declared = renderLengthClass({ template_version: candidate.templateVersion ?? null, content });
  const derived = declared === "unknown"
    ? declaredLengthClass(seconds, candidate.category ?? undefined)
    : null;
  const longForm = declared === "long" || derived === "long";
  if (longForm) {
    return {
      ok: true,
      seconds,
      envelopeSeconds: null,
      note: derived === "long"
        ? `no stated length class: measured ${seconds}s is long-form by declaredLengthClass's own 30-second envelope, so it is recorded with no clip envelope`
        : `long-form film: recorded at its measured ${seconds}s, with no clip envelope`,
    };
  }
  const envelope = renderEnvelopeSeconds(
    resolveVideoDurationClass({
      category: candidate.category ?? null,
      content,
      verifiedHadyEditorial: content["workflow"] === "hady-program",
    }),
  );
  const accepted = allowedRenderEnvelopeSeconds();
  if (!accepted.includes(envelope)) {
    return {
      ok: false,
      reason: `this film's class declares an envelope of ${envelope}s, which is not one the catalog accepts (${accepted.join(", ")}); refusing rather than recording it at a ceiling from a different family`,
    };
  }
  if (seconds > envelope) {
    return { ok: false, reason: `the film measures ${seconds}s and its clip envelope is ${envelope}s, so it cannot be recorded in that family` };
  }
  return { ok: true, seconds, envelopeSeconds: envelope, note: null };
}

/** Whether the row this pass would write should be public on the site afterwards. */
export function catalogBackfillPublishes(candidate: CatalogBackfillCandidate): boolean {
  const content = candidate.content ?? {};
  // A Layl episode waits for a human, as the render path leaves it.
  if (content.workflow === "layl-program") return false;
  // A film no platform has published has no page owed to it yet. Queuing one would put a live site
  // page in front of a film the channel has not released - a worse defect than the missing page this
  // pass repairs, and one nobody would see until a viewer opened it.
  return candidate.publishedSomewhere === true;
}
