import {
  buildNextSocialQueueMetadataUpdatedAt,
  buildSocialQueueMetadataCasFilter,
  mergeSocialQueueMetadata,
} from "./social-queue-metadata";

/**
 * Correct the text of a film that is already queued, without re-placing it.
 *
 * A queued placement could not have its text corrected at all: the manual-episode route only
 * creates rows, so the only way to fix a caption was to place the film again - and placing it
 * again risks a second row for the same film. On 2 January a film goes out that night; a wrong
 * caption on it must be an edit, not a re-placement.
 *
 * The line this module draws is the whole design: TEXT IS EDITABLE, FACTS ARE NOT. A title or a
 * description is a correction. The video, the schedule and the targets decide what publishes and
 * when, and changing one of those is a new decision rather than an edit - so they are refused here
 * by name, not ignored.
 */

export type QueueTextEditRequest = <T>(path: string, init?: RequestInit) => Promise<T | null>;

export type QueueTextEditInput = {
  id: string;
  title?: string;
  description?: string;
  now?: Date;
};

export type QueueTextEditResult = {
  id: string;
  title: string;
  changed: Array<"title" | "description">;
  previousTitle: string;
  previousDescription: Record<string, string> | null;
  description: Record<string, string> | null;
  updatedAt: string;
};

export class QueueTextEditError extends Error {
  /** Why the edit was refused, as a stable code a caller can branch on. */
  reason: string;

  constructor(message: string, reason: string) {
    super(message);
    this.name = "QueueTextEditError";
    this.reason = reason;
  }
}

const EDITABLE_FIELDS = new Set(["title", "description"]);

/**
 * Input keys the caller owns rather than the row: the identifier, and an injected clock for tests.
 * Everything else the caller sends is a field of the row, and is checked by assertEditableTextFields.
 */
const CALLER_OWNED_INPUT_KEYS = new Set(["id", "now"]);

/**
 * The fields that decide what publishes and when. They are named here so a caller that sends one
 * gets a refusal that says which field and why, rather than a silent drop of half a request.
 */
export const QUEUE_TEXT_EDIT_FACT_FIELDS = [
  "videoUrl",
  "video_url",
  "scheduledAt",
  "scheduled_at",
  "targets",
  "target_platforms",
  "privacyStatus",
  "privacy_status",
  "containsSyntheticMedia",
  "durationSeconds",
  "duration_seconds",
  "approver",
  "fileSha256",
  "audience",
  "publicPath",
  "status",
] as const;

const MANUAL_EPISODE_APPROVAL_KEY = "manualEpisodeApproval";
const MAX_TEXT_LENGTH = 20_000;

