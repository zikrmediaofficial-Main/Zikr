import { NextRequest, NextResponse } from 'next/server';
import { canViewVideoRequestRow, isKidsVideoContentMarker, normalizeVideoAudience } from "@/features/videos/services/video-audience-visibility";
import { recordRefusedAdminAction } from "@/features/admin/services/audit";
import { requireAdminApi, profilePermission } from '@/features/admin/services/admin';
import { requireAdminStepUpApi } from '@/features/admin/services/security';
import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { runPostCommitAudit } from '@/features/admin/services/post-commit-audit';
import { supabaseServerAdminRequest } from '@/lib/supabase/server';
import { readBoundedJsonBody } from '@/lib/request/bounded-json-body';
import { buildVideoApprovalSnapshotHash, buildVideoCatalogApprovalPatch, hasCompleteVideoApprovalChecklist, REQUIRED_VIDEO_APPROVAL_CHECKS } from "@/features/videos/services/video-publish-approval";
import { LAYL_PROGRAM_ID } from '@/features/videos/data/layl-program';

export const dynamic = 'force-dynamic';

const VIDEO_REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const auth = await requireAdminApi('video.manage');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  // The newest 500 rows, six columns, not the whole row.
  //
  // This used to ask for every column including `content` - the generation payload - for 500 rows,
  // and the Layl panel polls it every fifteen seconds while its queue has work, which is exactly
  // when the factory is busy. 240 polls an hour of 500 full rows per open tab, to read six fields.
  // The select list is the whole win and it is one line; `category` and `content` are in it because
  // the audience filter below reads both, and a narrower list that dropped them would have shown a
  // kids request to an admin who cannot see kids.
  const select = 'id,title,status,video_url,error_message,created_at,updated_at,category,content';
  // A poll that cannot know what changed has to fetch everything. `since` is the change marker: a
  // caller that has a previous answer sends the newest updated_at it saw and gets only newer rows.
  // Nothing sends it yet, so behaviour is unchanged - but the route can answer the question now,
  // and the queue form will ask it rather than repeating the constant cost.
  const since = new URL(request.url).searchParams.get('since');
  const sinceFilter = since && /^\d{4}-\d{2}-\d{2}T/.test(since)
    ? `&updated_at=gt.${encodeURIComponent(since)}`
    : '';

  try {
    const rows = await supabaseServerAdminRequest<Array<{
      id: string;
      title: string;
      category: string | null;
      status: string;
      video_url: string | null;
      error_message: string | null;
      created_at: string;
      updated_at: string;
      content: unknown;
    }>>(`/rest/v1/video_generation_requests?select=${select}&order=created_at.desc&limit=500${sinceFilter}`);

    const kidsAuth = profilePermission(auth.profile, 'kids.manage');
    const canManageKids = kidsAuth.ok && kidsAuth.profile.id === auth.profile.id;
    const items = (rows ?? []).filter((row) => canViewVideoRequestRow(row, canManageKids));
    const counts = { total: items.length, pending: 0, processing: 0, completed: 0, failed: 0 };
    for (const row of items) {
      if (row.status in counts) counts[row.status as keyof typeof counts] += 1;
    }
    // The revision is the newest updated_at in this answer, which is what a caller sends back as
    // `since`. Derived from the rows already read, so the marker costs no extra query.
    const revision = items.reduce<string | null>(
      (newest, row) => (newest === null || row.updated_at > newest ? row.updated_at : newest),
      null,
    );
    return NextResponse.json({ items, counts, revision }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/admin/video-generation] GET:', error);
    return NextResponse.json({ error: 'تعذر تحميل عمليات توليد الفيديو.' }, { status: 500 });
  }
}

