import type { VideoGenerationInput } from "./types";
import { assertCloudinaryVideoUrl } from "../services/video-media-url";

export type ClipCategory = "quran" | "hadith" | "dua" | "adhkar" | "story" | "kids" | "general";
export type ClipSourceKind = "flow_manual" | "owned_original" | "stock_licensed" | "other_documented";

export type ClipLibraryRow = {
  id: string;
  title: string;
  category: ClipCategory;
  audience: "general" | "kids";
  video_url: string;
  cloudinary_public_id: string;
  width: number;
  height: number;
  duration_seconds: number;
  audio_muted: boolean;
  source_kind: ClipSourceKind;
  rights_license: string;
  rights_evidence: string;
  rights_reviewer: string;
  rights_reviewed_at: string;
  status: "pending" | "approved" | "retired";
  times_used: number;
  created_at: string;
};

/** How many approved clips one episode may be cut from. */
export const CLIP_SEQUENCE_MAX_SHOTS = 6;

export const CLIP_TARGET_HEIGHT = 720;
export const CLIP_TARGET_SECONDS = 8;

export type ClipValidation = { ok: true } | { ok: false; reason: string };

const CLIP_CATEGORIES = new Set<ClipCategory>(["quran", "hadith", "dua", "adhkar", "story", "kids", "general"]);
const CLIP_AUDIENCES = new Set(["general", "kids"]);
const CLIP_SOURCES = new Set<ClipSourceKind>(["flow_manual", "owned_original", "stock_licensed", "other_documented"]);

/**
 * A clip enters the render pipeline only when its Cloudinary tenant, public ID,
 * media facts, audience and rights-review evidence all match the approved row.
 */
export function validateClipRow(
  row: ClipLibraryRow,
  cloudName: string | undefined = process.env.CLOUDINARY_CLOUD_NAME,
): ClipValidation {
  if (!row || row.status !== "approved") return { ok: false, reason: "clip is not approved" };
  if (!CLIP_CATEGORIES.has(row.category) || !CLIP_AUDIENCES.has(row.audience)) {
    return { ok: false, reason: "clip category or audience is invalid" };
  }
  if ((row.category === "kids" && row.audience !== "kids") ||
      (row.audience === "kids" && row.category !== "kids" && row.category !== "general")) {
    return { ok: false, reason: "Kids clips must be isolated to the Kids audience and category" };
  }
  if (row.audio_muted !== true) return { ok: false, reason: "clip audio must be muted before use" };
  if (!Number.isInteger(row.width) || !Number.isInteger(row.height) ||
      Math.min(row.width, row.height) < CLIP_TARGET_HEIGHT) {
    return { ok: false, reason: "clip is below the 720p target" };
  }
  if (!(Number.isFinite(row.duration_seconds) && row.duration_seconds >= 2 && row.duration_seconds <= 60)) {
    return { ok: false, reason: "clip duration is out of range" };
  }
  if (!Number.isSafeInteger(row.times_used) || row.times_used < 0) {
    return { ok: false, reason: "clip usage counter is invalid" };
  }
  if (!CLIP_SOURCES.has(row.source_kind)) return { ok: false, reason: "clip source kind is invalid" };

  for (const field of [row.rights_license, row.rights_evidence, row.rights_reviewer]) {
    if (typeof field !== "string" || !field.trim()) {
      return { ok: false, reason: "clip rights documentation is incomplete" };
    }
  }
  if (typeof row.rights_reviewed_at !== "string" || !Number.isFinite(Date.parse(row.rights_reviewed_at))) {
    return { ok: false, reason: "clip rights review timestamp is invalid" };
  }
  if (typeof row.cloudinary_public_id !== "string" || !row.cloudinary_public_id.trim()) {
    return { ok: false, reason: "Cloudinary public ID is missing" };
  }

  try {
    const safeUrl = new URL(assertCloudinaryVideoUrl(row.video_url, "Clip library", cloudName));
    if (!/\.(mp4|webm|mov|m4v)$/i.test(safeUrl.pathname)) {
      return { ok: false, reason: "clip must be a Cloudinary video asset" };
    }
    if (safeUrl.search || safeUrl.hash) {
      return { ok: false, reason: "clip URL must be a canonical Cloudinary delivery URL" };
    }
    const segments = safeUrl.pathname.split("/").filter(Boolean);
    const uploadIndex = segments.indexOf("upload");
    if (uploadIndex < 0) return { ok: false, reason: "clip URL is not a Cloudinary upload asset" };
    let assetSegments = segments.slice(uploadIndex + 1);
    if (assetSegments[0] && /^v\d+$/.test(assetSegments[0])) assetSegments = assetSegments.slice(1);
    const assetPublicId = assetSegments.join("/").replace(/\.(mp4|webm|mov|m4v)$/i, "");
    if (assetPublicId !== row.cloudinary_public_id.trim()) {
      return { ok: false, reason: "Cloudinary public ID does not match the clip URL" };
    }
  } catch {
    return { ok: false, reason: "clip URL must belong to the configured Cloudinary cloud" };
  }

  return { ok: true };
}

