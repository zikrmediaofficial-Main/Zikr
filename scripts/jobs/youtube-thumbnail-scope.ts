const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const NAMED_LIMIT = 100;
const BULK_LIMIT = 500;

type Scope =
  | { mode: "none" }
  | { mode: "named"; ids: string[]; cover?: string }
  | { mode: "all" };
export type CoverTarget = { youtubeId: string; cover: string; title: string };
export type CoverCatalogRow = {
  title: string;
  image_url: string | null;
  metadata: { platformResults?: { youtube?: { remoteId?: string } } } | null;
};

function isCoverUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function selectYouTubeThumbnailScope(inputs: { videoIds?: string; coverUrl?: string; bulkConfirm?: string }): Scope {
  const requested = (inputs.videoIds ?? "").trim();
  const cover = (inputs.coverUrl ?? "").trim();
  const confirm = (inputs.bulkConfirm ?? "").trim();
  if (!requested && !cover && !confirm) return { mode: "none" };
  if (confirm) {
    if (confirm !== "ALL" || requested || cover) {
      throw new Error("For bulk updates, type ALL and leave video IDs and cover URL blank.");
    }
    return { mode: "all" };
  }
  if (!requested) throw new Error("Name one video ID for a cover URL; blank selection never updates thumbnails.");
  const ids = [...new Set(requested.split(/[\s,]+/u).filter(Boolean))];
  if (!ids.length || ids.length > NAMED_LIMIT || ids.some((id) => !YOUTUBE_ID.test(id))) {
    throw new Error(`Name 1 to ${NAMED_LIMIT} valid YouTube video IDs, separated by spaces or commas.`);
  }
  if (cover && (ids.length !== 1 || !isCoverUrl(cover))) {
    throw new Error("An explicit HTTPS cover URL applies to exactly one named video.");
  }
  return { mode: "named", ids, ...(cover ? { cover } : {}) };
}

export async function resolveYouTubeCoverTargets(scope: Scope, readCatalog: (query: URLSearchParams) => Promise<CoverCatalogRow[]>): Promise<CoverTarget[]> {
  if (scope.mode === "none") return [];
  if (scope.mode === "named" && scope.cover) return [{ youtubeId: scope.ids[0], cover: scope.cover, title: scope.ids[0] }];

  const query = new URLSearchParams({ select: "id,title,image_url,metadata", status: "eq.published", limit: String(BULK_LIMIT + 1), order: "id.asc" });
  if (scope.mode === "all") query.set("image_url", "like.*zikr-covers*");
  else query.set("metadata->platformResults->youtube->>remoteId", `in.(${scope.ids.join(",")})`);
  const rows = await readCatalog(query);
  if (rows.length > BULK_LIMIT) throw new Error(`More than ${BULK_LIMIT} catalog rows matched. Name a smaller batch. No thumbnails were changed.`);

  const targets = new Map<string, CoverTarget>();
  for (const row of rows) {
    const youtubeId = row.metadata?.platformResults?.youtube?.remoteId ?? "";
    const cover = row.image_url ?? "";
    if (!YOUTUBE_ID.test(youtubeId) || !isCoverUrl(cover)) continue;
    if (scope.mode === "named" && !scope.ids.includes(youtubeId)) continue;
    if (targets.has(youtubeId) && targets.get(youtubeId)?.cover !== cover) {
      throw new Error(`The catalog has conflicting covers for ${youtubeId}. No thumbnails were changed.`);
    }
    targets.set(youtubeId, { youtubeId, cover, title: row.title });
  }
  if (scope.mode === "all") return [...targets.values()];
  const missing = scope.ids.filter((id) => !targets.has(id));
  if (missing.length) throw new Error(`No usable published catalog cover for: ${missing.join(", ")}. No thumbnails were changed.`);
  return scope.ids.map((id) => targets.get(id)!);
}
