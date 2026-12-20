import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/features/admin/services/admin';
import { requireAdminStepUpApi } from '@/features/admin/services/security';
import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { runPostCommitAudit } from '@/features/admin/services/post-commit-audit';
import { readBoundedJsonBody } from '@/lib/request/bounded-json-body';
import { supabaseServerAdminRequest } from '@/lib/supabase/admin-rest';
import { CLIP_AUTO_APPROVAL_RULE, clipRegistrationDecision } from '@/features/videos/providers/clip-provenance';
import { validateClipRow, type ClipCategory, type ClipLibraryRow, type ClipSourceKind } from '@/features/videos/providers/clip-library';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 16 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set<ClipCategory>(['quran', 'hadith', 'dua', 'adhkar', 'story', 'kids', 'general']);
const SOURCES = new Set<ClipSourceKind>(['flow_manual', 'owned_original', 'stock_licensed', 'other_documented']);
const SELECT_FIELDS = [
  'id', 'title', 'category', 'audience', 'video_url', 'cloudinary_public_id',
  'width', 'height', 'duration_seconds', 'audio_muted', 'source_kind',
  'rights_license', 'rights_evidence', 'rights_reviewer', 'rights_reviewed_at',
  'status', 'times_used', 'created_at',
  'text_screen_verdict', 'text_screen_screened_at',
].join(',');

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function responseError(message: string, status = 400) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

// A PostgREST error names what it could not find, and three different failures used to arrive here as one.
// The old predicate tested the message against `/video_clip_library|PGRST205|42P01|does not exist/i`, so the
// table's OWN NAME was one of the alternatives: a missing column on a table that exists (PGRST204, "Could not
// find the 'created_by' column of 'video_clip_library' in the schema cache") matched, and the owner was told
// "the table is not enabled, nothing was changed" while the table was serving rows to the same route's GET.
// Classify by what the error says is missing, not by whether it mentions the table.
const CLIP_TABLE = 'video_clip_library';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

function isMissingClipTable(error: unknown): boolean {
  const message = errorMessage(error);
  if (!message) return false;
  // PostgREST's own "not in the schema cache" for the relation.
  if (/PGRST205/i.test(message)) return true;
  // 42P01 is undefined_table, and it must be about THIS table rather than any relation in the request.
  if (/42P01/i.test(message)) {
    return new RegExp(`(relation|table)\\s+"?[\\w.]*${CLIP_TABLE}"?\\s+does not exist`, 'i').test(message) ||
      new RegExp(`\\b${CLIP_TABLE}\\b.*\\bdoes not exist\\b`, 'i').test(message);
  }
  return new RegExp(`(relation|table)\\s+"?[\\w.]*${CLIP_TABLE}"?\\s+does not exist`, 'i').test(message);
}

// A column the write names but the live table does not have. Returned so the caller can say WHICH column is
// missing instead of reporting the whole table absent - the difference between "apply the migration" and
// "the migration was applied before that column existed".
function missingClipColumn(error: unknown): string | null {
  const message = errorMessage(error);
  if (!message) return null;
  const postgrest = message.match(/Could not find the '([^']+)' column/i);
  if (postgrest) return postgrest[1];
  const postgres = message.match(new RegExp(`column "?([\\w.]+)"? of relation "?${CLIP_TABLE}"? does not exist`, 'i'));
  if (postgres) return postgres[1].split('.').pop() ?? postgres[1];
  if (/PGRST204/i.test(message)) return 'unknown';
  return null;
}

function missingColumnResponse(column: string) {
  console.error(`[api/admin/video-clips] the live ${CLIP_TABLE} table is missing the column "${column}"`);
  return responseError(
    `جدول مكتبة المقاطع موجود، لكن العمود «${column}» غير موجود في قاعدة الإنتاج؛ لم يتم تنفيذ أي تغيير. ملف الـ migration الخاص بهذا العمود محضّر ولم يُطبّق.`,
    500,
  );
}

async function recordClipAudit(action: string, id: string, metadata?: JsonRecord) {
  return runPostCommitAudit(
    () => recordAdminAuditEvent({
      action,
      permission: 'video.manage',
      resourceType: 'video_clip_library',
      resourceId: id,
      metadata,
    }),
    (error) => console.warn('[api/admin/video-clips] audit unavailable after commit:', error),
  );
}

/**
 * The shelf, read either as a registry or as a picker.
 *
 * The registry (no query) shows what exists, newest first, including the rows waiting for review -
 * that is the page where a pending clip is approved, so it must see them. The picker asks for
 * `status=approved` and gets only what the worker would accept, ordered the way the worker chooses
 * (least used first). Without that filter the endpoint cut its hundred-row window from the whole
 * table, so scenes written on every render pushed the approved manual clips out of the answer and
 * the studio silently showed fewer choices than the library held.
 */
