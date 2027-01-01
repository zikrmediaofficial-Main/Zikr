"use server";

import { redirect } from "next/navigation";

import { requireAdminPermission } from "@/features/admin/services/admin";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { dispatchGitHubWorkflow } from "@/lib/github/dispatch-workflow";

/** The workflow the button dispatches. It renders one shelf and uploads what it made. */
export const SCENES_WORKFLOW_FILE = "background-store-scenes.yml";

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
