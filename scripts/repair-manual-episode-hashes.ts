/**
 * Write the approval fingerprint onto a handmade film's generation request.
 *
 * A film placed through the manual-episode route reaches `video_generation_requests` with its
 * video_url, its duration and the sha256 of its file, and with no source_hash, content_hash or
 * template_version - because the placement opts out of derived measurements, which is right for a
 * film no template produced. The publish gate then refuses it for having no complete fingerprint.
 *
 * The provenance was measured; it was just never written here. The placement recorded the sha256 of
 * the film a person approved, so the film's own bytes are its identity, and the two hashes are
 * derived from them with the same builders the render path uses. This script writes nothing it
 * cannot verify: it re-downloads the file at the request's video_url and refuses unless its sha256
 * is the one the approval recorded.
 *
 *   npx tsx scripts/repair-manual-episode-hashes.ts <request-id> [--apply]
 */
import { createHash } from "node:crypto";

import { resolveFilmIdentity } from "../src/features/videos/services/film-identity";
import { sourceHash, videoContentHash } from "../src/features/videos/providers/content-hash";
import { buildVideoApprovalSnapshotHashForRequest } from "../src/features/videos/services/video-publish-approval";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "https://zqtssvlvmkzeeyqghqfk.supabase.co";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const TEMPLATE_VERSION = "manual-episode-v1";

type RequestRow = {
  id: string;
  status: string;
  category: string;
  video_url: string | null;
  source_hash: string | null;
  content_hash: string | null;
  template_version: string | null;
  content: Record<string, unknown>;
  updated_at: string;
};

async function rest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: KEY,
      Authorization: "Bearer " + KEY,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) throw new Error(path + " -> " + response.status + " " + (await response.text()).slice(0, 300));
  return (await response.json()) as T;
}

function approvalBlock(metadata: unknown): Record<string, unknown> | null {
  if (!metadata || typeof metadata !== "object") return null;
  for (const value of Object.values(metadata as Record<string, unknown>)) {
    if (value && typeof value === "object" && typeof (value as Record<string, unknown>).fileSha256 === "string") {
      return value as Record<string, unknown>;
    }
  }
  return null;
}

async function main() {
  const id = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!id) throw new Error("usage: repair-manual-episode-hashes.ts <request-id> [--apply]");

  const [row] = await rest<RequestRow[]>(
    "video_generation_requests?select=id,status,category,video_url,source_hash,content_hash,template_version,content,updated_at&id=eq." + encodeURIComponent(id),
  );
  if (!row) throw new Error("no such request: " + id);
  if (row.status !== "completed") throw new Error("refusing: the request is " + row.status + ", not completed");
  if (!row.video_url) throw new Error("refusing: the request has no video_url");
  if (row.source_hash && row.content_hash) throw new Error("refusing: the request already carries both hashes");

  const queue = await rest<Array<{ id: string; metadata: unknown; scheduled_at: string | null }>>(
    "social_publish_queue?select=id,metadata,scheduled_at&content_id=eq." + encodeURIComponent(id),
  );
  const approvals = queue.map((entry) => approvalBlock(entry.metadata)).filter(Boolean) as Record<string, unknown>[];
  const approval = approvals[0];
  if (!approval) throw new Error("refusing: no placement on the queue records a fileSha256 for this film");
  const recorded = String(approval.fileSha256 ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(recorded)) throw new Error("refusing: the recorded fileSha256 is not a sha256");

  const media = await fetch(row.video_url);
  if (!media.ok) throw new Error("refusing: the film at video_url could not be read (" + media.status + ")");
  const bytes = Buffer.from(await media.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== recorded) {
    throw new Error("refusing: the file at video_url is " + actual.slice(0, 16) + ", the approval recorded " + recorded.slice(0, 16));
  }
  const recordedBytes = Number(approval.filmBytes ?? 0);
  if (Number.isFinite(recordedBytes) && recordedBytes > 0 && recordedBytes !== bytes.length) {
    throw new Error("refusing: the file is " + bytes.length + " bytes, the approval recorded " + recordedBytes);
  }

  const audience = typeof row.content.audience === "string"
    ? row.content.audience
    : typeof (approval as Record<string, unknown>).platformAudience === "string"
      ? String((approval as Record<string, unknown>).platformAudience)
      : null;
  if (audience !== "general" && audience !== "kids") {
    throw new Error("refusing: no audience is recorded for this film, and the fingerprint needs one");
  }

  const content: Record<string, unknown> = {
    ...row.content,
    audience: row.content.audience ?? audience,
    filmSha256: recorded,
    templateVersion: TEMPLATE_VERSION,
  };
  const identity = resolveFilmIdentity({ category: row.category, content, description: null });
  const sourceHashValue = sourceHash({ sourceId: identity.sourceId, sourceUrl: row.video_url, text: identity.text });
  const contentHashValue = videoContentHash({
    category: identity.category,
    sourceId: identity.sourceId,
    text: identity.text,
    format: identity.format,
    templateVersion: TEMPLATE_VERSION,
    language: typeof content.language === "string" ? content.language : "ar",
    style: "",
  });
  const patch = {
    source_hash: sourceHashValue,
    content_hash: contentHashValue,
    template_version: TEMPLATE_VERSION,
    content: { ...content, sourceHash: sourceHashValue, contentHash: contentHashValue },
  };

  console.log(JSON.stringify({
    request: row.id,
    film: row.video_url,
    verifiedSha256: actual,
    verifiedBytes: bytes.length,
    approvedBy: approval.approver,
    approvedAt: approval.approvedAt,
    identitySource: identity.sourceId,
    source_hash: sourceHashValue,
    content_hash: contentHashValue,
    template_version: TEMPLATE_VERSION,
    audience,
    apply,
  }, null, 2));
  if (!apply) return;

  const updated = await rest<RequestRow[]>(
    "video_generation_requests?id=eq." + encodeURIComponent(id) + "&updated_at=eq." + encodeURIComponent(row.updated_at),
    { method: "PATCH", body: JSON.stringify(patch) },
  );
  if (!updated.length) throw new Error("the row moved under the write; nothing was written");

  const readBack = await rest<RequestRow[]>(
    "video_generation_requests?select=id,status,category,video_url,source_hash,content_hash,template_version,content,updated_at&id=eq." + encodeURIComponent(id),
  );
  const after = readBack[0];
  const fingerprint = buildVideoApprovalSnapshotHashForRequest({
    status: after.status,
    video_url: after.video_url,
    category: after.category,
    source_hash: after.source_hash,
    content_hash: after.content_hash,
    template_version: after.template_version,
    content: after.content,
  } as never);
  console.log(JSON.stringify({
    readBack: {
      source_hash: after.source_hash,
      content_hash: after.content_hash,
      template_version: after.template_version,
      contentSourceHash: after.content.sourceHash,
      contentContentHash: after.content.contentHash,
      audience: after.content.audience,
    },
    approvalFingerprint: fingerprint,
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
