/**
 * A film that has already published on a platform is not published again by a second queue row.
 *
 * Four paths in this repository put a queue row back into `queued` - the YouTube auth-block release,
 * the Facebook media recovery, the quota-cap leg minted by youtube-quota-budget.ts, and the
 * enqueue-approved-video sweep - and not one of them asks whether the film is already out. Every one
 * of them is a per-row decision, so the same film can publish three times and none of them notices.
 * That is what happened to Layl 4: TL7lvKgVC1E on 27 December, nRqp77Nsnio on 28 December and
 * 2vVsbDI1oG8 on 29 December, one film, three rows, three copies.
 *
 * The duplicate guard that exists (film-duplicate-guard.ts) runs at request creation and compares
 * content_hash, which includes templateVersion and the automation key - so a second request for the
 * same film made under a different key passes it. This one runs at CLAIM time, in the publisher,
 * before the row becomes `processing`, and it keys on the film's own hash.
 *
 * TWO THINGS IT HAS TO GET RIGHT, both learned from the paths above:
 *
 *   1. It keys on the film hash, not on content_id. A published twin under a different content_id is
 *      invisible to every requeue path, and content_id is exactly the field that differs between two
 *      rows for one film.
 *   2. A leg row minted by the quota cap carries metadata.youtubeLegOf pointing at the row it was
 *      split from. That leg IS the same film whatever its hash says, so the parent's content_id joins
 *      the set.
 *
 * What it does NOT do: it does not refuse a row that targets a platform the published twin never
 * reached. A film published to YouTube and queued for Facebook Reels is the normal shape of a
 * second leg, and refusing it would stop the pipeline rather than protect the channel.
 */
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/** The statuses that mean the film is already out, or on its way out, on some platform. */
const LIVE_QUEUE_STATUSES = ["published", "processing", "partial"] as const;

export type ClaimableRow = {
  id: string;
  status: string;
  content_id: string | null;
  content_type: string | null;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
};

export type LiveTwin = {
  id: string;
  status: string | null;
  content_id: string | null;
  target_platforms: string[] | null;
  published_at?: string | null;
};

/**
 * Whether the two platform sets overlap.
 *
 * A row with no recorded platforms is treated as overlapping everything: it will be published
 * wherever the publisher can, and a guard that reads an empty list as "nothing to collide with"
 * fails open on exactly the rows nobody described.
 */
export function platformsOverlap(left: string[] | null | undefined, right: string[] | null | undefined): boolean {
  const a = (left ?? []).map((value) => value.trim()).filter(Boolean);
  const b = (right ?? []).map((value) => value.trim()).filter(Boolean);
  if (a.length === 0 || b.length === 0) return true;
  return a.some((platform) => b.includes(platform));
}

/**
 * The decision, as a value: the twin that blocks this row, or null.
 *
 * Exported so the rule is tested without a queue. The IO below is the only part that needs one.
 */
export function findBlockingTwin(input: {
  row: Pick<ClaimableRow, "id" | "target_platforms">;
  twins: readonly LiveTwin[];
}): LiveTwin | null {
  for (const twin of input.twins) {
    if (twin.id === input.row.id) continue;
    if (!twin.status || !(LIVE_QUEUE_STATUSES as readonly string[]).includes(twin.status)) continue;
    if (!platformsOverlap(input.row.target_platforms, twin.target_platforms)) continue;
    return twin;
  }
  return null;
}

export function duplicateAtClaimMessage(input: {
  row: Pick<ClaimableRow, "target_platforms">;
  twin: LiveTwin;
  filmHash: string | null;
}): string {
  const platforms = (input.twin.target_platforms ?? []).join(", ") || "no platform recorded";
  const targets = (input.row.target_platforms ?? []).join(", ") || "no platform recorded";
  return (
    "Retired at claim time: this film is already live." +
    (input.filmHash ? ` Film hash ${input.filmHash}.` : "") +
    ` Queue row ${input.twin.id} is ${input.twin.status ?? "unknown"}` +
    (input.twin.published_at ? ` (published ${input.twin.published_at})` : "") +
    ` on ${platforms}, and this row targets ${targets}.` +
    " A second row for one film is a second copy on the channel, not a second attempt."
  );
}

