import {
  getConfirmedYoutubeFallbackId,
  resolveYoutubeCatalogReference,
  type YoutubeQueuePublicationState,
} from "./video-media-contract";

type JsonRecord = Record<string, unknown>;

export type VideoMediaDivergenceRow = {
  id: string;
  videoGenerationRequestId?: unknown;
  youtube_id?: unknown;
  metadata?: unknown;
};

export type VideoMediaDivergence =
  | { state: "in_sync"; id: string; requestId: string }
  | { state: "no_confirmed_reference"; id: string; requestId: string }
  | {
      state: "catalog_stale";
      id: string;
      requestId: string;
      catalogYoutubeId: string | null;
      queueYoutubeId: string | null;
      reason: "catalog_reference_differs_from_confirmed_queue_state";
      repairable: true;
    }
  | {
      state: "queue_publication_unconfirmed";
      id: string;
      requestId: string;
      catalogYoutubeId: string | null;
      reason: "catalog_reference_has_no_confirmed_queue_publication";
      repairable: false;
    }
  | {
      state: "missing_request_link";
      id: string;
      requestId: "";
      catalogYoutubeId: string | null;
      reason: "catalog_reference_has_no_generation_request_link";
      repairable: false;
    }
  | {
      state: "queue_catalog_conflict";
      id: string;
      requestId: string;
      catalogYoutubeId: string | null;
      reason: "catalog_reference_conflicts_with_confirmed_queue_history";
      repairable: false;
    };

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function catalogYoutubeId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Read-only comparison of the catalog pointer with queue history. It labels a
 * repairable stale catalog only where the confirmed queue history authorizes
 * the correction. Missing or conflicting queue evidence stays unresolved.
 */
export function inspectVideoMediaDivergence(
  row: VideoMediaDivergenceRow,
  queueState: YoutubeQueuePublicationState | null,
): VideoMediaDivergence {
  const metadata = asRecord(row.metadata);
  const requestId = typeof row.videoGenerationRequestId === "string"
    ? row.videoGenerationRequestId.trim()
    : "";
  const currentYoutubeId = catalogYoutubeId(row.youtube_id);
  const currentFallbackId = getConfirmedYoutubeFallbackId({ metadata });
  const hasCatalogReference = currentYoutubeId !== null || currentFallbackId !== null;

  if (!requestId) {
    return hasCatalogReference
      ? {
          state: "missing_request_link",
          id: row.id,
          requestId: "",
          catalogYoutubeId: currentYoutubeId,
          reason: "catalog_reference_has_no_generation_request_link",
          repairable: false,
        }
      : { state: "no_confirmed_reference", id: row.id, requestId: "" };
  }

  if (!queueState) {
    return hasCatalogReference
      ? {
          state: "queue_publication_unconfirmed",
          id: row.id,
          requestId,
          catalogYoutubeId: currentYoutubeId,
          reason: "catalog_reference_has_no_confirmed_queue_publication",
          repairable: false,
        }
      : { state: "no_confirmed_reference", id: row.id, requestId };
  }

  const resolution = resolveYoutubeCatalogReference(row.youtube_id, metadata, queueState);
  if (resolution.status === "conflict") {
    return {
      state: "queue_catalog_conflict",
      id: row.id,
      requestId,
      catalogYoutubeId: currentYoutubeId,
      reason: "catalog_reference_conflicts_with_confirmed_queue_history",
      repairable: false,
    };
  }

  if (currentYoutubeId !== resolution.youtubeId || currentFallbackId !== resolution.fallbackId) {
    return {
      state: "catalog_stale",
      id: row.id,
      requestId,
      catalogYoutubeId: currentYoutubeId,
      queueYoutubeId: resolution.youtubeId,
      reason: "catalog_reference_differs_from_confirmed_queue_state",
      repairable: true,
    };
  }

  return { state: "in_sync", id: row.id, requestId };
}