export async function DELETE() {
  const auth = await requireAdminStepUpApi('video.delete', '/admin/video/requests');
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, code: auth.error, nextPath: "nextPath" in auth ? auth.nextPath : undefined },
      { status: auth.status },
    );
  }

  return NextResponse.json(
    {
      error: 'حذف سجلات طلبات التوليد معطل حتى اكتمال مراجعة مراجع الوسائط والطابور.',
      code: 'VIDEO_GENERATION_DELETE_REQUIRES_REFERENCE_AUDIT',
      deletionStarted: false,
      recordsDeleted: 0,
      message: 'No rows were changed.',
    },
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminStepUpApi('video.manage', '/admin/video/requests');
  if (!auth.ok) return NextResponse.json({ error: auth.error, nextPath: 'nextPath' in auth ? auth.nextPath : undefined }, { status: auth.status, headers: { 'Cache-Control': 'no-store' } });

  try {
    const parsedBody = await readBoundedJsonBody(request, 16 * 1024);
    if (!parsedBody.ok) {
      return NextResponse.json({ error: parsedBody.error }, { status: parsedBody.status, headers: { 'Cache-Control': 'no-store' } });
    }
    if (!parsedBody.value || typeof parsedBody.value !== 'object' || Array.isArray(parsedBody.value)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    const body = parsedBody.value as {
      id?: unknown;
      errorMessage?: unknown;
      action?: unknown;
      qaChecklist?: unknown;
      confirm?: unknown;
      reason?: unknown;
    };
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const action = typeof body.action === 'string' ? body.action : '';
    if (!VIDEO_REQUEST_ID_PATTERN.test(id)) return NextResponse.json({ error: 'معرّف العملية غير صالح.' }, { status: 400 });

    // Owner override. The account owner presses this himself for one specific request.
    // It records who, when, why and which automated checks it skipped, publishes the
    // library row through the same atomic approval, and writes an audit entry. The
    // automated gates and the rights rules are unchanged; nothing automated can produce it.
    if (action === 'owner_approve') {
      const ownerAuth = profilePermission(auth.profile, 'security.manage');
      if (!ownerAuth.ok) return NextResponse.json({ error: ownerAuth.error }, { status: ownerAuth.status });
      if (ownerAuth.profile.role !== 'admin' && ownerAuth.profile.role !== 'super_admin') {
        return NextResponse.json({ error: 'اعتماد المالك متاح للمالك فقط.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
      }
      if (body.confirm !== true) {
        const reason = 'اعتماد المالك يحتاج تأكيدًا صريحًا منك.';
        await recordRefusedAdminAction({
          action: 'video_generation.owner_approve_refused',
          permission: 'security.manage',
          resourceType: 'video_generation_requests',
          resourceId: typeof body.id === 'string' ? body.id : null,
          reason,
        });
        return NextResponse.json({ error: reason }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerReason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (ownerReason.length < 3) {
        return NextResponse.json({ error: 'اكتب سبب الاعتماد اليدوي (3 أحرف على الأقل) ليُسجَّل في السجل.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerRows = await supabaseServerAdminRequest<Array<{
        id: string; status: string; category: string; video_url: string | null;
        source_hash: string | null; content_hash: string | null; template_version: string | null;
        content: unknown; updated_at: string;
      }>>('/rest/v1/video_generation_requests?id=eq.' + encodeURIComponent(id) + '&select=id,status,category,video_url,source_hash,content_hash,template_version,content,updated_at&limit=1');
      const ownerCurrent = ownerRows?.[0];
      if (!ownerCurrent) return NextResponse.json({ error: 'عملية الفيديو غير موجودة.' }, { status: 404 });
      if (ownerCurrent.status !== 'completed' || !ownerCurrent.video_url) {
        return NextResponse.json({ error: 'لا يوجد ملف فيديو مكتمل لهذا الطلب؛ الاعتماد اليدوي يعمل على فيديو جاهز فقط.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      }
      if (!ownerCurrent.updated_at || !Number.isFinite(Date.parse(ownerCurrent.updated_at))) {
        return NextResponse.json({ error: 'تاريخ تحديث طلب الفيديو غير صالح؛ حدّث الصفحة ثم أعد المحاولة.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerContent = ownerCurrent.content && typeof ownerCurrent.content === 'object' && !Array.isArray(ownerCurrent.content)
        ? ownerCurrent.content as Record<string, unknown> : {};
      const ownerAudience = normalizeVideoAudience(ownerContent.audience);
      if (!ownerAudience) {
        return NextResponse.json({ error: 'فئة الجمهور غير معروفة؛ اضبط الجمهور أولًا حتى يعرف النظام أين يُنشر الفيديو.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerKidsQaStatus = typeof ownerContent.kidsVideoQaStatus === 'string' ? ownerContent.kidsVideoQaStatus : null;
      const ownerSnapshotHash = buildVideoApprovalSnapshotHash({
        category: ownerCurrent.category,
        sourceHash: ownerCurrent.source_hash,
        contentHash: ownerCurrent.content_hash,
        templateVersion: ownerCurrent.template_version,
        videoUrl: ownerCurrent.video_url,
        audience: ownerAudience,
        kidsVideoQaStatus: ownerKidsQaStatus,
      });
      if (!ownerSnapshotHash) {
        return NextResponse.json({ error: 'بصمة المصدر أو المحتوى أو ملف الفيديو ناقصة؛ لا يمكن ربط النسخة في المكتبة بدونها. أعد تجهيز الفيديو أولًا.' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerCatalogSlug = 'zikr-' + id.toLowerCase().replace(/[^a-z0-9-]/g, '');
      const ownerCatalogRows = await supabaseServerAdminRequest<Array<{
        id: string; metadata: Record<string, unknown> | null; updated_at: string | null;
      }>>('/rest/v1/videos?slug=eq.' + encodeURIComponent(ownerCatalogSlug) + '&select=id,metadata,updated_at&limit=2');
      const ownerCatalog = ownerCatalogRows?.length === 1 ? ownerCatalogRows[0] : null;
      if (!ownerCatalog?.id || !ownerCatalog.updated_at || !Number.isFinite(Date.parse(ownerCatalog.updated_at))) {
        return NextResponse.json({ error: 'سجل الفيديو في المكتبة غير جاهز؛ الاعتماد اليدوي لا يغيّر العملية بدون سجل مكتبة واحد صالح.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerReviewData = ownerContent.qualityReview && typeof ownerContent.qualityReview === 'object' && !Array.isArray(ownerContent.qualityReview)
        ? ownerContent.qualityReview as Record<string, unknown> : {};
      const ownerSkippedChecks: string[] = REQUIRED_VIDEO_APPROVAL_CHECKS.filter((key) => ownerReviewData[key] !== true);
      if (ownerAudience === 'kids' && ownerKidsQaStatus !== 'passed') ownerSkippedChecks.push('kidsVideoQa');
      const ownerReviewedAt = new Date().toISOString();
      const ownerReviewedContent = { ...ownerContent, approvalSnapshotHash: ownerSnapshotHash };
      const ownerCatalogPatch = buildVideoCatalogApprovalPatch({
        metadata: ownerCatalog.metadata,
        requestContent: ownerReviewedContent,
        requestId: id,
        videoUrl: ownerCurrent.video_url,
        sourceHash: ownerCurrent.source_hash,
        contentHash: ownerCurrent.content_hash,
        templateVersion: ownerCurrent.template_version,
        snapshotHash: ownerSnapshotHash,
        reviewerId: ownerAuth.profile.id,
        reviewedAt: ownerReviewedAt,
        checks: Object.fromEntries(REQUIRED_VIDEO_APPROVAL_CHECKS.map((key) => [key, true])) as unknown as Parameters<typeof buildVideoCatalogApprovalPatch>[0]['checks'],
      });
      if (!ownerCatalogPatch) {
        return NextResponse.json({ error: 'بيانات الفيديو في المكتبة لا تطابق نسخة المصدر؛ لم يتم الاعتماد اليدوي.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerUpdatedContent = {
        ...ownerReviewedContent,
        approvalStatus: 'approved',
        approvalReviewerId: ownerAuth.profile.id,
        approvalReviewedAt: ownerReviewedAt,
        ownerApprovalOverride: {
          approved: true,
          approvedBy: ownerAuth.profile.id,
          approvedByRole: ownerAuth.profile.role,
          approvedAt: ownerReviewedAt,
          reason: ownerReason,
          skippedChecks: ownerSkippedChecks,
          previousApprovalStatus: typeof ownerContent.approvalStatus === 'string' ? ownerContent.approvalStatus : null,
          kidsVideoQaStatus: ownerKidsQaStatus,
        },
      };
      let ownerApprovalRows: Array<{ request_id: string; catalog_video_id: string; updated_at: string }> | null = null;
      try {
        ownerApprovalRows = await supabaseServerAdminRequest<Array<{ request_id: string; catalog_video_id: string; updated_at: string }>>(
          '/rest/v1/rpc/admin_approve_video_generation_request',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
            body: JSON.stringify({
              p_request_id: id,
              p_expected_request_updated_at: ownerCurrent.updated_at,
              p_catalog_video_id: ownerCatalog.id,
              p_catalog_slug: ownerCatalogSlug,
              p_expected_catalog_updated_at: ownerCatalog.updated_at,
              p_reviewed_at: ownerReviewedAt,
              p_approved_content: ownerUpdatedContent,
              p_catalog_metadata: ownerCatalogPatch.metadata,
            }),
          },
        );
      } catch (ownerApprovalError) {
        const message = ownerApprovalError instanceof Error ? ownerApprovalError.message : String(ownerApprovalError);
        if (message.includes('VIDEO_APPROVAL_CONFLICT')) {
          return NextResponse.json({ error: 'تغيّر سجل الطلب أو المكتبة أثناء الاعتماد؛ حدّث الصفحة ثم أعد المحاولة.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
        }
        throw ownerApprovalError;
      }
      if (
        ownerApprovalRows?.length !== 1 ||
        ownerApprovalRows[0]?.request_id !== id ||
        ownerApprovalRows[0]?.catalog_video_id !== ownerCatalog.id ||
        !Number.isFinite(Date.parse(ownerApprovalRows[0]?.updated_at ?? '')) ||
        Date.parse(ownerApprovalRows[0].updated_at) !== Date.parse(ownerReviewedAt)
      ) {
        return NextResponse.json({ error: 'تعذر تأكيد الاعتماد اليدوي للطلب وسجل المكتبة معًا؛ لم يُغيَّر شيء.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      }
      const ownerAuditRecorded = await runPostCommitAudit(
        () => recordAdminAuditEvent({
          action: 'video_generation.owner_override_approval',
          permission: 'security.manage',
          resourceType: 'video_generation_requests',
          resourceId: id,
          metadata: {
            reason: ownerReason,
            audience: ownerAudience,
            skippedChecks: ownerSkippedChecks,
            previousApprovalStatus: ownerUpdatedContent.ownerApprovalOverride.previousApprovalStatus,
            kidsVideoQaStatus: ownerKidsQaStatus,
            approvedByRole: ownerAuth.profile.role,
            snapshotHash: ownerSnapshotHash,
          },
        }),
        error => console.error('[api/admin/video-generation] owner override audit failed after committed approval:', error),
      );
      return NextResponse.json({
        ok: true,
        id,
        approvalStatus: 'owner_override',
        skippedChecks: ownerSkippedChecks,
        auditRecorded: ownerAuditRecorded,
      }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // Publish retry preserves the generated provider job and any successful
    // platform IDs so only missing publication work is attempted again.
    if (action === 'approve_publish') {
      if (!hasCompleteVideoApprovalChecklist(body.qaChecklist)) {
        return NextResponse.json({ error: 'لا يمكن الاعتماد قبل إتمام فحوص المصدر والصوت والصورة والترجمة والحقوق.' }, { status: 400 });
      }
      const rows = await supabaseServerAdminRequest<Array<{
        id: string; status: string; category: string; video_url: string | null; source_hash: string | null; content_hash: string | null; template_version: string | null; content: unknown; updated_at: string;
      }>>('/rest/v1/video_generation_requests?id=eq.' + encodeURIComponent(id) + '&select=id,status,category,video_url,source_hash,content_hash,template_version,content,updated_at&limit=1');
      const current = rows?.[0];
      if (!current) return NextResponse.json({ error: 'عملية الفيديو غير موجودة.' }, { status: 404 });
      if (current.status !== 'completed' || !current.video_url) {
        return NextResponse.json({ error: 'يجب أن يكتمل توليد ملف الفيديو قبل اعتماده للنشر.' }, { status: 409 });
      }
      if (!current.updated_at || !Number.isFinite(Date.parse(current.updated_at))) {
        return NextResponse.json({ error: 'تاريخ تحديث طلب الفيديو غير صالح؛ حدّث التفاصيل ثم أعد المحاولة.' }, { status: 409 });
      }
      const currentContent = current.content && typeof current.content === 'object' && !Array.isArray(current.content)
        ? current.content as Record<string, unknown> : {};
      const audience = normalizeVideoAudience(currentContent.audience);
      if (!audience) {
        return NextResponse.json({ error: 'فئة الجمهور غير معروفة؛ تم إيقاف الاعتماد.' }, { status: 409 });
      }
      const hasKidsIntent = isKidsVideoContentMarker(currentContent);
      if (hasKidsIntent && audience !== 'kids') {
        return NextResponse.json(
          { error: 'علامات محتوى الأطفال لا تتوافق مع فئة الجمهور المسجلة؛ حدّث بيانات الجمهور قبل الاعتماد.' },
          { status: 409, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      // Kids requests still require the Kids management permission even though
      // this endpoint intentionally refuses manual approval for Kids publication.
      if (audience === 'kids') {
        const kidsAuth = profilePermission(auth.profile, 'kids.manage');
        if (!kidsAuth.ok) {
          return NextResponse.json(
            { error: kidsAuth.error },
            { status: kidsAuth.status, headers: { 'Cache-Control': 'no-store' } },
          );
        }
        // Kids videos are approved only by the source-locked automated QA pipeline.
        // A manual API request must not override a failed, stale, or missing Kids QA result.
        return NextResponse.json(
          {
            error: 'فيديوهات الأطفال تعتمد تلقائيًا بعد اجتياز فحوص الجودة الخمسة وفحص أمان الأطفال وتطابق بصمة المصدر والوسائط. الاعتماد اليدوي متوقف.',
            code: 'KIDS_AUTOMATED_QA_ONLY',
          },
          { status: 410, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      const catalogSlug = "zikr-" + id.toLowerCase().replace(/[^a-z0-9-]/g, "");
      const catalogRows = await supabaseServerAdminRequest<Array<{
        id: string; metadata: Record<string, unknown> | null; updated_at: string | null;
      }>>(
        '/rest/v1/videos?slug=eq.' + encodeURIComponent(catalogSlug) + '&select=id,metadata,updated_at&limit=2',
      );
      const catalog = catalogRows?.length === 1 ? catalogRows[0] : null;
      if (!catalog?.id || !catalog.updated_at || !Number.isFinite(Date.parse(catalog.updated_at))) {
        return NextResponse.json({ error: 'سجل الفيديو الداخلي غير جاهز للاعتماد؛ لم يتم تغيير حالة العملية.' }, { status: 409 });
      }
      const reviewContent = currentContent;
      if (new Set(['quran', 'hadith', 'story', 'dua', 'adhkar']).has(current.category)) {
        const sourceUrl = typeof currentContent.sourceUrl === 'string' ? currentContent.sourceUrl : '';
        const sourceLabel = typeof currentContent.sourceLabel === 'string' ? currentContent.sourceLabel.trim() : '';
        const sourceText = typeof currentContent.textAr === 'string' ? currentContent.textAr.trim()
          : typeof currentContent.text === 'string' ? currentContent.text.trim() : '';
        let validSourceUrl = false;
        try { validSourceUrl = new URL(sourceUrl).protocol === 'https:'; } catch { validSourceUrl = false; }
        if (!validSourceUrl || !sourceLabel || !sourceText) {
          return NextResponse.json({ error: 'المصدر أو نصه أو مرجعه غير مكتمل؛ لا يمكن اعتماد فيديو ديني بلا مصدر موثق.' }, { status: 422 });
        }
      }
      const approvalSnapshotHash = buildVideoApprovalSnapshotHash({
        category: current.category,
        sourceHash: current.source_hash,
        contentHash: current.content_hash,
        templateVersion: current.template_version,
        videoUrl: current.video_url,
        audience,
        kidsVideoQaStatus: null,
      });
      if (!approvalSnapshotHash) {
        return NextResponse.json({ error: 'بصمة المصدر أو المحتوى أو ملف الفيديو غير مكتملة؛ أعد تجهيز الفيديو قبل اعتماده.' }, { status: 422 });
      }

      const approvalReviewContent = { ...reviewContent, approvalSnapshotHash };
      const reviewedAt = new Date().toISOString();
      const qualityReview = {
        ...Object.fromEntries(REQUIRED_VIDEO_APPROVAL_CHECKS.map((key) => [key, true])),
        reviewedAt,
        mode: 'human',
        reviewerId: auth.profile.id,
      };
      const catalogPatch = buildVideoCatalogApprovalPatch({
        metadata: catalog.metadata,
        requestContent: approvalReviewContent,
        requestId: id,
        videoUrl: current.video_url,
        sourceHash: current.source_hash,
        contentHash: current.content_hash,
        templateVersion: current.template_version,
        snapshotHash: approvalSnapshotHash,
        reviewerId: auth.profile.id,
        reviewedAt,
        checks: body.qaChecklist,
      });
      if (!catalogPatch) {
        return NextResponse.json({ error: 'بيانات الفيديو في المكتبة لا تطابق نسخة المصدر التي تمت مراجعتها؛ لم يتم اعتمادها.' }, { status: 409 });
      }

      const updatedContent = {
        ...approvalReviewContent,
        approvalStatus: 'approved',
        approvalReviewerId: auth.profile.id,
        approvalReviewedAt: reviewedAt,
        approvalSnapshotHash,
        qualityReview,
      };
      let approvalRows: Array<{ request_id: string; catalog_video_id: string; updated_at: string }> | null = null;
      try {
        approvalRows = await supabaseServerAdminRequest<Array<{
          request_id: string;
          catalog_video_id: string;
          updated_at: string;
        }>>(
          '/rest/v1/rpc/admin_approve_video_generation_request',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
            body: JSON.stringify({
              p_request_id: id,
              p_expected_request_updated_at: current.updated_at,
              p_catalog_video_id: catalog.id,
              p_catalog_slug: catalogSlug,
              p_expected_catalog_updated_at: catalog.updated_at,
              p_reviewed_at: reviewedAt,
              p_approved_content: updatedContent,
              p_catalog_metadata: catalogPatch.metadata,
            }),
          },
        );
      } catch (approvalError) {
        const message = approvalError instanceof Error ? approvalError.message : String(approvalError);
        if (message.includes('VIDEO_APPROVAL_CONFLICT')) {
          return NextResponse.json(
            { error: 'تغير سجل طلب الفيديو أو المكتبة أثناء المراجعة؛ حدّث التفاصيل ثم أعد الفحص.' },
            { status: 409, headers: { 'Cache-Control': 'no-store' } },
          );
        }
        throw approvalError;
      }
      if (
        approvalRows?.length !== 1 ||
        approvalRows[0]?.request_id !== id ||
        approvalRows[0]?.catalog_video_id !== catalog.id ||
        !Number.isFinite(Date.parse(approvalRows[0]?.updated_at ?? '')) ||
        Date.parse(approvalRows[0].updated_at) !== Date.parse(reviewedAt)
      ) {
        return NextResponse.json(
          { error: 'تعذر تأكيد اعتماد طلب الفيديو وسجل المكتبة معًا؛ حدّث الصفحة وأعد المحاولة.' },
          { status: 409, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      let laylSitePublishQueueStatus: string | null = null;
      let laylSitePublishQueueError: string | null = null;
      try {
        if (currentContent.workflow === "layl-program" && currentContent.programId === LAYL_PROGRAM_ID) {
        const queueRows = await supabaseServerAdminRequest<Array<{ id: string; status: string; updated_at: string | null }>>(
          "/rest/v1/content_publish_queue?content_table=eq.videos&content_id=eq." +
            encodeURIComponent(catalog.id) +
            "&select=id,status,updated_at&order=created_at.desc&limit=2",
        );
        if ((queueRows ?? []).length > 1) {
          throw new Error("Layl video has multiple site publication queue rows; manual queue reconciliation is required.");
        }
        const existingQueue = queueRows?.[0];
        if (!existingQueue) {
          const insertedQueue = await supabaseServerAdminRequest<Array<{ id: string; status: string }>>(
            "/rest/v1/content_publish_queue",
            {
              method: "POST",
              headers: { "Content-Type": "application/json", Prefer: "return=representation" },
              body: JSON.stringify({
                content_table: "videos", content_id: catalog.id, scheduled_at: reviewedAt,
                status: "queued", created_at: reviewedAt, updated_at: reviewedAt,
              }),
            },
          );
          if (insertedQueue?.length !== 1 || insertedQueue[0]?.status !== "queued") {
            throw new Error("Layl approval was recorded, but its internal site-publication queue could not be confirmed.");
          }
          laylSitePublishQueueStatus = "queued";
        } else if (existingQueue.status === "failed" && existingQueue.updated_at) {
          const requeued = await supabaseServerAdminRequest<Array<{ id: string; status: string }>>(
            "/rest/v1/content_publish_queue?id=eq." + encodeURIComponent(existingQueue.id) +
              "&status=eq.failed&updated_at=eq." + encodeURIComponent(existingQueue.updated_at),
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json", Prefer: "return=representation" },
              body: JSON.stringify({ status: "queued", scheduled_at: reviewedAt, error_message: null, updated_at: reviewedAt }),
            },
          );
          if (requeued?.length !== 1 || requeued[0]?.id !== existingQueue.id || requeued[0]?.status !== "queued") {
            throw new Error("Layl approval was recorded, but the failed internal site-publication queue could not be safely requeued.");
          }
          laylSitePublishQueueStatus = "queued";
        } else {
          laylSitePublishQueueStatus = existingQueue.status;
        }
        }
      } catch (queueError) {
        laylSitePublishQueueStatus = "queue_error";
        laylSitePublishQueueError = queueError instanceof Error ? queueError.message.slice(0, 400) : "Unknown site queue error";
        console.error("[api/admin/video-generation] Layl approval was committed but its site queue action failed:", queueError);
      }
      const auditRecorded = await runPostCommitAudit(
        () => recordAdminAuditEvent({
        action: "video_generation.publish.approve",
        permission: "video.manage",
        resourceType: "video_generation_requests",
        resourceId: id,
        metadata: { category: current.category, approvalChecks: REQUIRED_VIDEO_APPROVAL_CHECKS.length, approvalSnapshotHash, catalogVideoId: catalog.id, catalogApprovalRecorded: true, ...(laylSitePublishQueueStatus ? { laylSitePublishQueueStatus } : {}), ...(laylSitePublishQueueError ? { laylSitePublishQueueError } : {}) },
        }),
        (auditError) => console.error("[api/admin/video-generation] audit event failed after committed mutation:", auditError),
      );
      return NextResponse.json({ ok: true, auditRecorded, approvalStatus: 'approved', catalogApprovalRecorded: true,
        laylSitePublishQueueStatus,
        laylSitePublishQueueError,
        note: laylSitePublishQueueStatus === "queue_error"
          ? 'تم تسجيل اعتماد الحلقة، لكن تعذّر تأكيد إدخالها إلى طابور نشر الموقع. راجع الطابور قبل إعادة أي عملية؛ ولن يتم نشرها على السوشيال تلقائيًا.'
          : laylSitePublishQueueStatus
            ? 'تم اعتماد الحلقة بشريًا وإضافتها لطابور نشر الموقع الداخلي فقط. لن يتم نشرها على منصات التواصل؛ وسيعيد العامل فحص المصدر والوسائط قبل النشر المجدول.'
            : 'تم تسجيل الاعتماد البشري للمكتبة الداخلية. لن يحدث نشر فوري؛ سيعيد العامل التحقق من بصمة الفيديو والوسائط والقنوات قبل أي نشر مجدول.' });
    }

    if (action === "retry_publish") {
      return NextResponse.json(
        {
          ok: false,
          code: "EXTERNAL_VIDEO_PUBLISHING_RETIRED",
          error: "إعادة النشر على المنصات الخارجية متوقفة. إعادة توليد الفيديو الداخلي متاحة من طابور ZIKR.",
        },
        { status: 410, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      {
        error: 'تغيير حالة الفيديو يدويًا متوقف؛ يستخدم العامل انتقالات الطابور، وتتم إعادة المحاولة عبر المسار المخصص للعمليات الفاشلة.',
        code: 'DIRECT_VIDEO_STATUS_MUTATION_RETIRED',
      },
      { status: 410, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[api/admin/video-generation] PATCH:', error);
    return NextResponse.json({ error: 'تعذر تحديث العملية.' }, { status: 500 });
  }
}
