import { NextResponse } from 'next/server';
import { requireAdminApi, profilePermission } from '@/features/admin/services/admin';
import { getAllVideoRequests } from '@/features/videos/services/video-automation';
import { supabaseServerAdminCount } from '@/lib/supabase/server';
import { canViewVideoRequestRow } from '@/features/videos/services/video-audience-visibility';
import { getVideoEngineConfig } from '@/features/videos/providers/types';
import { resolveCloudinaryVideoPoster } from '@/features/videos/services/video-media-url';

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAdminApi('video.manage');
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { 'Cache-Control': 'no-store' } });
    }
    const kidsAuth = profilePermission(auth.profile, 'kids.manage');
    const canManageKids = kidsAuth.ok && kidsAuth.profile.id === auth.profile.id;
    // Review finding P2: paginated reads with an exact total so older requests stay reachable.
    const url = new URL(request.url);
    const parsedLimit = Number.parseInt(url.searchParams.get('limit') ?? '200', 10);
    const parsedOffset = Number.parseInt(url.searchParams.get('offset') ?? '0', 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 500) : 200;
    const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;
    const [requests, total] = await Promise.all([
      getAllVideoRequests(limit, offset),
      supabaseServerAdminCount('video_generation_requests').catch(() => null),
    ]);
    // The filter chips used to count only the rows on the loaded page, so "all"
    // read 24 while the queue held 71 and a failure beyond the first page showed
    // as zero. Count the whole table once here, where the number is real.
    const [completedCount, failedCount, cancelledCount, needsSourceCount, needsReplacementCount] = await Promise.all([
      supabaseServerAdminCount('video_generation_requests', { column: 'status', value: 'completed' }).catch(() => null),
      supabaseServerAdminCount('video_generation_requests', { column: 'status', value: 'failed' }).catch(() => null),
      supabaseServerAdminCount('video_generation_requests', { column: 'status', value: 'cancelled' }).catch(() => null),
      // needs_source is a content gap waiting for a person, so it counts with "needs review".
      // Left out, those rows would fall into "open" and read as work in progress.
      supabaseServerAdminCount('video_generation_requests', { column: 'status', value: 'needs_source' }).catch(() => null),
      // needs_replacement is the same shape: a handmade film the QA refused, waiting for a person to
      // place a corrected one. Nothing will move it by itself, so it belongs in review, not in open.
      supabaseServerAdminCount('video_generation_requests', { column: 'status', value: 'needs_replacement' }).catch(() => null),
    ]);
    const statusCounts =
      total !== null && completedCount !== null && failedCount !== null && cancelledCount !== null && needsSourceCount !== null && needsReplacementCount !== null
        ? {
            all: total,
            open: Math.max(0, total - completedCount - failedCount - cancelledCount - needsSourceCount - needsReplacementCount),
            done: completedCount,
            failed: failedCount + cancelledCount + needsSourceCount + needsReplacementCount,
            // A kids-restricted admin does not see every row these counts include.
            includesHiddenAudience: !canManageKids,
          }
        : null;
    const staleBefore = Date.now() - getVideoEngineConfig().staleAfterMinutes * 60_000;
    const visibleRequests = requests
      .filter((request) => canViewVideoRequestRow(request, canManageKids))
      .map((request) => ({
        ...request,
        // Requests created by earlier renderer versions did not persist thumbnail_url.
        // Recover the real Cloudinary first-frame poster without mutating stored data.
        // Keep the persisted pointer distinct from the poster URL derived for display.
        stored_thumbnail_url: request.thumbnail_url?.trim() ? request.thumbnail_url : null,
        thumbnail_url: request.thumbnail_url || resolveCloudinaryVideoPoster(request.video_url),
        stale_processing: request.status === 'processing' && Date.parse(request.updated_at) < staleBefore,
      }));
    return NextResponse.json(
      { requests: visibleRequests, total, limit, offset, statusCounts },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[api] Failed to fetch video requests:', error);
    return NextResponse.json(
      { error: 'Failed to fetch video requests' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
