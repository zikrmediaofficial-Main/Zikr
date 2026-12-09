import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/features/admin/services/admin';
import { getAllVideoRequests } from '@/features/videos/services/video-automation';
import { supabaseServerAdminCount } from '@/lib/supabase/server';
import { canViewVideoRequestRow } from '@/features/videos/services/video-audience-visibility';
import { getVideoEngineConfig } from '@/features/videos/providers/types';
import { resolveCloudinaryVideoPoster } from '@/features/videos/services/video-media-url';

export async function GET(request: Request) {
  try {
    const auth = await requireAdminApi('video.manage');
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { 'Cache-Control': 'no-store' } });
    }
    const kidsAuth = await requireAdminApi('kids.manage');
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
    return NextResponse.json({ requests: visibleRequests, total, limit, offset }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api] Failed to fetch video requests:', error);
    return NextResponse.json(
      { error: 'Failed to fetch video requests' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
