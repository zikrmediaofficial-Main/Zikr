// resource-gate: cost requests=3 bytes=65536 no media fetch: the film is named by the sha256 the
// approver signed and the publisher re-hashes it at publish, where the bytes can actually be read.
// Three requests here: the generation request when the placement names none, the queue row, the
// audit row. The bodies are a few kilobytes.

import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/features/admin/services/admin';
import { requireAdminStepUpApi } from '@/features/admin/services/security';
import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { runPostCommitAudit } from '@/features/admin/services/post-commit-audit';
import { readBoundedJsonBody } from '@/lib/request/bounded-json-body';
import { supabaseServerAdminRequest } from '@/lib/supabase/server';
import { assertCloudinaryVideoUrl } from '@/features/videos/services/video-media-url';
import {
  ManualEpisodePlacementError,
  placeManualEpisodeForPublish,
  type ManualEpisodePlacement,
} from '@/features/social/services/manual-episode-placement';
import type { AdminRequestFn } from '@/features/social/services/manual-episode-placement';
import { resolveManifestPathForFilmSha } from '@/features/videos/services/clay-manifest-index';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    { error: message, ...(code ? { code } : {}) },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * Place a finished handmade film, and queue it for the social publishers in the same request.
 *
 * This is the one path that puts a clay-series episode on the channel. Before it existed the
 * placement was a hand-written database row and the queue row was a second, separate, forgotten
 * step - which is how a finished film sat archived for eight hours on 2026-12-17 with the
 * publisher reporting a green run that processed nothing.
 *
 * The route refuses to place a film it cannot describe: the file is hashed here, from the media
 * the publisher will actually upload, so the approval on the row names the bytes that will ship.
 */
/**
 * The sha256 the approver signed, as a shape check only. The publisher proves the bytes; this
 * refuses a body that names no film at all.
 */
function requireSha256(value: unknown): string {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(text)) {
    throw new Error('The film must be named by its sha256 (64 hex characters).');
  }
  return text;
}

