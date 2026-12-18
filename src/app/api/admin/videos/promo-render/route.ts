// resource-gate: cost requests=3 bytes=32768 one manifest read to check the slug, one workflow
// dispatch to GitHub, and one audit row. No media moves through this route: it starts a render, it
// does not carry one.

import { NextRequest, NextResponse } from 'next/server';

import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { requireAdminStepUpApi } from '@/features/admin/services/security';
import { dispatchGitHubWorkflow } from '@/lib/github/dispatch-workflow';
import { readBoundedJsonBody } from '@/lib/request/bounded-json-body';
import manifest from '@/features/promos/data/promo-library.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * «أعد رندر الفيلم» — the button that produces a promo.
 *
 * The renderer is python with Pillow and ffmpeg, so it cannot run on the Worker. What runs here is
 * the dispatch: the same `promo-render.yml` the workflow page offers, called with one slug. The
 * button reports what came back rather than implying a render it cannot perform - a named failure
 * from this route is more use than a workflow nobody in the studio can see.
 *
 * The slug is checked against the manifest first. A dispatch for a slug the renderer has no plan for
 * would fail in the runner, minutes later, with nothing on the page to say why.
 */
const WORKFLOW_FILE = 'promo-render.yml';
const MAX_BODY_BYTES = 4 * 1024;

const SLUGS = new Set(
  ((manifest as { items?: Array<{ slug?: string }> }).items ?? [])
    .map((item) => (typeof item.slug === 'string' ? item.slug : ''))
    .filter(Boolean),
);

function responseError(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminStepUpApi('video.manage', '/admin/video/library');
  if (!auth.ok) {
    return NextResponse.json({
      ok: false,
      error: auth.error,
      nextPath: 'nextPath' in auth ? auth.nextPath : undefined,
    }, { status: auth.status, headers: { 'Cache-Control': 'no-store' } });
  }

  const bodyResult = await readBoundedJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) return responseError(bodyResult.error, bodyResult.status);
  if (!bodyResult.value || typeof bodyResult.value !== 'object' || Array.isArray(bodyResult.value)) {
    return responseError('بيانات الطلب غير صالحة.');
  }

  const slug = typeof (bodyResult.value as Record<string, unknown>).slug === 'string'
    ? ((bodyResult.value as Record<string, unknown>).slug as string).trim()
    : '';
  if (!slug) return responseError('لا يوجد فيلم مطلوب.');
  if (!SLUGS.has(slug)) {
    return responseError(`لا خطة رندر لهذا المعرّف: ${slug}. المعرّفات المعروفة هي ما يحمله المانيفست.`, 422);
  }

  try {
    const { repository } = await dispatchGitHubWorkflow(WORKFLOW_FILE, { slug, upload: 'true' }, 'main');
    await recordAdminAuditEvent({
      action: 'promo_render_dispatch',
      permission: 'video.manage',
      resourceType: 'promo_library',
      resourceId: slug,
      metadata: { workflow: WORKFLOW_FILE, repository },
    }).catch((error: unknown) => {
      // The dispatch already happened; a missing audit row must not be reported as a failed render.
      console.warn('[api/admin/videos/promo-render] audit unavailable after dispatch:', error);
    });
    return NextResponse.json({
      ok: true,
      slug,
      runUrl: `https://github.com/${repository}/actions/workflows/${WORKFLOW_FILE}`,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : 'تعذر بدء الرندر.',
    }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