function wantedCategory(input: VideoGenerationInput): ClipCategory {
  if (input.audience === "kids") return "kids";
  const category = input.category.trim().toLowerCase();
  const known: ClipCategory[] = ["quran", "hadith", "dua", "adhkar", "story"];
  return (known as string[]).includes(category) ? (category as ClipCategory) : "general";
}

/**
 * Deterministic, balanced pick: exact category first, then least-used, then
 * oldest, then ID. Audience and orientation are strict filters.
 */
export function pickClip(
  rows: readonly ClipLibraryRow[],
  input: VideoGenerationInput,
  cloudName: string | undefined = process.env.CLOUDINARY_CLOUD_NAME,
): ClipLibraryRow | null {
  return pickClipSequence(rows, input, cloudName, 1)[0] ?? null;
}

/**
 * Pick the clips one episode is cut from.
 *
 * A single approved clip is about eight seconds; looping it for a two-minute episode is what
 * the P08 frame-diversity check flagged as "video barely changes over time". Taking several
 * distinct approved clips keeps every frame inside the reviewed library while giving the
 * render real cuts. Ordering is deterministic: the requested category first, then the least
 * used clip, so rotation stays fair across episodes.
 *
 * An explicitly chosen scene stays strict: that clip alone, never a sequence around it.
 */
export function pickClipSequence(
  rows: readonly ClipLibraryRow[],
  input: VideoGenerationInput,
  cloudName: string | undefined = process.env.CLOUDINARY_CLOUD_NAME,
  count: number = CLIP_SEQUENCE_MAX_SHOTS,
): ClipLibraryRow[] {
  const audience = input.audience ?? "general";
  const wanted = wantedCategory(input);
  const eligible = rows.filter((row) =>
    validateClipRow(row, cloudName).ok &&
    row.audience === audience &&
    (row.category === wanted || row.category === "general") &&
    (!input.format || (input.format === "vertical" ? row.height >= row.width : row.width >= row.height)),
  );
  if (!eligible.length) return [];
  // An explicitly chosen scene is strict: use it or nothing, never silently swap it.
  if (input.preferredClipId) {
    const chosen = eligible.find((row) => row.id === input.preferredClipId);
    return chosen ? [chosen] : [];
  }
  const limit = Math.max(1, Math.floor(count));
  const ordered = [...eligible].sort((a, b) =>
    (a.category === wanted ? 0 : 1) - (b.category === wanted ? 0 : 1) ||
    a.times_used - b.times_used ||
    a.created_at.localeCompare(b.created_at) ||
    a.id.localeCompare(b.id),
  );
  const seen = new Set<string>();
  const picked: ClipLibraryRow[] = [];
  for (const row of ordered) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    picked.push(row);
    if (picked.length >= limit) break;
  }
  return picked;
}

export type ClipLibraryRightsSnapshot = {
  clipId: string;
  category: ClipCategory;
  audience: "general" | "kids";
  sourceKind: ClipSourceKind;
  cloudinaryPublicId: string;
  license: string;
  evidence: string;
  reviewedBy: string;
  reviewedAt: string;
  audioMuted: boolean;
  width: number;
  height: number;
  durationSeconds: number;
};

/** Validate the immutable evidence copied from a selected clip into the render request. */
export function isClipLibraryRightsSnapshotValid(
  value: unknown,
  expected: { clipId: string; category: string; audience: "general" | "kids" },
): value is ClipLibraryRightsSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const validCategory = typeof row.category === "string" && CLIP_CATEGORIES.has(row.category as ClipCategory);
  const validSource = typeof row.sourceKind === "string" && CLIP_SOURCES.has(row.sourceKind as ClipSourceKind);
  const validPublicId = typeof row.cloudinaryPublicId === "string" &&
    /^[A-Za-z0-9_-][A-Za-z0-9_/-]{0,254}$/.test(row.cloudinaryPublicId) &&
    !row.cloudinaryPublicId.includes("..") &&
    !row.cloudinaryPublicId.endsWith("/");
  return row.clipId === expected.clipId &&
    validCategory &&
    (row.category === expected.category || row.category === "general") &&
    row.audience === expected.audience &&
    (row.category !== "kids" || row.audience === "kids") &&
    validSource &&
    validPublicId &&
    typeof row.license === "string" && Boolean(row.license.trim()) &&
    typeof row.evidence === "string" && Boolean(row.evidence.trim()) &&
    typeof row.reviewedBy === "string" && Boolean(row.reviewedBy.trim()) &&
    typeof row.reviewedAt === "string" && Number.isFinite(Date.parse(row.reviewedAt)) &&
    row.audioMuted === true &&
    Number.isInteger(row.width) && Number(row.width) >= CLIP_TARGET_HEIGHT &&
    Number.isInteger(row.height) && Number(row.height) >= CLIP_TARGET_HEIGHT &&
    Number.isFinite(row.durationSeconds) && Number(row.durationSeconds) >= 2 && Number(row.durationSeconds) <= 60;
}

export interface ClipLibraryStore {
  listApproved(): Promise<ClipLibraryRow[]>;
  markUsed(id: string): Promise<void>;
}
