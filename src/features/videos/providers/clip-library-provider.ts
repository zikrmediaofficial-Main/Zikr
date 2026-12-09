import { CLIP_SEQUENCE_MAX_SHOTS, pickClipSequence, type ClipLibraryStore } from "./clip-library";
import type { VideoGenerationInput, VideoGenerationResult, VideoProvider } from "./types";

/**
 * Serves finished, reviewed Cloudinary clips. This provider never calls an AI
 * service and stays unavailable unless CLIP_LIBRARY_ENABLED and a store exist.
 */
export class ClipLibraryVideoProvider implements VideoProvider {
  readonly name = "clip_library" as const;

  constructor(
    private readonly store: ClipLibraryStore | null,
    private readonly enabled: boolean,
    private readonly cloudName: string | undefined = process.env.CLOUDINARY_CLOUD_NAME,
  ) {}

  async isAvailable(): Promise<boolean> {
    return this.enabled && this.store !== null;
  }

  async generate(input: VideoGenerationInput): Promise<VideoGenerationResult> {
    if (!this.enabled || !this.store) {
      return { ok: false, provider: this.name, error: "clip library is disabled" };
    }
    const rows = await this.store.listApproved();
    // Several distinct clips, not one looped still: the render cuts between them, which is
    // what keeps a two-minute episode inside the P08 frame-diversity check.
    const clips = pickClipSequence(rows, input, this.cloudName, CLIP_SEQUENCE_MAX_SHOTS);
    const clip = clips[0];
    if (!clip) {
      return { ok: false, provider: this.name, error: "no approved Cloudinary clip matches this request" };
    }
    for (const used of clips) await this.store.markUsed(used.id);
    return {
      ok: true,
      provider: this.name,
      videoUrl: clip.video_url,
      videoUrls: clips.map((entry) => entry.video_url),
      providerJobId: clip.id,
      durationSeconds: clip.duration_seconds,
      width: clip.width,
      height: clip.height,
      audioPresent: false,
      clipLibraryRights: {
        clipId: clip.id,
        category: clip.category,
        audience: clip.audience,
        sourceKind: clip.source_kind,
        cloudinaryPublicId: clip.cloudinary_public_id,
        license: clip.rights_license,
        evidence: clip.rights_evidence,
        reviewedBy: clip.rights_reviewer,
        reviewedAt: clip.rights_reviewed_at,
        audioMuted: clip.audio_muted,
        width: clip.width,
        height: clip.height,
        durationSeconds: clip.duration_seconds,
      },
    };
  }
}
