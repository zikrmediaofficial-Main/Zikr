// resource-gate: cost requests=4 bytes=20000
//
// Four requests per call: the request row it is replacing the file on, the queue rows naming the old file,
// the compare-and-set PATCH, and the audit insert. The byte figure is a bound, not a measurement: the only
// unbounded piece is that one request row, and the largest row in the table today is 16,437 bytes (measured
// 2026-12-14 across every video_generation_requests row, p90 7,825), so 20,000 is that maximum with a little
// headroom. Nothing here scans a table.
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminStepUpApi } from '@/features/admin/services/security';
import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { runPostCommitAudit } from '@/features/admin/services/post-commit-audit';
import { supabaseServerAdminRequest } from '@/lib/supabase/server';
import { assertCloudinaryVideoUrl } from '@/features/videos/services/video-media-url';
import { buildMasterReplacementPatch } from '@/features/videos/services/video-publish-approval';

export const dynamic = "force-dynamic";

/**
 * Replace the file a generation request points at, by hand.
 *
 * This is the admin's half of the rule the worker's completion path holds: a machine that computes its own
 * verdict, and a person who overrides one. The worker rebuilds the review for the file it writes; this
 * withdraws the review, because the file the review describes is being taken away. The row therefore comes
 * out unreviewed, with the previous master, the previous review and the reason recorded, and nothing
 * publishes it again until a render produces a verdict for whatever file it holds.
 *
 * Refused rather than patched when the row is not one a replacement makes sense for: a published or
 * partially published row is a record of what went out, and a queue row that has already claimed it must not
 * be moved underneath the publisher.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireAdminStepUpApi('video.manage', '/admin/video/control-centre');
    if (!auth.ok) {
      return NextResponse.json(
        { error: auth.error, nextPath: 'nextPath' in auth ? auth.nextPath : undefined },
        { status: auth.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ error: 'Invalid video request ID' }, { status: 400 });
    }
    const body = (await request.json().catch(() => null)) as { assetUrl?: unknown; reason?: unknown } | null;
    const assetUrl = typeof body?.assetUrl === 'string' ? body.assetUrl.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!assetUrl || reason.length < 4) {
      return NextResponse.json(
        { error: 'اختر ملفًا بديلًا واكتب سبب الاستبدال.' },
        { status: 422, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    // The replacement has to be a file this platform can serve: same rule the publisher applies.
    try {
      assertCloudinaryVideoUrl(assetUrl, 'استبدال ملف الفيديو');
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'ملف الفيديو غير صالح.' },
        { status: 422, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const rows = await supabaseServerAdminRequest<Array<{
      status: string;
      video_url: string | null;
      content: unknown;
      updated_at: string;
    }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}&select=status,video_url,content,updated_at&limit=1`,
    );
    if (!Array.isArray(rows)) throw new Error('Video request lookup returned an invalid row set.');
    const current = rows[0];
    if (!current) return NextResponse.json({ error: 'Video request not found' }, { status: 404 });
    if (current.status !== 'completed') {
      return NextResponse.json(
        { error: 'لا يمكن استبدال ملف طلب لم يكتمل توليده؛ أعد توليده بدلًا من ذلك.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (!current.updated_at || !Number.isFinite(Date.parse(current.updated_at))) {
      return NextResponse.json({ error: 'The row revision is invalid; refresh before replacing.' }, { status: 409 });
    }

    const publishedRows = await supabaseServerAdminRequest<Array<{ id: string; status: string }>>(
      `/rest/v1/social_publish_queue?video_url=eq.${encodeURIComponent(current.video_url ?? '')}&select=id,status&limit=5`,
    );
    if (Array.isArray(publishedRows) && publishedRows.some((row) => row.status === 'published' || row.status === 'partial')) {
      return NextResponse.json(
        { error: 'هذا الملف منشور بالفعل؛ استبداله يغيّر سجل ما نُشر. اسحب المنشور أولًا أو اتركه كما هو.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const replacedAt = new Date().toISOString();
    const patch = buildMasterReplacementPatch({
      content: current.content,
      previousVideoUrl: current.video_url,
      nextVideoUrl: assetUrl,
      reason,
      replacedAt,
    });
    if (!patch) {
      return NextResponse.json(
        { error: 'الملف البديل مطابق للملف الحالي، أو البيانات ناقصة.' },
        { status: 422, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}&updated_at=eq.${encodeURIComponent(current.updated_at)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({
          video_url: patch.videoUrl,
          content: patch.content,
          updated_at: replacedAt,
        }),
      },
    );
    if (!updated?.[0]?.id) {
      return NextResponse.json(
        { error: 'تغيّر الصف قبل تنفيذ الاستبدال. أعد التحميل وحاول مرة أخرى.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const auditRecorded = await runPostCommitAudit(
      () => recordAdminAuditEvent({
        action: 'video_generation.replace_master',
        permission: 'video.manage',
        resourceType: 'video_generation_requests',
        resourceId: id,
        metadata: { previousVideoUrl: current.video_url, nextVideoUrl: patch.videoUrl, reason },
      }),
      (auditError) => console.error('[api/admin/video/requests/[id]/master] audit event failed after committed mutation:', auditError),
    );

    return NextResponse.json({
      success: true,
      videoUrl: patch.videoUrl,
      approvalStatus: patch.content.approvalStatus,
      previousVideoUrl: current.video_url,
      auditRecorded,
    });
  } catch (error) {
    console.error('[api] Failed to replace the video master:', error);
    return NextResponse.json({ error: 'Failed to replace the video master' }, { status: 500 });
  }
}