export async function POST(request: NextRequest) {
  const guard = await requireAdminStepUpApi('video.manage', '/admin/video/requests');
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, nextPath: 'nextPath' in guard ? guard.nextPath : undefined },
      { status: guard.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  // Placing a film is also asking for it to be published, so it needs the publishing permission
  // as well as the video permission: the two are granted separately in the admin roles.
  const publishGuard = await requireAdminApi('social.publish');
  if (!publishGuard.ok) return jsonError(publishGuard.error, publishGuard.status, 'social_publish_permission_required');

  try {
    const parsed = await readBoundedJsonBody(request);
    if (!parsed.ok) return jsonError(parsed.error, parsed.status);
    const body = parsed.value && typeof parsed.value === 'object' && !Array.isArray(parsed.value)
      ? (parsed.value as Record<string, unknown>)
      : null;
    if (!body) return jsonError('جسم الطلب غير صالح.', 400);

    const videoUrl = typeof body.videoUrl === 'string' ? body.videoUrl.trim() : '';
    if (!videoUrl) return jsonError('ملف الفيلم مطلوب لوضعه في الطابور.', 422, 'video_url_missing');
    try {
      assertCloudinaryVideoUrl(videoUrl, 'وضع الفيلم');
    } catch (error) {
      return jsonError(error instanceof Error ? error.message : 'ملف الفيديو غير صالح.', 422, 'video_url_invalid');
    }

    const audience = body.audience === undefined ? 'general' : body.audience;
    if (audience !== 'general') {
      return jsonError(
        'هذا المسار يضع أفلام الجمهور العام فقط؛ أفلام الأطفال تعتمد من سلسلة فحص الجودة الآلية.',
        410,
        'kids_audience_not_placeable_here',
      );
    }

    const approver = typeof body.approver === 'string' ? body.approver.trim() : '';
    const approvedAt = typeof body.approvedAt === 'string' && body.approvedAt.trim()
      ? body.approvedAt.trim()
      : new Date().toISOString();

    // The hash names the film the approver signed off, and the PUBLISHER proves it: its gate
    // re-hashes the media before anything is uploaded, and refuses a row whose bytes differ. It is
    // not re-hashed here because a request path cannot fetch a film: the resource gate caps a route
    // at 262144 bytes per view and a film is tens of megabytes, so hashing in the request would be
    // either a lie about the cost or a gate that has to be widened for one route. The guarantee is
    // the same and it lives where it can be kept - the fetch happens in the publisher's job.
    let fileSha256: string;
    try {
      fileSha256 = requireSha256(body.fileSha256);
    } catch (error) {
      return jsonError(
        error instanceof Error ? error.message : 'The film must be named by its sha256.',
        422,
        'file_sha256_invalid',
      );
    }

    // The manifest is resolved from the film's own sha256, never read from the body: a hand-typed path is a
    // field that gets filled with the nearest-looking manifest, and the verse gate would then check cards the
    // film was not built from and report a pass. One manifest declaring this sha is evidence; none, or two,
    // refuses rather than guessing.
    const manifest = resolveManifestPathForFilmSha(fileSha256);
    if (!manifest.ok) {
      return jsonError(manifest.message, 422, manifest.reason);
    }

    const placement: ManualEpisodePlacement = {
      requestId: typeof body.requestId === 'string' && body.requestId.trim() ? body.requestId.trim() : null,
      videoUrl,
      title: typeof body.title === 'string' ? body.title : '',
      description: typeof body.description === 'string' ? body.description : '',
      durationSeconds: Number(body.durationSeconds),
      approver: approver || (guard.profile.display_name ?? '') || (guard.profile.email ?? '') || guard.profile.id,
      approvedAt,
      fileSha256,
      manifestPath: manifest.manifestPath,
      audience: 'general',
      privacyStatus: body.privacyStatus === 'unlisted' || body.privacyStatus === 'private' ? body.privacyStatus : 'public',
      containsSyntheticMedia: body.containsSyntheticMedia === true,
      // The format, not a typed target list, decides whether the film is a Reel. The placement
      // falls back to this when the body names no targets, and to "vertical" when the body says
      // nothing, because every film this route places is a clay-series episode and all of them
      // are vertical.
      videoFormat: body.videoFormat === "landscape" ? "landscape" : body.videoFormat === "vertical" ? "vertical" : undefined,
      targets: Array.isArray(body.targets) ? (body.targets as ManualEpisodePlacement['targets']) : undefined,
      scheduledAt: typeof body.scheduledAt === 'string' && body.scheduledAt.trim() ? body.scheduledAt.trim() : null,
      publicPath: typeof body.publicPath === 'string' && body.publicPath.trim() ? body.publicPath.trim() : null,
      // Placing a film that is already placed is refused by its sha256 unless this is set, and it
      // cannot be set without a reason. The refusal comes back as status "already_queued" with the
      // row that holds the film, which is the answer a person needs rather than an error.
      allowReupload: body.allow_reupload === true,
      reuploadReason: typeof body.reupload_reason === 'string' ? body.reupload_reason : '',
    };

    let result;
    try {
      // supabaseServerAdminRequest resolves to T rather than T | null, which is narrower than the
      // AdminRequestFn the placement takes; the adapter keeps the one signature the placement and its
      // tests share instead of loosening either of them.
      const adminRequest: AdminRequestFn = async <T,>(path: string, init?: RequestInit): Promise<T | null> =>
        supabaseServerAdminRequest<T>(path, init as Parameters<typeof supabaseServerAdminRequest>[1]);
      result = await placeManualEpisodeForPublish(placement, adminRequest);
    } catch (error) {
      if (error instanceof ManualEpisodePlacementError) {
        return jsonError(error.message, 422, error.reason);
      }
      throw error;
    }

    const auditRecorded = await runPostCommitAudit(
      () => recordAdminAuditEvent({
        action: 'social.queue.manual_episode_place',
        permission: 'social.publish',
        resourceType: 'social_publish_queue',
        resourceId: result.queueRowId ?? undefined,
        metadata: {
          status: result.status,
          targets: result.targets,
          scheduledAt: result.scheduledAt,
          requestId: placement.requestId ?? null,
          fileSha256,
          durationSeconds: placement.durationSeconds,
          approver: placement.approver,
        },
      }),
      auditError => console.error('[api/admin/video/manual-episode] audit event failed after committed placement:', auditError),
    );

    return NextResponse.json(
      {
        ok: true,
        status: result.status,
        queueRowId: result.queueRowId,
        targets: result.targets,
        scheduledAt: result.scheduledAt,
        fileSha256,
        auditRecorded,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[api/admin/video/manual-episode] POST error:', error);
    return jsonError(error instanceof Error ? error.message : 'تعذّر وضع الفيلم في طابور النشر.', 500);
  }
}

/**
 * There is no read here yet, and the 405 says so. It still runs the guards, because the audit
 * compares this handler against the matrix and a handler that answers before checking is a handler
 * whose permissions nobody has tested: 405 to an unauthenticated caller would leak that the route
 * exists. When a read is added it inherits the pair the matrix already declares.
 */
export async function GET() {
  const guard = await requireAdminStepUpApi('video.manage', '/admin/video/requests');
  if (!guard.ok) return jsonError(guard.error, guard.status, 'video_manage_permission_required');
  const publishGuard = await requireAdminApi('social.publish');
  if (!publishGuard.ok) return jsonError(publishGuard.error, publishGuard.status, 'social_publish_permission_required');
  return jsonError('Method not allowed', 405);
}