/** The queue row this one was split from, when the quota cap minted a YouTube leg. */
export function quotaLegParentId(metadata: Record<string, unknown> | null | undefined): string | null {
  const value = metadata?.youtubeLegOf;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

type Readers = {
  request: (contentId: string) => Promise<{ id: string; film_hash: string | null } | null>;
  requestsByHash: (filmHash: string) => Promise<Array<{ id: string }>>;
  queueRow: (id: string) => Promise<{ id: string; content_id: string | null } | null>;
  liveQueueRows: (contentIds: readonly string[]) => Promise<LiveTwin[]>;
  retire: (row: ClaimableRow, message: string) => Promise<boolean>;
};

export const liveQueueReaders: Readers = {
  request: async (contentId) => {
    const rows = await supabaseServerAdminRequest<Array<{ id: string; film_hash: string | null }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(contentId)}&select=id,film_hash&limit=1`,
    );
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  },
  requestsByHash: async (filmHash) => {
    const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_generation_requests?film_hash=eq.${encodeURIComponent(filmHash)}&select=id&limit=25`,
    );
    return Array.isArray(rows) ? rows : [];
  },
  queueRow: async (id) => {
    const rows = await supabaseServerAdminRequest<Array<{ id: string; content_id: string | null }>>(
      `/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(id)}&select=id,content_id&limit=1`,
    );
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  },
  liveQueueRows: async (contentIds) => {
    if (contentIds.length === 0) return [];
    const rows = await supabaseServerAdminRequest<LiveTwin[]>(
      "/rest/v1/social_publish_queue?content_id=in.(" +
        contentIds.map((id) => encodeURIComponent(id)).join(",") +
        ")&status=in.(" + LIVE_QUEUE_STATUSES.join(",") +
        ")&select=id,status,content_id,target_platforms,published_at&limit=50",
    );
    return Array.isArray(rows) ? rows : [];
  },
  retire: async (row, message) => {
    // The same CAS the claim uses: the row is retired only while it is still the row that was read.
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id) +
        "&status=eq." + encodeURIComponent(row.status) +
        (row.updated_at ? "&updated_at=eq." + encodeURIComponent(row.updated_at) : ""),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ status: "retired", updated_at: new Date().toISOString(), error_message: message }),
      },
    );
    return Boolean(updated?.[0]?.id);
  },
};

/**
 * The guard the publisher calls before it claims a video row.
 *
 * Returns the message it retired the row with, or null when the row may publish. A read that fails
 * throws: this runs before anything is written, and a guard that answers "no duplicate" because the
 * database was slow is a guard that publishes the copy.
 */
export async function refusePublishedFilmAtClaim(
  row: ClaimableRow,
  readers: Readers = liveQueueReaders,
): Promise<string | null> {
  if (!row.content_id) return null;
  const request = await readers.request(row.content_id);
  const filmHash = request?.film_hash ?? null;

  // Same film: every request carrying this hash, plus the row this one was split from.
  const contentIds = new Set<string>([row.content_id]);
  if (filmHash) {
    for (const sibling of await readers.requestsByHash(filmHash)) contentIds.add(sibling.id);
  }
  const parentId = quotaLegParentId(row.metadata);
  if (parentId) {
    const parent = await readers.queueRow(parentId);
    if (parent?.content_id) contentIds.add(parent.content_id);
  }

  const twins = await readers.liveQueueRows([...contentIds]);
  const twin = findBlockingTwin({ row, twins });
  if (!twin) return null;

  const message = duplicateAtClaimMessage({ row, twin, filmHash });
  const retired = await readers.retire(row, message);
  if (!retired) {
    // The row changed under us. Say so and let the caller treat it as deferred: the next tick will
    // read the row as it is now and decide again, which is the only safe answer when the write lost.
    console.warn(`[film-hash-publish-guard] ${row.id}: duplicate found but the row changed before it could be retired; deferring.`);
    return null;
  }
  console.error(`[film-hash-publish-guard] ${row.id}: ${message}`);
  return message;
}
