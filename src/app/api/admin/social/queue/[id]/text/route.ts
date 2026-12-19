// resource-gate: cost requests=3 bytes=16384 no media fetch: a text edit reads the queue row, writes
// it back with a compare-and-set, and records one audit row. Three requests, and the bodies are the
// row's metadata plus the audit metadata - a few kilobytes, no film and no media fetch.

import { NextRequest, NextResponse } from "next/server";
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import { readBoundedJsonBody } from "@/lib/request/bounded-json-body";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import {
  editQueuedPlacementText,
  QueueTextEditError,
  type QueueTextEditRequest,
} from "@/features/social/services/queue-text-edit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    { error: message, ...(code ? { code } : {}) },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Correct the text of a queued film, in place.
 *
 * Before this route existed a queued placement's caption could not be corrected at all: the
 * manual-episode route only creates rows, so the only repair was to place the film again, which
 * risks a second row for the same film. TEXT IS EDITABLE, FACTS ARE NOT - the title and the
 * description can be corrected on a row that is still `queued`; the video, the schedule and the
 * targets are refused by name, because changing one of those is a re-placement rather than an edit.
 *
 * The same permission as placing the film, because it changes what the channel will say. The audit
 * row records what changed from what to what, so a corrected caption is not a silent rewrite.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminStepUpApi("social.publish", "/admin/social");
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, nextPath: "nextPath" in guard ? guard.nextPath : undefined },
      { status: guard.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await context.params;
  if (!id || !id.trim()) return jsonError("معرّف الصف مطلوب.", 400, "queue_row_id_missing");

  try {
    const parsed = await readBoundedJsonBody(request);
    if (!parsed.ok) return jsonError(parsed.error, parsed.status);
    const body =
      parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)
        ? (parsed.value as Record<string, unknown>)
        : null;
    if (!body) return jsonError("جسم الطلب غير صالح.", 400);

    const adminRequest: QueueTextEditRequest = async <T,>(path: string, init?: RequestInit): Promise<T | null> =>
      supabaseServerAdminRequest<T>(path, init as Parameters<typeof supabaseServerAdminRequest>[1]);

    const result = await editQueuedPlacementText(
      {
        id,
        title: typeof body.title === "string" ? body.title : undefined,
        description: typeof body.description === "string" ? body.description : undefined,
      },
      adminRequest,
    );

    if (result.changed.length === 0) {
      // Not an error: the text already says what was sent. Saying so is better than a write that
      // records an edit nobody made.
      return NextResponse.json(
        { ok: true, changed: [], id: result.id, title: result.title, description: result.description },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const auditRecorded = await runPostCommitAudit(
      () =>
        recordAdminAuditEvent({
          action: "social.queue.text_edit",
          permission: "social.publish",
          resourceType: "social_publish_queue",
          resourceId: result.id,
          metadata: {
            changed: result.changed,
            previousTitle: result.previousTitle,
            title: result.title,
            previousDescription: result.previousDescription,
            description: result.description,
          },
        }),
      (error) =>
        console.error("[api/admin/social/queue/[id]/text] audit event failed after committed edit:", error),
    );

    return NextResponse.json(
      {
        ok: true,
        changed: result.changed,
        id: result.id,
        title: result.title,
        description: result.description,
        auditRecorded,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof QueueTextEditError) {
      return jsonError(error.message, 422, error.reason);
    }
    console.error("[api/admin/social/queue/[id]/text] PATCH error:", error);
    return jsonError(
      error instanceof Error ? error.message : "تعذّر تعديل نص الصف.",
      500,
    );
  }
}