type QueueRow = {
  id: string;
  title: string | null;
  status: string;
  video_url: string | null;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The per-platform descriptions a manual placement carries, or null when it carries none. */
export function readPlacementDescriptions(
  metadata: Record<string, unknown> | null | undefined,
): Record<string, string> | null {
  const approval = isRecord(metadata) ? metadata[MANUAL_EPISODE_APPROVAL_KEY] : null;
  const description = isRecord(approval) ? approval.description : null;
  if (!isRecord(description)) return null;
  const out: Record<string, string> = {};
  for (const [platform, value] of Object.entries(description)) {
    if (typeof value === "string") out[platform] = value;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Refuse a body that carries a fact, and refuse one that carries a field this route does not know.
 * Both refusals name the field: a request that silently lost its schedule edit would look like a
 * successful save of the text beside it.
 */
export function assertEditableTextFields(body: Record<string, unknown>): void {
  const facts = QUEUE_TEXT_EDIT_FACT_FIELDS as readonly string[];
  const fact = Object.keys(body).find((key) => facts.includes(key));
  if (fact) {
    throw new QueueTextEditError(
      `«${fact}» يقرر ماذا يُنشر ومتى؛ تغييره إعادة وضع لا تعديل نص.`,
      "fact_not_editable",
    );
  }
  const unknown = Object.keys(body).find((key) => !EDITABLE_FIELDS.has(key));
  if (unknown) {
    throw new QueueTextEditError(`الحقل «${unknown}» ليس نصًا قابلًا للتعديل.`, "field_not_editable");
  }
}

function requireText(value: unknown, field: "title" | "description"): string {
  if (typeof value !== "string") {
    throw new QueueTextEditError(`«${field}» يجب أن يكون نصًا.`, "text_invalid");
  }
  const text = value.trim();
  if (!text) throw new QueueTextEditError(`«${field}» فارغ.`, "text_empty");
  if (text.length > MAX_TEXT_LENGTH) {
    throw new QueueTextEditError(`«${field}» أطول من الحد المسموح.`, "text_too_long");
  }
  return text;
}

export async function editQueuedPlacementText(
  input: QueueTextEditInput,
  request: QueueTextEditRequest,
): Promise<QueueTextEditResult> {
  const id = typeof input.id === "string" ? input.id.trim() : "";
  if (!id) throw new QueueTextEditError("معرّف الصف مطلوب.", "id_missing");

  // The check runs on what the CALLER SENT, not on the fields this function happens to read.
  // Building the body first and validating it afterwards drops every other key silently - a request
  // carrying `video_url` beside a description would have its fact discarded and the text saved, which
  // is the exact failure the refusal exists to prevent. Caught by
  // scripts/tests/queue-text-edit.test.ts, "video_url is refused by name rather than dropped".
  assertEditableTextFields(
    Object.fromEntries(
      Object.entries(input as unknown as Record<string, unknown>).filter(([key]) => !CALLER_OWNED_INPUT_KEYS.has(key)),
    ),
  );

  const body: Record<string, unknown> = {};
  if (input.title !== undefined) body.title = input.title;
  if (input.description !== undefined) body.description = input.description;
  if (Object.keys(body).length === 0) {
    throw new QueueTextEditError("لا يوجد نص للتعديل.", "nothing_to_edit");
  }

  const rows = await request<QueueRow[]>(
    `/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(id)}&select=id,title,status,video_url,target_platforms,metadata,updated_at&limit=1`,
    { method: "GET" },
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) throw new QueueTextEditError("الصف غير موجود.", "row_not_found");
  // A published row is a record of what went out, not a draft: rewriting its text after the fact
  // would make the queue disagree with the channel.
  if (row.status !== "queued") {
    throw new QueueTextEditError(
      `لا يمكن تعديل صف حالته «${row.status}»؛ التعديل لصف في الطابور فقط.`,
      "row_not_queued",
    );
  }

  const previousTitle = typeof row.title === "string" ? row.title : "";
  const previousDescription = readPlacementDescriptions(row.metadata);
  const changed: Array<"title" | "description"> = [];
  const patch: Record<string, unknown> = {};

  if (typeof body.title === "string") {
    const nextTitle = requireText(body.title, "title");
    if (nextTitle !== previousTitle) {
      patch.title = nextTitle;
      changed.push("title");
    }
  }

  let nextDescription = previousDescription;
  if (typeof body.description === "string") {
    const nextText = requireText(body.description, "description");
    const platforms = previousDescription
      ? Object.keys(previousDescription)
      : (row.target_platforms ?? []).filter((platform) => platform === "youtube" || platform === "facebook");
    if (platforms.length === 0) {
      throw new QueueTextEditError(
        "لا توجد منصات لهذا الصف يمكن تعديل وصفها.",
        "description_platforms_missing",
      );
    }
    nextDescription = { ...(previousDescription ?? {}) };
    for (const platform of platforms) nextDescription[platform] = nextText;
    if (JSON.stringify(nextDescription) !== JSON.stringify(previousDescription)) {
      patch.metadata = mergeSocialQueueMetadata(row.metadata, {
        [MANUAL_EPISODE_APPROVAL_KEY]: { description: nextDescription },
      });
      changed.push("description");
    }
  }

  if (changed.length === 0) {
    // Nothing differs. Say so rather than writing a row version that records an edit nobody made.
    return {
      id,
      title: previousTitle,
      changed: [],
      previousTitle,
      previousDescription,
      description: previousDescription,
      updatedAt: row.updated_at ?? "",
    };
  }

  const now = input.now ?? new Date();
  const nextUpdatedAt = buildNextSocialQueueMetadataUpdatedAt(row.updated_at, now);
  patch.updated_at = nextUpdatedAt;

  const updated = await request<QueueRow[]>(
    `/rest/v1/social_publish_queue?${buildSocialQueueMetadataCasFilter(id, "queued", row.updated_at ?? "", row.video_url)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(patch),
    },
  );
  if (!Array.isArray(updated) || !updated[0]) {
    // The row moved under us: either another edit landed first or it left `queued`. Both mean this
    // write did not happen, and saying so is the only honest answer.
    throw new QueueTextEditError(
      "تغيّر الصف أثناء التعديل؛ أعد القراءة ثم حاول مرة أخرى.",
      "concurrent_edit",
    );
  }

  return {
    id,
    title: typeof updated[0].title === "string" ? updated[0].title : previousTitle,
    changed,
    previousTitle,
    previousDescription,
    description: readPlacementDescriptions(updated[0].metadata),
    updatedAt: nextUpdatedAt,
  };
}