const PICKER_STATUSES = new Set(['approved', 'pending', 'retired']);
const PICKER_ORDERS = {
  newest: 'created_at.desc,id.asc',
  'least-used': 'times_used.asc,created_at.asc,id.asc',
} as const;

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi('video.manage');
  if (!auth.ok) return responseError(auth.error, auth.status);

  const params = request.nextUrl.searchParams;
  const status = (params.get('status') ?? '').trim();
  const orderKey = (params.get('order') ?? 'newest').trim();
  if (status && !PICKER_STATUSES.has(status)) return responseError('حالة غير معروفة في طلب مكتبة المقاطع.');
  if (!(orderKey in PICKER_ORDERS)) return responseError('ترتيب غير معروف في طلب مكتبة المقاطع.');
  const order = PICKER_ORDERS[orderKey as keyof typeof PICKER_ORDERS];

  try {
    const rows = await supabaseServerAdminRequest<ClipLibraryRow[]>(
      '/rest/v1/video_clip_library?select=' + encodeURIComponent(SELECT_FIELDS) +
        (status ? '&status=eq.' + encodeURIComponent(status) : '') +
        '&order=' + encodeURIComponent(order) + '&limit=100',
      { method: 'GET', timeoutMs: 12000, retries: 1 },
    );
    return NextResponse.json({ clips: Array.isArray(rows) ? rows : [] }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const column = missingClipColumn(error);
    if (column) return missingColumnResponse(column);
    if (isMissingClipTable(error)) {
      return responseError('جدول مكتبة المقاطع غير مفعّل بعد؛ ملف الـ migration محضّر ولم يُطبّق على قاعدة الإنتاج.', 503);
    }
    console.error('[api/admin/video-clips] GET failed:', error);
    return responseError('تعذر تحميل مكتبة المقاطع.', 500);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminStepUpApi('video.manage', '/admin/video/studio');
  if (!auth.ok) {
    return NextResponse.json({
      error: auth.error,
      nextPath: 'nextPath' in auth ? auth.nextPath : undefined,
    }, { status: auth.status, headers: { 'Cache-Control': 'no-store' } });
  }

  const bodyResult = await readBoundedJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) return responseError(bodyResult.error, bodyResult.status);
  if (!isRecord(bodyResult.value)) return responseError('بيانات المقطع غير صالحة.');

  const body = bodyResult.value;
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() as ClipCategory : null;
  const audience = body.audience === 'kids' ? 'kids' : body.audience === 'general' ? 'general' : null;
  const videoUrl = typeof body.videoUrl === 'string' ? body.videoUrl.trim() : '';
  const publicId = typeof body.cloudinaryPublicId === 'string' ? body.cloudinaryPublicId.trim() : '';
  const width = Number(body.width);
  const height = Number(body.height);
  const durationSeconds = Number(body.durationSeconds);
  const sourceKind = typeof body.sourceKind === 'string' ? body.sourceKind as ClipSourceKind : null;
  const license = typeof body.rightsLicense === 'string' ? body.rightsLicense.trim() : '';
  const evidence = typeof body.rightsEvidence === 'string' ? body.rightsEvidence.trim() : '';

  if (
    title.length < 1 || title.length > 120 ||
    !category || !CATEGORIES.has(category) ||
    !audience ||
    !videoUrl || videoUrl.length > 2048 ||
    !publicId || publicId.length > 255 ||
    !Number.isInteger(width) || width < 720 || width > 3840 ||
    !Number.isInteger(height) || height < 720 || height > 3840 ||
    !Number.isFinite(durationSeconds) || durationSeconds < 2 || durationSeconds > 60 ||
    !sourceKind || !SOURCES.has(sourceKind) ||
    license.length < 1 || license.length > 200 ||
    evidence.length < 1 || evidence.length > 500 ||
    body.audioMuted !== true
  ) {
    return responseError('أكمل بيانات المقطع بدقة: Cloudinary، الدقة، المدة، كتم الصوت، المصدر ومرجع الترخيص.');
  }

  const reviewedAt = new Date().toISOString();
  const reviewer = (auth.profile.display_name || auth.profile.email || auth.profile.id).trim().slice(0, 120);
  const candidate: ClipLibraryRow = {
    id: 'pending',
    title,
    category,
    audience,
    video_url: videoUrl,
    cloudinary_public_id: publicId,
    width,
    height,
    duration_seconds: durationSeconds,
    audio_muted: true,
    source_kind: sourceKind,
    rights_license: license,
    rights_evidence: evidence,
    rights_reviewer: reviewer,
    rights_reviewed_at: reviewedAt,
    status: 'approved',
    times_used: 0,
    created_at: reviewedAt,
  };
  const validation = validateClipRow(candidate);
  if (!validation.ok) return responseError(validation.reason, 422);
  // The checks above still gate every asset. Own-provenance footage is signed off
  // by the standing owner rule; anything sourced externally waits for a human.
  const registration = clipRegistrationDecision(sourceKind, reviewer);

  try {
    const rows = await supabaseServerAdminRequest<ClipLibraryRow[]>(
      '/rest/v1/video_clip_library?select=' + encodeURIComponent(SELECT_FIELDS),
      { retries: 0,
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          title,
          category,
          audience,
          video_url: videoUrl,
          cloudinary_public_id: publicId,
          width,
          height,
          duration_seconds: durationSeconds,
          audio_muted: true,
          source_kind: sourceKind,
          rights_license: license,
          rights_evidence: evidence,
          rights_reviewer: registration.rightsReviewer,
          rights_reviewed_at: reviewedAt,
          status: registration.status,
          created_by: auth.profile.id,
        }),
        timeoutMs: 12000,
      },
    );
    const created = rows?.[0];
    if (!created?.id) throw new Error('Supabase did not return the created clip row.');
    const auditRecorded = await recordClipAudit(
      registration.autoApproved ? 'video.clip.auto_approve' : 'video.clip.create',
      created.id,
      registration.autoApproved
        ? {
            category,
            audience,
            sourceKind,
            previousStatus: 'pending',
            status: registration.status,
            rule: CLIP_AUTO_APPROVAL_RULE,
            ownProvenance: true,
            rightsReviewedAt: reviewedAt,
          }
        : { category, audience, sourceKind, status: registration.status },
    );
    return NextResponse.json({ clip: created, auditRecorded }, {
      status: 201,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const missingColumn = missingClipColumn(error);
    if (missingColumn) return missingColumnResponse(missingColumn);
    if (isMissingClipTable(error)) {
      return responseError('جدول مكتبة المقاطع غير مفعّل بعد؛ لم يتم تنفيذ أي تغيير.', 503);
    }
    console.error('[api/admin/video-clips] POST failed:', error);
    return responseError('تعذر حفظ بيانات المقطع.', 500);
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminStepUpApi('video.manage', '/admin/video/studio');
  if (!auth.ok) {
    return NextResponse.json({
      error: auth.error,
      nextPath: 'nextPath' in auth ? auth.nextPath : undefined,
    }, { status: auth.status, headers: { 'Cache-Control': 'no-store' } });
  }

  const bodyResult = await readBoundedJsonBody(request, 4 * 1024);
  if (!bodyResult.ok) return responseError(bodyResult.error, bodyResult.status);
  if (!isRecord(bodyResult.value)) return responseError('بيانات الإجراء غير صالحة.');

  const id = typeof bodyResult.value.id === 'string' ? bodyResult.value.id.trim() : '';
  const action = typeof bodyResult.value.action === 'string' ? bodyResult.value.action : '';
  if (!UUID_PATTERN.test(id) || !['approve', 'retire'].includes(action)) {
    return responseError('المقطع أو الإجراء غير صالح.');
  }

  try {
    const rows = await supabaseServerAdminRequest<ClipLibraryRow[]>(
      '/rest/v1/video_clip_library?id=eq.' + encodeURIComponent(id) +
        '&select=' + encodeURIComponent(SELECT_FIELDS) + '&limit=1',
      { retries: 0, method: 'GET', timeoutMs: 8500 },
    );
    const current = rows?.[0];
    if (!current) return responseError('المقطع غير موجود.', 404);

    let nextStatus: 'approved' | 'retired';
    let statusFilter: string;
    if (action === 'approve') {
      if (current.status !== 'pending') return responseError('لا يمكن اعتماد هذا المقطع من حالته الحالية.', 409);
      const validation = validateClipRow({ ...current, status: 'approved' });
      if (!validation.ok) return responseError(validation.reason, 422);
      nextStatus = 'approved';
      statusFilter = '&status=eq.pending';
    } else {
      if (current.status !== 'pending' && current.status !== 'approved') {
        return responseError('المقطع متقاعد بالفعل أو لا يمكن تقاعده.', 409);
      }
      nextStatus = 'retired';
      statusFilter = '&status=in.(pending,approved)';
    }

    const approvalReviewer = (auth.profile.display_name || auth.profile.email || auth.profile.id).trim().slice(0, 120);
    const approvalReviewedAt = new Date().toISOString();
    const approvalMetadata = action === 'approve'
      ? { rights_reviewer: approvalReviewer, rights_reviewed_at: approvalReviewedAt }
      : {};

    const updated = await supabaseServerAdminRequest<ClipLibraryRow[]>(
      '/rest/v1/video_clip_library?id=eq.' + encodeURIComponent(id) + statusFilter +
        '&select=' + encodeURIComponent(SELECT_FIELDS),
      { retries: 0,
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status: nextStatus, ...approvalMetadata }),
        timeoutMs: 8500,
      },
    );
    const changed = updated?.[0];
    if (!changed) return responseError('تغيرت حالة المقطع بالتزامن؛ حدّث القائمة وحاول مرة أخرى.', 409);
    const auditRecorded = await recordClipAudit('video.clip.' + action, id, {
      previousStatus: current.status,
      status: nextStatus,
      ...(action === 'approve' ? {
        rightsReviewer: approvalReviewer,
        rightsReviewedAt: approvalReviewedAt,
      } : {}),
    });
    return NextResponse.json({ clip: changed, auditRecorded }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const missingColumn = missingClipColumn(error);
    if (missingColumn) return missingColumnResponse(missingColumn);
    if (isMissingClipTable(error)) {
      return responseError('جدول مكتبة المقاطع غير مفعّل بعد؛ لم يتم تنفيذ أي تغيير.', 503);
    }
    console.error('[api/admin/video-clips] PATCH failed:', error);
    return responseError('تعذر تحديث حالة المقطع.', 500);
  }
}
