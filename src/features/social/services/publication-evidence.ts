/**
 * What the record says about a film's publication, read from rows rather than through a join.
 *
 * This exists because a join can be empty for the wrong reason. A film's publication evidence was read
 * through `videos.metadata->>videoGenerationRequestId`, which is a link that may simply be absent - and
 * an empty answer from a broken join is not evidence that the film never went out. So the reader takes
 * the catalog row by its own id and the social queue rows by content_id, and says which of those things
 * it actually found.
 */

export type CatalogPublicationRow = {
  id: string;
  published: boolean | null;
  youtube_id: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  metadata: Record<string, unknown> | null;
};

export type SocialPublicationRow = {
  id: string;
  status: string | null;
  target_platforms: string[] | null;
  published_at: string | null;
  video_url: string | null;
};

/**
 * The sentence a reader needs, from the rows rather than from the shape of a join.
 *
 * `linkedByMetadata` is the thing that makes "none recorded" trustworthy: if the catalog row does not
 * carry the request link, a read through that link would have been empty for a reason that has nothing
 * to do with the film.
 */
export function describePublicationEvidence(input: {
  catalog: CatalogPublicationRow | null;
  social: ReadonlyArray<SocialPublicationRow>;
}): string {
  if (!input.catalog) return "no catalog row exists for that id";
  const linked = typeof input.catalog.metadata?.videoGenerationRequestId === "string"
    ? String(input.catalog.metadata.videoGenerationRequestId)
    : null;
  const published = input.catalog.published === true;
  const youtube = input.catalog.youtube_id ? `youtube_id ${input.catalog.youtube_id}` : "no youtube_id";
  const rows = input.social.filter((row) => row.status === "published" && row.published_at);
  const evidence = rows
    .map((row) => `${(row.target_platforms ?? []).join("+") || "(no platforms)"} at ${row.published_at}`)
    .join("; ");
  return [
    `catalog published=${published}`,
    youtube,
    linked ? `linked to request ${linked}` : "no metadata link to a request",
    evidence ? `publication: ${evidence}` : "publication: none recorded",
  ].join(" · ");
}

