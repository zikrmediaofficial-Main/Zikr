"use server";

import { redirect } from "next/navigation";

import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { dispatchGitHubWorkflow } from "@/lib/github/dispatch-workflow";

/** The workflow the button dispatches. It renders one shelf and uploads what it made. */
const SCENES_WORKFLOW_FILE = "background-store-scenes.yml";

/**
 * Make new plates.
 *
 * The generator is free and it runs on a runner, so this action dispatches a workflow rather than doing
 * the work in a request: it is ffmpeg over a whole shelf, and a page that waited for it would time out
 * halfway through. What the button promises is what this reports - which shelf it started, and where the
 * result will appear - and a dispatch that failed says so instead of going quiet.
 */
export async function generatePlatesAction(formData: FormData) {
  await requireAdminPermission("video.manage");
  const topic = String(formData.get("topic") ?? "").trim();
  const only = String(formData.get("only") ?? "").trim();
  if (!/^[a-z][a-z-]{1,40}$/.test(topic)) {
    redirect("/admin/video/plates?generate=bad-topic");
  }
  try {
    const { repository } = await dispatchGitHubWorkflow(SCENES_WORKFLOW_FILE, { topic, only }, "main");
    await recordAdminAuditEvent({
      action: "background_store_scenes_dispatch",
      permission: "video.manage",
      resourceType: "background_store",
      resourceId: topic,
      metadata: { workflow: SCENES_WORKFLOW_FILE, repository, only: only || null },
    });
    redirect(`/admin/video/plates?generate=started&topic=${encodeURIComponent(topic)}`);
  } catch (error) {
    // redirect() signals with a thrown control object; anything else is a real failure.
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("[plates] the scenes workflow could not be dispatched:", error);
    redirect(`/admin/video/plates?generate=failed&topic=${encodeURIComponent(topic)}`);
  }
}

/**
 * A person's background choice for one film.
 *
 * It writes content.backgroundOverride on the film's own row and nothing else: the next render of that
 * film draws the sequence named here (or the family's first complete one), and the film's record says a
 * person chose it. The page says the same thing beside the button, because a control whose effect is only
 * visible two renders later has to promise exactly what it does.
 *
 * An empty sequence clears the choice, which returns the film to the chooser rather than pinning whatever
 * it drew last: a cleared override is "let the factory decide", not "keep the one I saw".
 */
export async function setBackgroundOverrideAction(formData: FormData) {
  const admin = await requireAdminPermission("video.manage");
  const requestId = String(formData.get("requestId") ?? "").trim();
  const sequenceId = String(formData.get("sequenceId") ?? "").trim();
  if (!requestId) redirect("/admin/video/plates?override=missing-film");
  if (sequenceId && !/^[a-z0-9][a-z0-9-]{1,60}$/.test(sequenceId)) {
    redirect(`/admin/video/plates?override=bad-sequence&film=${encodeURIComponent(requestId)}`);
  }
  try {
    const rows = await supabaseServerAdminRequest<Array<{ id: string; content: Record<string, unknown> | null }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(requestId)}&select=id,content&limit=1`,
      // This is a request path borrowing the background client, so it states its own budget: the
      // reader's five seconds and no retry, the same numbers every other admin action here passes.
      { timeoutMs: 5_000, retries: 0 },
    );
    const row = rows?.[0];
    if (!row) redirect(`/admin/video/plates?override=missing-film&film=${encodeURIComponent(requestId)}`);
    const content = { ...(row.content ?? {}) };
    if (sequenceId) {
      content.backgroundOverride = {
        sequenceId,
        recordedAt: new Date().toISOString(),
        recordedBy: String(admin.id ?? ""),
      };
    } else {
      delete content.backgroundOverride;
    }
    await supabaseServerAdminRequest(`/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(requestId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ content }),
      timeoutMs: 5_000,
      retries: 0,
    });
    await recordAdminAuditEvent({
      action: "background_override_set",
      permission: "video.manage",
      resourceType: "video_generation_request",
      resourceId: requestId,
      metadata: { sequenceId: sequenceId || null, cleared: !sequenceId },
    });
    redirect(`/admin/video/plates?override=set&film=${encodeURIComponent(requestId)}`);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("[plates] the background override could not be written:", error);
    redirect(`/admin/video/plates?override=failed&film=${encodeURIComponent(requestId)}`);
  }
}
